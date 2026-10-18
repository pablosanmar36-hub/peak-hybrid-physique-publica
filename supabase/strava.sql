-- Peak Hybrid Physique: conexión con Strava.
-- Una fila por cuenta, con los tokens CIFRADOS por el servidor (AES-256-GCM).
-- Solo la lee y escribe el servidor (/api/strava, con la clave de servicio):
-- RLS activado sin políticas y sin permisos para el navegador.
-- Se puede ejecutar varias veces sin romper nada.

create table if not exists public.strava_conexion (
  user_id       uuid primary key references auth.users (id) on delete cascade,
  atleta        jsonb not null default '{}'::jsonb,
  access_token  text not null,
  refresh_token text not null,
  expires_at    bigint not null,
  actualizado   timestamptz not null default now()
);

alter table public.strava_conexion enable row level security;
drop policy if exists "mi strava" on public.strava_conexion;
revoke all on table public.strava_conexion from anon, authenticated;
