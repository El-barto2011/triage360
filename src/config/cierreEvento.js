/* ════════════════════════════════════════════════════════════
   Reporte de cierre de evento para la clínica
   Solo cuenta: nunca incluye nombres, RUT ni diagnósticos.
   ════════════════════════════════════════════════════════════ */
export const TIPOS_ROLLO = ["Tape rígido", "Kinesiotape", "Coban", "Venda elástica"];

const dia = (a) => a?.fecha_atencion || (a?.created_at || "").slice(0, 10) || "sin fecha";
const sumar = (obj, k, n = 1) => { obj[k] = (obj[k] || 0) + n; return obj; };
const ordenar = (obj) => Object.entries(obj).sort((a, b) => b[1] - a[1]);

export function resumenCierre({ medicas = [], kine = [], maso = [], masiva = [], consumos = [], rollos = [] } = {}) {
  const porArea = { "Médica y enfermería": medicas.length, "Kinesiología": kine.length, "Masoterapia (fichas)": maso.length };
  const masajesMasivos = masiva.reduce((s, m) => s + (Number(m.masajes_realizados) || 0), 0);
  if (masajesMasivos) porArea["Masoterapia masiva (masajes)"] = masajesMasivos;

  const porDia = {}, porProfesional = {}, porTriaje = {}, vendajes = {};
  let derivados = 0;
  const reg = (lista, area, prof) => lista.forEach(a => {
    sumar(porDia, dia(a));
    const p = String(a[prof] || "Sin registrar").split("@")[0];
    sumar(porProfesional, `${p} (${area})`);
    (Array.isArray(a.vendajes) ? a.vendajes : []).forEach(v => sumar(vendajes, v));
  });
  reg(medicas.map(a => ({ ...a, _p: a.medico_nombre || a.enfermero_nombre })), "Médica", "_p");
  reg(kine, "Kinesiología", "kinesiologo_nombre");
  reg(maso, "Masoterapia", "masoterapeuta_nombre");
  medicas.forEach(a => {
    sumar(porTriaje, a.codigo_triaje || "Sin triaje");
    if (a.estado_atencion === "derivado") derivados++;
  });

  // Insumos unitarios: se excluyen los de rollo (se cuentan aparte, por rollo)
  const esRollo = (n) => TIPOS_ROLLO.some(t => (n || "").toLowerCase().includes(t.toLowerCase().split(" ")[0]));
  const insumos = {};
  consumos.forEach(c => { if (!esRollo(c.item_nombre)) sumar(insumos, c.item_nombre || "Sin nombre", Number(c.cantidad) || 0); });

  const rollosPorTipo = {};
  rollos.forEach(r => {
    const t = rollosPorTipo[r.insumo] || { abiertos: 0, terminados: 0 };
    t.abiertos += Number(r.rollos_abiertos) || 0;
    t.terminados += Number(r.rollos_terminados) || 0;
    rollosPorTipo[r.insumo] = t;
  });

  return {
    total: medicas.length + kine.length + maso.length,
    masajesMasivos,
    derivados,
    // Solo áreas con atenciones: un evento sin masoterapia ("No aplica") no muestra filas en 0
    porArea: Object.entries(porArea).filter(([, n]) => n > 0),
    porDia: Object.entries(porDia).sort((a, b) => a[0].localeCompare(b[0])),
    porProfesional: ordenar(porProfesional),
    porTriaje: ordenar(porTriaje),
    vendajes: ordenar(vendajes),
    insumos: ordenar(insumos),
    rollos: Object.entries(rollosPorTipo),
  };
}
