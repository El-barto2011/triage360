import { useEffect, useMemo, useState } from "react";
import { ScanLine, Keyboard } from "lucide-react";
import { C, S, Icon } from "../../config/theme";
import { sb } from "../../config/supabase";
import { leerCodigo } from "../../config/gs1";
import {
  FORM_LOTE_VACIO, validarLote, avisoVencimiento, payloadLote,
  insumoPorNombre, filtrarInsumos,
} from "../../config/lotes";
import { nuevoUuid } from "../../config/offlineQueue";
import { toast } from "../ui/use-toast";
import { confirmDialog } from "../ui/confirm";
import { EscanerCamara } from "./EscanerCamara";

const fechaCl = (iso) => (iso ? iso.split("-").reverse().join("-") : "");

/* ════════════════════════════════════════════════════════════
   REGISTRAR CAJA / LOTE en un carro o bolso
   1. "Escanear" abre la cámara y lee el código de la caja
      (GTIN, lote y vencimiento). Si el GTIN ya se usó antes, el
      insumo se elige solo.
   2. Sin código: se elige el insumo y se escriben lote, vencimiento
      y cuántas unidades trae la caja. Un solo registro por caja.
   3. Al guardar queda listo para la siguiente caja.
   ════════════════════════════════════════════════════════════ */
export function ModalRegistrarLote({ items, titulo, usuario, insumoInicial, onGuardado, onCerrar }) {
  const [form, setForm] = useState({ ...FORM_LOTE_VACIO, contenedorId: insumoInicial?.id || "" });
  const [camara, setCamara] = useState(false);
  const [codigoTexto, setCodigoTexto] = useState("");
  const [lectura, setLectura] = useState(null);       // { mensaje, tono }
  const [busqueda, setBusqueda] = useState("");
  const [guardando, setGuardando] = useState(false);
  const [contador, setContador] = useState(0);

  const F = (k, v) => setForm(p => ({ ...p, [k]: v }));
  const ordenados = useMemo(
    () => [...(items || [])].sort((a, b) => String(a.nombre_insumo).localeCompare(String(b.nombre_insumo), "es")),
    [items]
  );
  const visibles = filtrarInsumos(ordenados, busqueda);
  const seleccionado = ordenados.find(i => i.id === form.contenedorId);
  const aviso = avisoVencimiento(form.vencimiento);

  const aplicarCodigo = async (texto, origen) => {
    const r = leerCodigo(texto);
    if (!r.gtin && !r.lote && !r.vencimiento) {
      setLectura({ tono: "error", mensaje: r.error || "No pude leer el código. Ingresa los datos a mano." });
      return;
    }
    let contenedorId = form.contenedorId;
    let nota = "";
    if (r.gtin) {
      const cat = await sb(`catalogo_gtin?gtin=eq.${r.gtin}&select=nombre_insumo`, { _silent: true }, usuario?.token);
      const conocido = cat?.[0] ? insumoPorNombre(ordenados, cat[0].nombre_insumo) : null;
      if (conocido) contenedorId = conocido.id;
      else if (cat?.[0]) nota = ` Este código es de "${cat[0].nombre_insumo}", que no está en este carro o bolso; elige el insumo.`;
      else nota = " Es la primera vez que se escanea este producto: elige el insumo y la próxima vez se llenará solo.";
    }
    setForm(p => ({
      ...p,
      contenedorId,
      gtin: r.gtin || p.gtin,
      lote: r.lote || p.lote,
      vencimiento: r.vencimiento || p.vencimiento,
      cantidad: r.cantidad ? String(r.cantidad) : p.cantidad,
      origen,
    }));
    const partes = [r.lote && `lote ${r.lote}`, r.vencimiento && `vence ${fechaCl(r.vencimiento)}`].filter(Boolean);
    if (r.tipo === "gtin") {
      setLectura({ tono: "aviso", mensaje: "Este es el código de barras del producto: no trae lote ni vencimiento. Escríbelos abajo." + nota });
    } else {
      setLectura({
        tono: r.error ? "aviso" : "ok",
        mensaje: `Leído: ${partes.join(", ") || "código del producto"}.` + (r.error ? ` ${r.error}` : "") + nota,
      });
    }
  };

  const alDetectar = (texto) => {
    setCamara(false);
    aplicarCodigo(texto, "escaneo");
  };

  const guardar = async () => {
    const errores = validarLote(form);
    if (errores.length) {
      toast({ title: "Falta información", description: errores.join(" "), variant: "warning" });
      return;
    }
    setGuardando(true);
    const res = await sb("rpc/fn_registrar_lote", { method: "POST", body: JSON.stringify(payloadLote(form, nuevoUuid())) }, usuario?.token);
    setGuardando(false);
    if (!res) return; // sb() ya mostró el error
    const fueEscaneo = form.origen === "escaneo";
    toast({ title: "Caja registrada", description: `${seleccionado?.nombre_insumo || "Insumo"} · ${form.cantidad} ${seleccionado?.unidad || "unid."} · vence ${fechaCl(form.vencimiento)}` });
    setContador(c => c + 1);
    setForm({ ...FORM_LOTE_VACIO, contenedorId: insumoInicial?.id || "" });
    setCodigoTexto("");
    setLectura(null);
    onGuardado?.();
    if (fueEscaneo) setCamara(true); // lista para la siguiente caja
  };

  const tonoColor = { ok: C.green, aviso: C.yellow, error: C.red };

  return (
    <div style={S.modal} onClick={onCerrar}>
      <div style={S.modalBox} onClick={e => e.stopPropagation()} role="dialog" aria-label="Registrar caja o lote">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 17, fontWeight: 700 }}>Registrar caja o lote</div>
            <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>
              {titulo}{contador > 0 ? ` · ${contador} registrada${contador === 1 ? "" : "s"}` : ""}
            </div>
          </div>
          <button aria-label="Cerrar" style={{ background: "none", border: "none", cursor: "pointer" }} onClick={onCerrar}>
            <Icon name="close" size={20} color={C.textMuted} />
          </button>
        </div>

        {camara ? (
          <EscanerCamara onDetectado={alDetectar} onCerrar={() => setCamara(false)} />
        ) : (
          <button type="button" style={{ ...S.btn("primary"), width: "100%", padding: "14px 16px", fontSize: 15, display: "flex", alignItems: "center", justifyContent: "center", gap: 8, marginBottom: 12 }} onClick={() => setCamara(true)}>
            <ScanLine size={18} /> Escanear código de la caja
          </button>
        )}

        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <div style={{ position: "relative", flex: 1 }}>
            <Keyboard size={14} style={{ position: "absolute", left: 12, top: 15, color: C.textFaint }} />
            <input
              style={{ ...S.input, paddingLeft: 34, fontSize: 14 }}
              value={codigoTexto}
              onChange={e => setCodigoTexto(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && codigoTexto.trim()) { e.preventDefault(); aplicarCodigo(codigoTexto, "escaneo"); } }}
              placeholder="O escribe / pega el código"
              aria-label="Código de la caja escrito a mano"
            />
          </div>
          <button type="button" style={S.btn("ghost")} disabled={!codigoTexto.trim()} onClick={() => aplicarCodigo(codigoTexto, "escaneo")}>Leer</button>
        </div>

        {lectura && (
          <div role="status" style={{ fontSize: 13, lineHeight: 1.4, padding: "10px 12px", borderRadius: 8, marginBottom: 16, color: tonoColor[lectura.tono], background: `${tonoColor[lectura.tono]}14`, border: `1px solid ${tonoColor[lectura.tono]}40` }}>
            {lectura.mensaje}
          </div>
        )}

        <div style={S.formRow}>
          <label style={S.formLabel} htmlFor="lote-insumo">Insumo</label>
          {!insumoInicial && (
            <input style={{ ...S.input, fontSize: 14, marginBottom: 8 }} value={busqueda} onChange={e => setBusqueda(e.target.value)} placeholder="Buscar por nombre…" aria-label="Buscar insumo" />
          )}
          <select id="lote-insumo" style={{ ...S.select, width: "100%" }} value={form.contenedorId} onChange={e => F("contenedorId", e.target.value)} disabled={!!insumoInicial}>
            <option value="">Elige el insumo</option>
            {(seleccionado && !visibles.includes(seleccionado) ? [seleccionado, ...visibles] : visibles).map(i => (
              <option key={i.id} value={i.id}>{i.nombre_insumo}{i.cajon ? ` · ${i.cajon}` : ""}</option>
            ))}
          </select>
        </div>

        <div style={S.grid2}>
          <div style={S.formRow}>
            <label style={S.formLabel} htmlFor="lote-lote">Lote</label>
            <input id="lote-lote" style={S.input} value={form.lote} onChange={e => F("lote", e.target.value)} placeholder="Opcional" autoCapitalize="characters" />
          </div>
          <div style={S.formRow}>
            <label style={S.formLabel} htmlFor="lote-venc">Vencimiento</label>
            <input id="lote-venc" style={S.input} type="date" value={form.vencimiento} onChange={e => F("vencimiento", e.target.value)} />
          </div>
        </div>

        <div style={S.grid2}>
          <div style={S.formRow}>
            <label style={S.formLabel} htmlFor="lote-cant">Unidades en la caja</label>
            <input id="lote-cant" style={S.input} type="number" inputMode="numeric" min="1" value={form.cantidad} onChange={e => F("cantidad", e.target.value)} />
          </div>
          <div style={{ ...S.formRow, display: "flex", alignItems: "flex-end" }}>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: C.text, cursor: "pointer", paddingBottom: 12 }}>
              <input type="checkbox" checked={form.sumarStock} onChange={e => F("sumarStock", e.target.checked)} style={{ width: 18, height: 18 }} />
              Sumar al stock
            </label>
          </div>
        </div>
        {!form.sumarStock && (
          <div style={{ fontSize: 12, color: C.textMuted, marginTop: -8, marginBottom: 12 }}>
            Solo anota el lote y el vencimiento de unidades que ya estaban contadas.
          </div>
        )}
        {aviso && <div style={{ fontSize: 13, color: C.yellow, marginBottom: 12 }}>{aviso}</div>}

        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" style={S.btn("ghost")} onClick={onCerrar}>{contador > 0 ? "Listo" : "Cancelar"}</button>
          <button type="button" style={{ ...S.btn("primary"), opacity: guardando ? 0.6 : 1 }} disabled={guardando} onClick={guardar}>
            {guardando ? "Guardando…" : "Guardar caja"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ════════════════════════════════════════════════════════════
   LOTES DE UN INSUMO: lista de cajas registradas, con la opción de
   quitar una (se terminó o se botó por vencida). El vencimiento que
   muestra el carro es siempre el del lote vigente más próximo.
   ════════════════════════════════════════════════════════════ */
export function ModalLotesInsumo({ insumo, usuario, puedeEditar, onCambio, onAgregar, onCerrar }) {
  const [lotes, setLotes] = useState(null);

  const cargar = async () => {
    const data = await sb(
      `lotes_contenedor?contenedor_id=eq.${insumo.id}&deleted_at=is.null&select=id,lote,fecha_vencimiento,cantidad,origen,created_at&order=fecha_vencimiento.asc`,
      {}, usuario?.token
    );
    setLotes(data || []);
  };
  useEffect(() => { cargar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [insumo.id]);

  const quitar = async (l) => {
    const ok = await confirmDialog({
      title: "¿Quitar esta caja?",
      description: `Vence ${fechaCl(l.fecha_vencimiento)}${l.lote ? `, lote ${l.lote}` : ""}. Úsalo cuando la caja se terminó o se botó. El stock no cambia.`,
      confirmText: "Quitar", variant: "danger",
    });
    if (!ok) return;
    const id = l.id;
    const res = await sb(`lotes_contenedor?id=eq.${id}`, { method: "PATCH", body: JSON.stringify({ deleted_at: new Date().toISOString() }) }, usuario?.token);
    if (res) { await cargar(); onCambio?.(); }
  };

  return (
    <div style={S.modal} onClick={onCerrar}>
      <div style={S.modalBox} onClick={e => e.stopPropagation()} role="dialog" aria-label={`Lotes de ${insumo.nombre_insumo}`}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 17, fontWeight: 700 }}>{insumo.nombre_insumo}</div>
            <div style={{ fontSize: 12, color: C.textMuted, marginTop: 2 }}>Cajas y lotes registrados</div>
          </div>
          <button aria-label="Cerrar" style={{ background: "none", border: "none", cursor: "pointer" }} onClick={onCerrar}>
            <Icon name="close" size={20} color={C.textMuted} />
          </button>
        </div>
        {lotes === null ? (
          <div style={{ color: C.textMuted, fontSize: 13, padding: 16, textAlign: "center" }}>Cargando…</div>
        ) : lotes.length === 0 ? (
          <div style={{ color: C.textMuted, fontSize: 13, padding: 16, textAlign: "center" }}>Todavía no hay cajas registradas para este insumo.</div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 16 }}>
            {lotes.map(l => {
              const aviso = avisoVencimiento(l.fecha_vencimiento);
              return (
                <div key={l.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, background: C.surface2, border: `1px solid ${C.border}`, borderRadius: 8, padding: "10px 12px" }}>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>Vence {fechaCl(l.fecha_vencimiento)}</div>
                    <div style={{ fontSize: 12, color: C.textMuted }}>
                      {l.lote ? `Lote ${l.lote} · ` : ""}{l.cantidad} {insumo.unidad || "unid."}{l.origen === "escaneo" ? " · escaneado" : ""}
                    </div>
                    {aviso && <div style={{ fontSize: 12, color: C.yellow, marginTop: 2 }}>{aviso.replace("Ojo: este lote", "")}</div>}
                  </div>
                  {puedeEditar && (
                    <button type="button" style={{ ...S.btn("ghost"), padding: "6px 10px", fontSize: 12 }} onClick={() => quitar(l)}>Quitar</button>
                  )}
                </div>
              );
            })}
          </div>
        )}
        <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
          <button type="button" style={S.btn("ghost")} onClick={onCerrar}>Cerrar</button>
          {puedeEditar && <button type="button" style={S.btn("primary")} onClick={onAgregar}>+ Registrar caja</button>}
        </div>
      </div>
    </div>
  );
}
