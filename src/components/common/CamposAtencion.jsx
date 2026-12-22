import { useState, useEffect, useMemo, useRef } from "react";
import { C } from "../../config/theme";
import { sb } from "../../config/supabase";
import { Label } from "../ui/label";
import { Input } from "../ui/input";
import { Button } from "../ui/button";
import { Field, selectCls } from "./FormControls";
import { getIndustria } from "../../config/permisos";
import { normIdent, formatearRut, propsCampoRut } from "../../config/pacientes";
import { TEXTO_VERBAL, TEXTO_URGENCIA, textoEscrito, VERSION_TEXTOS } from "../../config/textosConsentimiento";
import { FirmaPantalla } from "./FirmaPantalla";
import { FirmaPorQR } from "./FirmaPorQR";

/* ════════════════════════════════════════════════════════════
   Campos compartidos por los formularios de atención médica y
   de enfermería/paramédicos: estado del paciente, identificación
   (RUT o pasaporte) y lista de insumos reales del evento.
   ════════════════════════════════════════════════════════════ */

export const ESTADOS_ATENCION = [
  { id: "alta",      label: "Atendido",  desc: "La atención terminó: no pasa a la Cola de Triaje",        color: "#10b981" },
  { id: "en_espera", label: "En espera", desc: "Queda en la Cola de Triaje hasta que un médico lo atienda", color: "#f59e0b" },
  { id: "derivado",  label: "Derivado",  desc: "Fue trasladado a un centro asistencial",                   color: "#3b82f6" },
];

export const estadoAtencionInfo = (id) =>
  ESTADOS_ATENCION.find(e => e.id === id) ||
  (id === "en_atencion"
    ? { id, label: "En atención", desc: "Un médico lo está atendiendo", color: "#8b5cf6" }
    : ESTADOS_ATENCION[0]);

/** ¿Cómo queda el paciente al guardar? */
export function EstadoPaciente({ value, onChange }) {
  const actual = value || "alta";
  return (
    <div className="space-y-2">
      <Label>¿Cómo queda el paciente?</Label>
      <div className="grid grid-cols-3 gap-2">
        {ESTADOS_ATENCION.map(e => (
          <button
            key={e.id}
            type="button"
            className="rounded-lg py-2.5 text-xs font-semibold border transition-all"
            style={{
              border: actual === e.id ? `2px solid ${e.color}` : `1px solid ${C.border}`,
              background: actual === e.id ? `${e.color}20` : "transparent",
              color: actual === e.id ? e.color : C.textMuted,
            }}
            onClick={() => onChange(e.id)}
          >
            {e.label}
          </button>
        ))}
      </div>
      <p className="text-xs" style={{ color: C.textMuted }}>{estadoAtencionInfo(actual).desc}</p>
    </div>
  );
}

/** RUT o pasaporte, con búsqueda de atenciones previas al escribir. */
export function IdentificacionPaciente({ form, setForm, onBuscar, previas = 0 }) {
  const esPasaporte = form.tipo_identificacion === "pasaporte";
  const campo = esPasaporte ? "paciente_pasaporte" : "paciente_rut";
  return (
    <Field label={esPasaporte ? "Pasaporte" : "RUT"}>
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="flex gap-1 shrink-0">
          {["rut", "pasaporte"].map(tipo => (
            <Button
              key={tipo}
              type="button"
              size="sm"
              variant={(form.tipo_identificacion || "rut") === tipo ? "teal" : "outline"}
              onClick={() => { setForm(f => ({ ...f, tipo_identificacion: tipo, paciente_rut: "", paciente_pasaporte: "" })); onBuscar("", tipo); }}
            >
              {tipo === "rut" ? "RUT" : "Pasap."}
            </Button>
          ))}
        </div>
        <Input
          value={form[campo] || ""}
          onChange={e => { const v = e.target.value; setForm(f => ({ ...f, [campo]: v })); onBuscar(v, esPasaporte ? "pasaporte" : "rut"); }}
          onBlur={esPasaporte ? undefined : e => { const f2 = formatearRut(e.target.value); if (f2 !== e.target.value) setForm(f => ({ ...f, paciente_rut: f2 })); }}
          placeholder={esPasaporte ? "AB1234567" : "12.345.678-9"}
          aria-label={esPasaporte ? "Pasaporte del paciente" : "RUT del paciente"}
          className="flex-1"
          {...(esPasaporte ? { autoCapitalize: "characters", autoCorrect: "off", spellCheck: false } : propsCampoRut)}
        />
      </div>
      {previas > 0 && (
        <p className="text-xs text-green-400 mt-1">✓ {previas} atención{previas > 1 ? "es" : ""} previa{previas > 1 ? "s" : ""}</p>
      )}
    </Field>
  );
}

/** Insumos reales de carros y bolsos. Si el evento tiene contenedores asignados, solo esos.
    Devuelve [{ nombre, stock, unidad }] ordenado por nombre. */
export function useInsumosEvento(evento, token) {
  const [filas, setFilas] = useState([]);
  useEffect(() => {
    let vivo = true;
    sb("contenedores_medicamentos?deleted_at=is.null&select=nombre,nombre_insumo,stock,unidad", { _silent: true }, token)
      .then(d => { if (vivo && Array.isArray(d)) setFilas(d); });
    return () => { vivo = false; };
  }, [token]);

  return useMemo(() => {
    const asignados = new Set([
      ...(Array.isArray(evento?.carros_asignados) ? evento.carros_asignados : []),
      ...(Array.isArray(evento?.bolsos_asignados) ? evento.bolsos_asignados : []),
    ]);
    const delEvento = asignados.size > 0 ? filas.filter(f => asignados.has(f.nombre)) : [];
    const base = delEvento.length > 0 ? delEvento : filas;
    const porNombre = new Map();
    for (const f of base) {
      const nombre = (f.nombre_insumo || "").trim();
      if (!nombre) continue;
      const previo = porNombre.get(nombre) || { nombre, stock: 0, unidad: f.unidad || "" };
      previo.stock += Number(f.stock) || 0;
      porNombre.set(nombre, previo);
    }
    return [...porNombre.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  }, [filas, evento]);
}

/** <datalist> para autocompletar el nombre del insumo con su stock a la vista. */
export function DatalistInsumos({ id, insumos }) {
  return (
    <datalist id={id}>
      {insumos.map(i => (
        <option key={i.nombre} value={i.nombre} label={`stock ${i.stock}${i.unidad ? " " + i.unidad : ""}`} />
      ))}
    </datalist>
  );
}

/* ════════════════════════════════════════════════════════════
   Turno en terreno: piezas para registrar más rápido
   ════════════════════════════════════════════════════════════ */

export const TRIAJE_OPCIONES = [
  { codigo: "VERDE",    color: "#10b981", emoji: "🟢", espera: 60,   desc: "Leve — puede esperar" },
  { codigo: "AMARILLO", color: "#f59e0b", emoji: "🟡", espera: 30,   desc: "Moderado — atención pronto" },
  { codigo: "ROJO",     color: "#ef4444", emoji: "🔴", espera: 0,    desc: "URGENTE — atención inmediata" },
  { codigo: "NEGRO",    color: "#374151", emoji: "⚫", espera: null, desc: "Sin signos vitales" },
];

export const SIN_ALERGIAS = "Sin alergias conocidas";

/** Industria elegida en Configuración (define motivos frecuentes y campos extra). */
export const industriaActual = () => {
  let key = null;
  try { key = localStorage.getItem("industriaKey"); } catch (_) {}
  return getIndustria(key);
};

const incluye = (texto, parte) => (texto || "").toLowerCase().includes(parte.toLowerCase());

/** Agrega o quita un motivo frecuente del texto libre. */
export function alternarMotivo(texto, motivo) {
  const partes = (texto || "").split(",").map(p => p.trim()).filter(Boolean);
  const i = partes.findIndex(p => p.toLowerCase() === motivo.toLowerCase());
  if (i >= 0) partes.splice(i, 1); else partes.push(motivo);
  return partes.join(", ");
}

/** Motivos frecuentes de la industria: un toque en vez de escribir. */
export function MotivosRapidos({ value, onChange, industria }) {
  const ind = industria || industriaActual();
  return (
    <div className="flex flex-wrap gap-1.5">
      {(ind.tipos_atencion || []).map(m => {
        const activo = incluye(value, m);
        return (
          <button
            key={m}
            type="button"
            className="rounded-full px-2.5 py-1 text-xs border transition-all"
            style={{
              border: `1px solid ${activo ? C.accent : C.border}`,
              background: activo ? C.accentDim : "transparent",
              color: activo ? C.accent : C.textMuted,
              fontWeight: activo ? 600 : 400,
            }}
            onClick={() => onChange(alternarMotivo(value, m))}
          >
            {m}
          </button>
        );
      })}
    </div>
  );
}

/** Nombre que ve el usuario para un campo de datos_extra. La clave guardada no cambia
    (así las atenciones antiguas siguen leyéndose): solo cambia la etiqueta.
    "Número de dorsal" se muestra como "N° de competidor" porque en ciclismo el número
    va en la bicicleta, no en un dorsal (pedido de Alfredo, 22-dic-2026). */
export const ETIQUETAS_CAMPO = { "Número de dorsal": "N° de competidor" };
export const etiquetaCampo = (clave) => ETIQUETAS_CAMPO[clave] || clave;

/** Campos propios de la industria (n° de competidor, disciplina, empresa contratista…). Se guardan en datos_extra. */
export function CamposExtra({ value, onChange, industria }) {
  const ind = industria || industriaActual();
  // No repetir lo que el formulario ya pide
  const campos = (ind.campos_extra || []).filter(c => !/^rut\b/i.test(c) && !/^edad$/i.test(c));
  if (campos.length === 0) return null;
  const datos = value || {};
  return (
    <div className={`grid gap-4 grid-cols-1 ${campos.length > 1 ? "sm:grid-cols-2" : ""}`}>
      {campos.map(c => (
        <Field key={c} label={etiquetaCampo(c)}>
          <Input value={datos[c] || ""} onChange={e => onChange({ ...datos, [c]: e.target.value })} />
        </Field>
      ))}
    </div>
  );
}

/** Quita los campos vacíos antes de guardar. */
export const limpiarExtra = (obj) =>
  Object.fromEntries(Object.entries(obj || {}).map(([k, v]) => [k, String(v ?? "").trim()]).filter(([, v]) => v));

/** Alergias: se preguntan al ingresar. Si el paciente ya tiene ficha, se traen de ahí. */
export function CampoAlergias({ value, onChange, ficha }) {
  const deFicha = ficha?.alergias || "";
  useEffect(() => {
    if (deFicha && !value) onChange(deFicha);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deFicha]);
  return (
    <Field label="Alergias">
      <div className="flex gap-2">
        <Input value={value || ""} onChange={e => onChange(e.target.value)} placeholder="Ej: penicilina, AINEs, látex" />
        <Button type="button" size="sm" variant={value === SIN_ALERGIAS ? "teal" : "outline"} className="shrink-0"
          onClick={() => onChange(value === SIN_ALERGIAS ? "" : SIN_ALERGIAS)}>
          Sin alergias
        </Button>
      </div>
    </Field>
  );
}

const CAMPOS_VITALES = ["presion_sistolica", "presion_diastolica", "frecuencia_cardiaca", "temperatura", "saturacion_oxigeno", "frecuencia_respiratoria", "glicemia_capilar"];
export const tieneSignosVitales = (form) => CAMPOS_VITALES.some(c => form?.[c] !== undefined && form?.[c] !== null && String(form[c]).trim() !== "");
export const triajeExigeVitales = (codigo) => codigo === "ROJO" || codigo === "AMARILLO";
/** En rojo y amarillo se espera al menos un signo vital (salvo que el paciente quede "en espera"). */
export const faltanSignosVitales = (form) =>
  triajeExigeVitales(form?.codigo_triaje) && form?.estado_atencion !== "en_espera" && !tieneSignosVitales(form);

/** Signos vitales: abiertos en rojo y amarillo, plegados en verde. */
export function SignosVitales({ form, setForm }) {
  const [abierto, setAbierto] = useState(false);
  const exigido = triajeExigeVitales(form.codigo_triaje);
  const visible = abierto || exigido || tieneSignosVitales(form);
  const set = (campo) => (e) => setForm(f => ({ ...f, [campo]: e.target.value }));

  if (!visible) {
    return (
      <button type="button" onClick={() => setAbierto(true)}
        className="w-full rounded-lg border border-dashed py-2.5 text-xs font-semibold"
        style={{ borderColor: C.border, color: C.textMuted }}>
        + Agregar signos vitales
      </button>
    );
  }
  return (
    <div className="rounded-lg border p-4 space-y-3" style={{ borderColor: exigido && !tieneSignosVitales(form) ? "#f59e0b" : C.border }}>
      <p className="text-sm font-semibold" style={{ color: C.blue }}>
        Signos Vitales
        {exigido && <span className="ml-2 text-xs font-normal" style={{ color: "#f59e0b" }}>recomendados en rojo y amarillo</span>}
      </p>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <div className="space-y-1.5 col-span-2 sm:col-span-1">
          <Label>Presión Arterial (mmHg)</Label>
          <div className="flex items-center gap-1.5">
            <Input type="number" placeholder="120" className="w-20" value={form.presion_sistolica || ""} onChange={set("presion_sistolica")} />
            <span className="text-muted-foreground">/</span>
            <Input type="number" placeholder="80" className="w-20" value={form.presion_diastolica || ""} onChange={set("presion_diastolica")} />
          </div>
        </div>
        <Field label="Frec. Cardíaca (lpm)">
          <Input type="number" placeholder="72" value={form.frecuencia_cardiaca || ""} onChange={set("frecuencia_cardiaca")} />
        </Field>
        <Field label="Temperatura (°C)">
          <Input type="number" step="0.1" placeholder="36.5" value={form.temperatura || ""} onChange={set("temperatura")} />
        </Field>
        <Field label="Sat. Oxígeno (%)">
          <Input type="number" placeholder="98" value={form.saturacion_oxigeno || ""} onChange={set("saturacion_oxigeno")} />
        </Field>
        <Field label="Frec. Respiratoria (rpm)">
          <Input type="number" placeholder="16" value={form.frecuencia_respiratoria || ""} onChange={set("frecuencia_respiratoria")} />
        </Field>
        <Field label="Glicemia capilar (mg/dL)">
          <Input type="number" placeholder="95" value={form.glicemia_capilar || ""} onChange={set("glicemia_capilar")} />
        </Field>
      </div>
    </div>
  );
}

export const MEDIOS_DERIVACION = ["Ambulancia", "Vehículo particular", "Vehículo del evento", "Por sus medios"];
export const horaAhora = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};
/** Devuelve la derivación lista para guardar, o null si no hay ningún dato. */
export const limpiarDerivacion = (d) => {
  const limpio = limpiarExtra(d);
  return Object.keys(limpio).length > 0 ? limpio : null;
};
export const resumenDerivacion = (d) => {
  if (!d) return "";
  return [d.destino && `a ${d.destino}`, d.medio && `en ${d.medio.toLowerCase()}`, d.hora_salida && `salida ${d.hora_salida}`, d.acompanante && `acompaña ${d.acompanante}`]
    .filter(Boolean).join(" · ");
};

/** Derivación: destino, hora de salida, medio y quién acompaña. */
export function CamposDerivacion({ value, onChange }) {
  const d = value || {};
  const set = (campo) => (e) => onChange({ ...d, [campo]: e.target.value });
  return (
    <div className="rounded-lg border p-4 space-y-3" style={{ borderColor: "#3b82f6" }}>
      <p className="text-sm font-semibold" style={{ color: "#3b82f6" }}>Derivación</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Destino">
          <Input value={d.destino || ""} onChange={set("destino")} placeholder="Centro asistencial" />
        </Field>
        <Field label="Hora de salida">
          <Input type="time" value={d.hora_salida || ""} onChange={set("hora_salida")} />
        </Field>
        <Field label="Medio de traslado">
          <select className={selectCls} value={d.medio || ""} onChange={set("medio")}>
            <option value="">—</option>
            {MEDIOS_DERIVACION.map(m => <option key={m}>{m}</option>)}
          </select>
        </Field>
        <Field label="Quién acompaña">
          <Input value={d.acompanante || ""} onChange={set("acompanante")} placeholder="Nombre y relación" />
        </Field>
      </div>
    </div>
  );
}

/** Plantillas de atención definidas por el equipo: un toque llena diagnóstico, tratamiento e insumos. */
export function PlantillasAtencion({ usuario, form, onAplicar }) {
  const [plantillas, setPlantillas] = useState([]);
  const [nombre, setNombre] = useState(null);     // null = cerrado; string = nombre en edición
  const [guardando, setGuardando] = useState(false);
  const puedeEditar = usuario?.rol === "admin" || usuario?.profesion === "Médico";

  const cargar = () =>
    sb("plantillas_atencion?activa=eq.true&order=nombre", { _silent: true }, usuario?.token)
      .then(d => { if (Array.isArray(d)) setPlantillas(d); });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { cargar(); }, []);

  const guardar = async () => {
    const limpio = (nombre || "").trim();
    if (limpio.length < 2) return;
    setGuardando(true);
    try {
      const res = await sb("plantillas_atencion", {
        method: "POST",
        body: JSON.stringify({
          nombre: limpio,
          motivo_consulta: form.motivo_consulta || null,
          diagnostico: form.diagnostico || null,
          tratamiento: form.tratamiento || null,
          observaciones: form.observaciones || null,
          insumos: (form.insumos_medico || []).filter(i => i.nombre?.trim()),
        }),
      }, usuario?.token);
      if (res) { setNombre(null); await cargar(); }
    } finally { setGuardando(false); }
  };

  const quitar = async (p) => {
    const res = await sb(`plantillas_atencion?id=eq.${p.id}`, { method: "PATCH", body: JSON.stringify({ activa: false }) }, usuario?.token);
    if (res) cargar();
  };

  if (plantillas.length === 0 && !puedeEditar) return null;

  return (
    <div className="space-y-2">
      <Label>Plantillas</Label>
      <div className="flex flex-wrap gap-1.5 items-center">
        {plantillas.map(p => (
          <span key={p.id} className="inline-flex items-center rounded-full border text-xs" style={{ borderColor: C.border }}>
            <button type="button" className="px-2.5 py-1 font-semibold" style={{ color: C.text }} onClick={() => onAplicar(p)}>
              {p.nombre}
            </button>
            {puedeEditar && (
              <button type="button" aria-label={`Quitar plantilla ${p.nombre}`} className="pr-2 pl-0.5" style={{ color: C.textMuted }} onClick={() => quitar(p)}>×</button>
            )}
          </span>
        ))}
        {plantillas.length === 0 && (
          <span className="text-xs" style={{ color: C.textMuted }}>Aún no hay plantillas. Llena una atención típica y guárdala como plantilla.</span>
        )}
        {puedeEditar && nombre === null && (
          <button type="button" className="rounded-full border border-dashed px-2.5 py-1 text-xs" style={{ borderColor: C.border, color: C.textMuted }} onClick={() => setNombre("")}>
            + Guardar esta como plantilla
          </button>
        )}
      </div>
      {puedeEditar && nombre !== null && (
        <div className="flex gap-2">
          <Input value={nombre} onChange={e => setNombre(e.target.value)} placeholder="Nombre de la plantilla (ej: Esguince de tobillo)" maxLength={60} />
          <Button type="button" size="sm" variant="teal" disabled={guardando || nombre.trim().length < 2} onClick={guardar}>Guardar</Button>
          <Button type="button" size="sm" variant="outline" onClick={() => setNombre(null)}>Cancelar</Button>
        </div>
      )}
    </div>
  );
}

/* ── Autocompletar insumos ─────────────────────────────────────
   Búsqueda sin tildes ni mayúsculas, por todas las palabras
   escritas (en cualquier orden), con stock visible. Elegir una
   opción fija el nombre exacto del catálogo (evita duplicados
   por escritura distinta). Se puede escribir un insumo libre. */
const norm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export function InsumoCombobox({ value, onChange, onSelect, insumos, placeholder = "Buscar insumo…", className }) {
  const [abierto, setAbierto] = useState(false);
  const [activo, setActivo] = useState(0);
  const cajaRef = useRef(null);

  const opciones = useMemo(() => {
    const palabras = norm(value).split(/\s+/).filter(Boolean);
    const lista = palabras.length
      ? insumos.filter(i => { const n = norm(i.nombre); return palabras.every(w => n.includes(w)); })
      : insumos;
    // primero los que empiezan con lo escrito, luego el resto
    const q = norm(value);
    return [...lista].sort((a, b) => (norm(b.nombre).startsWith(q) ? 1 : 0) - (norm(a.nombre).startsWith(q) ? 1 : 0)).slice(0, 30);
  }, [value, insumos]);

  useEffect(() => { setActivo(0); }, [value]);
  useEffect(() => {
    const fuera = (e) => { if (cajaRef.current && !cajaRef.current.contains(e.target)) setAbierto(false); };
    document.addEventListener("mousedown", fuera);
    return () => document.removeEventListener("mousedown", fuera);
  }, []);

  const elegir = (ins) => {
    onChange(ins.nombre);
    onSelect?.(ins);
    setAbierto(false);
  };

  const onKeyDown = (e) => {
    if (!abierto && (e.key === "ArrowDown" || e.key === "ArrowUp")) { setAbierto(true); return; }
    if (!abierto) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActivo(a => Math.min(a + 1, opciones.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActivo(a => Math.max(a - 1, 0)); }
    else if (e.key === "Enter" && opciones[activo]) { e.preventDefault(); elegir(opciones[activo]); }
    else if (e.key === "Escape") setAbierto(false);
  };

  return (
    <div ref={cajaRef} className={className} style={{ position: "relative" }}>
      <Input
        placeholder={placeholder}
        value={value || ""}
        autoComplete="off"
        onFocus={() => setAbierto(true)}
        onChange={e => { onChange(e.target.value); setAbierto(true); }}
        onKeyDown={onKeyDown}
      />
      {abierto && (
        <div style={{
          position: "absolute", zIndex: 60, left: 0, right: 0, top: "100%", marginTop: 4,
          maxHeight: 220, overflowY: "auto", background: C.surface, border: `1px solid ${C.border}`,
          borderRadius: 8, boxShadow: "0 8px 24px rgba(0,0,0,.25)",
        }}>
          {opciones.length === 0 ? (
            <div style={{ padding: "8px 12px", fontSize: 12, color: C.textMuted }}>
              Sin coincidencias en el carro/bolso del evento{value ? " — se registrará como insumo libre" : ""}
            </div>
          ) : opciones.map((ins, idx) => (
            <div
              key={ins.nombre}
              onMouseDown={(e) => { e.preventDefault(); elegir(ins); }}
              onMouseEnter={() => setActivo(idx)}
              style={{
                padding: "8px 12px", fontSize: 13, cursor: "pointer", display: "flex", justifyContent: "space-between", gap: 8,
                background: idx === activo ? C.surface2 : "transparent", color: C.text,
              }}
            >
              <span>{ins.nombre}</span>
              <span style={{ fontSize: 11, color: ins.stock > 0 ? C.textMuted : C.red, whiteSpace: "nowrap" }}>
                stock {ins.stock}{ins.unidad ? " " + ins.unidad : ""}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Aplica una plantilla al formulario sin pisar lo que el profesional ya escribió. */
export function aplicarPlantilla(form, p) {
  const insumosActuales = (form.insumos_medico || []).filter(i => i.nombre?.trim());
  return {
    ...form,
    motivo_consulta: form.motivo_consulta?.trim() ? form.motivo_consulta : (p.motivo_consulta || ""),
    diagnostico:     form.diagnostico?.trim()     ? form.diagnostico     : (p.diagnostico || ""),
    tratamiento:     form.tratamiento?.trim()     ? form.tratamiento     : (p.tratamiento || ""),
    observaciones:   form.observaciones?.trim()   ? form.observaciones   : (p.observaciones || ""),
    insumos_medico:  insumosActuales.length > 0 ? form.insumos_medico : (Array.isArray(p.insumos) ? p.insumos.map(i => ({ ...i })) : []),
  };
}

/* ── Cantidad editable ─────────────────────────────────────────
   Permite borrar y escribir libremente (antes el campo volvía a
   "1" al vaciarlo). Al salir del campo queda como entero ≥ 1. */
export function CantidadInput({ value, onChange, className = "w-20", placeholder = "Cant." }) {
  return (
    <Input
      type="text"
      inputMode="numeric"
      className={className}
      placeholder={placeholder}
      value={value ?? ""}
      onChange={e => onChange(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))}
      onFocus={e => e.target.select()}
      onBlur={() => onChange(String(Math.max(1, parseInt(value, 10) || 1)))}
    />
  );
}


/* ── Vendajes (tape, coban…) ───────────────────────────────────
   Casi nunca se usa un rollo entero en un paciente: en la atención
   solo se marca el tipo de vendaje, sin cantidad. El gasto se cuenta
   por rollo al cerrar el evento (pestaña Reportes → Rollos usados). */
export const TIPOS_VENDAJE = ["Tape rígido", "Kinesiotape", "Coban", "Venda elástica"];

export function CampoVendajes({ value = [], onChange }) {
  const sel = Array.isArray(value) ? value : [];
  const alternar = (t) => onChange(sel.includes(t) ? sel.filter(x => x !== t) : [...sel, t]);
  return (
    <Field label="Vendaje usado (sin cantidad)">
      <div className="flex flex-wrap gap-1.5">
        {TIPOS_VENDAJE.map(t => {
          const activo = sel.includes(t);
          return (
            <button key={t} type="button" aria-pressed={activo} onClick={() => alternar(t)}
              style={{ minHeight: 36, padding: "4px 10px", borderRadius: 4, fontSize: 13, border: `1px solid ${activo ? C.accent : C.border}`, background: activo ? C.accentDim : "transparent", color: activo ? C.accent : C.textMuted, fontWeight: activo ? 600 : 400 }}>
              {t}
            </button>
          );
        })}
      </div>
    </Field>
  );
}

/* ── Consentimiento del paciente (Ley 21.719) ─────────────────
   No bloquea la atención: es un aviso que se mantiene visible hasta
   que el profesional marca cómo consintió el paciente (verbal, firma
   para procedimientos, o urgencia sin consentimiento). Si se guarda sin
   marcarlo, queda registrado como "pendiente". */
export const CONSENTIMIENTO_INICIAL = { modalidad: "verbal", otorgado: false, quien: "paciente", tutor: "", procedimiento: "", firma_png: null, solicitud_id: null };

export const consentimientoListo = (c) => {
  if (!c) return false;
  if (c.modalidad === "urgencia") return true;
  if (c.modalidad === "escrito") return !!c.firma_png && !!(c.procedimiento || "").trim();
  return !!c.otorgado;
};
export const faltaConsentimiento = (form) => !consentimientoListo(form?.consentimiento);

const textoDe = (c) => c.modalidad === "escrito" ? textoEscrito(c.procedimiento) : c.modalidad === "urgencia" ? TEXTO_URGENCIA : TEXTO_VERBAL;

export function CampoConsentimiento({ value, onChange, eventoId, pacienteNombre, token }) {
  const c = { ...CONSENTIMIENTO_INICIAL, ...(value || {}) };
  const listo = consentimientoListo(c);
  const set = (cambios) => onChange({ ...c, ...cambios });
  const opcion = (id, txt) => (
    <button key={id} type="button" aria-pressed={c.modalidad === id} onClick={() => set({ modalidad: id })}
      style={{ minHeight: 36, padding: "4px 10px", borderRadius: 4, fontSize: 13, border: `1px solid ${c.modalidad === id ? C.accent : C.border}`, background: c.modalidad === id ? C.accentDim : C.surface, color: c.modalidad === id ? C.accent : C.text, fontWeight: c.modalidad === id ? 600 : 400 }}>
      {txt}
    </button>
  );
  const fuerte = c.modalidad === "escrito" && !listo;
  return (
    <section aria-label="Consentimiento del paciente" style={{ border: `1px solid ${listo ? C.border : (fuerte ? C.red : C.yellow)}`, borderRadius: 4, background: listo ? C.surface : (fuerte ? C.redDim : C.yellowDim), padding: "10px 12px", display: "flex", flexDirection: "column", gap: 10 }}>
      <p role={listo ? undefined : "alert"} style={{ margin: 0, fontSize: 14, fontWeight: 600, color: listo ? C.green : (fuerte ? C.red : C.yellow) }}>
        {listo ? "Consentimiento registrado" : fuerte ? "Este procedimiento necesita la firma del paciente" : "Pregúntale al paciente si acepta la atención y el registro de sus datos"}
      </p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {opcion("verbal", "Verbal")}{opcion("escrito", "Procedimiento con firma")}{opcion("urgencia", "Urgencia, sin consentimiento")}
      </div>

      {c.modalidad === "verbal" && (
        <label style={{ display: "flex", gap: 10, alignItems: "flex-start", fontSize: 14, color: C.text, cursor: "pointer" }}>
          <input type="checkbox" checked={!!c.otorgado} onChange={e => set({ otorgado: e.target.checked })} style={{ width: 20, height: 20, marginTop: 1 }} />
          <span>{TEXTO_VERBAL}</span>
        </label>
      )}

      {c.modalidad === "escrito" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <Input value={c.procedimiento} onChange={e => set({ procedimiento: e.target.value })} placeholder="Procedimiento (ej: sutura de herida en ceja)" />
          <p style={{ margin: 0, fontSize: 13, color: C.textMuted }}>{textoEscrito(c.procedimiento)}</p>
          {c.firma_png
            ? <div style={{ display: "flex", alignItems: "center", gap: 10 }}><img src={c.firma_png} alt="Firma del paciente" style={{ height: 60, background: "#fff", border: `1px solid ${C.border}` }} /><button type="button" onClick={() => set({ firma_png: null, solicitud_id: null })} style={{ border: "none", background: "none", color: C.accent, fontWeight: 600 }}>Firmar de nuevo</button></div>
            : <>
                <FirmaPantalla onChange={png => set({ firma_png: png })} />
                <FirmaPorQR texto={textoEscrito(c.procedimiento)} version={VERSION_TEXTOS} procedimiento={c.procedimiento} pacienteNombre={pacienteNombre} eventoId={eventoId} token={token}
                  onFirmado={({ solicitud_id, firma_png }) => set({ firma_png, solicitud_id })} />
              </>}
        </div>
      )}

      {c.modalidad === "urgencia" && <p style={{ margin: 0, fontSize: 13, color: C.textMuted }}>{TEXTO_URGENCIA}</p>}

      {c.modalidad !== "urgencia" && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 13, color: C.textMuted }}>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input type="checkbox" checked={c.quien === "tutor"} onChange={e => set({ quien: e.target.checked ? "tutor" : "paciente" })} />
            Consiente un tutor
          </label>
          {c.quien === "tutor" && <Input value={c.tutor || ""} onChange={e => set({ tutor: e.target.value })} placeholder="Nombre del tutor" style={{ maxWidth: 240 }} />}
        </div>
      )}
    </section>
  );
}

/** Registra el consentimiento después de guardar la atención. Si falla no bloquea la atención. */
export async function guardarConsentimiento(form, token) {
  const avisarFallo = () => {
    if (typeof window !== "undefined" && window.__toastError) {
      window.__toastError("La atención se guardó, pero el CONSENTIMIENTO NO quedó registrado. Abre la atención y repite el consentimiento, o déjalo anotado en observaciones y avisa al administrador.");
    }
  };
  try {
    const c = { ...CONSENTIMIENTO_INICIAL, ...(form?.consentimiento || {}) };
    const listo = consentimientoListo(c);
    const ident = normIdent(form?.tipo_identificacion === "pasaporte" ? form?.paciente_pasaporte : form?.paciente_rut);
    // Sin señal sb() lo deja en la cola offline, justo detrás de su atención, y lo envía al reconectar.
    const res = await sb("consentimientos", {
      method: "POST",
      _sinAviso: true,
      body: JSON.stringify({
        identificacion: ident || null,
        evento_id: form?.evento_id || null,
        modalidad: c.modalidad,
        otorgado: listo && c.modalidad !== "urgencia",
        quien_firma: !listo ? "pendiente" : c.modalidad === "urgencia" ? "urgencia" : (c.quien === "tutor" ? "tutor" : "paciente"),
        nombre_tutor: c.quien === "tutor" ? (c.tutor || "").trim() || null : null,
        procedimiento: c.modalidad === "escrito" ? (c.procedimiento || "").trim() || null : null,
        texto: textoDe(c),
        texto_version: VERSION_TEXTOS,
        firma_png: c.modalidad === "escrito" ? c.firma_png : null,
        solicitud_id: c.solicitud_id || null,
      }),
    }, token);
    if (!res) { avisarFallo(); return false; }
    return true;
  } catch (_) {
    avisarFallo();
    return false;
  }
}
