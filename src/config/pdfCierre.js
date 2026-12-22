/* PDF del reporte de cierre para la clínica (sin nombres de pacientes,
   RUT ni diagnósticos). Se usa en la pantalla "Cierre de evento" y en el
   correo automático (api/_lib/reportesCierre.js). jsPDF y autoTable se
   reciben como parámetros para que sirva en el navegador y en el servidor. */
export const tablasCierre = (r) => [
  ["Atenciones por área", ["Área", "Cantidad"], r.porArea],
  ["Atenciones por día", ["Día", "Atenciones"], r.porDia],
  ["Atenciones por profesional", ["Profesional", "Atenciones"], r.porProfesional],
  ["Triaje (médica y enfermería)", ["Color", "Atenciones"], r.porTriaje],
  ["Vendajes por tipo", ["Tipo", "Atenciones con ese vendaje"], r.vendajes],
  ["Rollos usados", ["Insumo", "Abiertos", "Terminados"], r.rollos.map(([k, v]) => [k, v.abiertos, v.terminados])],
  ["Insumos por unidad", ["Insumo", "Cantidad"], r.insumos],
];

export function construirPdfCierre(JsPDF, autoTable, evento, resumen, { subtitulo = "" } = {}) {
  const doc = new JsPDF();
  doc.setFontSize(16); doc.text(`Cierre de evento: ${evento?.nombre_evento || ""}`, 14, 18);
  doc.setFontSize(10);
  doc.text(`Total de atenciones: ${resumen.total} · Derivaciones: ${resumen.derivados} · Masajes masivos: ${resumen.masajesMasivos}`, 14, 26);
  let y = 32;
  if (subtitulo) { doc.text(subtitulo, 14, 32); y = 38; }
  tablasCierre(resumen).forEach(([titulo, head, rows]) => {
    if (!rows.length) return;
    doc.setFontSize(12); doc.text(titulo, 14, y + 6);
    autoTable(doc, { startY: y + 9, head: [head], body: rows, styles: { fontSize: 9 }, headStyles: { fillColor: [0, 121, 107] } });
    y = doc.lastAutoTable.finalY + 4;
  });
  return doc;
}
