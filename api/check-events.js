// api/check-events.js — Respaldo diario del cierre automático de eventos.
// El cierre a la hora exacta lo hace la base (pg_cron cada 5 minutos con
// public.fn_cerrar_eventos_vencidos). Este cron de Vercel corre una vez al día
// (el plan Hobby no permite más) y cierra lo que haya quedado pendiente con la
// MISMA regla: fecha_fin + hora_fin en hora de Chile, más 15 minutos de margen.
// Después envía los reportes de cierre en PDF que falten.
import { debeCerrarse } from '../src/config/finEvento.js';
import { enviarReportesPendientes } from './_lib/reportesCierre.js';

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const hdrs = () => ({
  apikey: SUPABASE_SERVICE_KEY,
  Authorization: `Bearer ${SUPABASE_SERVICE_KEY}`,
  'Content-Type': 'application/json',
});

export default async function handler(req, res) {
  if (req.headers.authorization !== `Bearer ${process.env.CRON_SECRET}`) {
    return res.status(401).json({ error: 'No autorizado' });
  }
  try {
    const r = await fetch(
      `${SUPABASE_URL}/rest/v1/equipos_evento?estado=eq.activo&deleted_at=is.null&select=id,nombre_evento,estado,deleted_at,fecha_evento,fecha_fin,hora_inicio,hora_fin`,
      { headers: hdrs() }
    );
    if (!r.ok) throw new Error(`Error al obtener eventos: ${r.status} - ${await r.text()}`);
    const activos = await r.json();
    const ahora = new Date();
    const vencidos = activos.filter(ev => debeCerrarse(ev, ahora));

    const cerrados = [];
    const errores = [];
    for (const ev of vencidos) {
      const p = await fetch(`${SUPABASE_URL}/rest/v1/equipos_evento?id=eq.${ev.id}&estado=eq.activo`, {
        method: 'PATCH',
        headers: { ...hdrs(), Prefer: 'return=minimal' },
        body: JSON.stringify({ estado: 'cerrado', cerrado_automaticamente: true, fecha_cierre: ahora.toISOString() }),
      });
      if (p.ok) cerrados.push(ev.nombre_evento);
      else errores.push({ evento: ev.nombre_evento, error: await p.text() });
    }

    const reportes = await enviarReportesPendientes({ ahora });
    return res.status(200).json({
      success: true,
      eventosCerrados: cerrados.length,
      detalle: cerrados,
      reportesEnviados: reportes.enviados,
      errores: errores.length + reportes.errores.length,
    });
  } catch (error) {
    console.error('Error en check-events:', error);
    return res.status(500).json({ error: error.message });
  }
}
