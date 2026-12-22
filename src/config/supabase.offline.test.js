import { saveSession, clearSession, usuarioActual, sb, flushOfflineQueue, prepararCierreSesion, descartarPendientesUsuario, reintentarConError, exportarPendientes, esErrorTransitorio } from "./supabase";
import { enqueue, getAll, count, __resetMem, subscribe, setUsuarioCola } from "./offlineQueue";

// Dos usuarios ficticios en el mismo navegador. jsdom no tiene IndexedDB: la cola usa memoria.
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const b64url = (o) => btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const tokenDe = (sub) => `${b64url({ alg: "HS256" })}.${b64url({ sub, role: "authenticated" })}.firma`;
const loginComo = (sub) => saveSession({ access_token: tokenDe(sub), refresh_token: "r", expires_in: 3600 });

let enviados;
const redOk = () => {
  global.fetch = jest.fn(async (url, init) => {
    enviados.push({ url, body: init?.body, auth: init?.headers?.Authorization });
    return { ok: true, status: 201, text: async () => "[]" };
  });
};
const sinRed = () => { global.fetch = jest.fn(async () => { throw new TypeError("Failed to fetch"); }); };

beforeEach(() => {
  __resetMem();
  enviados = [];
  jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  clearSession();
  console.error.mockRestore();
});

describe("usuarioActual", () => {
  it("lee el id del usuario desde el token de la sesión", () => {
    loginComo(A);
    expect(usuarioActual()).toBe(A);
    clearSession();
    expect(usuarioActual()).toBeNull();
  });
});

describe("encolado sin red", () => {
  it("guarda el user_id de quien registró la atención", async () => {
    loginComo(A);
    sinRed();
    const res = await sb("atenciones_medicas", { method: "POST", body: JSON.stringify({ paciente_nombre: "Paciente Ficticio" }) });
    expect(res[0].__offline).toBe(true);
    const [item] = await getAll();
    expect(item.user_id).toBe(A);
  });
});

describe("reenvío al reconectar", () => {
  it("cada usuario envía solo lo suyo y los registros de otros se conservan", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: '{"de":"B"}', user_id: B });
    await enqueue({ endpoint: "atenciones_medicas", body: '{"de":"A"}', user_id: A });
    loginComo(A);
    redOk();
    const r = await flushOfflineQueue();
    expect(r).toEqual({ enviados: 1, pendientes: 0 });
    expect(enviados.map(e => e.body)).toEqual(['{"de":"A"}']);
    expect(enviados[0].auth).toBe(`Bearer ${tokenDe(A)}`);
    expect((await getAll()).map(i => i.user_id)).toEqual([B]);

    clearSession();
    loginComo(B);
    enviados = [];
    await flushOfflineQueue();
    expect(enviados.map(e => e.body)).toEqual(['{"de":"B"}']);
    expect(await count()).toBe(0);
  });

  it("sin sesión no se envía nada", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: "{}", user_id: A });
    redOk();
    await flushOfflineQueue();
    expect(enviados).toEqual([]);
    expect(await count()).toBe(1);
  });
});

describe("cierre de sesión con pendientes", () => {
  it("sin pendientes deja salir de inmediato", async () => {
    loginComo(A);
    redOk();
    expect(await prepararCierreSesion()).toEqual({ pendientes: 0, atenciones: 0, conError: 0 });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("con red: envía los pendientes y deja salir", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: "{}", user_id: A });
    await enqueue({ endpoint: "rpc/fn_descontar_stock", body: "{}", rpc: true, user_id: A });
    loginComo(A);
    redOk();
    expect(await prepararCierreSesion()).toEqual({ pendientes: 0, atenciones: 0, conError: 0 });
    expect(enviados).toHaveLength(2);
  });

  it("sin red: informa lo pendiente y NO borra nada", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: "{}", user_id: A });
    await enqueue({ endpoint: "rpc/fn_descontar_stock", body: "{}", rpc: true, user_id: A });
    await enqueue({ endpoint: "atenciones_medicas", body: "{}", user_id: B });
    loginComo(A);
    sinRed();
    expect(await prepararCierreSesion()).toEqual({ pendientes: 2, atenciones: 1, conError: 0 });
    expect(await count()).toBe(3);
  });

  it("descartar (tras confirmación) borra solo los del usuario conectado", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: "{}", user_id: A });
    await enqueue({ endpoint: "atenciones_medicas", body: "{}", user_id: B });
    loginComo(A);
    await descartarPendientesUsuario();
    expect((await getAll()).map(i => i.user_id)).toEqual([B]);
  });

  it("si la red no responde, no se queda colgado: vence el tope de tiempo", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: "{}", user_id: A });
    loginComo(A);
    let soltar;
    global.fetch = jest.fn(() => new Promise((_, reject) => { soltar = () => reject(new TypeError("timeout")); }));
    const r = await prepararCierreSesion(50);
    expect(r).toEqual({ pendientes: 1, atenciones: 1, conError: 0 });
    soltar(); // libera el envío colgado para no afectar otros tests
    await new Promise(res => setTimeout(res, 0));
  });
});

/* ════════════════════════════════════════════════════════════
   Ninguna atención se pierde por un error del servidor
   ════════════════════════════════════════════════════════════ */
const respuesta = (status, cuerpo = {}) => ({ ok: status < 300, status, text: async () => JSON.stringify(cuerpo) });
/** Servidor que responde según el cuerpo recibido: { estados: { '<texto del cuerpo>': 403, ... } } */
const servidorCon = (estados) => {
  global.fetch = jest.fn(async (url, init) => {
    enviados.push({ url, body: init?.body });
    return respuesta(estados[init?.body] ?? 201);
  });
};

describe("flush: qué errores son pasajeros y cuáles definitivos", () => {
  it("403, 408, 429, 401 y 5xx son pasajeros; un rechazo de datos (400, 404, 409, 422) no", () => {
    for (const s of [401, 403, 408, 425, 429, 500, 502, 503]) expect(esErrorTransitorio(s)).toBe(true);
    for (const s of [400, 404, 409, 422]) expect(esErrorTransitorio(s)).toBe(false);
  });

  it.each([403, 408, 429, 503])("con %s NO borra la atención: la conserva y detiene el envío", async (estado) => {
    await enqueue({ endpoint: "atenciones_medicas", body: '{"n":1}', user_id: A });
    await enqueue({ endpoint: "atenciones_medicas", body: '{"n":2}', user_id: A });
    loginComo(A);
    servidorCon({ '{"n":1}': estado });
    const r = await flushOfflineQueue();
    expect(r).toEqual({ enviados: 0, pendientes: 2 });
    expect(await count()).toBe(2);
    expect((await getAll()).every(i => !i.error)).toBe(true);   // no se marca error: se reintentará
    expect(enviados).toHaveLength(1);                            // se detuvo en el primero
  });

  it("al volver a funcionar, lo que estaba retenido por 403 se envía completo", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: '{"n":1}', user_id: A });
    loginComo(A);
    servidorCon({ '{"n":1}': 403 });
    await flushOfflineQueue();
    servidorCon({});
    expect(await flushOfflineQueue()).toEqual({ enviados: 1, pendientes: 0 });
  });
});

describe("flush: rechazo definitivo → queda guardado 'con error'", () => {
  it("con 400 la atención NO se borra, queda marcada y el resto sigue enviándose", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: '{"n":1}', user_id: A });
    await enqueue({ endpoint: "atenciones_kinesiologia", body: '{"n":2}', user_id: A });
    loginComo(A);
    global.fetch = jest.fn(async (url, init) => {
      enviados.push({ url, body: init?.body });
      return init.body === '{"n":1}'
        ? respuesta(400, { code: "23502", message: "null value in column" })
        : respuesta(201);
    });
    const r = await flushOfflineQueue();
    expect(r).toEqual({ enviados: 1, pendientes: 1, conError: 1 });
    const [guardada] = await getAll();
    expect(guardada.endpoint).toBe("atenciones_medicas");
    expect(guardada.body).toBe('{"n":1}');                       // el dato sigue íntegro
    expect(guardada.error).toMatchObject({ status: 400 });
    expect(guardada.error.mensaje).toContain("23502");
  });

  it("un registro con error no se vuelve a enviar solo, y 'Reintentar' lo manda de nuevo", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: '{"n":1}', user_id: A });
    loginComo(A);
    servidorCon({ '{"n":1}': 400 });
    await flushOfflineQueue();
    enviados = [];
    servidorCon({});
    await flushOfflineQueue();
    expect(enviados).toEqual([]);                                  // no reintenta solo
    const r = await reintentarConError();
    expect(r).toEqual({ enviados: 1, pendientes: 0 });
    expect(await count()).toBe(0);
  });

  it("el descuento de stock NO se ejecuta si su atención quedó con error, y se conserva", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: '{"n":1}', user_id: A });
    await enqueue({ endpoint: "rpc/fn_descontar_stock", body: '{"stock":1}', rpc: true, user_id: A });
    await enqueue({ endpoint: "atenciones_medicas", body: '{"n":2}', user_id: A });
    await enqueue({ endpoint: "rpc/fn_descontar_stock", body: '{"stock":2}', rpc: true, user_id: A });
    loginComo(A);
    servidorCon({ '{"n":1}': 422 });
    const r = await flushOfflineQueue();
    expect(enviados.map(e => e.body)).toEqual(['{"n":1}', '{"n":2}', '{"stock":2}']);   // el stock 1 no salió
    expect(r).toEqual({ enviados: 1, pendientes: 2, conError: 2 });
    const guardados = await getAll();
    expect(guardados.map(i => i.body)).toEqual(['{"n":1}', '{"stock":1}']);
    expect(guardados.every(i => i.error)).toBe(true);
  });

  it("el descuento retenido tampoco corre en un envío posterior mientras su atención siga con error", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: '{"n":1}', user_id: A });
    await enqueue({ endpoint: "rpc/fn_descontar_stock", body: '{"stock":1}', rpc: true, user_id: A });
    loginComo(A);
    servidorCon({ '{"n":1}': 400 });
    await flushOfflineQueue();
    enviados = [];
    servidorCon({});
    await flushOfflineQueue();
    expect(enviados).toEqual([]);
  });

  it("el consentimiento de una atención con error igual se envía (es un registro aparte)", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: '{"n":1}', user_id: A });
    await enqueue({ endpoint: "consentimientos", body: '{"c":1}', user_id: A });
    loginComo(A);
    servidorCon({ '{"n":1}': 400 });
    const r = await flushOfflineQueue();
    expect(enviados.map(e => e.body)).toEqual(['{"n":1}', '{"c":1}']);
    expect(r).toEqual({ enviados: 1, pendientes: 1, conError: 1 });
  });

  it("se pueden exportar los registros con error con todos sus datos", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: '{"paciente_nombre":"Paciente Ficticio"}', user_id: A });
    await enqueue({ endpoint: "atenciones_medicas", body: '{"paciente_nombre":"Otro"}', user_id: B });
    loginComo(A);
    servidorCon({ '{"paciente_nombre":"Paciente Ficticio"}': 400 });
    await flushOfflineQueue();
    const copia = JSON.parse(await exportarPendientes());
    expect(copia.registros).toHaveLength(1);                       // solo los del usuario conectado
    expect(copia.registros[0]).toMatchObject({ tabla_o_funcion: "atenciones_medicas", datos: { paciente_nombre: "Paciente Ficticio" } });
    expect(copia.registros[0].error.status).toBe(400);
  });

  it("el contador informa cuántos están con error y la salida de sesión se bloquea", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: '{"n":1}', user_id: A });
    loginComo(A);
    servidorCon({ '{"n":1}': 400 });
    await flushOfflineQueue();
    const visto = [];
    const baja = subscribe((n, e) => visto.push([n, e]));
    await new Promise(r => setTimeout(r, 0));
    baja();
    expect(visto[visto.length - 1]).toEqual([1, 1]);
    expect(await prepararCierreSesion()).toEqual({ pendientes: 1, atenciones: 1, conError: 1 });
    expect(await count()).toBe(1);
  });
});

/* ════════════════════════════════════════════════════════════
   Tiempo máximo en las peticiones
   ════════════════════════════════════════════════════════════ */
/** fetch que nunca responde, pero respeta la señal de aborto (como el real). */
const colgado = () => {
  global.fetch = jest.fn((url, init) => new Promise((_, reject) => {
    init.signal.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })));
  }));
};

/** Jest 27 no trae advanceTimersByTimeAsync: se avanza el reloj y se dejan correr las promesas. */
const soltar = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const avanzar = async (ms) => { await soltar(); jest.advanceTimersByTime(ms); await soltar(); };

describe("sb(): tiempo máximo", () => {
  it("una atención cuya petición se cuelga se encola (no se pierde) con su client_uuid", async () => {
    loginComo(A);
    colgado();
    const res = await sb("atenciones_medicas", { method: "POST", body: JSON.stringify({ paciente_nombre: "Paciente Ficticio" }), _timeoutMs: 20 });
    expect(res[0].__offline).toBe(true);
    const [item] = await getAll();
    expect(JSON.parse(item.body).client_uuid).toMatch(/^[0-9a-f-]{36}$/);
    expect(item.user_id).toBe(A);
  });

  it("al reenviarla usa el mismo client_uuid con ignore-duplicates: si ya había llegado, no se duplica", async () => {
    loginComo(A);
    colgado();
    await sb("atenciones_medicas", { method: "POST", body: JSON.stringify({ a: 1 }), _timeoutMs: 20 });
    const uuid = JSON.parse((await getAll())[0].body).client_uuid;
    servidorCon({});
    await flushOfflineQueue();
    expect(enviados[0].url).toContain("on_conflict=client_uuid");
    expect(JSON.parse(enviados[0].body).client_uuid).toBe(uuid);
    expect(global.fetch.mock.calls[0][1].headers.Prefer).toContain("resolution=ignore-duplicates");
  });

  it("escrituras tienen tope de 10 s y lecturas de 30 s por defecto", async () => {
    loginComo(A);
    jest.useFakeTimers();
    try {
      colgado();
      let resuelto = false;
      const p = sb("atenciones_medicas", { method: "POST", body: "{}" }).then(() => { resuelto = true; });
      await avanzar(9900);
      expect(resuelto).toBe(false);
      await avanzar(200);
      await p;
      expect(resuelto).toBe(true);

      colgado();
      resuelto = false;
      const g = sb("medicamentos?select=id").then(() => { resuelto = true; });
      await avanzar(29000);
      expect(resuelto).toBe(false);
      await avanzar(2000);
      await g;
      expect(resuelto).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  it("el descuento de stock con tiempo agotado NO se encola (podría descontarse dos veces) y avisa", async () => {
    loginComo(A);
    const avisos = [];
    window.__toastError = (m) => avisos.push(m);
    try {
      colgado();
      const res = await sb("rpc/fn_descontar_stock", { method: "POST", body: "{}", _timeoutMs: 20 });
      expect(res).toBeNull();
      expect(await count()).toBe(0);
      expect(avisos.join(" ")).toMatch(/inventario/i);
    } finally {
      delete window.__toastError;
    }
  });

  it("sin red (falla inmediata) el descuento de stock sí se encola detrás de su atención", async () => {
    loginComo(A);
    sinRed();
    await sb("atenciones_medicas", { method: "POST", body: "{}" });
    const res = await sb("rpc/fn_descontar_stock", { method: "POST", body: "{}" });
    expect(res[0].__offline).toBe(true);
    expect((await getAll()).map(i => i.endpoint)).toEqual(["atenciones_medicas", "rpc/fn_descontar_stock"]);
  });

  it("un reenvío que se cuelga no deja la cola bloqueada: vence y se puede volver a intentar", async () => {
    await enqueue({ endpoint: "atenciones_medicas", body: '{"n":1}', user_id: A });
    loginComo(A);
    jest.useFakeTimers();
    try {
      colgado();
      const p = flushOfflineQueue();
      await avanzar(21000);
      expect(await p).toEqual({ enviados: 0, pendientes: 1 });
    } finally {
      jest.useRealTimers();
    }
    servidorCon({});
    expect(await flushOfflineQueue()).toEqual({ enviados: 1, pendientes: 0 });
  });
});

describe("consentimiento sin señal", () => {
  it("se encola detrás de su atención, sin client_uuid (su tabla no lo tiene), y se envía al reconectar", async () => {
    loginComo(A);
    sinRed();
    await sb("atenciones_medicas", { method: "POST", body: JSON.stringify({ paciente_nombre: "Paciente Ficticio" }) });
    const res = await sb("consentimientos", { method: "POST", _sinAviso: true, body: JSON.stringify({ identificacion: "11111111", modalidad: "verbal" }) });
    expect(res[0].__offline).toBe(true);
    const cola = await getAll();
    expect(cola.map(i => i.endpoint)).toEqual(["atenciones_medicas", "consentimientos"]);
    expect(JSON.parse(cola[0].body).client_uuid).toBeTruthy();
    expect(JSON.parse(cola[1].body).client_uuid).toBeUndefined();

    servidorCon({});
    expect(await flushOfflineQueue()).toEqual({ enviados: 2, pendientes: 0 });
    expect(enviados.map(e => e.url.split("/rest/v1/")[1])).toEqual(["atenciones_medicas?on_conflict=client_uuid", "consentimientos"]);
  });
});
