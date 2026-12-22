-- Esquema mínimo para probar la migración 20261222220000 en un Postgres local (no es la base real).
create role anon; create role authenticated;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true),'')::uuid $$;
create table perfiles (id uuid primary key, user_id uuid, nombre text, email text, rol text, profesion text, activo boolean default true);
create function fn_es_admin() returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from perfiles where user_id=auth.uid() and rol='admin') $$;
create function fn_tiene_rol(p_profesiones text[]) returns boolean language sql stable security definer set search_path=public as $$ select exists(select 1 from perfiles where user_id=auth.uid() and coalesce(activo,true) and (rol='admin' or profesion=any(p_profesiones))) $$;
create function fn_norm_ident(t text) returns text language sql immutable as $$ select upper(regexp_replace(coalesce(t,''),'[^0-9kK]','','g')) $$;
create table atenciones_medicas (id bigserial primary key, medico_id uuid, medico_nombre text, enfermero_id uuid, paramedico_id uuid, kinesiologo_id uuid, paciente_nombre text, paciente_rut text, paciente_pasaporte text, paciente_id bigint, diagnostico text, estado_atencion text, estado_cambio_at timestamptz, administracion_completada boolean, deleted_at timestamptz, updated_at timestamptz);
create table atenciones_kinesiologia (id bigserial primary key, kinesiologo_id uuid, paciente_nombre text, paciente_rut text, paciente_pasaporte text, paciente_id bigint, observaciones text, updated_at timestamptz);
create table fichas_masoterapia (id bigserial primary key, masoterapeuta_id uuid, masoterapeuta_nombre text, paciente_nombre text, paciente_rut text, paciente_pasaporte text, paciente_id bigint, observaciones text, updated_at timestamptz);
create table atenciones_masoterapia_masiva (id bigserial primary key, masoterapeuta_id uuid, masoterapeuta_nombre text, masajes_realizados int, updated_at timestamptz);
create table administracion_medicamentos (id bigserial primary key, atencion_id bigint, administrador_id uuid, administrador_nombre text, observaciones text, updated_at timestamptz);
create table logs_auditoria (id bigserial primary key, tabla text not null, accion text not null, datos_anteriores jsonb, datos_nuevos jsonb, usuario_id uuid, usuario_nombre text, ip text, created_at timestamptz not null default now());
create table logs_lectura_ficha (id bigserial primary key, paciente_id bigint, identificacion text, usuario_id uuid, usuario_nombre text, origen text, created_at timestamptz default now());
create table medicamentos (id bigserial primary key, nombre text, stock int, precio_unitario numeric default 0);
create table insumos_kinesiologia (id bigserial primary key, nombre text, stock int, precio_unitario numeric default 0, kinesiologo_id uuid);
create function fn_log_auditoria() returns trigger language plpgsql as $$ begin return new; end $$;
create trigger trg_audit_atenciones_medicas after update on atenciones_medicas for each row execute function fn_log_auditoria();
insert into perfiles values
 ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000a','Admin','a@x','admin','Administrador'),
 ('00000000-0000-0000-0000-0000000000d1','00000000-0000-0000-0000-0000000000d1','Doc1','d1@x','profesional','Médico'),
 ('00000000-0000-0000-0000-0000000000d2','00000000-0000-0000-0000-0000000000d2','Doc2','d2@x','profesional','Médico'),
 ('00000000-0000-0000-0000-0000000000e1','00000000-0000-0000-0000-0000000000e1','Enf1','e1@x','profesional','Enfermero/a'),
 ('00000000-0000-0000-0000-0000000000b1','00000000-0000-0000-0000-0000000000b1','Kine1','k1@x','profesional','Kinesiólogo/a'),
 ('00000000-0000-0000-0000-0000000000b2','00000000-0000-0000-0000-0000000000b2','Kine2','k2@x','profesional','Kinesiólogo/a');
insert into atenciones_kinesiologia (kinesiologo_id, paciente_nombre, paciente_rut) values ('00000000-0000-0000-0000-0000000000b1','Pac A','11.111.111-1');
