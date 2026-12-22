-- Pruebas de fichas propias, auditoría y precios. Correr después del stub y la migración.
\set ON_ERROR_STOP 0
-- kine antiguo: creado_por backfilled
select 'backfill', creado_por = kinesiologo_id from atenciones_kinesiologia;
-- enfermera (triaje) crea ficha médica
set test.uid = '00000000-0000-0000-0000-0000000000e1';
insert into atenciones_medicas (enfermero_id, paciente_nombre, paciente_rut, estado_atencion) values (auth.uid(), 'Pac B', '22.222.222-2', 'espera');
select 'creado_por=enf', creado_por = auth.uid() from atenciones_medicas;
-- Doc1 toma la ficha (medico_id null -> él) y escribe diagnóstico
set test.uid = '00000000-0000-0000-0000-0000000000d1';
update atenciones_medicas set medico_id = auth.uid(), estado_atencion='alta', diagnostico='Esguince' where id=1;
select 'doc1 toma', medico_id is not null, diagnostico from atenciones_medicas;
-- Doc2 intenta cambiar diagnóstico -> debe fallar
set test.uid = '00000000-0000-0000-0000-0000000000d2';
update atenciones_medicas set diagnostico='Fractura' where id=1;
-- Doc2 cambia solo estado -> permitido (flujo)
update atenciones_medicas set estado_atencion='derivado', estado_cambio_at=now() where id=1;
select 'tras doc2', diagnostico, estado_atencion from atenciones_medicas;
-- Kine2 intenta editar ficha de Kine1 -> falla; Kine1 sí
set test.uid = '00000000-0000-0000-0000-0000000000b2';
update atenciones_kinesiologia set observaciones='x' where id=1;
set test.uid = '00000000-0000-0000-0000-0000000000b1';
update atenciones_kinesiologia set observaciones='ok kine1' where id=1;
-- Admin edita cualquiera
set test.uid = '00000000-0000-0000-0000-00000000000a';
update atenciones_kinesiologia set observaciones='admin' where id=1;
select 'kine obs', observaciones from atenciones_kinesiologia;
-- precios
insert into medicamentos (nombre, stock, precio_unitario) values ('Paracetamol', 10, 250);
set test.uid = '00000000-0000-0000-0000-0000000000d1';
update medicamentos set stock = 9 where id=1;
update medicamentos set precio_unitario = 1 where id=1;
set test.uid = '00000000-0000-0000-0000-0000000000b1';
insert into insumos_kinesiologia (nombre, stock, precio_unitario, kinesiologo_id) values ('Tape', 3, 999, auth.uid());
select 'med', stock, precio_unitario from medicamentos;
select 'kine insumo precio', precio_unitario from insumos_kinesiologia;
-- lectura
set test.uid = '00000000-0000-0000-0000-0000000000b2';
select fn_registrar_lectura_ficha('atenciones_kinesiologia', 1);
select 'lectura', identificacion, usuario_nombre, origen from logs_lectura_ficha;
-- auditoría
select tabla, accion, usuario_nombre, registro_id, descripcion, datos_anteriores, datos_nuevos from logs_auditoria order by id;
-- triggers viejos
select 'trigger viejo', count(*) from pg_trigger where tgname='trg_audit_atenciones_medicas';
