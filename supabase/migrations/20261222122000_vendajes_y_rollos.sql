-- ════════════════════════════════════════════════════════════
-- Tape, coban y otros insumos fraccionables
-- Casi nunca se usa un rollo completo en un paciente, así que en la
-- atención solo se marca el tipo de vendaje (sin cantidad) y el gasto
-- se cuenta por rollo al cerrar el evento, por bolso o carro.
-- Los insumos unitarios (gasas, suero, ampollas) siguen por paciente.
-- NO APLICADA EN PRODUCCIÓN: requiere aprobación de Alfredo.
-- ════════════════════════════════════════════════════════════
begin;

alter table public.atenciones_medicas      add column if not exists vendajes text[] not null default '{}';
alter table public.atenciones_kinesiologia add column if not exists vendajes text[] not null default '{}';
alter table public.fichas_masoterapia      add column if not exists vendajes text[] not null default '{}';

create table if not exists public.rollos_evento (
  id               bigserial primary key,
  evento_id        bigint not null references public.equipos_evento(id),
  insumo           text not null,                 -- ej: 'Tape 3,8 cm', 'Coban 7,5 cm'
  contenedor       text not null default '',      -- bolso o carro de donde salió ('' = general)
  rollos_abiertos  integer not null default 0 check (rollos_abiertos >= 0),
  rollos_terminados integer not null default 0 check (rollos_terminados >= 0),
  observaciones    text,
  registrado_por   uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (evento_id, insumo, contenedor)
);
create index if not exists idx_rollos_evento on public.rollos_evento (evento_id);
alter table public.rollos_evento enable row level security;

drop policy if exists rollos_select on public.rollos_evento;
create policy rollos_select on public.rollos_evento for select to authenticated
  using (public.fn_es_admin() or public.fn_asignado_evento(evento_id));
drop policy if exists rollos_insert on public.rollos_evento;
create policy rollos_insert on public.rollos_evento for insert to authenticated
  with check (public.fn_es_admin() or public.fn_asignado_evento(evento_id));
drop policy if exists rollos_update on public.rollos_evento;
create policy rollos_update on public.rollos_evento for update to authenticated
  using (public.fn_es_admin() or public.fn_asignado_evento(evento_id))
  with check (public.fn_es_admin() or public.fn_asignado_evento(evento_id));

commit;
