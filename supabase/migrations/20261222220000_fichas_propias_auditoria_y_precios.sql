-- ════════════════════════════════════════════════════════════════════════
-- Fichas propias, auditoría de cambios y precios solo para el administrador
-- (pedido de Alfredo, 22-dic-2026)
--
-- 1. Cada profesional modifica solo las fichas que creó o en las que figura
--    como tratante. El administrador modifica todas. El historial del paciente
--    sigue visible para todo el equipo clínico (no se toca la lectura).
-- 2. Cada creación, modificación o eliminación de una ficha queda registrada
--    en logs_auditoria con quién, cuándo y qué cambió (valor anterior y nuevo).
--    Solo el administrador lo ve (la política de lectura ya es solo admin).
-- 3. Abrir una ficha desde "Atenciones" también queda en logs_lectura_ficha,
--    igual que abrir el historial del paciente.
-- 4. Solo el administrador cambia precios (medicamentos e insumos del bolso
--    kine). Médico, enfermería y paramédico siguen descontando stock.
--
-- No borra ni reescribe datos existentes. Es idempotente.
-- ════════════════════════════════════════════════════════════════════════

-- ── 0. Quién creó cada ficha ────────────────────────────────────────────
alter table public.atenciones_medicas            add column if not exists creado_por uuid default auth.uid();
alter table public.atenciones_kinesiologia       add column if not exists creado_por uuid default auth.uid();
alter table public.fichas_masoterapia            add column if not exists creado_por uuid default auth.uid();
alter table public.atenciones_masoterapia_masiva add column if not exists creado_por uuid default auth.uid();

-- Fichas antiguas: el creador es el único profesional que figura en ellas.
-- En atenciones médicas no se puede saber quién la abrió, así que queda vacío
-- y cuentan todos los profesionales que figuran en la ficha.
update public.atenciones_kinesiologia       set creado_por = kinesiologo_id   where creado_por is null and kinesiologo_id is not null;
update public.fichas_masoterapia            set creado_por = masoterapeuta_id where creado_por is null and masoterapeuta_id is not null;
update public.atenciones_masoterapia_masiva set creado_por = masoterapeuta_id where creado_por is null and masoterapeuta_id is not null;

-- logs_auditoria: a qué ficha y paciente se refiere cada registro
alter table public.logs_auditoria add column if not exists registro_id bigint;
alter table public.logs_auditoria add column if not exists descripcion text;
create index if not exists logs_auditoria_tabla_registro_idx on public.logs_auditoria (tabla, registro_id);

-- ── 1. Solo quien creó la ficha (o el administrador) la modifica ───────
-- Los argumentos del trigger son las columnas que identifican a los
-- profesionales de la ficha (creador y tratantes).
create or replace function public.fn_proteger_ficha()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := auth.uid();
  v_old   jsonb := to_jsonb(old);
  v_new   jsonb;
  v_col   text;
  v_libres text[] := array['updated_at'];
  v_cambio_fuera boolean;
begin
  -- Procesos internos (cron, migraciones) y administrador: sin restricción
  if v_uid is null or public.fn_es_admin() then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  -- ¿Figura quien edita como creador o tratante de la ficha?
  foreach v_col in array tg_argv loop
    if (v_old ->> v_col) = v_uid::text then
      return case when tg_op = 'DELETE' then old else new end;
    end if;
  end loop;

  if tg_op = 'UPDATE' and tg_table_name = 'atenciones_medicas' then
    v_new := to_jsonb(new);
    -- El médico que toma una ficha sin médico (cola de triaje) queda como tratante
    if old.medico_id is null and new.medico_id = v_uid
       and public.fn_tiene_rol(array['Médico']) then
      return new;
    end if;
    -- Flujo clínico compartido: estado en la cola y "administración completada"
    if public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico']) then
      v_libres := v_libres || array['estado_atencion','estado_cambio_at','administracion_completada'];
    end if;
    select exists (
      select 1 from jsonb_each(v_new) n
      where n.key <> all (v_libres) and n.value is distinct from (v_old -> n.key)
    ) into v_cambio_fuera;
    if not v_cambio_fuera then
      return new;
    end if;
  end if;

  raise exception 'Esta ficha la registró otro profesional. Solo quien la creó o el administrador puede modificarla.'
    using errcode = '42501';
end
$$;

drop trigger if exists trg_proteger_ficha on public.atenciones_medicas;
create trigger trg_proteger_ficha before update or delete on public.atenciones_medicas
  for each row execute function public.fn_proteger_ficha('creado_por','medico_id','enfermero_id','paramedico_id','kinesiologo_id');

drop trigger if exists trg_proteger_ficha on public.atenciones_kinesiologia;
create trigger trg_proteger_ficha before update or delete on public.atenciones_kinesiologia
  for each row execute function public.fn_proteger_ficha('creado_por','kinesiologo_id');

drop trigger if exists trg_proteger_ficha on public.fichas_masoterapia;
create trigger trg_proteger_ficha before update or delete on public.fichas_masoterapia
  for each row execute function public.fn_proteger_ficha('creado_por','masoterapeuta_id');

drop trigger if exists trg_proteger_ficha on public.atenciones_masoterapia_masiva;
create trigger trg_proteger_ficha before update or delete on public.atenciones_masoterapia_masiva
  for each row execute function public.fn_proteger_ficha('creado_por','masoterapeuta_id');

drop trigger if exists trg_proteger_ficha on public.administracion_medicamentos;
create trigger trg_proteger_ficha before update or delete on public.administracion_medicamentos
  for each row execute function public.fn_proteger_ficha('administrador_id');

-- ── 2. Auditoría: quién creó, modificó o eliminó cada ficha y qué cambió ──
create or replace function public.fn_auditar_ficha()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid    uuid := auth.uid();
  v_old    jsonb := case when tg_op = 'INSERT' then null else to_jsonb(old) end;
  v_new    jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  v_fila   jsonb := coalesce(v_new, v_old);
  v_antes  jsonb;
  v_despues jsonb;
  v_ip     text;
begin
  if tg_op = 'UPDATE' then
    -- Solo las columnas que cambiaron (updated_at no cuenta)
    select jsonb_object_agg(o.key, o.value) into v_antes
      from jsonb_each(v_old) o
     where o.key <> 'updated_at' and o.value is distinct from (v_new -> o.key);
    if v_antes is null then
      return new;
    end if;
    select jsonb_object_agg(n.key, n.value) into v_despues
      from jsonb_each(v_new) n
     where n.key <> 'updated_at' and n.value is distinct from (v_old -> n.key);
  elsif tg_op = 'INSERT' then
    v_despues := v_new;
  else
    v_antes := v_old;
  end if;

  begin
    v_ip := nullif(trim(split_part(coalesce(
      current_setting('request.headers', true)::json->>'x-forwarded-for',
      current_setting('request.headers', true)::json->>'x-real-ip', ''), ',', 1)), '');
  exception when others then v_ip := null;
  end;

  insert into logs_auditoria (tabla, accion, datos_anteriores, datos_nuevos, usuario_id, usuario_nombre, ip, registro_id, descripcion)
  values (
    tg_table_name, tg_op, v_antes, v_despues, v_uid,
    (select coalesce(nullif(nombre, ''), email) from perfiles where user_id = v_uid limit 1),
    v_ip,
    (v_fila ->> 'id')::bigint,
    coalesce(v_fila ->> 'paciente_nombre', v_fila ->> 'masoterapeuta_nombre', v_fila ->> 'administrador_nombre')
  );

  return case when tg_op = 'DELETE' then old else new end;
end
$$;

-- El trigger antiguo de atenciones médicas solo registraba anulaciones y
-- guardaba la fila completa: lo reemplaza el nuevo, que registra todo.
drop trigger if exists trg_audit_atenciones_medicas on public.atenciones_medicas;

drop trigger if exists trg_auditar_ficha on public.atenciones_medicas;
create trigger trg_auditar_ficha after insert or update or delete on public.atenciones_medicas
  for each row execute function public.fn_auditar_ficha();
drop trigger if exists trg_auditar_ficha on public.atenciones_kinesiologia;
create trigger trg_auditar_ficha after insert or update or delete on public.atenciones_kinesiologia
  for each row execute function public.fn_auditar_ficha();
drop trigger if exists trg_auditar_ficha on public.fichas_masoterapia;
create trigger trg_auditar_ficha after insert or update or delete on public.fichas_masoterapia
  for each row execute function public.fn_auditar_ficha();
drop trigger if exists trg_auditar_ficha on public.atenciones_masoterapia_masiva;
create trigger trg_auditar_ficha after insert or update or delete on public.atenciones_masoterapia_masiva
  for each row execute function public.fn_auditar_ficha();
drop trigger if exists trg_auditar_ficha on public.administracion_medicamentos;
create trigger trg_auditar_ficha after insert or update or delete on public.administracion_medicamentos
  for each row execute function public.fn_auditar_ficha();

-- ── 3. Registrar quién abre una ficha desde "Atenciones" ───────────────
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

-- ── 4. Precios: solo el administrador ──────────────────────────────────
create or replace function public.fn_proteger_precio()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or public.fn_es_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    -- Un producto nuevo creado por un profesional entra sin precio; lo pone el administrador
    new.precio_unitario := 0;
    return new;
  end if;
  if new.precio_unitario is distinct from old.precio_unitario then
    raise exception 'Solo el administrador puede cambiar precios.' using errcode = '42501';
  end if;
  return new;
end
$$;

drop trigger if exists trg_proteger_precio on public.medicamentos;
create trigger trg_proteger_precio before insert or update on public.medicamentos
  for each row execute function public.fn_proteger_precio();
drop trigger if exists trg_proteger_precio on public.insumos_kinesiologia;
create trigger trg_proteger_precio before insert or update on public.insumos_kinesiologia
  for each row execute function public.fn_proteger_precio();

-- Las funciones de trigger no se llaman directo desde la API
revoke all on function public.fn_proteger_ficha() from public, anon, authenticated;
revoke all on function public.fn_auditar_ficha()  from public, anon, authenticated;
revoke all on function public.fn_proteger_precio() from public, anon, authenticated;
