-- ════════════════════════════════════════════════════════════
-- fn_historial_paciente: la consulta pide perfil activo con rol clínico, o administrador.
-- Roles: Médico, Enfermero/a, Paramédico, Kinesiólogo/a y Masoterapeuta (los mismos del
-- consentimiento y de la atención). La consulta y el registro de la lectura no cambian.
-- NO APLICADA: se aplica solo con aprobación.
-- Para volver atrás: reaplicar la función de 20261222121000.
-- ════════════════════════════════════════════════════════════

begin;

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
  if auth.uid() is null then
    raise exception 'Se requiere sesión';
  end if;
  -- Solo personal clínico con perfil activo, o un administrador (fn_tiene_rol ya exige perfil activo).
  if not public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta']) then
    raise exception 'Sin permiso para consultar el historial de pacientes' using errcode = '42501';
  end if;
  if v_norm = '' then
    return jsonb_build_object('medicas','[]'::jsonb,'kine','[]'::jsonb,'maso','[]'::jsonb,'administracion','[]'::jsonb);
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
