-- Peak Hybrid Physique: tus datos, guardados en tu cuenta.
-- Una fila por usuario. RLS hace que cada cuenta solo pueda leer y escribir la suya.
-- Se puede ejecutar varias veces sin romper nada.

create table if not exists public.estado_app (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  datos       jsonb not null default '{}'::jsonb,
  actualizado timestamptz not null default now()
);

alter table public.estado_app enable row level security;

drop policy if exists "leer lo mio" on public.estado_app;
create policy "leer lo mio" on public.estado_app
  for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "crear lo mio" on public.estado_app;
create policy "crear lo mio" on public.estado_app
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "cambiar lo mio" on public.estado_app;
create policy "cambiar lo mio" on public.estado_app
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
