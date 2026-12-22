import { enqueue, remove, esEncolable, esRpcEncolable, esAtencion, llevaClientUuid, conClientUuid, endpointIdempotente, pendientesDe, descartarDe, setUsuarioCola, marcarError, conErrorDe, reintentarConErrorDe, exportarPendientesDe } from "./offlineQueue";
import { esCacheable, guardarLectura, leerLectura, limpiarCacheLectura } from "./cacheLectura";

export const SUPABASE_URL = "https://dnlvzwrujosuckdzmffx.supabase.co";
export const SUPABASE_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImRubHZ6d3J1am9zdWNrZHptZmZ4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzQ2NTg0MzAsImV4cCI6MjA5MDIzNDQzMH0.Bhw_ws8XNzWxJXBn1TzLjNppBD9CRWDTuEb_t92G9ZE";

/* ════════════════════════════════════════════════════════════
   GESTIÓN DE SESIÓN
   - Persiste access_token + refresh_token en localStorage
   - Renueva automáticamente 2 min antes del vencimiento
   - Reintenta con refresh ante un 401
   - SIN RED no se cierra la sesión: se conserva y se reintenta al volver
     la conexión (antes, pasar una hora sin señal sacaba al usuario al login)
   ════════════════════════════════════════════════════════════ */

const SESSION_KEY = "triage360_session";
let _session = null;        // { access_token, refresh_token, expires_at (epoch seg) }
let _refreshTimer = null;
let _refreshing = null;     // promesa en curso para evitar refreshes paralelos

const _persist = () => {
  try {
    if (_session) localStorage.setItem(SESSION_KEY, JSON.stringify(_session));
    else localStorage.removeItem(SESSION_KEY);
  } catch (_) {}
};

const _scheduleRefresh = () => {
  if (_refreshTimer) clearTimeout(_refreshTimer);
  if (!_session?.expires_at) return;
  const ms = Math.max((_session.expires_at - 120) * 1000 - Date.now(), 5000);
  _refreshTimer = setTimeout(() => { refreshSession(); }, ms);
};

export const saveSession = (data) => {
  _session = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at || Math.floor(Date.now() / 1000) + (data.expires_in || 3600),
  };
  _persist();
  _scheduleRefresh();
  setUsuarioCola(usuarioActual());
};

export const clearSession = () => {
  _session = null;
  if (_refreshTimer) clearTimeout(_refreshTimer);
  _persist();
  limpiarCacheLectura();   // al salir no quedan copias locales de catálogos ni eventos
  setUsuarioCola(null);
};

const REINTENTO_SIN_RED_MS = 30000;

/* ════════════════════════════════════════════════════════════
   TIEMPO MÁXIMO DE LAS PETICIONES
   Con una rayita de señal, un fetch sin límite queda colgado para siempre: el botón
   Guardar no responde y, si la persona cierra la app, el registro se pierde. Al agotarse
   el tiempo la petición se aborta y se trata como falta de red (las atenciones se encolan).
   ════════════════════════════════════════════════════════════ */
export const TIMEOUT_ESCRITURA_MS = 10000;
export const TIMEOUT_LECTURA_MS = 30000;
export const TIMEOUT_SESION_MS = 15000;

/** Ejecuta fn(signal) y la aborta si pasa `ms`. El error resultante lleva `esTimeout = true`. */
export const conLimite = async (ms, fn) => {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), ms);
  try {
    return await fn(control.signal);
  } catch (e) {
    if (control.signal.aborted) {
      const err = new Error("Tiempo de espera agotado");
      err.esTimeout = true;
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(reloj);
  }
};

export const getToken = () => _session?.access_token || null;

/** id del usuario de la sesión activa (claim `sub` del token), o null. */
export const usuarioActual = () => {
  const t = _session?.access_token;
  if (!t) return null;
  try {
    let p = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    while (p.length % 4) p += "=";
    return JSON.parse(atob(p))?.sub || null;
  } catch (_) {
    return null;
  }
};

export const refreshSession = async () => {
  if (_refreshing) return _refreshing;           // ya hay un refresh en curso
  if (!_session?.refresh_token) return null;
  _refreshing = (async () => {
    let res;
    try {
      res = await conLimite(TIMEOUT_SESION_MS, (signal) => fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
        method: "POST",
        signal,
        headers: { "Content-Type": "application/json", "apikey": SUPABASE_KEY },
        body: JSON.stringify({ refresh_token: _session.refresh_token }),
      }));
    } catch (sinRed) {
      // No hay conexión: la sesión NO se toca. Se reintenta en 30 s y al volver la red.
      if (_refreshTimer) clearTimeout(_refreshTimer);
      _refreshTimer = setTimeout(() => { refreshSession(); }, REINTENTO_SIN_RED_MS);
      _refreshing = null;
      return null;
    }
    try {
      // Error del servidor (5xx): tampoco es un rechazo de la sesión; reintentar más tarde
      if (res.status >= 500) {
        if (_refreshTimer) clearTimeout(_refreshTimer);
        _refreshTimer = setTimeout(() => { refreshSession(); }, REINTENTO_SIN_RED_MS);
        return null;
      }
      if (!res.ok) throw new Error(`refresh ${res.status}`);
      const data = await res.json();
      saveSession(data);
      return _session;
    } catch (e) {
      console.error("No se pudo renovar la sesión:", e);
      clearSession();
      if (typeof window !== "undefined" && window.__onSessionExpired) window.__onSessionExpired();
      return null;
    } finally {
      _refreshing = null;
    }
  })();
  return _refreshing;
};

/** Restaura la sesión guardada al cargar la app. Devuelve la sesión o null. */
export const restoreSession = async () => {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    _session = JSON.parse(raw);
  } catch (_) { return null; }
  if (!_session?.refresh_token) { clearSession(); return null; }
  // Si vence en menos de 5 min (o ya venció), renovar de inmediato
  if (!_session.expires_at || _session.expires_at * 1000 - Date.now() < 5 * 60 * 1000) {
    const renovada = await refreshSession();
    setUsuarioCola(usuarioActual());
    // Sin red la renovación no se pudo intentar: se abre igual con la sesión guardada
    // (las escrituras quedan en la cola offline y la sesión se renueva al reconectar).
    return renovada || _session;
  }
  _scheduleRefresh();
  setUsuarioCola(usuarioActual());
  return _session;
};

/* ════════════════════════════════════════════════════════════
   HELPER REST
   Mantiene la firma sb(endpoint, options, token): el token
   recibido queda como respaldo, pero siempre se prefiere el
   de la sesión activa (que se renueva sola).
   ════════════════════════════════════════════════════════════ */

/* Traduce un error de PostgREST/Postgres a un mensaje claro en español. */
const _verbo = (m) => m === "POST" ? "guardar" : m === "PATCH" || m === "PUT" ? "actualizar" : m === "DELETE" ? "eliminar" : "cargar";
export function mensajeError(status, bodyText, method) {
  let body = {};
  try { body = JSON.parse(bodyText) || {}; } catch (_) {}
  const code = body.code || "";
  const detalle = (body.message || body.details || body.hint || "").trim();

  // Códigos de Postgres (SQLSTATE)
  if (code === "23505") return "Ya existe un registro con ese dato (posible duplicado).";
  if (code === "23503") return "No se puede completar: falta un registro relacionado.";
  if (code === "23502") return "Falta un campo obligatorio.";
  if (code === "23514") return detalle
    ? `Valor fuera de rango: ${detalle}`
    : "Un valor ingresado está fuera del rango permitido.";
  // Reglas propias de TRIAGE360 (ficha de otro profesional, precios): mostrar el texto de la base
  if (code === "42501" && /ficha|precio/i.test(detalle)) return detalle;
  if (code === "42501" || status === 403) return "No tienes permiso para realizar esta acción.";

  // Estados HTTP
  if (status === 401) return "Sesión expirada. Vuelve a iniciar sesión.";
  if (status === 404) return "No se encontró el recurso solicitado.";
  if (status === 409) return "Conflicto: el registro ya existe o fue modificado por otra persona.";
  if (status === 413) return "El contenido es demasiado grande.";
  if (status >= 500) return "Error del servidor. Intenta nuevamente en unos momentos.";
  if (status === 400 && detalle) return detalle.length > 140 ? detalle.slice(0, 140) + "…" : detalle;

  return `No se pudo ${_verbo(method)} la información (error ${status}).`;
}

export const sb = async (endpoint, options = {}, token = null, _retry = true) => {
  // Toda creación de atención viaja con un client_uuid propio: si la respuesta se pierde
  // y la atención se reenvía desde la cola offline, no se duplica.
  if (esEncolable(endpoint, options.method) && llevaClientUuid(endpoint) && options.body) {
    options = { ...options, body: conClientUuid(options.body) };
  }
  const auth = getToken() || token;
  const metodoPeticion = (options.method || "GET").toUpperCase();
  const limiteMs = options._timeoutMs ?? (metodoPeticion === "GET" ? TIMEOUT_LECTURA_MS : TIMEOUT_ESCRITURA_MS);
  const headers = { "Content-Type": "application/json", "apikey": SUPABASE_KEY, "Prefer": "return=representation" };
  if (auth) headers["Authorization"] = `Bearer ${auth}`;
  try {
    const { _timeoutMs, ...opcionesFetch } = options;
    const { res, text } = await conLimite(limiteMs, async (signal) => {
      const r = await fetch(`${SUPABASE_URL}/rest/v1/${endpoint}`, { ...opcionesFetch, signal, headers: { ...headers, ...options.headers } });
      return { res: r, text: await r.text() };
    });
    if (res.status === 401 && _retry && _session?.refresh_token) {
      // Token vencido: renovar y reintentar una vez
      const renewed = await refreshSession();
      if (renewed) return sb(endpoint, options, token, false);
    }
    if (!res.ok) {
      const e = text;
      const metodo = options.method || "GET";
      console.error(`Supabase ${metodo} error ${res.status}:`, e);
      // No molestar con toasts en lecturas de fondo silenciosas (polling/realtime)
      if (!(metodo === "GET" && options._silent) && !options._sinAviso && typeof window !== "undefined" && window.__toastError) {
        window.__toastError(mensajeError(res.status, e, metodo));
      }
      return null;
    }
    const data = text ? JSON.parse(text) : [];
    // Datos de referencia: se guarda la última copia para poder trabajar sin señal
    if (esCacheable(endpoint, options.method)) guardarLectura(endpoint, data);
    return data;
  } catch (networkError) {
    console.error(networkError?.esTimeout ? "Tiempo de espera agotado (Supabase):" : "Error de red Supabase:", networkError);
    // ── Lectura sin red: devolver la última copia de catálogos / eventos ──
    if (esCacheable(endpoint, options.method)) {
      const copia = leerLectura(endpoint);
      if (copia) return copia.data;
    }
    // ── Cola offline: si es una creación de atención, guardar local y reintentar al reconectar ──
    if (esEncolable(endpoint, options.method) && options.body) {
      try {
        await enqueue({ endpoint, body: options.body, user_id: usuarioActual() });
        if (typeof window !== "undefined" && window.__toastOffline) {
          const que = esAtencion(endpoint) ? "atención" : "consentimiento";
          window.__toastOffline(`${networkError?.esTimeout ? "Conexión muy lenta" : "Sin conexión"} — ${que} guardado localmente, se sincronizará al reconectar`);
        }
        // Respuesta optimista: la UI sigue funcionando; id temporal marca el registro offline
        let parsed = {};
        try { parsed = JSON.parse(options.body); } catch (_) {}
        return [{ ...parsed, id: `offline-${Date.now()}`, __offline: true }];
      } catch (e) {
        console.error("No se pudo encolar offline:", e);
      }
    }
    // ── Descuento de stock sin red: se encola detrás de su atención y se aplica al reconectar ──
    // Con un vencimiento de tiempo NO se encola: el servidor pudo haberlo aplicado ya y la
    // función no tiene clave para ignorar un reenvío (se descontaría dos veces). Se avisa.
    if (networkError?.esTimeout && esRpcEncolable(endpoint, options.method)) {
      if (typeof window !== "undefined" && window.__toastError) {
        window.__toastError("La conexión tardó demasiado: no se pudo confirmar el descuento de stock. Revisa el inventario antes de repetirlo.");
      }
      return null;
    }
    if (esRpcEncolable(endpoint, options.method) && options.body) {
      try {
        await enqueue({ endpoint, body: options.body, rpc: true, user_id: usuarioActual() });
        return [{ __offline: true }];
      } catch (e) {
        console.error("No se pudo encolar el descuento de stock:", e);
      }
    }
    // Sin señal las lecturas fallan en cadena: el banner "Sin conexión" ya lo avisa,
    // así que no se muestra un error por cada una. Las escrituras sí avisan.
    const metodo = (options.method || "GET").toUpperCase();
    const sinSenal = typeof navigator !== "undefined" && navigator.onLine === false;
    const silenciar = metodo === "GET" && (sinSenal || options._silent);
    if (!silenciar && typeof window !== "undefined" && window.__toastError) {
      window.__toastError(networkError?.esTimeout
        ? "La conexión tardó demasiado — verifica tu red e intenta nuevamente"
        : "Sin conexión — verifica tu red e intenta nuevamente");
    }
    return null;
  }
};

/* ════════════════════════════════════════════════════════════
   REPLAY DE LA COLA OFFLINE
   Reintenta secuencialmente las escrituras encoladas DEL USUARIO
   CONECTADO (las de otros usuarios del mismo equipo se saltan y se
   conservan).

   NINGÚN registro se borra por un error del servidor:
   - Sin red, tiempo agotado, 401, 403, 408, 425, 429 o 5xx: es transitorio.
     Se detiene el reenvío y todo se conserva para el próximo intento.
   - Cualquier otro 4xx (el servidor rechaza los datos): el registro queda
     guardado "con error" (visible, exportable y reintentable a mano) y el
     reenvío sigue con el resto.
   - El descuento de stock va detrás de su atención: si la atención quedó
     "con error", su descuento se retiene también y NO se ejecuta.
   Devuelve { enviados, pendientes } (+ conError si hay) del usuario conectado.
   ════════════════════════════════════════════════════════════ */
const TIMEOUT_REENVIO_MS = 20000;
/** ¿El estado HTTP es pasajero (conviene reintentar) y no un rechazo definitivo de los datos? */
export const esErrorTransitorio = (status) =>
  status === 401 || status === 403 || status === 408 || status === 425 || status === 429 || status >= 500;

const detalleError = (texto) => {
  try { const b = JSON.parse(texto); return [b.code, b.message || b.details || b.hint].filter(Boolean).join(" · "); }
  catch (_) { return String(texto || "").slice(0, 200); }
};

let _flushing = false;
export const flushOfflineQueue = async () => {
  if (_flushing) return { enviados: 0, pendientes: null };
  _flushing = true;
  let enviados = 0;
  let nuevosConError = 0;
  const uid = usuarioActual();
  try {
    const todos = await pendientesDe(uid);
    // Tras horas sin señal el token está vencido: renovarlo antes de reenviar
    if (todos.length > 0 && _session?.expires_at && _session.expires_at * 1000 - Date.now() < 60 * 1000) {
      await refreshSession();
    }
    // ¿La última atención de la cola quedó con error? Entonces su descuento de stock no corre.
    let atencionConError = false;
    for (const item of todos) {
      const esRpc = !!item.rpc;
      if (!esRpc && esAtencion(item.endpoint)) atencionConError = !!item.error;
      if (item.error) continue;                       // ya rechazado: espera revisión manual
      if (esRpc && atencionConError) {
        await marcarError(item.id, { status: null, mensaje: "Descuento de stock retenido: su atención no se guardó" });
        nuevosConError++;
        continue;
      }
      const auth = getToken();
      // Atenciones: si ya llegó antes (misma client_uuid), la base la ignora y no se duplica.
      const headers = {
        "Content-Type": "application/json", "apikey": SUPABASE_KEY,
        "Prefer": esRpc ? "return=representation" : "return=representation,resolution=ignore-duplicates",
      };
      if (auth) headers["Authorization"] = `Bearer ${auth}`;
      const destino = esRpc ? item.endpoint : endpointIdempotente(item.endpoint, item.body);
      let resp;
      try {
        resp = await conLimite(TIMEOUT_REENVIO_MS, async (signal) => {
          const r = await fetch(`${SUPABASE_URL}/rest/v1/${destino}`, { method: "POST", headers, body: item.body, signal });
          return { ok: r.ok, status: r.status, texto: r.ok ? "" : await r.text() };
        });
      } catch (_) {
        break; // sin conexión o demasiado lento: detener y conservar el resto
      }
      if (resp.ok) {
        await remove(item.id);
        if (!esRpc) enviados++;
      } else if (esErrorTransitorio(resp.status)) {
        break; // reintentar más tarde; no se borra nada
      } else {
        console.error(`Registro offline rechazado (${resp.status}); se conserva con error`);
        await marcarError(item.id, { status: resp.status, mensaje: detalleError(resp.texto) });
        nuevosConError++;
        if (!esRpc && esAtencion(item.endpoint)) atencionConError = true;
      }
    }
    const restantes = await pendientesDe(uid);
    const conError = restantes.filter((i) => i.error).length;
    if (enviados > 0 && typeof window !== "undefined" && window.__toastOffline) {
      window.__toastOffline(`${enviados} registro(s) sincronizado(s)${restantes.length ? `, ${restantes.length} pendiente(s)` : ""}`);
    }
    if (nuevosConError > 0 && typeof window !== "undefined" && window.__toastError) {
      window.__toastError(`${nuevosConError} registro(s) guardado(s) sin conexión no pudieron enviarse. Siguen guardados en este dispositivo "con error": descárgalos desde el aviso inferior y avisa al administrador.`);
    }
    return { enviados, pendientes: restantes.length, ...(conError > 0 ? { conError } : {}) };
  } finally {
    _flushing = false;
  }
};

/** Registros del usuario conectado guardados "con error". */
export const pendientesConError = async () => conErrorDe(usuarioActual());

/** Quita la marca de error y vuelve a intentar el envío (por ejemplo, tras corregir permisos). */
export const reintentarConError = async () => {
  await reintentarConErrorDe(usuarioActual());
  return flushOfflineQueue();
};

/** Copia en texto (JSON) de lo pendiente del usuario conectado, por defecto solo lo "con error". */
export const exportarPendientes = async (opciones = { soloConError: true }) => exportarPendientesDe(usuarioActual(), opciones);

/* ════════════════════════════════════════════════════════════
   CIERRE DE SESIÓN CON PENDIENTES
   Antes de salir se intenta enviar lo pendiente del usuario (con
   tope de tiempo). Devuelve lo que sigue sin enviar para que la UI
   bloquee la salida; descartar solo ocurre si el usuario lo confirma.
   ════════════════════════════════════════════════════════════ */
export const prepararCierreSesion = async (timeoutMs = 10000) => {
  const uid = usuarioActual();
  const resumen = (items) => ({
    pendientes: items.length,
    atenciones: items.filter((i) => !i.rpc && esAtencion(i.endpoint)).length,
    conError: items.filter((i) => i.error).length,
  });
  if ((await pendientesDe(uid)).length === 0) return resumen([]);
  let timer;
  await Promise.race([
    flushOfflineQueue(),
    new Promise((resolve) => { timer = setTimeout(resolve, timeoutMs); }),
  ]);
  clearTimeout(timer);
  return resumen(await pendientesDe(uid));
};

/** Descarta SOLO los pendientes del usuario conectado (requiere confirmación previa en la UI). */
export const descartarPendientesUsuario = async () => descartarDe(usuarioActual());

// Auto-sincronizar al recuperar conexión
if (typeof window !== "undefined") {
  window.addEventListener("online", async () => {
    // Al volver la red: primero renovar la sesión si hace falta, después sincronizar
    if (_session?.refresh_token && (!_session.expires_at || _session.expires_at * 1000 - Date.now() < 5 * 60 * 1000)) {
      await refreshSession();
    }
    flushOfflineQueue();
  });
}

/* ════════════════════════════════════════════════════════════
   LECTURAS GRANDES: paginación
   Supabase corta cada respuesta en 1.000 filas (max_rows) sin avisar.
   sbAll pide de a `pagina` filas hasta que llega una página incompleta,
   así un evento de 3 días con miles de atenciones sale completo en
   reportes, conteos y exportaciones. Siempre fija un orden estable.
   ════════════════════════════════════════════════════════════ */
export const conOrdenEstable = (endpoint) => {
  const [ruta, qs = ""] = endpoint.split("?");
  const params = qs ? qs.split("&") : [];
  if (!params.some(p => p.startsWith("order="))) params.push("order=id.asc");
  return `${ruta}?${params.join("&")}`;
};

export const sbAll = async (endpoint, options = {}, token = null, { pagina = 1000, maximo = 100000 } = {}) => {
  const base = conOrdenEstable(endpoint);
  const filas = [];
  for (let offset = 0; offset < maximo; offset += pagina) {
    const parte = await sb(`${base}&limit=${pagina}&offset=${offset}`, options, token);
    if (!Array.isArray(parte)) return filas.length ? filas : parte;   // error o sin red: lo que haya
    filas.push(...parte);
    if (parte.length < pagina) break;
  }
  return filas;
};
