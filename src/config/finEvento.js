/* ════════════════════════════════════════════════════════════
   ¿Cuándo termina un evento? — siempre en hora de Chile
   El cierre automático antes miraba solo la FECHA de término y
   corría una vez al día a las 05:00, así que un evento que
   terminaba a las 17:30 se cerraba a la madrugada siguiente.
   Ahora el fin es fecha_fin + hora_fin en America/Santiago
   (con horario de verano), y el evento se cierra MARGEN_MIN
   minutos después.
   - Sin hora_fin (o 00:00): termina al final de ese día.
   - hora_fin menor o igual a hora_inicio (evento nocturno, ej.
     20:00 a 02:00): termina al día siguiente a esa hora.
   La misma regla está en SQL: public.fn_fin_evento.
   ════════════════════════════════════════════════════════════ */
export const ZONA_EVENTOS = "America/Santiago";
export const MARGEN_CIERRE_MIN = 15;

function desfaseMin(instante, zona) {
  const partes = {};
  new Intl.DateTimeFormat("en-US", {
    timeZone: zona, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  }).formatToParts(instante).forEach(p => { partes[p.type] = p.value; });
  const comoUTC = Date.UTC(+partes.year, +partes.month - 1, +partes.day, +partes.hour % 24, +partes.minute, +partes.second);
  return Math.round((comoUTC - instante.getTime()) / 60000);
}

/** Instante real de una fecha y hora "de reloj" en Chile. */
export function instanteEnZona(fecha, hora = "00:00", zona = ZONA_EVENTOS) {
  const [y, m, d] = String(fecha).slice(0, 10).split("-").map(Number);
  const [h, mi] = String(hora || "00:00").slice(0, 5).split(":").map(Number);
  const reloj = Date.UTC(y, m - 1, d, h || 0, mi || 0);
  let t = reloj - desfaseMin(new Date(reloj), zona) * 60000;
  t = reloj - desfaseMin(new Date(t), zona) * 60000;
  return new Date(t);
}

function sumarDia(fecha) {
  const [y, m, d] = String(fecha).slice(0, 10).split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + 1));
  return x.toISOString().slice(0, 10);
}

/** Momento en que termina el evento (Date) o null si no tiene fecha. */
export function finEvento(ev, zona = ZONA_EVENTOS) {
  const fecha = ev?.fecha_fin || ev?.fecha_evento;
  if (!fecha) return null;
  const hf = String(ev.hora_fin || "").slice(0, 5);
  const hi = String(ev.hora_inicio || "").slice(0, 5);
  if (!hf || hf === "00:00") return instanteEnZona(sumarDia(fecha), "00:00", zona);
  const nocturno = hi && hi !== "00:00" && hf <= hi;
  return instanteEnZona(nocturno ? sumarDia(fecha) : fecha, hf, zona);
}

/** ¿Hay que cerrarlo ya? Solo eventos activos y no borrados. */
export function debeCerrarse(ev, ahora = new Date(), margenMin = MARGEN_CIERRE_MIN) {
  if (!ev || ev.estado !== "activo" || ev.deleted_at) return false;
  const fin = finEvento(ev);
  return !!fin && ahora.getTime() >= fin.getTime() + margenMin * 60000;
}
