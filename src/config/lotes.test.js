import {
  FORM_LOTE_VACIO, validarLote, avisoVencimiento, payloadLote,
  vencimientoMasProximo, insumoPorNombre, filtrarInsumos,
} from "./lotes";

const HOY = new Date("2026-12-22T12:00:00");
const ok = { ...FORM_LOTE_VACIO, contenedorId: "u1", vencimiento: "2027-06-30", cantidad: "10" };

describe("validarLote", () => {
  test("formulario completo no tiene errores", () => expect(validarLote(ok, HOY)).toEqual([]));
  test("pide insumo, vencimiento y cantidad", () => {
    const e = validarLote({ ...FORM_LOTE_VACIO, cantidad: "0" }, HOY);
    expect(e).toEqual(expect.arrayContaining(["Elige el insumo.", "Falta la fecha de vencimiento.", "La cantidad tiene que ser mayor que cero."]));
  });
  test("cantidad absurda", () => expect(validarLote({ ...ok, cantidad: "50000" }, HOY)[0]).toMatch(/alta/));
  test("lote muy largo", () => expect(validarLote({ ...ok, lote: "x".repeat(41) }, HOY)[0]).toMatch(/largo/));
});

describe("avisoVencimiento", () => {
  test("vencido", () => expect(avisoVencimiento("2026-12-01", HOY)).toMatch(/vencido/));
  test("vence pronto", () => expect(avisoVencimiento("2027-01-21", HOY)).toBe("Ojo: este lote vence en 30 días."));
  test("un día", () => expect(avisoVencimiento("2026-12-23", HOY)).toBe("Ojo: este lote vence en 1 día."));
  test("lejano no avisa", () => expect(avisoVencimiento("2028-01-01", HOY)).toBeNull());
  test("sin fecha no avisa", () => expect(avisoVencimiento("", HOY)).toBeNull());
});

describe("payloadLote", () => {
  test("arma el cuerpo de la función de la base", () => {
    const p = payloadLote({ ...ok, gtin: "9506000134352", lote: " A1 ", origen: "escaneo" }, "uuid-1");
    expect(p).toEqual({
      p_contenedor_id: "u1", p_gtin: "09506000134352", p_lote: "A1", p_vencimiento: "2027-06-30",
      p_cantidad: 10, p_sumar_stock: true, p_origen: "escaneo", p_client_uuid: "uuid-1",
    });
  });
  test("sin código ni lote van vacíos y origen manual", () => {
    const p = payloadLote({ ...ok, sumarStock: false, origen: "otra" });
    expect(p).toMatchObject({ p_gtin: null, p_lote: null, p_sumar_stock: false, p_origen: "manual", p_client_uuid: null });
  });
});

describe("ayudas", () => {
  const items = [
    { id: "a", nombre_insumo: "Ondansetrón 4mg", cajon: "Caja 1 · Inyectables" },
    { id: "b", nombre_insumo: "Paracetamol 500mg", cajon: "Caja 2 · Orales" },
  ];
  test("vencimiento más próximo ignora quitados", () => {
    expect(vencimientoMasProximo([
      { fecha_vencimiento: "2027-05-01" },
      { fecha_vencimiento: "2027-01-01", deleted_at: "2026-12-01" },
      { fecha_vencimiento: "2027-03-01" },
    ])).toBe("2027-03-01");
    expect(vencimientoMasProximo([])).toBeNull();
  });
  test("insumo por nombre sin tildes ni mayúsculas", () => {
    expect(insumoPorNombre(items, "ONDANSETRON 4MG")?.id).toBe("a");
    expect(insumoPorNombre(items, "Ketorolaco")).toBeNull();
  });
  test("buscador filtra por nombre o caja", () => {
    expect(filtrarInsumos(items, "orales").map(i => i.id)).toEqual(["b"]);
    expect(filtrarInsumos(items, "").length).toBe(2);
  });
});
