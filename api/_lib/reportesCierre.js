// api/_lib/reportesCierre.js — Reporte de cierre en PDF por correo, una vez por evento.
// (Los archivos que empiezan con "_" no son endpoints en Vercel.)
//
// Busca eventos cerrados en los últimos 3 días que aún no tienen reporte enviado
// (equipos_evento.reporte_enviado_at vacío), marca el evento antes de enviar para que
// dos llamadas a la vez no manden el correo dos veces, arma el PDF (solo totales:
// sin nombres de pacientes, RUT ni diagnósticos) y lo manda por Resend a
// REPORT_RECIPIENTS. Si el envío falla, desmarca el evento para reintentar después.
import { Resend } from 'resend';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { resumenCierre } from '../../src/config/cierreEvento.js';
import { construirPdfCierre } from '../../src/config/pdfCierre.js';

const EMAIL_RE = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/;
const h = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Destinatarios del PDF de cierre (pedido de Alfredo, 22-dic-2026): el correo que ya recibe
// los reportes (REPORT_RECIPIENTS, hoy el de Francia) más alfredo.jara@sgtrumao.cl.
// Para cambiarlos sin tocar código: definir REPORT_RECIPIENTS_CIERRE en Vercel
// (correos separados por coma); si existe, reemplaza a esta lista.
export const CIERRE_EXTRA_POR_DEFECTO = ['alfredo.jara@sgtrumao.cl'];
const lista = (valor) => String(valor || '').split(',').map(s => s.trim()).filter(s => EMAIL_RE.test(s));

export function destinatariosReporte(env = process.env) {
  const propios = lista(env.REPORT_RECIPIENTS_CIERRE);
  const todos = propios.length ? propios : [...lista(env.REPORT_RECIPIENTS), ...CIERRE_EXTRA_POR_DEFECTO];
  return [...new Set(todos.map(s => s.toLowerCase()))];
}

function cliente() {
  const SB = process.env.SUPABASE_URL;
  const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const base = { apikey: KEY, Authorization: `Bearer ${KEY}`, 'Content-Type': 'application/json' };
  const pedir = async (q, opciones = {}) => {
    const r = await fetch(`${SB}/rest/v1/${q}`, { ...opciones, headers: { ...base, ...(opciones.headers || {}) } });
    if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
    const t = await r.text();
    return t ? JSON.parse(t) : null;
  };
  // Lee todas las filas, de a 1000 (límite de Supabase)
  const todas = async (q) => {
    const out = [];
    for (let desde = 0; desde < 100000; desde += 1000) {
      const pag = await pedir(`${q}&order=id.asc&limit=1000&offset=${desde}`);
      out.push(...(pag || []));
      if (!pag || pag.length < 1000) break;
    }
    return out;
  };
  return { pedir, todas };
}

const fmt = (d) => d ? new Date(d).toLocaleString('es-CL', { timeZone: 'America/Santiago', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

export async function datosResumen(db, eventoId) {
  const f = `evento_id=eq.${eventoId}&deleted_at=is.null`;
  const [medicas, kine, maso, masiva, consumos, rollos] = await Promise.all([
    db.todas(`atenciones_medicas?select=id,fecha_atencion,created_at,codigo_triaje,estado_atencion,medico_nombre,enfermero_nombre,vendajes&${f}`),
    db.todas(`atenciones_kinesiologia?select=id,fecha_atencion,created_at,kinesiologo_nombre,vendajes&${f}`),
    db.todas(`fichas_masoterapia?select=id,fecha_atencion,created_at,masoterapeuta_nombre,vendajes&${f}`),
    db.todas(`atenciones_masoterapia_masiva?select=id,masajes_realizados&evento_id=eq.${eventoId}`),
    db.todas(`consumos_evento?select=id,item_nombre,cantidad&evento_id=eq.${eventoId}&origen=neq.prescripcion`),
    db.todas(`rollos_evento?select=id,insumo,contenedor,rollos_abiertos,rollos_terminados&evento_id=eq.${eventoId}`),
  ]);
  return resumenCierre({ medicas, kine, maso, masiva, consumos, rollos });
}

export async function enviarReportesPendientes({ ahora = new Date() } = {}) {
  const db = cliente();
  const destinatarios = destinatariosReporte();
  if (destinatarios.length === 0) {
    console.error('Sin destinatarios para el reporte de cierre: NO enviado.');
    return { enviados: 0, errores: ['sin destinatarios'] };
  }
  const desde = new Date(ahora.getTime() - 3 * 86400000).toISOString();
  const pendientes = await db.pedir(
    `equipos_evento?estado=eq.cerrado&deleted_at=is.null&reporte_enviado_at=is.null&fecha_cierre=gte.${encodeURIComponent(desde)}` +
    `&select=id,nombre_evento,fecha_evento,fecha_fin,fecha_cierre,cerrado_automaticamente&order=fecha_cierre.asc`
  ) || [];

  const resend = new Resend(process.env.RESEND_API_KEY);
  const enviados = [];
  const errores = [];
  for (const ev of pendientes) {
    // Marcar primero: si otra llamada ya lo tomó, no vuelve nada y se salta
    const tomado = await db.pedir(`equipos_evento?id=eq.${ev.id}&reporte_enviado_at=is.null`, {
      method: 'PATCH', headers: { Prefer: 'return=representation' },
      body: JSON.stringify({ reporte_enviado_at: new Date().toISOString() }),
    });
    if (!Array.isArray(tomado) || tomado.length === 0) continue;
    try {
      const resumen = await datosResumen(db, ev.id);
      const como = ev.cerrado_automaticamente ? 'cerrado automáticamente' : 'cerrado';
      const doc = construirPdfCierre(jsPDF, autoTable, ev, resumen, { subtitulo: `Evento ${como} el ${fmt(ev.fecha_cierre)} (hora de Chile)` });
      const pdf = Buffer.from(doc.output('arraybuffer')).toString('base64');
      const archivo = `cierre_${String(ev.nombre_evento || 'evento').trim().replace(/[^\w]+/g, '_')}.pdf`;
      const { error } = await resend.emails.send({
        from: 'TRIAGE360 <alfredo.jara@sgtrumao.cl>',
        to: destinatarios,
        subject: `Reporte de cierre: ${String(ev.nombre_evento || '').trim()} (${resumen.total} atenciones)`,
        html: `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1e293b">
          <p>El evento <strong>${h(String(ev.nombre_evento || '').trim())}</strong> quedó ${como} el ${h(fmt(ev.fecha_cierre))}.</p>
          <p>Va adjunto el reporte de cierre en PDF: atenciones por área, día y profesional, triaje, vendajes, rollos e insumos.
          No incluye nombres de pacientes, RUT ni diagnósticos.</p>
          <p style="color:#64748b;font-size:13px">Total de atenciones: ${resumen.total} · Derivaciones: ${resumen.derivados}. Generado automáticamente por TRIAGE360.</p>
        </div>`,
        attachments: [{ filename: archivo, content: pdf }],
      });
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error));
      enviados.push(ev.id);
    } catch (e) {
      console.error(`Reporte de cierre del evento ${ev.id} no enviado:`, e.message);
      errores.push({ evento: ev.id, error: e.message });
      // Desmarcar para que se reintente en la próxima pasada
      await db.pedir(`equipos_evento?id=eq.${ev.id}`, { method: 'PATCH', body: JSON.stringify({ reporte_enviado_at: null }) }).catch(() => {});
    }
  }
  return { enviados: enviados.length, eventos: enviados, errores };
}
