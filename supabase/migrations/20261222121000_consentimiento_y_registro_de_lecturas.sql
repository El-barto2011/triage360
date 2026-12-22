-- ════════════════════════════════════════════════════════════
-- Ley 21.719 (datos de salud = dato sensible)
-- 1) consentimientos: autorización del paciente (o tutor) para atenderlo
--    y registrar sus datos de salud, por evento. Solo se agregan filas.
-- 2) logs_lectura_ficha: quién abrió el historial de qué paciente y cuándo.
--    Lo escribe fn_historial_paciente (SECURITY DEFINER). Solo admin lee.
-- NO APLICADA EN PRODUCCIÓN: requiere aprobación de Alfredo.
-- ════════════════════════════════════════════════════════════
begin;

create table if not exists public.consentimientos (
  id            bigserial primary key,
  paciente_id   bigint references public.pacientes(id),
  identificacion text,                       -- RUT/pasaporte normalizado, por si aún no hay paciente_id
  evento_id     bigint references public.equipos_evento(id),
  tipo          text not null default 'atencion_y_datos',
  otorgado      boolean not null,
  quien_firma   text not null default 'paciente' check (quien_firma in ('paciente', 'tutor', 'pendiente')),
  nombre_tutor  text,
  profesional_id uuid default auth.uid(),
  created_at    timestamptz not null default now()
);
create index if not exists idx_consent_paciente on public.consentimientos (paciente_id);
create index if not exists idx_consent_ident_evento on public.consentimientos (identificacion, evento_id);
alter table public.consentimientos enable row level security;

drop policy if exists consentimientos_insert on public.consentimientos;
create policy consentimientos_insert on public.consentimientos for insert to authenticated
  with check (public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta']) or public.fn_es_admin());
drop policy if exists consentimientos_select on public.consentimientos;
create policy consentimientos_select on public.consentimientos for select to authenticated
  using (public.fn_es_admin() or public.fn_asignado_evento(evento_id) or profesional_id = (select auth.uid()));
-- Sin UPDATE ni DELETE: un consentimiento no se edita; si cambia, se agrega otra fila.

create table if not exists public.logs_lectura_ficha (
  id             bigserial primary key,
  paciente_id    bigint,
  identificacion text,
  usuario_id     uuid,
  usuario_nombre text,
  origen         text not null default 'consulta',
  created_at     timestamptz not null default now()
);
create index if not exists idx_lectura_paciente on public.logs_lectura_ficha (paciente_id, created_at desc);
create index if not exists idx_lectura_usuario on public.logs_lectura_ficha (usuario_id, created_at desc);
alter table public.logs_lectura_ficha enable row level security;
drop policy if exists logs_lectura_select on public.logs_lectura_ficha;
create policy logs_lectura_select on public.logs_lectura_ficha for select to authenticated using (public.fn_es_admin());
-- Sin políticas de INSERT/UPDATE/DELETE: solo la función de abajo escribe.

-- fn_historial_paciente: igual que antes + deja registro de la lectura.
-- Pasa de STABLE a VOLATILE porque ahora escribe.
create or replace function public.fn_historial_paciente(p_ident text)
returns jsonb
language plpgsql
volatile security definer
set search_path to 'public', 'pg_temp'
as $function$
declare
  v_norm text := fn_norm_ident(p_ident);
  v_pid  bigint;
  v_medicas jsonb; v_kine jsonb; v_maso jsonb; v_admin jsonb;
begin
  if v_norm = '' then
    return jsonb_build_object('medicas','[]'::jsonb,'kine','[]'::jsonb,'maso','[]'::jsonb,'administracion','[]'::jsonb);
  end if;
  if auth.uid() is null then
    raise exception 'Se requiere sesión';
  end if;

  select id into v_pid from pacientes where identificacion = v_norm;

  insert into logs_lectura_ficha (paciente_id, identificacion, usuario_id, usuario_nombre, origen)
  values (v_pid, v_norm, auth.uid(),
          (select coalesce(nullif(nombre, ''), email) from perfiles where user_id = auth.uid() limit 1),
          'historial');

  select coalesce(jsonb_agg(to_jsonb(m) order by m.created_at desc), '[]'::jsonb) into v_medicas
  from atenciones_medicas m
  where m.deleted_at is null
    and ((v_pid is not null and m.paciente_id = v_pid) or fn_norm_ident(m.paciente_rut) = v_norm or fn_norm_ident(m.paciente_pasaporte) = v_norm);

  select coalesce(jsonb_agg(to_jsonb(k) order by k.created_at desc), '[]'::jsonb) into v_kine
  from atenciones_kinesiologia k
  where k.deleted_at is null
    and ((v_pid is not null and k.paciente_id = v_pid) or fn_norm_ident(k.paciente_rut) = v_norm or fn_norm_ident(k.paciente_pasaporte) = v_norm);

  select coalesce(jsonb_agg(to_jsonb(f) order by f.created_at desc), '[]'::jsonb) into v_maso
  from fichas_masoterapia f
  where f.deleted_at is null
    and ((v_pid is not null and f.paciente_id = v_pid) or fn_norm_ident(f.paciente_rut) = v_norm or fn_norm_ident(f.paciente_pasaporte) = v_norm);

  select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) into v_admin
  from administracion_medicamentos a
  where a.atencion_id in (
    select m.id from atenciones_medicas m
    where m.deleted_at is null
      and ((v_pid is not null and m.paciente_id = v_pid) or fn_norm_ident(m.paciente_rut) = v_norm or fn_norm_ident(m.paciente_pasaporte) = v_norm));

  return jsonb_build_object('medicas', v_medicas, 'kine', v_kine, 'maso', v_maso, 'administracion', v_admin);
end
$function$;

revoke execute on function public.fn_historial_paciente(text) from anon, public;
grant execute on function public.fn_historial_paciente(text) to authenticated;

commit;
