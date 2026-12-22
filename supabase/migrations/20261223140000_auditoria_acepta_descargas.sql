-- ════════════════════════════════════════════════════════════
-- logs_auditoria: la columna accion acepta también las entradas de descarga de reportes
-- (DESCARGA_<tipo>), que escribe fn_registrar_descarga. Las acciones INSERT, UPDATE y DELETE
-- siguen igual. No cambia datos ni políticas.
-- APLICADA en producción el 2026-12-22 (solo cambia este comentario).
--
-- Para volver atrás (las filas DESCARGA_* ya guardadas se conservan; solo se rechazan las nuevas):
--   begin;
--   alter table public.logs_auditoria drop constraint if exists logs_auditoria_accion_check;
--   alter table public.logs_auditoria add constraint logs_auditoria_accion_check
--     check (accion = any (array['INSERT'::text, 'UPDATE'::text, 'DELETE'::text])) not valid;
--   commit;
-- ════════════════════════════════════════════════════════════

begin;

alter table public.logs_auditoria drop constraint if exists logs_auditoria_accion_check;
alter table public.logs_auditoria add constraint logs_auditoria_accion_check
  check (accion in ('INSERT', 'UPDATE', 'DELETE') or accion like 'DESCARGA\_%');

commit;
