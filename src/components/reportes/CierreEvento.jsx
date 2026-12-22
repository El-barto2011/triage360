import { useState, useEffect, useCallback } from "react";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { C } from "../../config/theme";
import { sb, sbAll } from "../../config/supabase";
import { resumenCierre, TIPOS_ROLLO } from "../../config/cierreEvento";
import { hoyLocal } from "../../config/fechas";
import { toast } from "../ui/use-toast";

/* Cierre de evento: registro de rollos (tape, coban…) y reporte para la
   clínica con atenciones e insumos. Sin nombres, RUT ni diagnósticos. */
const CAMPOS_MED = "id,fecha_atencion,created_at,codigo_triaje,estado_atencion,medico_nombre,enfermero_nombre";

async function leerConVendajes(tabla, base, filtro, token) {
  const conV = await sbAll(`${tabla}?select=${base},vendajes&${filtro}`, { _silent: true, _sinAviso: true }, token);
  if (Array.isArray(conV)) return conV;
  // La columna vendajes aún no existe (migración sin aplicar): leer sin ella
  return (await sbAll(`${tabla}?select=${base}&${filtro}`, {}, token)) || [];
}

export function CierreEvento({ usuario }) {
  const [eventos, setEventos] = useState([]);
  const [eventoId, setEventoId] = useState("");
  const [rollos, setRollos] = useState({});
  const [resumen, setResumen] = useState(null);
  const [cargando, setCargando] = useState(false);
  const [guardando, setGuardando] = useState(false);
  const token = usuario?.token;
  const evento = eventos.find(e => String(e.id) === String(eventoId));

  useEffect(() => {
    sb("equipos_evento?deleted_at=is.null&select=id,nombre_evento,fecha_evento,fecha_fin&order=fecha_evento.desc", {}, token)
      .then(d => { if (Array.isArray(d)) { setEventos(d); if (d[0]) setEventoId(String(d[0].id)); } });
  }, [token]);

  const cargar = useCallback(async () => {
    if (!eventoId) return;
    setCargando(true);
    const f = `evento_id=eq.${eventoId}&deleted_at=is.null`;
    const [medicas, kine, maso, masiva, consumos, rol] = await Promise.all([
      leerConVendajes("atenciones_medicas", CAMPOS_MED, f, token),
      leerConVendajes("atenciones_kinesiologia", "id,fecha_atencion,created_at,kinesiologo_nombre", f, token),
      sbAll(`fichas_masoterapia?select=id,fecha_atencion,created_at,masoterapeuta_nombre&${f}`, {}, token),
      sbAll(`atenciones_masoterapia_masiva?select=id,masajes_realizados&evento_id=eq.${eventoId}`, {}, token),
      sbAll(`consumos_evento?select=id,item_nombre,cantidad&evento_id=eq.${eventoId}&origen=neq.prescripcion`, {}, token),
      sb(`rollos_evento?evento_id=eq.${eventoId}&select=insumo,contenedor,rollos_abiertos,rollos_terminados`, { _silent: true }, token),
    ]);
    const lista = Array.isArray(rol) ? rol : [];
    const mapa = {};
    TIPOS_ROLLO.forEach(t => { const r = lista.find(x => x.insumo === t && !x.contenedor); mapa[t] = { abiertos: r?.rollos_abiertos ?? "", terminados: r?.rollos_terminados ?? "" }; });
    setRollos(mapa);
    setResumen(resumenCierre({ medicas: medicas || [], kine: kine || [], maso: maso || [], masiva: masiva || [], consumos: consumos || [], rollos: lista }));
    setCargando(false);
  }, [eventoId, token]);

  useEffect(() => { cargar(); }, [cargar]);

  const guardarRollos = async () => {
    setGuardando(true);
    const filas = TIPOS_ROLLO.map(t => ({
      evento_id: Number(eventoId), insumo: t, contenedor: "",
      rollos_abiertos: Math.max(0, parseInt(rollos[t]?.abiertos, 10) || 0),
      rollos_terminados: Math.max(0, parseInt(rollos[t]?.terminados, 10) || 0),
      updated_at: new Date().toISOString(),
    }));
    const res = await sb("rollos_evento?on_conflict=evento_id,insumo,contenedor", {
      method: "POST", body: JSON.stringify(filas),
      headers: { Prefer: "resolution=merge-duplicates,return=representation" },
    }, token);
    setGuardando(false);
    if (res) { toast({ title: "Rollos guardados", variant: "success" }); cargar(); }
  };

  const nombreArchivo = () => `cierre_${(evento?.nombre_evento || "evento").replace(/[^\w]+/g, "_")}_${hoyLocal()}`;
  const tablas = (r) => [
    ["Atenciones por área", ["Área", "Cantidad"], r.porArea],
    ["Atenciones por día", ["Día", "Atenciones"], r.porDia],
    ["Atenciones por profesional", ["Profesional", "Atenciones"], r.porProfesional],
    ["Triaje (médica y enfermería)", ["Color", "Atenciones"], r.porTriaje],
    ["Vendajes por tipo", ["Tipo", "Atenciones con ese vendaje"], r.vendajes],
    ["Rollos usados", ["Insumo", "Abiertos", "Terminados"], r.rollos.map(([k, v]) => [k, v.abiertos, v.terminados])],
    ["Insumos por unidad", ["Insumo", "Cantidad"], r.insumos],
  ];

  const exportarExcel = () => {
    const wb = XLSX.utils.book_new();
    const cab = [["Evento", evento?.nombre_evento || ""], ["Total de atenciones", resumen.total], ["Derivaciones", resumen.derivados], ["Masajes en masoterapia masiva", resumen.masajesMasivos]];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(cab), "Resumen");
    tablas(resumen).forEach(([titulo, head, rows]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([head, ...rows]), titulo.slice(0, 31)));
    XLSX.writeFile(wb, `${nombreArchivo()}.xlsx`);
    sb("rpc/fn_registrar_descarga", { method: "POST", _sinAviso: true, body: JSON.stringify({ p_evento: evento?.nombre_evento || "", p_tipo: "cierre_excel", p_detalle: { evento_id: Number(eventoId) } }) }, token);
  };

  const exportarPDF = () => {
    const doc = new jsPDF();
    doc.setFontSize(16); doc.text(`Cierre de evento: ${evento?.nombre_evento || ""}`, 14, 18);
    doc.setFontSize(10); doc.text(`Total de atenciones: ${resumen.total} · Derivaciones: ${resumen.derivados} · Masajes masivos: ${resumen.masajesMasivos}`, 14, 26);
    let y = 32;
    tablas(resumen).forEach(([titulo, head, rows]) => {
      if (!rows.length) return;
      doc.setFontSize(12); doc.text(titulo, 14, y + 6);
      autoTable(doc, { startY: y + 9, head: [head], body: rows, styles: { fontSize: 9 }, headStyles: { fillColor: [0, 121, 107] } });
      y = doc.lastAutoTable.finalY + 4;
    });
    doc.save(`${nombreArchivo()}.pdf`);
    sb("rpc/fn_registrar_descarga", { method: "POST", _sinAviso: true, body: JSON.stringify({ p_evento: evento?.nombre_evento || "", p_tipo: "cierre_pdf", p_detalle: { evento_id: Number(eventoId) } }) }, token);
  };

  const input = { height: 40, width: 80, padding: "0 8px", border: `1px solid ${C.border}`, borderRadius: 4, background: C.surface, color: C.text, fontSize: 15 };
  const th = { textAlign: "left", fontSize: 12, color: C.textMuted, textTransform: "uppercase", padding: "8px 10px", borderBottom: `1px solid ${C.border}` };
  const td = { padding: "8px 10px", borderBottom: `1px solid ${C.border}`, fontSize: 14 };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: C.textMuted, maxWidth: 420 }}>
        Evento
        <select value={eventoId} onChange={e => setEventoId(e.target.value)} style={{ height: 42, padding: "0 10px", border: `1px solid ${C.border}`, borderRadius: 4, background: C.surface, color: C.text, fontSize: 15 }}>
          {eventos.map(e => <option key={e.id} value={e.id}>{e.nombre_evento} · {e.fecha_evento}</option>)}
        </select>
      </label>

      <section style={{ border: `1px solid ${C.border}`, borderRadius: 4, background: C.surface }}>
        <h2 style={{ margin: 0, padding: "12px 14px", fontSize: 16, borderBottom: `1px solid ${C.border}` }}>Rollos usados en el evento</h2>
        <p style={{ margin: 0, padding: "8px 14px", fontSize: 13, color: C.textMuted }}>Tape, coban y vendas se cuentan por rollo al cierre, no por paciente.</p>
        <table style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead><tr><th style={th}>Insumo</th><th style={th}>Abiertos</th><th style={th}>Terminados</th></tr></thead>
          <tbody>
            {TIPOS_ROLLO.map(t => (
              <tr key={t}>
                <td style={td}>{t}</td>
                {["abiertos", "terminados"].map(k => (
                  <td key={k} style={td}>
                    <input aria-label={`${t}: rollos ${k}`} inputMode="numeric" value={rollos[t]?.[k] ?? ""} onChange={e => setRollos(r => ({ ...r, [t]: { ...r[t], [k]: e.target.value.replace(/[^0-9]/g, "") } }))} style={input} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div style={{ padding: 12 }}>
          <button type="button" onClick={guardarRollos} disabled={guardando || !eventoId} style={{ minHeight: 44, padding: "0 18px", border: "none", borderRadius: 4, background: C.accent, color: "#fff", fontWeight: 600, fontSize: 15 }}>
            {guardando ? "Guardando…" : "Guardar rollos"}
          </button>
        </div>
      </section>

      {cargando && <p style={{ color: C.textMuted }}>Cargando atenciones del evento…</p>}
      {resumen && !cargando && (
        <section style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <p style={{ margin: 0, fontSize: 15 }}>{resumen.total} atenciones · {resumen.derivados} derivaciones{resumen.masajesMasivos ? ` · ${resumen.masajesMasivos} masajes masivos` : ""}</p>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" onClick={exportarExcel} style={{ minHeight: 44, padding: "0 16px", borderRadius: 4, border: `1px solid ${C.border}`, background: C.surface, color: C.text }}>Descargar Excel</button>
              <button type="button" onClick={exportarPDF} style={{ minHeight: 44, padding: "0 16px", borderRadius: 4, border: `1px solid ${C.border}`, background: C.surface, color: C.text }}>Descargar PDF</button>
            </div>
          </div>
          {tablas(resumen).map(([titulo, head, rows]) => rows.length > 0 && (
            <div key={titulo} style={{ border: `1px solid ${C.border}`, borderRadius: 4, background: C.surface, overflowX: "auto" }}>
              <h3 style={{ margin: 0, padding: "10px 12px", fontSize: 14, borderBottom: `1px solid ${C.border}` }}>{titulo}</h3>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr>{head.map(h => <th key={h} style={th}>{h}</th>)}</tr></thead>
                <tbody>{rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} style={td}>{c}</td>)}</tr>)}</tbody>
              </table>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
