/* guardarConsentimiento: se envía (o se encola sin señal) y, si no queda guardado, avisa. */
import { guardarConsentimiento } from "./CamposAtencion";
import { sb } from "../../config/supabase";

jest.mock("../../config/supabase", () => ({ sb: jest.fn() }));

const form = {
  tipo_identificacion: "rut", paciente_rut: "11.111.111-1", evento_id: 7,
  consentimiento: { modalidad: "verbal", otorgado: true, quien: "paciente" },
};
let avisos;
beforeEach(() => {
  sb.mockReset();
  avisos = [];
  window.__toastError = (m) => avisos.push(m);
});
afterEach(() => { delete window.__toastError; });

describe("guardarConsentimiento", () => {
  it("lo envía a la tabla consentimientos con lo que el profesional marcó", async () => {
    sb.mockResolvedValue([{ id: 1 }]);
    expect(await guardarConsentimiento(form, "tok")).toBe(true);
    const [endpoint, opciones, token] = sb.mock.calls[0];
    expect(endpoint).toBe("consentimientos");
    expect(opciones.method).toBe("POST");
    expect(token).toBe("tok");
    expect(JSON.parse(opciones.body)).toMatchObject({ evento_id: 7, modalidad: "verbal", otorgado: true, quien_firma: "paciente" });
    expect(avisos).toEqual([]);
  });

  it("sin señal, sb() lo deja en la cola offline y no se avisa de ningún error", async () => {
    sb.mockResolvedValue([{ __offline: true }]);
    expect(await guardarConsentimiento(form, "tok")).toBe(true);
    expect(avisos).toEqual([]);
  });

  it("si el servidor lo rechaza (sb devuelve null) avisa con claridad que NO quedó registrado", async () => {
    sb.mockResolvedValue(null);
    expect(await guardarConsentimiento(form, "tok")).toBe(false);
    expect(avisos).toHaveLength(1);
    expect(avisos[0]).toMatch(/CONSENTIMIENTO NO quedó registrado/);
    expect(avisos[0]).toMatch(/atención se guardó/);
  });

  it("si algo lanza una excepción, también avisa en vez de ignorarlo", async () => {
    sb.mockRejectedValue(new Error("boom"));
    expect(await guardarConsentimiento(form, "tok")).toBe(false);
    expect(avisos[0]).toMatch(/CONSENTIMIENTO NO quedó registrado/);
  });

  it("no manda client_uuid: la tabla consentimientos no tiene esa columna", async () => {
    sb.mockResolvedValue([{}]);
    await guardarConsentimiento(form, "tok");
    expect(JSON.parse(sb.mock.calls[0][1].body)).not.toHaveProperty("client_uuid");
  });
});
