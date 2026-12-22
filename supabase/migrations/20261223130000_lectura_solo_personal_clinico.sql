-- ════════════════════════════════════════════════════════════
-- Lectura de datos para personal clínico con perfil activo y administradores.
--
-- Las tablas listadas abajo se leen solo con perfil activo de rol clínico (Médico, Enfermero/a,
-- Paramédico, Kinesiólogo/a, Masoterapeuta) o administrador (fn_tiene_rol ya exige perfil activo).
-- Cada usuario sigue leyendo su propio perfil (la pantalla de ingreso lo necesita).
-- Las funciones fn_registrar_descarga (solo administradores) y fn_registrar_lectura_ficha (personal
-- clínico) comprueban el perfil, y fn_registrar_consumos queda solo para la base (disparadores).
--
-- APLICADA en producción el 2026-12-22, después de 20261223120000 (solo cambia este comentario).
-- Para volver atrás: recrear cada política con el nombre y la condición que figuran en
-- "Política anterior" y reaplicar las funciones desde sus migraciones de origen.
-- ════════════════════════════════════════════════════════════

begin;

-- pacientes · Política anterior: "pacientes_select"
drop policy if exists "pacientes_select" on public.pacientes;
drop policy if exists pacientes_lee_clinico on public.pacientes;
create policy pacientes_lee_clinico on public.pacientes
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- administracion_medicamentos · Política anterior: "admin_meds_select"
drop policy if exists "admin_meds_select" on public.administracion_medicamentos;
drop policy if exists administracion_medicamentos_lee_clinico on public.administracion_medicamentos;
create policy administracion_medicamentos_lee_clinico on public.administracion_medicamentos
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- equipos_evento · Política anterior: "Usuarios pueden leer equipos"
drop policy if exists "Usuarios pueden leer equipos" on public.equipos_evento;
drop policy if exists equipos_evento_lee_clinico on public.equipos_evento;
create policy equipos_evento_lee_clinico on public.equipos_evento
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- asignaciones_evento · Política anterior: "asig_select"
drop policy if exists "asig_select" on public.asignaciones_evento;
drop policy if exists asignaciones_evento_lee_clinico on public.asignaciones_evento;
create policy asignaciones_evento_lee_clinico on public.asignaciones_evento
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- consumos_evento · Política anterior: "consumos_select"
drop policy if exists "consumos_select" on public.consumos_evento;
drop policy if exists consumos_evento_lee_clinico on public.consumos_evento;
create policy consumos_evento_lee_clinico on public.consumos_evento
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- costos_insumos · Política anterior: "costos_insumos_select"
drop policy if exists "costos_insumos_select" on public.costos_insumos;
drop policy if exists costos_insumos_lee_clinico on public.costos_insumos;
create policy costos_insumos_lee_clinico on public.costos_insumos
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- insumos_kinesiologia · Política anterior: "insumos_kine_select"
drop policy if exists "insumos_kine_select" on public.insumos_kinesiologia;
drop policy if exists insumos_kinesiologia_lee_clinico on public.insumos_kinesiologia;
create policy insumos_kinesiologia_lee_clinico on public.insumos_kinesiologia
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- medicamentos · Política anterior: "medicamentos_select"
drop policy if exists "medicamentos_select" on public.medicamentos;
drop policy if exists medicamentos_lee_clinico on public.medicamentos;
create policy medicamentos_lee_clinico on public.medicamentos
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- plantillas_atencion · Política anterior: "plantillas_select"
drop policy if exists "plantillas_select" on public.plantillas_atencion;
drop policy if exists plantillas_atencion_lee_clinico on public.plantillas_atencion;
create policy plantillas_atencion_lee_clinico on public.plantillas_atencion
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- catalogo_insumos · Política anterior: "Authenticated users can view catalogo_insumos"
drop policy if exists "Authenticated users can view catalogo_insumos" on public.catalogo_insumos;
drop policy if exists catalogo_insumos_lee_clinico on public.catalogo_insumos;
create policy catalogo_insumos_lee_clinico on public.catalogo_insumos
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- catalogo_insumos_kines · Política anterior: "Authenticated users can view catalogo_insumos_kines"
drop policy if exists "Authenticated users can view catalogo_insumos_kines" on public.catalogo_insumos_kines;
drop policy if exists catalogo_insumos_kines_lee_clinico on public.catalogo_insumos_kines;
create policy catalogo_insumos_kines_lee_clinico on public.catalogo_insumos_kines
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- catalogo_alias · Política anterior: "alias_select"
drop policy if exists "alias_select" on public.catalogo_alias;
drop policy if exists catalogo_alias_lee_clinico on public.catalogo_alias;
create policy catalogo_alias_lee_clinico on public.catalogo_alias
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- pacientes (alta) · Política anterior: pacientes_insert (cualquier sesión)
drop policy if exists pacientes_insert on public.pacientes;
drop policy if exists pacientes_alta_clinico on public.pacientes;
create policy pacientes_alta_clinico on public.pacientes
  for insert to authenticated
  with check ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta'])) );

-- perfiles · Política anterior: perfiles_select (cualquier sesión)
-- Cada persona lee su propio perfil; el personal clínico y los administradores leen los demás.
drop policy if exists perfiles_select on public.perfiles;
drop policy if exists perfiles_lee_propio_o_clinico on public.perfiles;
create policy perfiles_lee_propio_o_clinico on public.perfiles
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or id = (select auth.uid())
    or (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta']))
  );

-- ── Funciones ─────────────────────────────────────────────────
-- fn_registrar_consumos: solo la ejecutan los disparadores (SECURITY DEFINER, dueño postgres).
revoke all on function public.fn_registrar_consumos(text, bigint, bigint, jsonb, text) from public, anon, authenticated;

-- fn_registrar_descarga: la usan solo las pantallas de Reportes y Cierre (administradores).
-- fn_tiene_rol con lista vacía deja pasar únicamente a administradores con perfil activo.
create or replace function public.fn_registrar_descarga(p_evento text, p_tipo text, p_detalle jsonb default '{}'::jsonb)
returns void
language plpgsql security definer set search_path = public as $$
declare v_nombre text;
begin
  if auth.uid() is null then return; end if;
  if not public.fn_tiene_rol(array[]::text[]) then
    raise exception 'Sin permiso para registrar descargas' using errcode = '42501';
  end if;
  select coalesce(nombre, email) into v_nombre from perfiles where id = auth.uid() or user_id = auth.uid() limit 1;
  insert into logs_auditoria (tabla, accion, datos_nuevos, usuario_id, usuario_nombre)
  values ('reportes', 'DESCARGA_' || upper(left(coalesce(p_tipo,'?'), 40)),
          jsonb_build_object('evento', p_evento) || coalesce(p_detalle, '{}'::jsonb),
          auth.uid(), v_nombre);
end $$;
revoke all on function public.fn_registrar_descarga(text, text, jsonb) from public, anon;
grant execute on function public.fn_registrar_descarga(text, text, jsonb) to authenticated;

-- fn_registrar_lectura_ficha: la usa la pantalla Atenciones (personal clínico y administradores).
create or replace function public.fn_registrar_lectura_ficha(p_tabla text, p_id bigint)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_ident text;
  v_pid   bigint;
begin
  if auth.uid() is null then
    raise exception 'Se requiere sesión';
  end if;
  if not public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico','Kinesiólogo/a','Masoterapeuta']) then
    raise exception 'Sin permiso para registrar lecturas' using errcode = '42501';
  end if;
  if p_tabla = 'atenciones_medicas' then
    select paciente_id, coalesce(nullif(paciente_rut, ''), paciente_pasaporte) into v_pid, v_ident from atenciones_medicas where id = p_id;
  elsif p_tabla = 'atenciones_kinesiologia' then
    select paciente_id, coalesce(nullif(paciente_rut, ''), paciente_pasaporte) into v_pid, v_ident from atenciones_kinesiologia where id = p_id;
  elsif p_tabla = 'fichas_masoterapia' then
    select paciente_id, coalesce(nullif(paciente_rut, ''), paciente_pasaporte) into v_pid, v_ident from fichas_masoterapia where id = p_id;
  else
    raise exception 'Tabla no válida';
  end if;
  if not found then
    return;
  end if;
  insert into logs_lectura_ficha (paciente_id, identificacion, usuario_id, usuario_nombre, origen)
  values (v_pid, coalesce(fn_norm_ident(v_ident), ''), auth.uid(),
          (select coalesce(nullif(nombre, ''), email) from perfiles where user_id = auth.uid() limit 1),
          'ficha ' || p_tabla || ' #' || p_id);
end
$$;
revoke all on function public.fn_registrar_lectura_ficha(text, bigint) from public, anon;
grant execute on function public.fn_registrar_lectura_ficha(text, bigint) to authenticated;

commit;
