-- 2026-12-22 · Registrar cajas/lotes de insumos: solo administradores.
-- Pedido de Alfredo: el escaneo de cajas lo hacen solo las cuentas de administrador,
-- ✅ APLICADA en la base real el 2026-12-22.
-- no kinesiólogos ni enfermería. El personal clínico sigue pudiendo VER los lotes y el
-- vencimiento; crear, editar o quitar lotes y enseñar códigos queda para admin.

drop policy if exists lotes_contenedor_crea on public.lotes_contenedor;
create policy lotes_contenedor_crea on public.lotes_contenedor
  for insert to authenticated
  with check ( (select public.fn_es_admin()) );

drop policy if exists lotes_contenedor_actualiza on public.lotes_contenedor;
create policy lotes_contenedor_actualiza on public.lotes_contenedor
  for update to authenticated
  using ( (select public.fn_es_admin()) )
  with check ( (select public.fn_es_admin()) );

drop policy if exists catalogo_gtin_escribe on public.catalogo_gtin;
create policy catalogo_gtin_escribe on public.catalogo_gtin
  for insert to authenticated
  with check ( (select public.fn_es_admin()) );

drop policy if exists catalogo_gtin_actualiza on public.catalogo_gtin;
create policy catalogo_gtin_actualiza on public.catalogo_gtin
  for update to authenticated
  using ( (select public.fn_es_admin()) )
  with check ( (select public.fn_es_admin()) );

create or replace function public.fn_registrar_lote(
  p_contenedor_id uuid,
  p_gtin          text,
  p_lote          text,
  p_vencimiento   date,
  p_cantidad      numeric,
  p_sumar_stock   boolean default true,
  p_origen        text default 'manual',
  p_client_uuid   uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path to 'public', 'pg_temp'
as $$
declare
  v_lote_id uuid;
  v_nombre  text;
  v_stock   numeric;
begin
  if not public.fn_es_admin() then
    raise exception 'Solo un administrador puede registrar cajas de insumos' using errcode = '42501';
  end if;
  if p_vencimiento is null then
    raise exception 'Falta la fecha de vencimiento' using errcode = '22023';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'La cantidad tiene que ser mayor que cero' using errcode = '22023';
  end if;

  if p_client_uuid is not null then
    select id into v_lote_id from public.lotes_contenedor where client_uuid = p_client_uuid;
    if v_lote_id is not null then
      return jsonb_build_object('lote_id', v_lote_id, 'repetido', true);
    end if;
  end if;

  select nombre_insumo into v_nombre
    from public.contenedores_medicamentos
   where id = p_contenedor_id and deleted_at is null
   for update;
  if not found then
    raise exception 'El insumo no existe o no tienes acceso' using errcode = 'P0002';
  end if;

  insert into public.lotes_contenedor (contenedor_id, gtin, lote, fecha_vencimiento, cantidad, origen, client_uuid)
  values (
    p_contenedor_id,
    nullif(trim(p_gtin), ''),
    nullif(trim(p_lote), ''),
    p_vencimiento,
    p_cantidad,
    case when p_origen = 'escaneo' then 'escaneo' else 'manual' end,
    p_client_uuid
  )
  returning id into v_lote_id;

  if coalesce(p_sumar_stock, true) then
    update public.contenedores_medicamentos
       set stock = coalesce(stock, 0) + p_cantidad, updated_at = now()
     where id = p_contenedor_id
     returning stock into v_stock;
  end if;

  if nullif(trim(p_gtin), '') is not null and v_nombre is not null then
    insert into public.catalogo_gtin (gtin, nombre_insumo)
    values (trim(p_gtin), v_nombre)
    on conflict (gtin) do update
      set nombre_insumo = excluded.nombre_insumo, updated_at = now();
  end if;

  return jsonb_build_object('lote_id', v_lote_id, 'stock', v_stock, 'repetido', false);
end;
$$;

revoke all on function public.fn_registrar_lote(uuid, text, text, date, numeric, boolean, text, uuid) from public, anon;
grant execute on function public.fn_registrar_lote(uuid, text, text, date, numeric, boolean, text, uuid) to authenticated;
