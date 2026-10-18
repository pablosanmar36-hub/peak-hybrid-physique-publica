-- Peak Hybrid Physique: dispositivos que reciben avisos.
-- Una fila por dispositivo. Cada cuenta solo ve y cambia los suyos.
-- Se puede ejecutar varias veces sin romper nada.

create table if not exists public.avisos_push (
  endpoint    text primary key,
  user_id     uuid not null references auth.users (id) on delete cascade,
  suscripcion jsonb not null,
  prefs       jsonb not null default '{}'::jsonb,
  dispositivo text,
  actualizado timestamptz not null default now()
);

alter table public.avisos_push enable row level security;

drop policy if exists "mis avisos" on public.avisos_push;
create policy "mis avisos" on public.avisos_push
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
