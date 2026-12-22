import { resumenCierre } from "./cierreEvento";

test("el cierre cuenta atenciones, vendajes, insumos y rollos sin datos de pacientes", () => {
  const r = resumenCierre({
    medicas: [
      { fecha_atencion: "2027-01-23", medico_nombre: "J. Carvajal", codigo_triaje: "ROJO", estado_atencion: "derivado", paciente_nombre: "No debe salir", vendajes: [] },
      { fecha_atencion: "2027-01-24", enfermero_nombre: "P. Cornejo", codigo_triaje: "VERDE", vendajes: ["Coban"] },
    ],
    kine: [
      { fecha_atencion: "2027-01-23", kinesiologo_nombre: "E. Villegas", vendajes: ["Tape rígido", "Coban"] },
      { fecha_atencion: "2027-01-24", kinesiologo_nombre: "E. Villegas", vendajes: ["Tape rígido"] },
    ],
    maso: [{ fecha_atencion: "2027-01-25", masoterapeuta_nombre: "R. Yáñez" }],
    masiva: [{ masajes_realizados: 40 }],
    consumos: [{ item_nombre: "Gasa estéril", cantidad: 6 }, { item_nombre: "Gasa estéril", cantidad: 2 }, { item_nombre: "Tape rígido 3,8 cm", cantidad: 1 }],
    rollos: [{ insumo: "Tape rígido", rollos_abiertos: 5, rollos_terminados: 3 }, { insumo: "Tape rígido", contenedor: "Bolso 2", rollos_abiertos: 2, rollos_terminados: 1 }],
  });
  expect(r.total).toBe(5);
  expect(r.masajesMasivos).toBe(40);
  expect(r.derivados).toBe(1);
  expect(r.porDia).toEqual([["2027-01-23", 2], ["2027-01-24", 2], ["2027-01-25", 1]]);
  expect(Object.fromEntries(r.vendajes)).toEqual({ "Tape rígido": 2, Coban: 2 });
  expect(r.insumos).toEqual([["Gasa estéril", 8]]);               // el tape no se cuenta por unidad
  expect(r.rollos).toEqual([["Tape rígido", { abiertos: 7, terminados: 4 }]]);
  expect(JSON.stringify(r)).not.toContain("No debe salir");
});

test("evento sin masoterapia: el reporte no muestra áreas en cero", () => {
  const { resumenCierre } = require("./cierreEvento");
  const r = resumenCierre({ medicas: [{ id: 1, fecha_atencion: "2026-12-22", medico_nombre: "Dra. X", codigo_triaje: "VERDE" }] });
  expect(r.porArea).toEqual([["Médica y enfermería", 1]]);
});
