-- ════════════════════════════════════════════════════════════
-- Consentimiento: verbal, por escrito con firma, o urgencia
-- - verbal: casilla en la ficha (atención simple). Queda quién la marcó y la hora.
-- - escrito: procedimientos (suturas, procedimientos invasivos). Firma del
--   paciente dibujada en la pantalla, o desde su propio celular con un QR.
-- - urgencia: paciente inconsciente o sin posibilidad de consentir. Queda registrado.
-- El texto que vio el paciente se guarda en cada fila (trazabilidad legal).
-- TEXTOS PENDIENTES DE REVISIÓN POR LA ABOGADA (src/config/textosConsentimiento.js).
-- NO APLICADA EN PRODUCCIÓN: requiere aprobación de Alfredo. Va después de 20261222121000.
-- ════════════════════════════════════════════════════════════
begin;

alter table public.consentimientos add column if not exists modalidad text not null default 'verbal';
alter table public.consentimientos drop constraint if exists consentimientos_modalidad_check;
alter table public.consentimientos add constraint consentimientos_modalidad_check check (modalidad in ('verbal', 'escrito', 'urgencia'));
alter table public.consentimientos drop constraint if exists consentimientos_quien_firma_check;
alter table public.consentimientos add constraint consentimientos_quien_firma_check check (quien_firma in ('paciente', 'tutor', 'pendiente', 'urgencia'));
alter table public.consentimientos add column if not exists procedimiento text;
alter table public.consentimientos add column if not exists texto text;          -- texto exacto mostrado al paciente
alter table public.consentimientos add column if not exists texto_version text;
alter table public.consentimientos add column if not exists firma_png text;      -- firma dibujada (data URL PNG)
alter table public.consentimientos add column if not exists solicitud_id uuid;   -- si firmó desde su celular

-- Solicitudes de firma desde el celular del paciente (QR). Un token por solicitud,
-- vence en 30 minutos y sirve una sola vez.
create table if not exists public.solicitudes_firma (
  id             uuid primary key default gen_random_uuid(),
  evento_id      bigint references public.equipos_evento(id),
  paciente_nombre text,
  procedimiento  text,
  texto          text not null,
  texto_version  text,
  creada_por     uuid default auth.uid(),
  creada_at      timestamptz not null default now(),
  vence_at       timestamptz not null default now() + interval '30 minutes',
  firma_png      text,
  firmado_nombre text,
  firmado_at     timestamptz
);
alter table public.solicitudes_firma enable row level security;
drop policy if exists solicitudes_insert on public.solicitudes_firma;
create policy solicitudes_insert on public.solicitudes_firma for insert to authenticated
  with check (public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta']) or public.fn_es_admin());
drop policy if exists solicitudes_select on public.solicitudes_firma;
create policy solicitudes_select on public.solicitudes_firma for select to authenticated
  using (public.fn_es_admin() or creada_por = (select auth.uid()));
-- Sin políticas para anon: el paciente solo pasa por las dos funciones de abajo.

-- Lo que ve el paciente al abrir el enlace del QR (solo el texto y su nombre)
create or replace function public.fn_ver_solicitud_firma(p_id uuid)
returns jsonb language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select case
    when s.id is null then jsonb_build_object('estado', 'no_existe')
    when s.firmado_at is not null then jsonb_build_object('estado', 'firmada')
    when s.vence_at < now() then jsonb_build_object('estado', 'vencida')
    else jsonb_build_object('estado', 'pendiente', 'texto', s.texto, 'procedimiento', s.procedimiento, 'paciente_nombre', s.paciente_nombre)
  end
  from (select 1) x left join public.solicitudes_firma s on s.id = p_id;
$$;

-- Guarda la firma una sola vez, si no venció
create or replace function public.fn_firmar_solicitud(p_id uuid, p_firma text, p_nombre text)
returns jsonb language plpgsql security definer set search_path to 'public', 'pg_temp' as $$
declare v_n int;
begin
  if p_firma is null or p_firma not like 'data:image/png;base64,%' or length(p_firma) > 400000 then
    raise exception 'Firma inválida';
  end if;
  update public.solicitudes_firma
     set firma_png = p_firma, firmado_nombre = left(coalesce(p_nombre, ''), 120), firmado_at = now()
   where id = p_id and firmado_at is null and vence_at >= now();
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', v_n = 1);
end $$;

revoke all on function public.fn_ver_solicitud_firma(uuid) from public;
revoke all on function public.fn_firmar_solicitud(uuid, text, text) from public;
grant execute on function public.fn_ver_solicitud_firma(uuid) to anon, authenticated;
grant execute on function public.fn_firmar_solicitud(uuid, text, text) to anon, authenticated;

commit;
