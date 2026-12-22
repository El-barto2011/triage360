-- ════════════════════════════════════════════════════════════
-- Historial del paciente rápido con muchas atenciones
-- Prueba de carga (22-dic-2026, copia local del esquema, 400.000
-- atenciones ficticias): fn_historial_paciente tardaba 2,2 s porque
-- compara fn_norm_ident(paciente_rut) fila por fila. Con estos índices
-- de expresión bajó a 2–7 ms. Solo agrega índices: no cambia datos.
-- NO APLICADA EN PRODUCCIÓN: requiere aprobación de Alfredo.
-- (CREATE INDEX CONCURRENTLY no corre dentro de una transacción:
--  aplicar estas 6 líneas una por una en el SQL Editor.)
-- ════════════════════════════════════════════════════════════
create index concurrently if not exists idx_am_norm_rut on public.atenciones_medicas (public.fn_norm_ident(paciente_rut));
create index concurrently if not exists idx_am_norm_pas on public.atenciones_medicas (public.fn_norm_ident(paciente_pasaporte));
create index concurrently if not exists idx_ak_norm_rut on public.atenciones_kinesiologia (public.fn_norm_ident(paciente_rut));
create index concurrently if not exists idx_ak_norm_pas on public.atenciones_kinesiologia (public.fn_norm_ident(paciente_pasaporte));
create index concurrently if not exists idx_fm_norm_rut on public.fichas_masoterapia (public.fn_norm_ident(paciente_rut));
create index concurrently if not exists idx_fm_norm_pas on public.fichas_masoterapia (public.fn_norm_ident(paciente_pasaporte));

-- ── Backfill: vincular atenciones antiguas que tienen RUT/pasaporte pero no paciente_id ──
-- Antes de aplicar, revisar el conteo:
--   select 'medicas', count(*) from atenciones_medicas where paciente_id is null and coalesce(paciente_rut, paciente_pasaporte, '') <> ''
--   union all select 'kine', count(*) from atenciones_kinesiologia where paciente_id is null and coalesce(paciente_rut, paciente_pasaporte, '') <> ''
--   union all select 'maso', count(*) from fichas_masoterapia where paciente_id is null and coalesce(paciente_rut, paciente_pasaporte, '') <> '';
-- (El 22-dic-2026 daba 0 en las tres tablas: el trigger fn_vincular_paciente ya vincula todo lo nuevo.)
begin;
with fuentes as (
  select upper(coalesce(nullif(trim(tipo_identificacion), ''), 'RUT')) as tipo,
         public.fn_norm_ident(case when upper(coalesce(tipo_identificacion, '')) = 'PASAPORTE' then paciente_pasaporte else paciente_rut end) as ident,
         paciente_nombre, paciente_edad, created_at
  from (
    select tipo_identificacion, paciente_rut, paciente_pasaporte, paciente_nombre, paciente_edad, created_at from public.atenciones_medicas where paciente_id is null
    union all select tipo_identificacion, paciente_rut, paciente_pasaporte, paciente_nombre, paciente_edad, created_at from public.atenciones_kinesiologia where paciente_id is null
    union all select tipo_identificacion, paciente_rut, paciente_pasaporte, paciente_nombre, paciente_edad, created_at from public.fichas_masoterapia where paciente_id is null
  ) x
), unicos as (
  select distinct on (ident) tipo, ident, paciente_nombre, paciente_edad from fuentes where ident <> '' order by ident, created_at desc
)
insert into public.pacientes (tipo_identificacion, identificacion, nombre, edad)
select tipo, ident, coalesce(paciente_nombre, ''), paciente_edad from unicos
on conflict (identificacion) do nothing;

update public.atenciones_medicas a set paciente_id = p.id from public.pacientes p
 where a.paciente_id is null and p.identificacion = public.fn_norm_ident(case when upper(coalesce(a.tipo_identificacion, '')) = 'PASAPORTE' then a.paciente_pasaporte else a.paciente_rut end);
update public.atenciones_kinesiologia a set paciente_id = p.id from public.pacientes p
 where a.paciente_id is null and p.identificacion = public.fn_norm_ident(case when upper(coalesce(a.tipo_identificacion, '')) = 'PASAPORTE' then a.paciente_pasaporte else a.paciente_rut end);
update public.fichas_masoterapia a set paciente_id = p.id from public.pacientes p
 where a.paciente_id is null and p.identificacion = public.fn_norm_ident(case when upper(coalesce(a.tipo_identificacion, '')) = 'PASAPORTE' then a.paciente_pasaporte else a.paciente_rut end);
commit;
