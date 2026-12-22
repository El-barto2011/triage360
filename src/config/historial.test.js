import { unificarHistorial } from "./pacientes";
import { faltaConsentimiento, CONSENTIMIENTO_INICIAL } from "../components/common/CamposAtencion";

describe("historial unificado del paciente", () => {
  test("junta las tres áreas, ordena de la más nueva a la más antigua y adjunta medicamentos", () => {
    const res = {
      medicas: [{ id: 1, fecha_atencion: "2026-05-03", hora_atencion: "10:00", motivo_consulta: "Deshidratación", diagnostico: "Leve", evento: "A" }],
      kine: [{ id: 9, fecha_atencion: "2026-09-14", hora_atencion: "09:00", motivo_consulta: "Isquiotibiales", tratamiento_realizado: "Masaje", evento: "B" }],
      maso: [{ id: 4, fecha_atencion: "2026-12-20", hora_inicio: "18:00", motivo_atencion: "Lumbar", evento: "C" }],
      administracion: [{ atencion_id: 1, medicamentos_administrados: [{ nombre: "Paracetamol" }] }],
    };
    const h = unificarHistorial(res);
    expect(h.map(a => a.area)).toEqual(["Masoterapia", "Kinesiología", "Médica"]);
    expect(h[2].medicamentos).toHaveLength(1);
    expect(h[1].detalle).toBe("Masaje");
  });
  test("respuesta vacía o con error no rompe la ficha", () => {
    expect(unificarHistorial(null)).toEqual([]);
    expect(unificarHistorial({})).toEqual([]);
  });
});

describe("consentimiento", () => {
  test("queda listo con casilla verbal, con firma en procedimientos o marcando urgencia", () => {
    expect(faltaConsentimiento({ consentimiento: CONSENTIMIENTO_INICIAL })).toBe(true);
    expect(faltaConsentimiento({})).toBe(true);
    expect(faltaConsentimiento({ consentimiento: { ...CONSENTIMIENTO_INICIAL, otorgado: true } })).toBe(false);
    expect(faltaConsentimiento({ consentimiento: { ...CONSENTIMIENTO_INICIAL, modalidad: "escrito", procedimiento: "Sutura" } })).toBe(true);
    expect(faltaConsentimiento({ consentimiento: { ...CONSENTIMIENTO_INICIAL, modalidad: "escrito", procedimiento: "Sutura", firma_png: "data:image/png;base64,AA" } })).toBe(false);
    expect(faltaConsentimiento({ consentimiento: { ...CONSENTIMIENTO_INICIAL, modalidad: "urgencia" } })).toBe(false);
  });
});
