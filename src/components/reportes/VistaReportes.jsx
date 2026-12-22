import { useState, useEffect, useMemo } from "react";
import { toast } from "../ui/use-toast";
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { C } from "../../config/theme";
import { sb, sbAll, getToken } from "../../config/supabase";
import {
  useReactTable, getCoreRowModel, getSortedRowModel,
  getFilteredRowModel, getPaginationRowModel, flexRender,
} from "@tanstack/react-table";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Badge } from "../ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import { Separator } from "../ui/separator";
import { cn } from "../../lib/utils";
import { confirmDialog } from "../ui/confirm";
import { selectCls } from "../common/FormControls";
import { hoyLocal, momentoAtencion, horaDeAtencion, fechaCortaAtencion } from "../../config/fechas";
import {
  BarChart2, Download, Lock, Search, ArrowUpDown,
  Pill, Package, Stethoscope, Activity, Waves,
  FileSpreadsheet, FileText,
} from "lucide-react";

/* ── Reusable sortable TanStack table ─────────────────── */
function DataTable({ data, columns, searchPlaceholder = "Buscar...", pageSize = 10 }) {
  const [sorting,      setSorting]      = useState([]);
  const [globalFilter, setGlobalFilter] = useState("");

  const table = useReactTable({
    data,
    columns,
    state:  { sorting, globalFilter },
    onSortingChange:      setSorting,
    onGlobalFilterChange: setGlobalFilter,
    getCoreRowModel:       getCoreRowModel(),
    getSortedRowModel:     getSortedRowModel(),
    getFilteredRowModel:   getFilteredRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
  });

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 max-w-xs">
        <Search size={14} className="text-muted-foreground shrink-0" />
        <Input
          placeholder={searchPlaceholder}
          value={globalFilter}
          onChange={e => setGlobalFilter(e.target.value)}
          className="h-8 text-sm"
        />
        <span className="text-xs text-muted-foreground shrink-0 whitespace-nowrap">
          {table.getFilteredRowModel().rows.length} resultado{table.getFilteredRowModel().rows.length !== 1 ? "s" : ""}
        </span>
      </div>

      <div className="rounded-md border" style={{ borderColor: C.border }}>
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map(hg => (
              <TableRow key={hg.id}>
                {hg.headers.map(h => (
                  <TableHead key={h.id}>
                    {flexRender(h.column.columnDef.header, h.getContext())}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map(row => (
                <TableRow key={row.id}>
                  {row.getVisibleCells().map(cell => (
                    <TableCell key={cell.id}>
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </TableCell>
                  ))}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-20 text-center text-sm text-muted-foreground">
                  {globalFilter ? "Sin resultados para esa búsqueda." : "Sin datos disponibles."}
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>

      {table.getPageCount() > 1 && (
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground">
            Página {table.getState().pagination.pageIndex + 1} de {table.getPageCount()} · {data.length} total
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>← Anterior</Button>
            <Button variant="outline" size="sm" className="h-7 text-xs" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>Siguiente →</Button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ── Sortable header helper ───────────────────────────── */
const SortHeader = ({ column, label }) => (
  <button
    className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider hover:text-foreground transition-colors"
    onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
  >
    {label} <ArrowUpDown size={11} />
  </button>
);

export function VistaReportes({ usuario, esAdmin }) {
  const [eventos,           setEventos]           = useState([]);
  const [eventoSeleccionado,setEventoSeleccionado] = useState("todos");
  const [loading,           setLoading]           = useState(true);
  const [datosReporte,      setDatosReporte]      = useState(null);

  useEffect(() => { cargarDatos(); }, [usuario]);

  useEffect(() => {
    if (eventoSeleccionado) generarReporte();
  }, [eventoSeleccionado]);

  /* ── Data loading (unchanged) ───────────────────────── */
  const cargarDatos = async () => {
    setLoading(true);
    const evs = await sb("equipos_evento?order=created_at.desc", {}, usuario?.token);
    if (evs) {
      setEventos(evs);
      if (evs.length > 0 && eventoSeleccionado === "todos") setEventoSeleccionado(evs[0].nombre_evento);
    }
    setLoading(false);
  };

  const generarReporte = async () => {
    if (!eventoSeleccionado || eventoSeleccionado === "todos") return;
    setLoading(true);
    // Se filtra por evento_id (no por nombre): el nombre en texto puede quedar desfasado si el
    // evento se renombra y dejaba atenciones fuera del reporte. Se excluyen las eliminadas.
    const eventoObj = eventos.find(e => e.nombre_evento === eventoSeleccionado);
    const porEvento = eventoObj
      ? `evento_id=eq.${eventoObj.id}`
      : `evento=eq.${encodeURIComponent(eventoSeleccionado)}`;
    const [atencionesKine, atencionesMed, masoterapiaMasiva, fichasMasoterapia] = await Promise.all([
      sbAll(`atenciones_kinesiologia?${porEvento}&deleted_at=is.null`, {}, usuario?.token),
      sbAll(`atenciones_medicas?${porEvento}&deleted_at=is.null`,      {}, usuario?.token),
      sbAll(`atenciones_masoterapia_masiva?${porEvento}`,              {}, usuario?.token),
      sbAll(`fichas_masoterapia?${porEvento}&deleted_at=is.null`,      {}, usuario?.token),
    ]);
    // administracion_medicamentos no tiene columna de evento: se obtiene por las atenciones del evento
    // (antes se consultaba ?evento=eq… y la consulta fallaba en cada reporte).
    const idsAtenciones = (atencionesMed || []).map(a => a.id);
    // En tandas de 200 ids: con miles de atenciones la URL sería demasiado larga
    const adminMed = [];
    for (let i = 0; i < idsAtenciones.length; i += 200) {
      const tanda = idsAtenciones.slice(i, i + 200);
      const parte = await sbAll(`administracion_medicamentos?atencion_id=in.(${tanda.join(",")})&order=created_at.desc`, {}, usuario?.token);
      if (Array.isArray(parte)) adminMed.push(...parte);
    }

    let costos = [];
    if (esAdmin) costos = await sb("costos_insumos", {}, usuario?.token) || [];

    const totalKine              = atencionesKine?.length  || 0;
    const totalMedicas           = atencionesMed?.length   || 0;
    const totalMasajes           = masoterapiaMasiva?.reduce((s, m) => s + (m.masajes_realizados || 0), 0) || 0;
    const totalFichasMasoterapia = fichasMasoterapia?.length || 0;

    const medicamentosMap = {};
    atencionesMed?.forEach(a => {
      a.medicamentos_prescritos?.forEach(m => {
        if (!medicamentosMap[m.nombre]) medicamentosMap[m.nombre] = { nombre: m.nombre, cantidad: 0, via: m.via };
        medicamentosMap[m.nombre].cantidad += m.cantidad || 1;
      });
    });

    const insumosMap = {};
    const agregarInsumo = (ins) => {
      if (!insumosMap[ins.nombre]) insumosMap[ins.nombre] = { nombre: ins.nombre, cantidad: 0, unidad: ins.unidad || "unid." };
      insumosMap[ins.nombre].cantidad += parseFloat(ins.cantidad) || 0;
    };
    atencionesMed?.forEach(a => a.insumos_medico?.forEach(agregarInsumo));
    adminMed?.forEach(a => a.insumos_administracion?.forEach(agregarInsumo));
    atencionesKine?.forEach(a => a.insumos_usados?.forEach(agregarInsumo));

    let costoTotal = 0;
    if (esAdmin && costos.length > 0) {
      [...Object.values(insumosMap), ...Object.values(medicamentosMap)].forEach(item => {
        const costo = costos.find(c => c.nombre_insumo === item.nombre);
        if (costo) costoTotal += (costo.costo_unitario || 0) * item.cantidad;
      });
    }

    setDatosReporte({
      evento: eventoSeleccionado, totalKine, totalMedicas, totalMasajes, totalFichasMasoterapia,
      medicamentosUsados: Object.values(medicamentosMap),
      insumosUsados:      Object.values(insumosMap),
      costoTotal:         esAdmin ? costoTotal : null,
      atencionesKine, atencionesMed, masoterapiaMasiva, fichasMasoterapia,
    });
    setLoading(false);
  };

  /* ── Export CSV ─────────────────────────────────────── */
  const exportarCSV = () => {
    if (!datosReporte) return;
    let csv = "REPORTE DE EVENTO - " + datosReporte.evento + "\n\n";
    csv += "RESUMEN GENERAL\n";
    csv += "Atenciones Kinesiología," + datosReporte.totalKine + "\n";
    csv += "Atenciones Médicas,"      + datosReporte.totalMedicas + "\n";
    csv += "Masajes (Masivos),"       + datosReporte.totalMasajes + "\n";
    csv += "Fichas Masoterapia,"      + datosReporte.totalFichasMasoterapia + "\n\n";
    csv += "MEDICAMENTOS PRESCRITOS\nNombre,Cantidad,Vía\n";
    datosReporte.medicamentosUsados.forEach(m => { csv += `${m.nombre},${m.cantidad},${m.via}\n`; });
    csv += "\nINSUMOS UTILIZADOS\nNombre,Cantidad,Unidad\n";
    datosReporte.insumosUsados.forEach(i => { csv += `${i.nombre},${i.cantidad},${i.unidad}\n`; });
    if (esAdmin && datosReporte.costoTotal !== null) csv += "\nCOSTO TOTAL,$" + datosReporte.costoTotal.toLocaleString("es-CL") + "\n";
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const link = document.createElement("a");
    link.setAttribute("href", URL.createObjectURL(blob));
    link.setAttribute("download", `reporte_${datosReporte.evento.replace(/\s/g, "_")}_${hoyLocal()}.csv`);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  /* ── Detalle clínico por paciente (solo admin) ───────────
     Antes viajaba como CSV adjunto en el correo de cierre. Ahora se genera aquí,
     en el navegador, con la sesión del admin (las reglas de la base deciden qué ve). */
  const exportarDetalleClinico = async () => {
    if (!esAdmin) return;
    const eventoObj = eventos.find(e => e.nombre_evento === eventoSeleccionado);
    if (!eventoObj) return;
    const id = Number(eventoObj.id);
    const opts = { _silent: true };
    const [medicas, kines, fichas, masivas, consumos] = await Promise.all([
      sb(`atenciones_medicas?evento_id=eq.${id}&deleted_at=is.null&select=created_at,paciente_nombre,paciente_rut,paciente_edad,codigo_triaje,motivo_consulta,diagnostico,tratamiento,medico_nombre,es_emergencia&order=created_at`, opts, usuario?.token),
      sb(`atenciones_kinesiologia?evento_id=eq.${id}&deleted_at=is.null&select=created_at,paciente_nombre,paciente_rut,motivo_consulta,evaluacion_inicial,tratamiento_realizado,kinesiologo_nombre&order=created_at`, opts, usuario?.token),
      sb(`fichas_masoterapia?evento_id=eq.${id}&deleted_at=is.null&select=created_at,paciente_nombre,zona_afectada,dolor_inicial,dolor_posterior,duracion_minutos,masoterapeuta_nombre&order=created_at`, opts, usuario?.token),
      sb(`atenciones_masoterapia_masiva?evento_id=eq.${id}&select=masajes_realizados`, opts, usuario?.token),
      sb(`consumos_evento?evento_id=eq.${id}&origen=neq.prescripcion&select=item_nombre,cantidad,precio_unitario`, opts, usuario?.token),
    ]);
    if ([medicas, kines, fichas, masivas, consumos].some(r => r === null)) {
      toast({ title: "No se pudo generar el detalle", description: "Revisa tu conexión e intenta nuevamente", variant: "destructive" });
      return;
    }
    const fmtF = (d) => d ? new Date(d).toLocaleString("es-CL", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const masajesTotal = masivas.reduce((a, m) => a + (Number(m.masajes_realizados) || 0), 0);
    const costoInsumos = consumos.reduce((a, c) => a + Number(c.cantidad || 0) * Number(c.precio_unitario || 0), 0);
    let csv = "﻿DETALLE CLINICO DEL EVENTO;" + esc(eventoObj.nombre_evento) + "\nGenerado;" + esc(fmtF(new Date().toISOString())) + "\n\n";
    csv += "ATENCIONES MEDICAS (" + medicas.length + ")\nFecha;Paciente;RUT;Edad;Triaje;Emergencia;Motivo;Diagnostico;Tratamiento;Profesional\n";
    medicas.forEach(a => { csv += [fmtF(a.created_at), a.paciente_nombre, a.paciente_rut, a.paciente_edad, a.codigo_triaje, a.es_emergencia ? "SI" : "NO", a.motivo_consulta, a.diagnostico, a.tratamiento, a.medico_nombre].map(esc).join(";") + "\n"; });
    csv += "\nKINESIOLOGIA (" + kines.length + ")\nFecha;Paciente;RUT;Motivo;Evaluacion;Tratamiento;Profesional\n";
    kines.forEach(a => { csv += [fmtF(a.created_at), a.paciente_nombre, a.paciente_rut, a.motivo_consulta, a.evaluacion_inicial, a.tratamiento_realizado, a.kinesiologo_nombre].map(esc).join(";") + "\n"; });
    csv += "\nMASOTERAPIA FICHAS (" + fichas.length + ")\nFecha;Paciente;Zona;Dolor inicial;Dolor final;Duracion (min);Profesional\n";
    fichas.forEach(a => { csv += [fmtF(a.created_at), a.paciente_nombre, a.zona_afectada, a.dolor_inicial, a.dolor_posterior, a.duracion_minutos, a.masoterapeuta_nombre].map(esc).join(";") + "\n"; });
    csv += "\nMASAJES MASIVOS;" + masajesTotal + "\n";
    csv += "\nINSUMOS CONSUMIDOS (" + consumos.length + ")\nItem;Cantidad;Precio unitario;Total\n";
    consumos.forEach(c => { csv += [c.item_nombre, c.cantidad, c.precio_unitario ?? "sin precio", c.precio_unitario ? Number(c.cantidad) * Number(c.precio_unitario) : ""].map(esc).join(";") + "\n"; });
    csv += "\nCOSTO TOTAL INSUMOS;" + esc("$" + Math.round(costoInsumos).toLocaleString("es-CL")) + "\n";
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", `detalle_clinico_${String(eventoObj.nombre_evento).replace(/[^a-zA-Z0-9]+/g, "_").slice(0, 40)}_${hoyLocal()}.csv`);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  /* ── Export Excel (.xlsx) ───────────────────────────── */
  const construirExcelInterno = () => {
    if (!datosReporte) return null;
    const wb   = XLSX.utils.book_new();
    const slug = datosReporte.evento.replace(/\s/g, "_");
    const hoy  = new Date().toLocaleDateString("es-CL");

    // Hoja Resumen
    const resumenRows = [
      ["REPORTE DE EVENTO", datosReporte.evento],
      ["Fecha de generación", hoy],
      [],
      ["RESUMEN GENERAL", ""],
      ["Atenciones Kinesiología", datosReporte.totalKine],
      ["Atenciones Médicas",      datosReporte.totalMedicas],
      ["Masajes Masivos",         datosReporte.totalMasajes],
      ["Fichas Masoterapia",      datosReporte.totalFichasMasoterapia],
    ];
    if (esAdmin && datosReporte.costoTotal !== null)
      resumenRows.push([], ["Costo Total (CLP)", datosReporte.costoTotal]);
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resumenRows), "Resumen");

    // Hoja Atenciones Médicas
    if (datosReporte.atencionesMed?.length > 0) {
      const ws = XLSX.utils.json_to_sheet(
        datosReporte.atencionesMed.map(a => ({
          Paciente:         a.paciente_nombre  || "",
          Edad:             a.paciente_edad    || "",
          Triaje:           a.codigo_triaje    || "",
          Motivo:           a.motivo_consulta  || "",
          "Médico/Enfermero": (a.medico_nombre || a.enfermero_nombre || "").split("@")[0],
          Diagnóstico:      a.diagnostico      || "",
          Fecha:            fechaCortaAtencion(a) + " " + horaDeAtencion(a),
        }))
      );
      XLSX.utils.book_append_sheet(wb, ws, "Atenciones Médicas");
    }

    // Hoja Kinesiología
    if (datosReporte.atencionesKine?.length > 0) {
      const ws = XLSX.utils.json_to_sheet(
        datosReporte.atencionesKine.map(a => ({
          Paciente:      a.paciente_nombre || "",
          Edad:          a.paciente_edad   || "",
          "Kinesiólogo/a": (a.kinesiologo_nombre || "").split("@")[0],
          Motivo:        a.motivo_consulta || "",
          Fecha:         fechaCortaAtencion(a) + " " + horaDeAtencion(a),
        }))
      );
      XLSX.utils.book_append_sheet(wb, ws, "Kinesiología");
    }

    // Hoja Masoterapia
    const masoRows = [];
    if (datosReporte.masoterapiaMasiva?.length > 0) {
      masoRows.push(["MASOTERAPIA MASIVA"], ["Masajes realizados", "Fecha"]);
      datosReporte.masoterapiaMasiva.forEach(m =>
        masoRows.push([m.masajes_realizados || 0, m.created_at ? new Date(m.created_at).toLocaleString("es-CL") : ""])
      );
      masoRows.push([]);
    }
    if (datosReporte.fichasMasoterapia?.length > 0) {
      masoRows.push(["FICHAS INDIVIDUALES"], ["Paciente", "Terapeuta", "Fecha"]);
      datosReporte.fichasMasoterapia.forEach(f =>
        masoRows.push([
          f.paciente_nombre || "",
          (f.terapeuta_nombre || f.kinesiologo_nombre || "").split("@")[0],
          f.created_at ? new Date(f.created_at).toLocaleString("es-CL") : "",
        ])
      );
    }
    if (masoRows.length > 0)
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(masoRows), "Masoterapia");

    // Hoja Medicamentos e Insumos
    const medRows = [
      ["MEDICAMENTOS PRESCRITOS"], ["Nombre", "Cantidad", "Vía"],
      ...datosReporte.medicamentosUsados.map(m => [m.nombre, m.cantidad, m.via || ""]),
      [],
      ["INSUMOS UTILIZADOS"], ["Nombre", "Cantidad", "Unidad"],
      ...datosReporte.insumosUsados.map(i => [i.nombre, i.cantidad, i.unidad || ""]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(medRows), "Medicamentos");

    // Hoja Costos (admin)
    if (esAdmin && datosReporte.costoTotal !== null) {
      const ws = XLSX.utils.aoa_to_sheet([
        ["VALORIZACIÓN DEL EVENTO"],
        ["Evento",          datosReporte.evento],
        ["Fecha",           hoy],
        ["Costo Total (CLP)", datosReporte.costoTotal],
        [],
        ["* Insumos sin costo registrado no se incluyen en el total."],
      ]);
      XLSX.utils.book_append_sheet(wb, ws, "Costos");
    }

    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["USO INTERNO — CONFIDENCIAL"],["Contiene datos personales y datos de salud (datos sensibles, Ley 20.584 y Ley 19.628)."],["No enviar a clientes, organizadores ni terceros."],["Para entregar a terceros use el Excel anonimizado."]]), "AVISO");
    return { wb, slug };
  };


  /* ── Excel ANONIMIZADO (por defecto; apto para entregar al cliente) ──
     Sin nombre, RUT/pasaporte ni texto clínico libre (motivo, diagnóstico,
     tratamiento). Edad en tramos. Paciente = código correlativo. */
  const tramoEdad = (e) => {
    const n = parseInt(e, 10);
    if (!n && n !== 0) return "s/d";
    if (n < 18) return "<18";
    if (n < 30) return "18-29";
    if (n < 40) return "30-39";
    if (n < 50) return "40-49";
    if (n < 60) return "50-59";
    return "60+";
  };
  const etiquetaEstado = (e) => ({ alta: "Alta", en_espera: "En espera", en_atencion: "En atención", derivado: "Derivado", trasladado: "Trasladado" }[e] || (e ? String(e) : "Alta"));
  const contar = (arr, fn) => {
    const m = new Map();
    arr.forEach(x => { const k = fn(x); m.set(k, (m.get(k) || 0) + 1); });
    return [...m.entries()].sort((x, y) => String(x[0]).localeCompare(String(y[0]), "es"));
  };

  const construirExcelAnonimo = () => {
    if (!datosReporte) return null;
    const wb   = XLSX.utils.book_new();
    const slug = datosReporte.evento.replace(/\s/g, "_");
    const med  = [...(datosReporte.atencionesMed  || [])].sort((x, y) => momentoAtencion(x) - momentoAtencion(y));
    const kine = [...(datosReporte.atencionesKine || [])].sort((x, y) => momentoAtencion(x) - momentoAtencion(y));

    const resumen = [
      ["REPORTE DE EVENTO (DATOS ANONIMIZADOS)", datosReporte.evento],
      ["Fecha de generación", new Date().toLocaleDateString("es-CL")],
      [],
      ["RESUMEN GENERAL", ""],
      ["Atenciones Médicas / Enfermería", datosReporte.totalMedicas],
      ["Atenciones Kinesiología",         datosReporte.totalKine],
      ["Masajes Masivos",                 datosReporte.totalMasajes],
      ["Fichas Masoterapia",              datosReporte.totalFichasMasoterapia],
      [],
      ["ATENCIONES POR CÓDIGO DE TRIAJE", ""],
      ...contar(med, a => a.codigo_triaje || "s/d"),
      [],
      ["ATENCIONES POR DESTINO / ESTADO", ""],
      ...contar(med, a => etiquetaEstado(a.estado_atencion)),
      [],
      ["ATENCIONES POR TRAMO DE EDAD", ""],
      ...contar([...med, ...kine], a => tramoEdad(a.paciente_edad)),
      [],
      ["Nota", "Este archivo no contiene nombres, RUT/pasaporte, diagnósticos ni descripciones clínicas. Se entrega solo para fines estadísticos y de control del servicio."],
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resumen), "Resumen");

    const filas = [
      ...med.map(a  => ({ t: "Médica/Enfermería", a, prof: (a.medico_nombre || a.enfermero_nombre || a.paramedico_nombre || "").split("@")[0] })),
      ...kine.map(a => ({ t: "Kinesiología",       a, prof: (a.kinesiologo_nombre || "").split("@")[0] })),
    ].sort((x, y) => momentoAtencion(x.a) - momentoAtencion(y.a));
    if (filas.length > 0) {
      const ws = XLSX.utils.json_to_sheet(filas.map((r, i) => ({
        "N°":            `A-${String(i + 1).padStart(3, "0")}`,
        Fecha:           fechaCortaAtencion(r.a),
        Hora:            horaDeAtencion(r.a),
        Tipo:            r.t,
        Triaje:          r.a.codigo_triaje || "",
        "Tramo de edad": tramoEdad(r.a.paciente_edad),
        Categoría:       r.a.categoria_paciente || "",
        "Destino/Estado": r.t === "Médica/Enfermería" ? etiquetaEstado(r.a.estado_atencion) : "",
        Profesional:     r.prof,
      })));
      XLSX.utils.book_append_sheet(wb, ws, "Atenciones");
    }

    const medRows = [
      ["MEDICAMENTOS UTILIZADOS (TOTALES)"], ["Nombre", "Cantidad", "Vía"],
      ...datosReporte.medicamentosUsados.map(m => [m.nombre, m.cantidad, m.via || ""]),
      [],
      ["INSUMOS UTILIZADOS (TOTALES)"], ["Nombre", "Cantidad", "Unidad"],
      ...datosReporte.insumosUsados.map(i => [i.nombre, i.cantidad, i.unidad || ""]),
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(medRows), "Medicamentos e insumos");
    return { wb, slug };
  };

  /* Descarga con aviso de confidencialidad + registro de auditoría */
  const exportarExcel = async (modo = "anonimo") => {
    if (!datosReporte) return;
    const interno = modo === "interno" && esAdmin;
    const ok = await confirmDialog({
      title: interno ? "Descargar versión INTERNA (con datos personales)" : "Descargar Excel anonimizado",
      description: interno
        ? "Este archivo contiene nombres, edades y datos clínicos de pacientes (datos sensibles, Ley 20.584). Es de uso interno y NO debe enviarse a clientes ni terceros. La descarga quedará registrada a tu nombre."
        : "Este archivo no incluye nombres, RUT ni datos clínicos de los pacientes; solo estadísticas y atenciones identificadas con un código. La descarga quedará registrada.",
      confirmText: "Descargar",
      cancelText: "Cancelar",
      variant: interno ? "danger" : undefined,
    });
    if (!ok) return;
    const r = interno ? construirExcelInterno() : construirExcelAnonimo();
    if (!r) return;
    XLSX.writeFile(r.wb, `reporte_${interno ? "INTERNO_" : ""}${r.slug}_${hoyLocal()}.xlsx`);
    try {
      await sb("rpc/fn_registrar_descarga", {
        method: "POST",
        body: JSON.stringify({
          p_evento: datosReporte.evento,
          p_tipo: interno ? "excel_interno" : "excel_anonimo",
          p_detalle: { atenciones_medicas: datosReporte.totalMedicas, atenciones_kine: datosReporte.totalKine },
        }),
      }, usuario?.token);
    } catch (e) { /* el registro es best-effort; no bloquea la descarga */ }
  };

  /* ── Export PDF ─────────────────────────────────────── */
  const exportarPDF = () => {
    if (!datosReporte) return;
    const doc  = new jsPDF();
    const pageW = doc.internal.pageSize.getWidth();
    let y = 16;

    // Encabezado
    doc.setFontSize(22);
    doc.setFont("helvetica", "bold");
    doc.setTextColor(0, 194, 168);
    doc.text("TRIAGE360", pageW / 2, y, { align: "center" });
    y += 8;
    doc.setFontSize(12);
    doc.setTextColor(30, 30, 30);
    doc.text(datosReporte.evento, pageW / 2, y, { align: "center" });
    y += 6;
    doc.setFontSize(9);
    doc.setTextColor(120);
    doc.text(`Generado el ${new Date().toLocaleDateString("es-CL")}`, pageW / 2, y, { align: "center" });
    doc.setTextColor(0);
    y += 10;

    // KPIs
    doc.setFontSize(11);
    doc.setFont("helvetica", "bold");
    doc.text("Resumen General", 14, y);
    y += 4;
    autoTable(doc, {
      startY: y,
      head: [["Tipo de Atención", "Total"]],
      body: [
        ["Kinesiología",      datosReporte.totalKine],
        ["Atenciones Médicas", datosReporte.totalMedicas],
        ["Masajes Masivos",    datosReporte.totalMasajes],
        ["Fichas Masoterapia", datosReporte.totalFichasMasoterapia],
      ],
      theme: "striped",
      headStyles: { fillColor: [0, 194, 168] },
      margin: { left: 14, right: 14 },
      styles: { fontSize: 9 },
    });
    y = doc.lastAutoTable.finalY + 10;

    // Atenciones Médicas
    if (datosReporte.atencionesMed?.length > 0) {
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.text("Atenciones Médicas", 14, y);
      y += 4;
      autoTable(doc, {
        startY: y,
        head: [["N°", "Triaje", "Tramo edad", "Profesional", "Fecha"]],
        body: datosReporte.atencionesMed.map((a, i) => [
          `A-${String(i + 1).padStart(3, "0")}`,
          a.codigo_triaje   || "",
          tramoEdad(a.paciente_edad),
          (a.medico_nombre || a.enfermero_nombre || a.paramedico_nombre || "").split("@")[0],
          fechaCortaAtencion(a),
        ]),
        theme: "striped",
        headStyles: { fillColor: [88, 166, 255] },
        margin: { left: 14, right: 14 },
        styles: { fontSize: 8 },
      });
      y = doc.lastAutoTable.finalY + 10;
    }

    // Kinesiología
    if (datosReporte.atencionesKine?.length > 0) {
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.text("Atenciones de Kinesiología", 14, y);
      y += 4;
      autoTable(doc, {
        startY: y,
        head: [["N°", "Kinesiólogo/a", "Tramo edad", "Fecha"]],
        body: datosReporte.atencionesKine.map((a, i) => [
          `K-${String(i + 1).padStart(3, "0")}`,
          (a.kinesiologo_nombre || "").split("@")[0],
          tramoEdad(a.paciente_edad),
          fechaCortaAtencion(a),
        ]),
        theme: "striped",
        headStyles: { fillColor: [0, 194, 168] },
        margin: { left: 14, right: 14 },
        styles: { fontSize: 8 },
      });
      y = doc.lastAutoTable.finalY + 10;
    }

    // Medicamentos
    if (datosReporte.medicamentosUsados.length > 0) {
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.text("Medicamentos Prescritos", 14, y);
      y += 4;
      autoTable(doc, {
        startY: y,
        head: [["Medicamento", "Vía", "Cantidad"]],
        body: datosReporte.medicamentosUsados.map(m => [m.nombre, m.via || "", m.cantidad]),
        theme: "striped",
        headStyles: { fillColor: [188, 140, 255] },
        margin: { left: 14, right: 14 },
        styles: { fontSize: 8 },
      });
      y = doc.lastAutoTable.finalY + 10;
    }

    // Insumos
    if (datosReporte.insumosUsados.length > 0) {
      doc.setFontSize(11);
      doc.setFont("helvetica", "bold");
      doc.text("Insumos Utilizados", 14, y);
      y += 4;
      autoTable(doc, {
        startY: y,
        head: [["Insumo", "Cantidad", "Unidad"]],
        body: datosReporte.insumosUsados.map(i => [i.nombre, i.cantidad, i.unidad || ""]),
        theme: "striped",
        headStyles: { fillColor: [240, 136, 62] },
        margin: { left: 14, right: 14 },
        styles: { fontSize: 8 },
      });
      y = doc.lastAutoTable.finalY + 12;
    }

    // Costo total (admin)
    if (esAdmin && datosReporte.costoTotal !== null) {
      doc.setFontSize(13);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(0, 100, 200);
      doc.text(
        `Costo Total del Evento: $${datosReporte.costoTotal.toLocaleString("es-CL")} CLP`,
        14, y
      );
      doc.setTextColor(0);
    }

    const slug = datosReporte.evento.replace(/\s/g, "_");
    doc.save(`reporte_${slug}_${hoyLocal()}.pdf`);
  };

  /* ── Cerrar evento (unchanged) ───────────────────────── */
  const cerrarEvento = async () => {
    const eventoObj = eventos.find(e => e.nombre_evento === eventoSeleccionado);
    if (!eventoObj) return;
    const confirmar = await confirmDialog({
      title: "Cerrar evento",
      description: `¿Estás seguro de cerrar el evento "${eventoSeleccionado}"?\n\nEsta acción NO se puede deshacer.`,
      confirmText: "Cerrar evento",
      variant: "danger",
    });
    if (!confirmar) return;
    const res = await sb(`equipos_evento?id=eq.${eventoObj.id}`, {
      method: "PATCH",
      body: JSON.stringify({ estado: "cerrado", fecha_cierre: new Date().toISOString(), cerrado_por: usuario.id }),
    }, usuario?.token);
    if (res) {
      try {
        const stats = {
          total_atenciones: (datosReporte?.totalMedicas || 0) + (datosReporte?.totalKine || 0) + (datosReporte?.totalMasajes || 0) + (datosReporte?.totalFichasMasoterapia || 0),
          total_profesionales: new Set([...(datosReporte?.atencionesMedicas || []).map(a => a.medico), ...(datosReporte?.atencionesKine || []).map(a => a.kinesiologo)]).size,
          por_profesional: [],
        };
        const r = await fetch("/api/send-email", {
          method: "POST",
          headers: { "Content-Type": "application/json", "Authorization": `Bearer ${getToken()}` },
          body: JSON.stringify({ tipo: "reporte_evento", data: { evento_id: eventoObj.id, evento_nombre: eventoObj.nombre_evento || eventoSeleccionado, fecha_cierre: new Date().toISOString(), stats } }),
        });
        if (r.ok) toast({ title: "Evento cerrado ✓", description: "El resumen fue enviado por correo. El detalle clínico se descarga con \"Detalle clínico (CSV)\"." });
        else toast({ title: "Evento cerrado ✓", description: "No se pudo enviar el correo de resumen. Avisa al administrador del sistema.", variant: "destructive" });
      } catch (err) {
        console.error("Error al enviar email:", err);
        toast({ title: "Evento cerrado ✓", description: "No se pudo enviar el correo de resumen (sin conexión).", variant: "destructive" });
      }
      cargarDatos();
    }
  };

  /* ── Column definitions ──────────────────────────────── */
  const medicamentosColumns = useMemo(() => [
    {
      accessorKey: "nombre",
      header: ({ column }) => <SortHeader column={column} label="Medicamento" />,
      cell: ({ row }) => <span className="font-semibold text-sm">{row.original.nombre}</span>,
    },
    {
      accessorKey: "via",
      header: () => <span className="text-xs font-bold uppercase tracking-wider">Vía</span>,
      cell: ({ row }) => <Badge variant="outline" className="text-xs">{row.original.via}</Badge>,
    },
    {
      accessorKey: "cantidad",
      header: ({ column }) => <SortHeader column={column} label="Cantidad" />,
      cell: ({ row }) => (
        <span className="text-base font-extrabold" style={{ color: C.blue }}>{row.original.cantidad}</span>
      ),
    },
  ], []);

  const insumosColumns = useMemo(() => [
    {
      accessorKey: "nombre",
      header: ({ column }) => <SortHeader column={column} label="Insumo" />,
      cell: ({ row }) => <span className="font-semibold text-sm">{row.original.nombre}</span>,
    },
    {
      accessorKey: "cantidad",
      header: ({ column }) => <SortHeader column={column} label="Cantidad" />,
      cell: ({ row }) => (
        <span className="text-base font-extrabold" style={{ color: C.blue }}>
          {row.original.cantidad} <span className="text-xs font-normal text-muted-foreground">{row.original.unidad}</span>
        </span>
      ),
    },
  ], []);

  const atencionesKineColumns = useMemo(() => [
    {
      accessorKey: "paciente_nombre",
      header: ({ column }) => <SortHeader column={column} label="Paciente" />,
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-sm">{row.original.paciente_nombre}</p>
          {row.original.paciente_edad && <p className="text-xs text-muted-foreground">{row.original.paciente_edad} años</p>}
        </div>
      ),
    },
    {
      accessorKey: "kinesiologo_nombre",
      header: () => <span className="text-xs font-bold uppercase tracking-wider">Kinesiólogo/a</span>,
      cell: ({ row }) => <span className="text-xs">{row.original.kinesiologo_nombre?.split("@")[0] || "—"}</span>,
    },
    {
      accessorKey: "motivo_consulta",
      header: () => <span className="text-xs font-bold uppercase tracking-wider">Motivo</span>,
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {row.original.motivo_consulta?.substring(0, 50)}{row.original.motivo_consulta?.length > 50 ? "…" : ""}
        </span>
      ),
    },
    {
      accessorKey: "created_at",
      header: ({ column }) => <SortHeader column={column} label="Fecha" />,
      cell: ({ row }) => <span className="text-xs text-muted-foreground">{new Date(row.original.created_at).toLocaleString("es-CL")}</span>,
    },
  ], []);

  const atencionesMedColumns = useMemo(() => [
    {
      accessorKey: "paciente_nombre",
      header: ({ column }) => <SortHeader column={column} label="Paciente" />,
      cell: ({ row }) => (
        <div>
          <p className="font-semibold text-sm">{row.original.paciente_nombre}</p>
          {row.original.paciente_edad && <p className="text-xs text-muted-foreground">{row.original.paciente_edad} años</p>}
        </div>
      ),
    },
    {
      accessorKey: "codigo_triaje",
      header: () => <span className="text-xs font-bold uppercase tracking-wider">Triaje</span>,
      cell: ({ row }) => {
        const c = row.original.codigo_triaje;
        const colorMap = { VERDE: "success", AMARILLO: "warning", ROJO: "danger", NEGRO: "secondary" };
        return c ? <Badge variant={colorMap[c] || "outline"} className="text-xs">{c}</Badge> : null;
      },
    },
    {
      accessorKey: "motivo_consulta",
      header: () => <span className="text-xs font-bold uppercase tracking-wider">Motivo</span>,
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {row.original.motivo_consulta?.substring(0, 45)}{row.original.motivo_consulta?.length > 45 ? "…" : ""}
        </span>
      ),
    },
    {
      accessorKey: "medico_nombre",
      header: () => <span className="text-xs font-bold uppercase tracking-wider">Médico</span>,
      cell: ({ row }) => (
        <span className="text-xs">{(row.original.medico_nombre || row.original.enfermero_nombre || "—").split("@")[0]}</span>
      ),
    },
    {
      accessorKey: "created_at",
      header: ({ column }) => <SortHeader column={column} label="Fecha" />,
      cell: ({ row }) => <span className="text-xs text-muted-foreground">{new Date(row.original.created_at).toLocaleString("es-CL")}</span>,
    },
  ], []);

  /* ── Render ─────────────────────────────────────────── */
  if (loading && !datosReporte) {
    return <div className="p-10 text-center text-sm" style={{ color: C.textMuted }}>Cargando reportes...</div>;
  }

  const eventoObj = eventos.find(e => e.nombre_evento === eventoSeleccionado);
  const eventoActivo = eventoObj?.estado === "activo";

  return (
    <div className="space-y-4">

      {/* ── Header + selector ───────────────────────────── */}
      <Card>
        <CardContent className="p-5 space-y-4">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-xl font-extrabold flex items-center gap-2" style={{ color: C.blue }}>
                <BarChart2 size={18} /> Reportes de Eventos
              </h2>
              <p className="text-xs mt-1" style={{ color: C.textMuted }}>Resumen detallado de atenciones y costos</p>
            </div>
            {datosReporte && (
              <div className="flex gap-2 shrink-0 flex-wrap">
                <Button variant="outline" size="sm" onClick={exportarCSV}>
                  <Download size={13} /> CSV
                </Button>
                <Button variant="outline" size="sm" onClick={() => exportarExcel("anonimo")}>
                  <FileSpreadsheet size={13} /> Excel anónimo
                </Button>
                {esAdmin && (
                  <Button variant="outline" size="sm" onClick={() => exportarExcel("interno")}>
                    <FileSpreadsheet size={13} /> Excel interno
                  </Button>
                )}
                <Button variant="outline" size="sm" onClick={exportarPDF}>
                  <FileText size={13} /> PDF
                </Button>
                {esAdmin && (
                  <Button variant="outline" size="sm" onClick={exportarDetalleClinico}>
                    <Download size={13} /> Detalle clínico (CSV)
                  </Button>
                )}
                {esAdmin && eventoActivo && (
                  <Button variant="destructive" size="sm" onClick={cerrarEvento}>
                    <Lock size={13} /> Cerrar Evento
                  </Button>
                )}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-semibold">Selecciona un Evento</label>
            <select
              className={selectCls}
              value={eventoSeleccionado}
              onChange={e => setEventoSeleccionado(e.target.value)}
            >
              {eventos.map(ev => (
                <option key={ev.id} value={ev.nombre_evento}>
                  {ev.nombre_evento} — {ev.estado === "cerrado" ? "🔒 Cerrado" : "✅ Activo"}
                </option>
              ))}
            </select>
          </div>
        </CardContent>
      </Card>

      {datosReporte && (
        <>
          {/* ── KPI Summary ─────────────────────────────── */}
          <div className="grid grid-cols-4 gap-3">
            {[
              { label: "Kinesiología",     value: datosReporte.totalKine,              icon: Activity,    color: C.blue   },
              { label: "Atenciones Méd.",  value: datosReporte.totalMedicas,           icon: Stethoscope, color: C.accent },
              { label: "Masajes Masivos",  value: datosReporte.totalMasajes,           icon: Waves,       color: C.purple },
              { label: "Fichas Masot.",    value: datosReporte.totalFichasMasoterapia, icon: Waves,       color: C.orange },
            ].map(({ label, value, icon: Icon, color }) => (
              <Card key={label}>
                <CardContent className="p-4 text-center">
                  <p className="text-xs uppercase tracking-widest mb-2" style={{ color: C.textMuted }}>{label}</p>
                  <p className="text-3xl font-extrabold" style={{ color }}>{value}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* ── Medicamentos ─────────────────────────────── */}
          {datosReporte.medicamentosUsados.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Pill size={14} style={{ color: C.accent }} /> Medicamentos Prescritos
                  <Badge variant="teal" className="ml-auto text-xs">{datosReporte.medicamentosUsados.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <DataTable
                  data={datosReporte.medicamentosUsados}
                  columns={medicamentosColumns}
                  searchPlaceholder="Buscar medicamento..."
                  pageSize={10}
                />
              </CardContent>
            </Card>
          )}

          {/* ── Insumos ──────────────────────────────────── */}
          {datosReporte.insumosUsados.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Package size={14} style={{ color: C.orange }} /> Insumos Utilizados
                  <Badge variant="warning" className="ml-auto text-xs">{datosReporte.insumosUsados.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <DataTable
                  data={datosReporte.insumosUsados}
                  columns={insumosColumns}
                  searchPlaceholder="Buscar insumo..."
                  pageSize={10}
                />
              </CardContent>
            </Card>
          )}

          {/* ── Atenciones Kinesiología ───────────────────── */}
          {datosReporte.atencionesKine?.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Activity size={14} style={{ color: C.blue }} /> Atenciones de Kinesiología
                  <Badge variant="teal" className="ml-auto text-xs">{datosReporte.atencionesKine.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <DataTable
                  data={datosReporte.atencionesKine}
                  columns={atencionesKineColumns}
                  searchPlaceholder="Buscar paciente o kinesiólogo..."
                  pageSize={10}
                />
              </CardContent>
            </Card>
          )}

          {/* ── Atenciones Médicas ────────────────────────── */}
          {datosReporte.atencionesMed?.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm flex items-center gap-2">
                  <Stethoscope size={14} style={{ color: C.accent }} /> Atenciones Médicas
                  <Badge variant="teal" className="ml-auto text-xs">{datosReporte.atencionesMed.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent>
                <DataTable
                  data={datosReporte.atencionesMed}
                  columns={atencionesMedColumns}
                  searchPlaceholder="Buscar paciente, médico o motivo..."
                  pageSize={10}
                />
              </CardContent>
            </Card>
          )}

          {/* ── Costo total (admin) ───────────────────────── */}
          {esAdmin && datosReporte.costoTotal !== null && (
            <Card className="border-2" style={{ borderColor: C.blue }}>
              <CardContent className="p-5">
                <p className="text-base font-bold mb-1 flex items-center gap-2">
                  💰 Costo Total del Evento
                </p>
                <p className="text-xs mb-4" style={{ color: C.textMuted }}>
                  * Basado en costos registrados en el sistema. Insumos sin costo registrado no se incluyen.
                </p>
                <div className="rounded-lg p-6 text-center" style={{ background: C.blueDim }}>
                  <p className="text-5xl font-black" style={{ color: C.blue }}>
                    ${datosReporte.costoTotal.toLocaleString("es-CL")}
                  </p>
                  <p className="text-sm mt-2" style={{ color: C.textMuted }}>CLP</p>
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
