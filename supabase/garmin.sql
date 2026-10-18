-- Peak Hybrid Physique: conexión con Garmin Connect (API oficial, OAuth 2.0 PKCE).
-- Ejecútalo y DESPUÉS vuelve a ejecutar seguridad.sql (añade el límite de uso de Garmin
-- y la protección 2FA a estas tablas). Se puede ejecutar varias veces sin romper nada.

-- Conexión: tokens CIFRADOS por el servidor. Solo la toca el servidor.
create table if not exists public.garmin_conexion (
  user_id          uuid primary key references auth.users (id) on delete cascade,
  garmin_user_id   text not null unique,
  access_token     text not null,
  refresh_token    text not null,
  expires_at       bigint not null,
  permisos         jsonb not null default '[]'::jsonb,
  actualizado      timestamptz not null default now()
);
alter table public.garmin_conexion enable row level security;
revoke all on table public.garmin_conexion from anon, authenticated;

-- Datos que manda Garmin: entrenos, días (pulso, pasos), sueño y HRV.
-- Cada atleta solo lee los suyos; solo el servidor escribe.
create table if not exists public.garmin_datos (
  user_id   uuid not null references auth.users (id) on delete cascade,
  tipo      text not null check (tipo in ('actividad', 'dia', 'sueno', 'hrv')),
  clave     text not null check (char_length(clave) <= 100),
  fecha     date not null,
  datos     jsonb not null check (pg_column_size(datos) < 20000),
  recibido  timestamptz not null default now(),
  primary key (user_id, tipo, clave)
);
create index if not exists garmin_datos_fecha on public.garmin_datos (user_id, fecha desc);
alter table public.garmin_datos enable row level security;
revoke all on table public.garmin_datos from anon;
revoke insert, update, delete, truncate, references, trigger on table public.garmin_datos from authenticated;
grant select on table public.garmin_datos to authenticated;
drop policy if exists "mis datos de garmin" on public.garmin_datos;
create policy "mis datos de garmin" on public.garmin_datos for select to authenticated
  using ((select auth.uid()) = user_id);
