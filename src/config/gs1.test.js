import { leerCodigo, fechaGs1, gtinValido, normalizarGtin, digitoVerificador } from "./gs1";

const GS = String.fromCharCode(29);
const HOY = new Date("2026-12-22T12:00:00");
// GTIN de ejemplo de la documentación GS1 (dígito verificador correcto)
const GTIN = "09506000134352";

describe("GTIN", () => {
  test("dígito verificador", () => {
    expect(digitoVerificador("0950600013435")).toBe(2);
    expect(gtinValido(GTIN)).toBe(true);
    expect(gtinValido("09506000134353")).toBe(false);
    expect(gtinValido("7801234")).toBe(false);
  });
  test("normaliza a 14 dígitos", () => {
    expect(normalizarGtin("9506000134352")).toBe(GTIN);
  });
});

describe("fechas GS1", () => {
  test("AAMMDD normal", () => expect(fechaGs1("271231", HOY)).toBe("2027-12-31"));
  test("día 00 = último día del mes", () => {
    expect(fechaGs1("270200", HOY)).toBe("2027-02-28");
    expect(fechaGs1("280200", HOY)).toBe("2028-02-29");
  });
  test("mes o día inválido", () => {
    expect(fechaGs1("271331", HOY)).toBeNull();
    expect(fechaGs1("270231", HOY)).toBeNull();
    expect(fechaGs1("abc", HOY)).toBeNull();
  });
  test("ventana de siglo", () => expect(fechaGs1("990101", HOY)).toBe("1999-01-01"));
});

describe("leerCodigo", () => {
  test("DataMatrix crudo con separador GS y lote en medio", () => {
    const r = leerCodigo(`${GS}01${GTIN}10AB12C${GS}17280630`, HOY);
    expect(r).toMatchObject({ tipo: "gs1", gtin: GTIN, lote: "AB12C", vencimiento: "2028-06-30", error: null });
  });
  test("orden típico de farmacia: GTIN, vence, lote, serie", () => {
    const r = leerCodigo(`01${GTIN}17271100` + `10L-778${GS}21XYZ0001`, HOY);
    expect(r).toMatchObject({ gtin: GTIN, vencimiento: "2027-11-30", lote: "L-778", serie: "XYZ0001" });
  });
  test("con prefijo de simbología ]d2", () => {
    const r = leerCodigo(`]d201${GTIN}1727083110LOTE9`, HOY);
    expect(r).toMatchObject({ gtin: GTIN, vencimiento: "2027-08-31", lote: "LOTE9" });
  });
  test("formato impreso con paréntesis", () => {
    const r = leerCodigo(`(01)${GTIN}(17)270915(10)A1B2(30)20`, HOY);
    expect(r).toMatchObject({ gtin: GTIN, vencimiento: "2027-09-15", lote: "A1B2", cantidad: 20 });
  });
  test("GS1 Digital Link (QR con URL)", () => {
    const r = leerCodigo(`https://id.gs1.org/01/${GTIN}/10/ABC%2F1?17=290101`, HOY);
    expect(r).toMatchObject({ gtin: GTIN, lote: "ABC/1", vencimiento: "2029-01-01" });
  });
  test("separador escrito como texto <GS>", () => {
    const r = leerCodigo(`01${GTIN}10XY<GS>17270101`, HOY);
    expect(r).toMatchObject({ lote: "XY", vencimiento: "2027-01-01" });
  });
  test("código de barras EAN-13: solo GTIN, sin lote ni vencimiento", () => {
    const r = leerCodigo("9506000134352", HOY);
    expect(r).toMatchObject({ tipo: "gtin", gtin: GTIN, lote: "", vencimiento: null, error: null });
  });
  test("EAN-13 con dígito malo avisa", () => {
    expect(leerCodigo("9506000134353", HOY).error).toMatch(/verificación/);
  });
  test("fecha inválida deja aviso pero conserva lote y GTIN", () => {
    const r = leerCodigo(`01${GTIN}1727133110L1`, HOY);
    expect(r.vencimiento).toBeNull();
    expect(r.lote).toBe("L1");
    expect(r.error).toMatch(/fecha/);
  });
  test("texto que no es GS1", () => {
    const r = leerCodigo("hola mundo", HOY);
    expect(r.tipo).toBe("desconocido");
    expect(r.error).toBeTruthy();
  });
  test("vacío", () => expect(leerCodigo("   ").error).toMatch(/vacío/));
  test("QR con URL que no es GS1", () => {
    expect(leerCodigo("https://ejemplo.cl/promo", HOY).tipo).toBe("desconocido");
  });
});
