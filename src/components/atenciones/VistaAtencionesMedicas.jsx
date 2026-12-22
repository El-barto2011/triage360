import { useState, useEffect } from "react";
import { C } from "../../config/theme";
import { sb } from "../../config/supabase";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { Textarea } from "../ui/textarea";
import { Badge } from "../ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "../ui/dialog";
import { Separator } from "../ui/separator";
import { cn } from "../../lib/utils";
import { Stethoscope, AlertTriangle, Plus, X, ClipboardList } from "lucide-react";
import { toast } from "../ui/use-toast";
import { useEvento } from "../common/SelectorEvento";
import { fetchPaciente, fetchHistorialUnificado, chequearAlergias, validarRut } from "../../config/pacientes";
import { HistorialResumen } from "../common/HistorialResumen";
import { confirmDialog } from "../ui/confirm";
import { selectCls, Field } from "../common/FormControls";
import {
  EstadoPaciente, IdentificacionPaciente, useInsumosEvento, InsumoCombobox, CantidadInput, estadoAtencionInfo, 
  MotivosRapidos, CamposExtra, CampoAlergias, SignosVitales, CamposDerivacion, PlantillasAtencion,
  aplicarPlantilla, faltanSignosVitales, limpiarExtra, limpiarDerivacion, resumenDerivacion, horaAhora, SIN_ALERGIAS,
  CampoConsentimiento, CONSENTIMIENTO_INICIAL, faltaConsentimiento, guardarConsentimiento, CampoVendajes, etiquetaCampo } from "../common/CamposAtencion";
import { IngresoRapido, BotonIngresoRapido } from "./IngresoRapido";
import { fechaLocal, hoyLocal, momentoAtencion, fechaDeAtencion, horaDeAtencion, fechaCortaAtencion } from "../../config/fechas";

/* native select styled to match shadcn Input */

/* label + field wrapper */

const TRIAJE = [
  { codigo: "VERDE",    color: "#10b981", emoji: "🟢", label: "VERDE",    desc: "Leve",      espera: 60   },
  { codigo: "AMARILLO", color: "#f59e0b", emoji: "🟡", label: "AMARILLO", desc: "Moderado",  espera: 30   },
  { codigo: "ROJO",     color: "#ef4444", emoji: "🔴", label: "ROJO",     desc: "Urgente",   espera: 0    },
  { codigo: "NEGRO",    color: "#374151", emoji: "⚫", label: "NEGRO",    desc: "Fallecido", espera: null },
];

export function VistaAtencionesMedicas({ usuario, carros }) {
  const [atenciones, setAtenciones] = useState([]);
  const [loading, setLoading] = useState(true);
  const [guardando, setGuardando] = useState(false);
  const [modal, setModal] = useState(null);
  const [form, setForm] = useState({});
  const [eventos, setEventos] = useState([]);
  const [historialPaciente, setHistorialPaciente] = useState([]);
  const [pacienteFicha, setPacienteFicha] = useState(null);          // ficha con alergias
  const [rapido, setRapido] = useState(false);                       // diálogo de ingreso rápido
  const [catalogoMeds, setCatalogoMeds] = useState([]);              // autocomplete medicamentos
  useEffect(() => {
    sb("medicamentos?select=nombre,dosis&order=nombre", {}, usuario?.token)
      .then(d => { if (d) setCatalogoMeds(d.map(m => `${m.nombre}${m.dosis ? " " + m.dosis : ""}`)); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const { eventoActual } = useEvento();
  // Insumos reales del evento elegido en el formulario (autocompletar con stock a la vista)
  const insumosEvento = useInsumosEvento(eventos.find(e => e.id === form.evento_id), usuario?.token);

  useEffect(() => { cargarDatos(); }, [usuario, eventoActual]);

  const cargarDatos = async () => {
    setLoading(true);
    const filtro = eventoActual ? `&evento_id=eq.${eventoActual}` : "";
    const [ats, evs] = await Promise.all([
      sb(`atenciones_medicas?deleted_at=is.null&order=created_at.desc&limit=100${filtro}`, {}, usuario?.token),
      sb("equipos_evento?estado=eq.activo&order=created_at.desc", {}, usuario?.token),
    ]);
    if (ats) setAtenciones(ats);
    if (evs) setEventos(evs);
    setLoading(false);
  };

  const buscarPacientePorRut = async (rut, tipo = form.tipo_identificacion) => {
    if (!rut || rut.length < 8) { setHistorialPaciente([]); setPacienteFicha(null); return; }
    // 1° la entidad paciente unificada: autocompleta y trae alergias/antecedentes
    const p = await fetchPaciente(sb, rut, usuario?.token);
    setPacienteFicha(p);
    if (p) setForm(f => ({ ...f, paciente_nombre: p.nombre || f.paciente_nombre, paciente_edad: p.edad ?? f.paciente_edad }));
    // 2° historial de atenciones previas (respaldo del autofill, con variantes de RUT)
    const found = await fetchHistorialUnificado(sb, rut, usuario?.token);
    if (found?.length > 0) {
      if (!p) { const u = found[0]; setForm(f => ({ ...f, paciente_nombre: u.paciente_nombre, paciente_edad: u.paciente_edad })); }
      setHistorialPaciente(found);
    } else {
      setHistorialPaciente([]);
    }
  };

  const abrirNuevaAtencion = () => {
    const ahora = new Date();
    const eventoPresel = eventoActual
      ? eventos.find(e => e.id === eventoActual)
      : eventos[0];
    setForm({
      fecha_atencion: fechaLocal(ahora),
      hora_atencion: ahora.toTimeString().slice(0, 5),
      paciente_nombre: "", paciente_rut: "", paciente_pasaporte: "", tipo_identificacion: "rut", paciente_edad: "",
      categoria_paciente: "Jugador",
      evento: eventoPresel?.nombre_evento || "",
      evento_id: eventoPresel?.id || null,
      estado_atencion: "alta",
      alergias: "", datos_extra: {}, derivacion: null, consentimiento: { ...CONSENTIMIENTO_INICIAL }, vendajes: [],
      motivo_consulta: "", diagnostico: "", tratamiento: "", observaciones: "",
      medicamentos_prescritos: [], insumos_medico: [], requiere_administracion: false,
    });
    setHistorialPaciente([]);
    setPacienteFicha(null);
    setModal("nueva");
  };

  const agregarMedicamento = () =>
    setForm(f => ({ ...f, medicamentos_prescritos: [...(f.medicamentos_prescritos || []), { nombre: "", dosis: "", via: "Oral", cantidad: 1, urgente: false }] }));

  const actualizarMedicamento = (i, campo, valor) => {
    const meds = [...(form.medicamentos_prescritos || [])];
    meds[i][campo] = valor;
    setForm(f => ({ ...f, medicamentos_prescritos: meds }));
  };

  const eliminarMedicamento = (i) => {
    const meds = [...(form.medicamentos_prescritos || [])];
    meds.splice(i, 1);
    setForm(f => ({ ...f, medicamentos_prescritos: meds }));
  };

  const agregarInsumo = () =>
    setForm(f => ({ ...f, insumos_medico: [...(f.insumos_medico || []), { nombre: "", cantidad: 1, unidad: "unid." }] }));

  const actualizarInsumo = (i, campo, valor) => {
    const ins = [...(form.insumos_medico || [])];
    ins[i][campo] = valor;
    setForm(f => ({ ...f, insumos_medico: ins }));
  };

  const eliminarInsumo = (i) => {
    const ins = [...(form.insumos_medico || [])];
    ins.splice(i, 1);
    setForm(f => ({ ...f, insumos_medico: ins }));
  };

  const guardarAtencion = async () => {
    if (!form.paciente_nombre || !form.evento || !form.motivo_consulta) {
      toast({ title: "Campos requeridos", description: "Completa nombre del paciente, evento y motivo de consulta.", variant: "warning" });
      return;
    }
    if (faltaConsentimiento(form)) {
      const seguirSin = await confirmDialog({
        title: "Falta el consentimiento",
        description: "No marcaste cómo consintió el paciente. Si guardas igual, la atención queda registrada con el consentimiento pendiente.",
        confirmText: "Guardar igual",
        cancelText: "Volver a la ficha",
      });
      if (!seguirSin) return;
    }
    const esPasaporte = form.tipo_identificacion === "pasaporte";
    if (!esPasaporte && form.paciente_rut && !validarRut(form.paciente_rut)) {
      const seguirRut = await confirmDialog({
        title: "RUT posiblemente inválido",
        description: `El RUT ${form.paciente_rut} tiene un dígito verificador incorrecto.\n\nUn RUT mal escrito crea un paciente duplicado y parte su historial en dos.\n\n¿Guardar de todos modos?`,
        confirmText: "Guardar igual",
        cancelText: "Corregir RUT",
        variant: "danger",
      });
      if (!seguirRut) return;
    }
    // ── Chequeo de seguridad: alergias registradas vs medicamentos a prescribir ──
    // Se cruzan las alergias de la ficha y las declaradas ahora en el ingreso
    const alergiasDeclaradas = form.alergias && form.alergias !== SIN_ALERGIAS ? form.alergias : "";
    const conflictos = chequearAlergias([pacienteFicha?.alergias, alergiasDeclaradas].filter(Boolean).join(", "), form.medicamentos_prescritos);
    if (conflictos.length > 0) {
      const detalle = conflictos.map(c => `• ${c.medicamento} (alergia registrada: "${c.alergia}")`).join("\n");
      const continuar = await confirmDialog({
        title: "Posible conflicto alérgico",
        description: `El paciente registra alergias que podrían corresponder a medicamentos prescritos:\n\n${detalle}\n\n¿Confirmas la prescripción de todos modos?`,
        confirmText: "Prescribir igual",
        cancelText: "Revisar",
        variant: "danger",
      });
      if (!continuar) return;
    }
    // Signos vitales: en rojo y amarillo se piden, pero nunca bloquean el registro de una urgencia
    if (faltanSignosVitales(form)) {
      const seguir = await confirmDialog({
        title: "Sin signos vitales",
        description: `El triaje es ${form.codigo_triaje} y no hay ningún signo vital registrado.\n\n¿Guardar de todos modos?`,
        confirmText: "Guardar igual",
        cancelText: "Agregar signos",
        variant: "danger",
      });
      if (!seguir) return;
    }
    const esMedico = usuario.profesion === "Médico";
    const esEnfermero = usuario.profesion === "Enfermero/a" || usuario.profesion === "Paramédico";
    const nombreProf = usuario.nombre || usuario.email;
    const datos = {
      ...(esMedico    ? { medico_id: usuario.id, medico_nombre: nombreProf } : {}),
      ...(esEnfermero ? { enfermero_id: usuario.id, enfermero_nombre: nombreProf } : {}),
      codigo_triaje: form.codigo_triaje || "VERDE",
      es_emergencia: form.codigo_triaje === "ROJO" || form.codigo_triaje === "NEGRO",
      tiempo_espera_minutos: form.tiempo_espera_minutos !== undefined ? form.tiempo_espera_minutos : 60,
      presion_sistolica:     form.presion_sistolica     ? parseInt(form.presion_sistolica)     : null,
      presion_diastolica:    form.presion_diastolica    ? parseInt(form.presion_diastolica)    : null,
      frecuencia_cardiaca:   form.frecuencia_cardiaca   ? parseInt(form.frecuencia_cardiaca)   : null,
      temperatura:           form.temperatura           ? parseFloat(form.temperatura)          : null,
      saturacion_oxigeno:    form.saturacion_oxigeno    ? parseInt(form.saturacion_oxigeno)    : null,
      frecuencia_respiratoria: form.frecuencia_respiratoria ? parseInt(form.frecuencia_respiratoria) : null,
      glicemia_capilar: form.glicemia_capilar ? parseFloat(form.glicemia_capilar) : null,
      paciente_nombre:    form.paciente_nombre,
      paciente_rut:       esPasaporte ? null : (form.paciente_rut || null),
      paciente_pasaporte: esPasaporte ? (form.paciente_pasaporte || null) : null,
      tipo_identificacion: esPasaporte ? "pasaporte" : "rut",
      estado_atencion:    form.estado_atencion || "alta",
      alergias:           (form.alergias || "").trim() || null,
      datos_extra:        limpiarExtra(form.datos_extra),
      derivacion:         form.estado_atencion === "derivado" ? limpiarDerivacion(form.derivacion) : null,
      estado_cambio_at:   new Date().toISOString(),
      paciente_edad:      form.paciente_edad ? parseInt(form.paciente_edad) : null,
      categoria_paciente: form.categoria_paciente || "Jugador",
      evento_id: form.evento_id || null,
      evento:    form.evento || null,
      motivo_consulta:   form.motivo_consulta,
      estado_general:    form.estado_general    || null,
      examen_fisico:     form.examen_fisico     || null,
      indicaciones_alta: form.indicaciones_alta || null,
      diagnostico:       form.diagnostico  || null,
      tratamiento:       form.tratamiento  || null,
      observaciones:     form.observaciones || null,
      ...(form.vendajes?.length ? { vendajes: form.vendajes } : {}),
      medicamentos_prescritos: (form.medicamentos_prescritos || []).map(x => ({ ...x, cantidad: Math.max(1, parseInt(x.cantidad, 10) || 1) })),
      insumos_medico: (form.insumos_medico || []).map(x => ({ ...x, cantidad: Math.max(1, parseInt(x.cantidad, 10) || 1) })),
      requiere_administracion: form.requiere_administracion || false,
      administracion_completada: false,
      fecha_atencion: form.fecha_atencion || null,
      hora_atencion:  form.hora_atencion  || null,
      // created_at NO se sobrescribe: queda el timestamp real de registro (auditoría)
    };
    setGuardando(true);
    try {
      const res = await sb("atenciones_medicas", { method: "POST", body: JSON.stringify(datos) }, usuario?.token);
      if (res) {
        guardarConsentimiento(form, usuario?.token);
        setAtenciones(prev => [res[0], ...prev]);

        // ── Descuento de stock transaccional (RPC): prioriza carros/bolsos asignados al evento ──
        const items = [...(form.medicamentos_prescritos || []), ...(form.insumos_medico || [])]
          .filter(x => x.nombre?.trim())
          .map(x => ({ nombre: x.nombre.trim(), cantidad: parseInt(x.cantidad) || 1 }));
        let resumenStock = "";
        if (items.length > 0) {
          const resultado = await sb("rpc/fn_descontar_stock", {
            method: "POST",
            body: JSON.stringify({ p_evento_id: form.evento_id || null, p_items: items }),
          }, usuario?.token);
          if (Array.isArray(resultado) && resultado[0]?.__offline) {
            resumenStock = " · Stock se descontará al reconectar";
          } else if (Array.isArray(resultado)) {
            const faltantes = resultado.filter(r => r.faltante > 0);
            resumenStock = faltantes.length === 0
              ? ` · Stock descontado (${resultado.length} ítem${resultado.length !== 1 ? "s" : ""})`
              : ` · ⚠️ Sin stock suficiente: ${faltantes.map(f => `${f.item} (faltan ${f.faltante})`).join(", ")}`;
          } else {
            resumenStock = " · ⚠️ No se pudo descontar stock — revisar inventario";
          }
        }

        setModal(null);
        toast({
          title: "Atención registrada",
          description: `${form.paciente_nombre} — ${form.evento}${resumenStock}`,
          variant: resumenStock.includes("⚠️") ? "warning" : "success",
        });
      } else {
        toast({ title: "Error al guardar", description: "No se pudo registrar la atención. Intenta nuevamente.", variant: "destructive" });
      }
    } finally {
      setGuardando(false);
    }
  };

  const verDetalleAtencion = (a) => { setForm(a); setModal("detalle"); };

  if (loading) return <div className="p-10 text-center text-sm" style={{ color: C.textMuted }}>Cargando atenciones...</div>;

  const hoy = hoyLocal();
  const atencionesHoy    = [...atenciones].sort((x, y) => momentoAtencion(y) - momentoAtencion(x)).filter(a => fechaDeAtencion(a) === hoy);
  const pendientesAdmin  = atenciones.filter(a => a.requiere_administracion && !a.administracion_completada);
  const atencionesAnteriores = [...atenciones].sort((x, y) => momentoAtencion(y) - momentoAtencion(x)).filter(a => fechaDeAtencion(a) !== hoy);

  const triajeColor = (c) =>
    c === "ROJO" ? "#ef4444" : c === "AMARILLO" ? "#f59e0b" : c === "NEGRO" ? "#374151" : "#10b981";

  return (
    <div className="space-y-4">

      {/* ── Header ─────────────────────────────────────────── */}
      <Card>
        <CardContent className="p-5 flex items-center justify-between">
          <div>
            <h2 className="text-xl font-extrabold flex items-center gap-2" style={{ color: C.blue }}>
              <Stethoscope size={18} /> Atenciones Médicas
            </h2>
            <p className="text-xs mt-1" style={{ color: C.textMuted }}>
              {atencionesHoy.length} atenciones hoy · {pendientesAdmin.length} pendientes de administración
            </p>
          </div>
          <div className="flex gap-2 flex-wrap justify-end">
            <BotonIngresoRapido onClick={() => setRapido(true)} />
            <Button variant="teal" size="sm" onClick={abrirNuevaAtencion}>
              <Plus size={14} /> Nueva Atención
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* ── Pendientes admin ──────────────────────────────── */}
      {pendientesAdmin.length > 0 && (
        <Card className="border-2" style={{ borderColor: C.orange }}>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2" style={{ color: C.orange }}>
              <AlertTriangle size={14} /> Pendientes de Administración ({pendientesAdmin.length})
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {pendientesAdmin.slice(0, 3).map(a => (
              <div key={a.id} className="rounded-lg p-3 text-sm" style={{ background: C.orangeDim }}>
                <p className="font-semibold" style={{ color: C.text }}>{a.paciente_nombre}</p>
                <p className="text-xs mt-0.5" style={{ color: C.textMuted }}>
                  Evento: {a.evento} · Médico: {a.medico_nombre}
                </p>
                <p className="text-xs mt-1">
                  {a.medicamentos_prescritos?.length || 0} medicamentos prescritos
                  {a.medicamentos_prescritos?.some(m => m.urgente) && (
                    <span className="ml-2 font-bold" style={{ color: C.red }}>🚨 URGENTE</span>
                  )}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* ── Atenciones de hoy ─────────────────────────────── */}
      {atencionesHoy.length > 0 && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm" style={{ color: C.blue }}>Atenciones de Hoy</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {atencionesHoy.map(a => (
              <div
                key={a.id}
                className="rounded-lg border p-4 cursor-pointer transition-colors hover:bg-accent/10"
                style={{ borderColor: C.border }}
                onClick={() => verDetalleAtencion(a)}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-sm">
                      {a.paciente_nombre}
                      {a.paciente_edad && <span className="font-normal text-xs ml-2" style={{ color: C.textMuted }}>({a.paciente_edad} años)</span>}
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: C.textMuted }}>
                      {horaDeAtencion(a)} · {a.evento}
                    </p>
                    <p className="text-xs mt-1"><strong>Motivo:</strong> {a.motivo_consulta}</p>
                    {a.diagnostico && <p className="text-xs mt-0.5" style={{ color: C.blue }}><strong>Dx:</strong> {a.diagnostico}</p>}
                    {a.medicamentos_prescritos?.length > 0 && (
                      <p className="text-xs mt-1" style={{ color: C.textMuted }}>💊 {a.medicamentos_prescritos.length} medicamento(s)</p>
                    )}
                  </div>
                  <div className="flex flex-col gap-1.5 shrink-0">
                    {a.codigo_triaje && (
                      <span className="px-2 py-0.5 rounded text-xs font-bold text-white" style={{ background: triajeColor(a.codigo_triaje) }}>
                        {a.codigo_triaje === "VERDE" && "🟢"}{a.codigo_triaje === "AMARILLO" && "🟡"}
                        {a.codigo_triaje === "ROJO" && "🔴"}{a.codigo_triaje === "NEGRO" && "⚫"}
                        {" "}{a.codigo_triaje}
                      </span>
                    )}
                    {a.requiere_administracion && !a.administracion_completada && (
                      <Badge variant="warning" className="text-xs">Pendiente admin.</Badge>
                    )}
                    {a.administracion_completada && (
                      <Badge variant="success" className="text-xs">Administrado</Badge>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {/* ── Atenciones anteriores por evento ─────────────── */}
      {atencionesAnteriores.length > 0 && (() => {
        const porEvento = atencionesAnteriores.reduce((acc, a) => {
          const ev = a.evento || "Sin evento";
          if (!acc[ev]) acc[ev] = [];
          acc[ev].push(a);
          return acc;
        }, {});
        return (
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm" style={{ color: C.textMuted }}>Atenciones Anteriores por Evento</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {Object.entries(porEvento).map(([evento, evAtenciones]) => (
                <div key={evento} className="rounded-lg border p-4" style={{ background: C.surface2, borderColor: C.border }}>
                  <div className="flex items-center justify-between mb-3">
                    <div>
                      <p className="font-bold text-sm" style={{ color: C.blue }}>{evento}</p>
                      <p className="text-xs" style={{ color: C.textMuted }}>
                        {evAtenciones.length} atención{evAtenciones.length !== 1 ? "es" : ""} médica{evAtenciones.length !== 1 ? "s" : ""}
                      </p>
                    </div>
                    <span className="text-2xl font-bold px-3 py-1 rounded" style={{ color: C.blue, background: C.surface }}>{evAtenciones.length}</span>
                  </div>
                  <div className="space-y-2 max-h-48 overflow-y-auto">
                    {evAtenciones.slice(0, 5).map(a => (
                      <div
                        key={a.id}
                        className="rounded border p-2.5 cursor-pointer text-xs hover:bg-accent/10 transition-colors"
                        style={{ background: C.surface, borderColor: C.border }}
                        onClick={() => verDetalleAtencion(a)}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex-1 min-w-0">
                            <p className="font-semibold truncate">{a.paciente_nombre}</p>
                            <p className="text-xs mt-0.5 truncate" style={{ color: C.textMuted }}>
                              {fechaCortaAtencion(a)} · {a.diagnostico?.substring(0, 30)}{a.diagnostico?.length > 30 ? "…" : ""}
                            </p>
                          </div>
                          <span className="shrink-0 rounded px-1.5 py-0.5" style={{ background: C.surface2, color: C.textMuted }}>
                            {(a.medico_nombre || a.enfermero_nombre || "N/A").split("@")[0]}
                          </span>
                        </div>
                      </div>
                    ))}
                    {evAtenciones.length > 5 && (
                      <p className="text-center text-xs py-1" style={{ color: C.textMuted }}>+{evAtenciones.length - 5} atenciones más</p>
                    )}
                  </div>
                </div>
              ))}
            </CardContent>
          </Card>
        );
      })()}

      {/* ══════════════════════════════════════════════════ */}
      {/* Modal: Nueva Atención                              */}
      {/* ══════════════════════════════════════════════════ */}
      <Dialog open={modal === "nueva"} onOpenChange={(open) => { if (!open) setModal(null); }}>
        <DialogContent onInteractOutside={(e) => e.preventDefault()} className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Stethoscope size={16} style={{ color: C.blue }} /> Nueva Atención Médica
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-5 py-2">
            <CampoConsentimiento value={form.consentimiento} onChange={v => setForm(f => ({ ...f, consentimiento: v }))} eventoId={form.evento_id} pacienteNombre={form.paciente_nombre} token={usuario?.token} />

            {/* Fecha + Hora */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Fecha de Atención" required>
                <Input type="date" value={form.fecha_atencion || ""} onChange={e => setForm(f => ({ ...f, fecha_atencion: e.target.value }))} />
              </Field>
              <Field label="Hora de Atención">
                <Input type="time" value={form.hora_atencion || ""} onChange={e => setForm(f => ({ ...f, hora_atencion: e.target.value }))} />
              </Field>
            </div>

            {/* Código de Triaje */}
            <div className="space-y-2">
              <Label>Código de Triaje <span className="text-destructive ml-0.5">*</span></Label>
              <div className="grid grid-cols-4 gap-2">
                {TRIAJE.map(t => (
                  <button
                    key={t.codigo}
                    type="button"
                    className="rounded-lg py-2.5 text-xs font-semibold border transition-all"
                    style={{
                      border: form.codigo_triaje === t.codigo ? `2px solid ${t.color}` : `1px solid ${C.border}`,
                      background: form.codigo_triaje === t.codigo ? `${t.color}20` : "transparent",
                      color: form.codigo_triaje === t.codigo ? t.color : C.textMuted,
                    }}
                    onClick={() => setForm(f => ({ ...f, codigo_triaje: t.codigo, es_emergencia: t.codigo === "ROJO" || t.codigo === "NEGRO", tiempo_espera_minutos: t.espera }))}
                  >
                    {t.emoji} {t.label}
                  </button>
                ))}
              </div>
              {form.codigo_triaje && (
                <p className="text-xs" style={{ color: TRIAJE.find(t => t.codigo === form.codigo_triaje)?.color }}>
                  {form.codigo_triaje === "VERDE" && "Leve — puede esperar"}
                  {form.codigo_triaje === "AMARILLO" && "Moderado — atención pronto"}
                  {form.codigo_triaje === "ROJO" && "⚠️ URGENTE — atención inmediata"}
                  {form.codigo_triaje === "NEGRO" && "Sin signos vitales"}
                  {form.tiempo_espera_minutos != null && ` · ⏱️ ${form.tiempo_espera_minutos === 0 ? "INMEDIATO" : `${form.tiempo_espera_minutos} min`}`}
                </p>
              )}
            </div>

            <Separator />

            {/* Paciente */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Nombre del Paciente" required>
                <Input value={form.paciente_nombre || ""} onChange={e => setForm(f => ({ ...f, paciente_nombre: e.target.value }))} placeholder="Juan Pérez" />
              </Field>
              <IdentificacionPaciente form={form} setForm={setForm} onBuscar={buscarPacientePorRut} previas={historialPaciente.length} />
            </div>

            {/* Autocomplete de medicamentos desde el catálogo (adiós tipeos) */}
            <datalist id="dl-catalogo-meds">
              {catalogoMeds.map(n => <option key={n} value={n} />)}
            </datalist>

            {/* ⚠️ Ficha clínica del paciente: alergias visibles ANTES de atender */}
            {pacienteFicha && (pacienteFicha.alergias || pacienteFicha.antecedentes) && (
              <div style={{
                borderRadius: 8, padding: "10px 14px",
                background: pacienteFicha.alergias ? C.redDim : C.surface2,
                border: `1px solid ${pacienteFicha.alergias ? C.red : C.border}`,
              }}>
                {pacienteFicha.alergias && (
                  <div style={{ fontSize: 13, fontWeight: 800, color: C.red }}>⚠️ ALERGIAS: {pacienteFicha.alergias}</div>
                )}
                {pacienteFicha.antecedentes && (
                  <div style={{ fontSize: 12, color: C.textMuted, marginTop: pacienteFicha.alergias ? 4 : 0 }}>
                    Antecedentes: <span style={{ color: C.text }}>{pacienteFicha.antecedentes}</span>
                  </div>
                )}
              </div>
            )}

            <CampoAlergias value={form.alergias} onChange={v => setForm(f => ({ ...f, alergias: v }))} ficha={pacienteFicha} />

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <Field label="Edad">
                <Input type="number" value={form.paciente_edad || ""} onChange={e => setForm(f => ({ ...f, paciente_edad: e.target.value }))} placeholder="35" />
              </Field>
              <Field label="Categoría">
                <select className={selectCls} value={form.categoria_paciente || "Jugador"} onChange={e => setForm(f => ({ ...f, categoria_paciente: e.target.value }))}>
                  <option>Jugador</option><option>Staff</option><option>Voluntario</option>
                </select>
              </Field>
              <Field label="Evento" required>
                <select
                  className={selectCls}
                  value={form.evento || ""}
                  onChange={e => {
                    const ev = eventos.find(ev => ev.nombre_evento === e.target.value);
                    setForm(f => ({ ...f, evento: e.target.value, evento_id: ev?.id || null }));
                  }}
                >
                  {eventos.map(ev => <option key={ev.id} value={ev.nombre_evento}>{ev.nombre_evento}</option>)}
                </select>
              </Field>
            </div>

            <CamposExtra value={form.datos_extra} onChange={d => setForm(f => ({ ...f, datos_extra: d }))} />

            <Separator />

            <SignosVitales form={form} setForm={setForm} />


            {/* Clínico */}
            <PlantillasAtencion usuario={usuario} form={form} onAplicar={p => setForm(f => aplicarPlantilla(f, p))} />

            <Field label="Motivo de Consulta" required>
              <MotivosRapidos value={form.motivo_consulta} onChange={v => setForm(f => ({ ...f, motivo_consulta: v }))} />
              <Textarea className="mt-2" value={form.motivo_consulta || ""} onChange={e => setForm(f => ({ ...f, motivo_consulta: e.target.value }))} placeholder="Descripción del motivo de consulta..." />
            </Field>
            <Field label="Estado general del paciente">
              <Textarea value={form.estado_general || ""} onChange={e => setForm(f => ({ ...f, estado_general: e.target.value }))} placeholder="Ej: vigil, orientado, colaborador, hidratado, sin compromiso de conciencia..." />
            </Field>
            <Field label="Examen físico">
              <Textarea value={form.examen_fisico || ""} onChange={e => setForm(f => ({ ...f, examen_fisico: e.target.value }))} placeholder="Hallazgos del examen físico por segmento / sistema..." />
            </Field>
            <Field label="Diagnóstico">
              <Textarea value={form.diagnostico || ""} onChange={e => setForm(f => ({ ...f, diagnostico: e.target.value }))} placeholder="Diagnóstico médico..." />
            </Field>
            <Field label="Tratamiento">
              <Textarea value={form.tratamiento || ""} onChange={e => setForm(f => ({ ...f, tratamiento: e.target.value }))} placeholder="Tratamiento indicado..." />
            </Field>
            <Field label="Indicaciones para el alta">
              <Textarea value={form.indicaciones_alta || ""} onChange={e => setForm(f => ({ ...f, indicaciones_alta: e.target.value }))} placeholder="Reposo, hidratación, signos de alarma, control con su médico..." />
            </Field>

            <Separator />

            {/* Medicamentos */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Medicamentos Prescritos</p>
                <Button variant="outline" size="sm" onClick={agregarMedicamento}><Plus size={13} /> Agregar</Button>
              </div>
              {(form.medicamentos_prescritos || []).map((med, i) => (
                <div key={i} className="rounded-lg border p-3 space-y-2" style={{ borderColor: C.border, background: med.urgente ? C.redDim : C.surface }}>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <Input placeholder="Medicamento" list="dl-catalogo-meds" value={med.nombre} onChange={e => actualizarMedicamento(i, "nombre", e.target.value)} />
                    <Input placeholder="Dosis" value={med.dosis} onChange={e => actualizarMedicamento(i, "dosis", e.target.value)} />
                    <select className={selectCls} value={med.via} onChange={e => actualizarMedicamento(i, "via", e.target.value)}>
                      <option>Oral</option><option>Intravenosa</option><option>Intramuscular</option><option>Subcutánea</option><option>Tópica</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-3">
                    <CantidadInput value={med.cantidad} onChange={v => actualizarMedicamento(i, "cantidad", v)} />
                    <label className="flex items-center gap-2 text-xs cursor-pointer">
                      <input type="checkbox" checked={med.urgente} onChange={e => actualizarMedicamento(i, "urgente", e.target.checked)} />
                      <span style={{ color: med.urgente ? C.red : C.textMuted }}>Urgente 🚨</span>
                    </label>
                    <Button variant="ghost" size="sm" className="ml-auto" onClick={() => eliminarMedicamento(i)}><X size={13} /> Eliminar</Button>
                  </div>
                </div>
              ))}
            </div>

            {/* Insumos */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold">Insumos Utilizados (del Carro)</p>
                <Button variant="outline" size="sm" onClick={agregarInsumo}><Plus size={13} /> Agregar</Button>
              </div>
              {(form.insumos_medico || []).map((ins, i) => (
                <div key={i} className="flex items-center gap-2 rounded-lg border p-2" style={{ borderColor: C.border }}>
                  <InsumoCombobox className="flex-1" insumos={insumosEvento} value={ins.nombre} onChange={v => actualizarInsumo(i, "nombre", v)} onSelect={it => it.unidad && actualizarInsumo(i, "unidad", it.unidad)} />
                  <CantidadInput value={ins.cantidad} onChange={v => actualizarInsumo(i, "cantidad", v)} />
                  <select className={cn(selectCls, "w-24")} value={ins.unidad} onChange={e => actualizarInsumo(i, "unidad", e.target.value)}>
                    <option>unid.</option><option>ml</option><option>mg</option><option>amp.</option>
                  </select>
                  <Button variant="ghost" size="icon" onClick={() => eliminarInsumo(i)}><X size={13} /></Button>
                </div>
              ))}
            </div>

            <Separator />

            <Field label="Observaciones">
              <Textarea value={form.observaciones || ""} onChange={e => setForm(f => ({ ...f, observaciones: e.target.value }))} placeholder="Observaciones adicionales..." />
            </Field>

            <EstadoPaciente value={form.estado_atencion} onChange={v => setForm(f => ({
              ...f, estado_atencion: v,
              derivacion: v === "derivado" && !f.derivacion?.hora_salida ? { ...(f.derivacion || {}), hora_salida: horaAhora() } : f.derivacion,
            }))} />
            {form.estado_atencion === "derivado" && (
              <CamposDerivacion value={form.derivacion} onChange={d => setForm(f => ({ ...f, derivacion: d }))} />
            )}

            {/* Requiere administración */}
            <label className="flex items-start gap-3 text-sm cursor-pointer">
              <input type="checkbox" className="mt-0.5" checked={form.requiere_administracion} onChange={e => setForm(f => ({ ...f, requiere_administracion: e.target.checked }))} />
              <div>
                <p>Requiere administración por Enfermero/Paramédico</p>
                <p className="text-xs mt-0.5" style={{ color: C.textMuted }}>La atención aparecerá en la lista de pendientes para enfermeros/paramédicos</p>
              </div>
            </label>

            {/* Historial paciente */}
            <CampoVendajes value={form.vendajes} onChange={v => setForm(f => ({ ...f, vendajes: v }))} />
            <HistorialResumen items={historialPaciente} ficha={pacienteFicha} />

            <div className="flex justify-end gap-2 pt-2">
              <Button variant="ghost" onClick={() => setModal(null)} disabled={guardando}>Cancelar</Button>
              <Button variant="teal" onClick={guardarAtencion} loading={guardando}>
                {guardando ? "Guardando..." : "Guardar Atención"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* ══════════════════════════════════════════════════ */}
      {/* Modal: Detalle                                     */}
      {/* ══════════════════════════════════════════════════ */}
      <Dialog open={modal === "detalle"} onOpenChange={(open) => { if (!open) setModal(null); }}>
        <DialogContent onInteractOutside={(e) => e.preventDefault()} className="max-w-xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Detalle de Atención</DialogTitle>
          </DialogHeader>
          {form && (
            <div className="space-y-4 py-2 text-sm">
              <div>
                <p className="font-bold text-base">{form.paciente_nombre}</p>
                {form.paciente_rut && <p style={{ color: C.textMuted }}>RUT: {form.paciente_rut}</p>}
                {form.paciente_pasaporte && <p style={{ color: C.textMuted }}>Pasaporte: {form.paciente_pasaporte}</p>}
                {form.estado_atencion && form.estado_atencion !== "alta" && (
                  <p className="font-semibold" style={{ color: estadoAtencionInfo(form.estado_atencion).color }}>{estadoAtencionInfo(form.estado_atencion).label}</p>
                )}
                {form.paciente_edad && <p style={{ color: C.textMuted }}>Edad: {form.paciente_edad} años</p>}
                <p className="mt-1" style={{ color: C.textMuted }}>
                  {form.evento} · {fechaCortaAtencion(form)} {horaDeAtencion(form)}
                </p>
                <p style={{ color: C.textMuted }}>Médico: {form.medico_nombre}</p>
              </div>
              <Separator />
              {(form.alergias || form.derivacion || Object.keys(form.datos_extra || {}).length > 0) && (
                <div className="rounded-lg p-3 text-xs space-y-1" style={{ background: C.surface2 }}>
                  {form.alergias && <p><strong style={{ color: form.alergias === SIN_ALERGIAS ? C.textMuted : C.red }}>Alergias:</strong> {form.alergias}</p>}
                  {Object.entries(form.datos_extra || {}).map(([k, v]) => <p key={k}><strong>{etiquetaCampo(k)}:</strong> {String(v)}</p>)}
                  {form.derivacion && <p><strong style={{ color: "#3b82f6" }}>Derivación:</strong> {resumenDerivacion(form.derivacion) || "registrada"}</p>}
                </div>
              )}
              <div><p className="font-semibold mb-1">Motivo de Consulta</p><p>{form.motivo_consulta}</p></div>
              {form.estado_general && <div><p className="font-semibold mb-1">Estado general</p><p>{form.estado_general}</p></div>}
              {form.examen_fisico && <div><p className="font-semibold mb-1">Examen físico</p><p>{form.examen_fisico}</p></div>}
              {form.glicemia_capilar != null && <div><p className="font-semibold mb-1">Glicemia capilar</p><p>{form.glicemia_capilar} mg/dL</p></div>}
              {form.diagnostico  && <div><p className="font-semibold mb-1">Diagnóstico</p><p>{form.diagnostico}</p></div>}
              {form.tratamiento  && <div><p className="font-semibold mb-1">Tratamiento</p><p>{form.tratamiento}</p></div>}
              {form.indicaciones_alta && <div><p className="font-semibold mb-1">Indicaciones para el alta</p><p>{form.indicaciones_alta}</p></div>}
              {form.medicamentos_prescritos?.length > 0 && (
                <div>
                  <p className="font-semibold mb-2">Medicamentos Prescritos</p>
                  {form.medicamentos_prescritos.map((m, i) => (
                    <div key={i} className="rounded-lg p-2.5 mb-2" style={{ background: m.urgente ? C.redDim : C.surface2 }}>
                      <p className="font-semibold">{m.nombre} - {m.dosis}{m.urgente && <span className="ml-2" style={{ color: C.red }}>🚨 URGENTE</span>}</p>
                      <p style={{ color: C.textMuted }}>Vía: {m.via} · Cantidad: {m.cantidad}</p>
                    </div>
                  ))}
                </div>
              )}
              {form.insumos_medico?.length > 0 && (
                <div>
                  <p className="font-semibold mb-1">Insumos Utilizados</p>
                  {form.insumos_medico.map((ins, i) => <p key={i} style={{ color: C.textMuted }}>• {ins.nombre} - {ins.cantidad} {ins.unidad}</p>)}
                </div>
              )}
              {form.observaciones && <div><p className="font-semibold mb-1">Observaciones</p><p>{form.observaciones}</p></div>}
              <div className="rounded-lg p-3" style={{ background: C.surface2 }}>
                <p className="font-semibold mb-1 text-xs uppercase tracking-wide" style={{ color: C.textMuted }}>Estado de Administración</p>
                {form.requiere_administracion
                  ? form.administracion_completada
                    ? <Badge variant="success">✅ Administrado</Badge>
                    : <Badge variant="warning">⏳ Pendiente de administración</Badge>
                  : <span style={{ color: C.textMuted }}>No requiere administración</span>
                }
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <IngresoRapido abierto={rapido} onCerrar={() => setRapido(false)} usuario={usuario} eventos={eventos} eventoActual={eventoActual} onGuardado={() => cargarDatos()} />
    </div>
  );
}
