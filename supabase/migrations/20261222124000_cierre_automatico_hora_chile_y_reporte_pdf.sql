-- ════════════════════════════════════════════════════════════
-- Cierre automático a la hora de término, en hora de Chile, y reporte PDF
-- Antes: un cron de Vercel corría UNA vez al día (08:00 UTC = 04:00–05:00 en
-- Chile) y solo miraba la fecha. Ej.: Enduro Series Parque Guay Guay terminaba
-- el 22-nov a las 17:30 y se cerró el 23-nov a las 05:05. El plan Hobby de
-- Vercel no permite crons más seguidos, así que el reloj pasa a la base:
--   - fn_fin_evento: fecha_fin + hora_fin en America/Santiago (con horario de
--     verano). Sin hora_fin (o 00:00) = fin del día. hora_fin <= hora_inicio
--     (evento nocturno) = día siguiente. Igual que src/config/finEvento.js.
--   - fn_cerrar_eventos_vencidos: cierra 15 min después del fin y, si queda
--     algún reporte pendiente, llama a /api/reportes-cierre (PDF por correo).
--   - pg_cron la corre cada 5 minutos.
--   - reporte_enviado_at: marca que el PDF de ese evento ya salió (una sola vez).
-- NO APLICADA EN PRODUCCIÓN: requiere aprobación de Alfredo.
-- Orden: fusionar el PR primero (para que exista /api/reportes-cierre) y luego
-- aplicar esto. Si se aplica antes, los reportes quedan pendientes y salen solos
-- en la primera llamada después de fusionar (hasta 3 días después del cierre).
-- ════════════════════════════════════════════════════════════
create extension if not exists pg_cron;
create extension if not exists pg_net;

alter table public.equipos_evento add column if not exists reporte_enviado_at timestamptz;
-- Los eventos ya cerrados no deben mandar reporte ahora
update public.equipos_evento set reporte_enviado_at = coalesce(fecha_cierre, now())
 where estado = 'cerrado' and reporte_enviado_at is null;

create or replace function public.fn_fin_evento(p_fecha_evento date, p_fecha_fin date, p_hora_inicio time, p_hora_fin time)
returns timestamptz language sql stable set search_path to 'public', 'pg_temp' as $$
  select case
    when coalesce(p_fecha_fin, p_fecha_evento) is null then null
    when p_hora_fin is null or p_hora_fin = time '00:00'
      then ((coalesce(p_fecha_fin, p_fecha_evento) + 1)::timestamp) at time zone 'America/Santiago'
    when p_hora_inicio is not null and p_hora_inicio <> time '00:00' and p_hora_fin <= p_hora_inicio
      then ((coalesce(p_fecha_fin, p_fecha_evento) + 1) + p_hora_fin) at time zone 'America/Santiago'
    else (coalesce(p_fecha_fin, p_fecha_evento) + p_hora_fin) at time zone 'America/Santiago'
  end
$$;

create or replace function public.fn_cerrar_eventos_vencidos()
returns integer language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_n integer;
begin
  update public.equipos_evento
     set estado = 'cerrado', cerrado_automaticamente = true, fecha_cierre = now()
   where estado = 'activo' and deleted_at is null
     and public.fn_fin_evento(fecha_evento, fecha_fin, hora_inicio, hora_fin) + interval '15 minutes' <= now();
  get diagnostics v_n = row_count;

  if exists (select 1 from public.equipos_evento
              where estado = 'cerrado' and deleted_at is null and reporte_enviado_at is null
                and fecha_cierre >= now() - interval '3 days') then
    perform net.http_post(
      url := 'https://app.triage360.cl/api/reportes-cierre',
      body := '{}'::jsonb,
      headers := '{"Content-Type": "application/json"}'::jsonb,
      timeout_milliseconds := 10000
    );
  end if;
  return v_n;
end $$;

revoke all on function public.fn_cerrar_eventos_vencidos() from public, anon, authenticated;
revoke all on function public.fn_fin_evento(date, date, time, time) from anon;

-- Cada 5 minutos (reemplaza el trabajo si ya existía)
select cron.unschedule(jobid) from cron.job where jobname = 'triage360-cierre-eventos';
select cron.schedule('triage360-cierre-eventos', '*/5 * * * *', $$select public.fn_cerrar_eventos_vencidos()$$);
