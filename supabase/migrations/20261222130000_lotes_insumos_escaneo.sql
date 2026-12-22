-- 2026-12-22 · Escanear insumos: lotes por caja y catálogo de códigos GTIN
-- ✅ APLICADA en la base real el 2026-12-22 (con el sí de Alfredo). Tablas vacías al aplicar; no se tocaron datos existentes.
--
-- Qué agrega:
--   1) lotes_contenedor: una fila por caja (o grupo de cajas iguales) que entra a un
--      carro o bolso, con su lote, vencimiento y cantidad. Reemplaza anotar unidad por unidad.
--   2) catalogo_gtin: recuerda qué insumo es cada código de producto (GTIN). El código de
--      la caja no trae el nombre; la primera vez se elige a mano y después se llena solo.
--   3) fn_registrar_lote: registra la caja en una sola operación (lote + stock opcional +
--      catálogo) y es idempotente por client_uuid (un doble toque no duplica).
--   4) Trigger: contenedores_medicamentos.fecha_vencimiento pasa a ser la del lote vigente
--      más próximo. Si un insumo no tiene lotes, su fecha actual NO se toca.
-- No modifica columnas existentes ni borra datos.

-- 1) Lotes ---------------------------------------------------------------------------------
create table if not exists public.lotes_contenedor (
  id                uuid primary key default gen_random_uuid(),
  contenedor_id     uuid not null references public.contenedores_medicamentos(id) on delete cascade,
  gtin              text check (gtin is null or gtin ~ '^\d{14}$'),
  lote              text check (lote is null or char_length(lote) <= 40),
  fecha_vencimiento date not null,
  cantidad          numeric not null check (cantidad > 0 and cantidad <= 10000),
  origen            text not null default 'manual' check (origen in ('escaneo', 'manual')),
  client_uuid       uuid unique,
  creado_por        uuid default auth.uid(),
  created_at        timestamptz not null default now(),
  deleted_at        timestamptz
);

create index if not exists lotes_contenedor_contenedor_idx
  on public.lotes_contenedor (contenedor_id, fecha_vencimiento) where deleted_at is null;

alter table public.lotes_contenedor enable row level security;

drop policy if exists lotes_contenedor_lee on public.lotes_contenedor;
create policy lotes_contenedor_lee on public.lotes_contenedor
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico'])) );

drop policy if exists lotes_contenedor_crea on public.lotes_contenedor;
create policy lotes_contenedor_crea on public.lotes_contenedor
  for insert to authenticated
  with check ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico'])) );

-- Solo se "quita" una caja marcando deleted_at (no hay borrado físico desde la app).
drop policy if exists lotes_contenedor_actualiza on public.lotes_contenedor;
create policy lotes_contenedor_actualiza on public.lotes_contenedor
  for update to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico'])) )
  with check ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico'])) );

drop policy if exists lotes_contenedor_borra_admin on public.lotes_contenedor;
create policy lotes_contenedor_borra_admin on public.lotes_contenedor
  for delete to authenticated
  using ( (select public.fn_es_admin()) );

-- 2) Catálogo GTIN -------------------------------------------------------------------------
create table if not exists public.catalogo_gtin (
  gtin          text primary key check (gtin ~ '^\d{14}$'),
  nombre_insumo text not null,
  creado_por    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

alter table public.catalogo_gtin enable row level security;

drop policy if exists catalogo_gtin_lee on public.catalogo_gtin;
create policy catalogo_gtin_lee on public.catalogo_gtin
  for select to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico'])) );

drop policy if exists catalogo_gtin_escribe on public.catalogo_gtin;
create policy catalogo_gtin_escribe on public.catalogo_gtin
  for insert to authenticated
  with check ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico'])) );

drop policy if exists catalogo_gtin_actualiza on public.catalogo_gtin;
create policy catalogo_gtin_actualiza on public.catalogo_gtin
  for update to authenticated
  using ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico'])) )
  with check ( (select public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico'])) );

drop policy if exists catalogo_gtin_borra_admin on public.catalogo_gtin;
create policy catalogo_gtin_borra_admin on public.catalogo_gtin
  for delete to authenticated
  using ( (select public.fn_es_admin()) );

-- 3) Vencimiento del insumo = lote vigente más próximo -------------------------------------
create or replace function public.fn_recalcular_venc_contenedor()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
declare
  v_id uuid := coalesce(new.contenedor_id, old.contenedor_id);
  v_min date;
begin
  select min(fecha_vencimiento) into v_min
    from public.lotes_contenedor
   where contenedor_id = v_id and deleted_at is null;
  if v_min is not null then
    update public.contenedores_medicamentos
       set fecha_vencimiento = v_min, updated_at = now()
     where id = v_id and fecha_vencimiento is distinct from v_min;
  end if;
  return null;
end;
$$;

drop trigger if exists trg_lotes_recalcular_venc on public.lotes_contenedor;
create trigger trg_lotes_recalcular_venc
  after insert or update or delete on public.lotes_contenedor
  for each row execute function public.fn_recalcular_venc_contenedor();

-- 4) Registrar una caja (todo o nada) -------------------------------------------------------
-- SECURITY INVOKER: corre con los permisos (RLS) de quien registra.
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
  if not public.fn_tiene_rol(array['Médico','Enfermero/a','Paramédico']) then
    raise exception 'Sin permiso para registrar insumos' using errcode = '42501';
  end if;
  if p_vencimiento is null then
    raise exception 'Falta la fecha de vencimiento' using errcode = '22023';
  end if;
  if p_cantidad is null or p_cantidad <= 0 then
    raise exception 'La cantidad tiene que ser mayor que cero' using errcode = '22023';
  end if;

  -- Reintento del mismo registro: devolver el que ya existe, sin sumar stock de nuevo.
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
