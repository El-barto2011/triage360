// api/reportes-cierre.js — Envía el PDF de cierre de los eventos recién cerrados.
// Lo llama la base (pg_cron, cada 5 minutos, solo cuando hay reportes pendientes),
// la app al cerrar un evento a mano, y el cron diario de respaldo (check-events).
// No recibe datos ni devuelve datos de pacientes, y cada evento se envía una sola vez,
// por eso no exige sesión: llamarlo de más no manda nada nuevo.
import { enviarReportesPendientes } from './_lib/reportesCierre.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  try {
    const r = await enviarReportesPendientes();
    return res.status(200).json({ success: true, enviados: r.enviados, errores: r.errores.length });
  } catch (e) {
    console.error('Error en reportes-cierre:', e);
    return res.status(500).json({ error: 'No se pudieron enviar los reportes de cierre' });
  }
}
