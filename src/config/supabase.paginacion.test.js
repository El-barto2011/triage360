import { sbAll, conOrdenEstable } from "./supabase";

describe("sbAll: lecturas de más de 1.000 filas", () => {
  const filas = (desde, n) => Array.from({ length: n }, (_, i) => ({ id: desde + i }));
  let llamadas;
  beforeEach(() => {
    llamadas = [];
    global.fetch = jest.fn(async (url) => {
      llamadas.push(url);
      const offset = Number(new URL(url).searchParams.get("offset"));
      const total = 2350;
      const n = Math.max(0, Math.min(1000, total - offset));
      return { ok: true, status: 200, text: async () => JSON.stringify(filas(offset, n)) };
    });
  });

  test("junta todas las páginas hasta la incompleta", async () => {
    const r = await sbAll("atenciones_medicas?evento_id=eq.7&deleted_at=is.null");
    expect(r).toHaveLength(2350);
    expect(r[2349].id).toBe(2349);
    expect(llamadas).toHaveLength(3);
    expect(llamadas[0]).toContain("order=id.asc");
    expect(llamadas[2]).toContain("offset=2000");
  });

  test("respeta el orden que ya trae la consulta", () => {
    expect(conOrdenEstable("x?order=created_at.desc")).toBe("x?order=created_at.desc");
    expect(conOrdenEstable("x")).toBe("x?order=id.asc");
  });
});
