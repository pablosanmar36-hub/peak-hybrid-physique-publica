-- Peak Hybrid Physique: seguridad de la base de datos.
-- Ejecútalo DESPUÉS de estado_app.sql, avisos_push.sql, comunidad.sql y strava.sql.
-- Se puede ejecutar varias veces sin romper nada.
--
--   1. 2FA de verdad: si una cuenta activa el segundo factor, sin él no ve ni toca nada.
--   2. estado_app: versión para que un dispositivo no pise lo de otro, y tamaño máximo.
--   3. Nadie sin sesión (rol anon) puede ni intentarlo, y fuera permisos que no hacen falta.
--   4. Strava: los tokens solo los lee el servidor.
--   5. Comunidad: el nombre lo pone la base de datos (nadie puede hacerse pasar por
--      otro), fechas del servidor, tamaños máximos y límite contra el spam.
--   6. Límite de uso de la API por cuenta (coach IA, Strava, borrar cuenta).

-- Funciones internas en un esquema que la API no publica.
create schema if not exists privado;
revoke all on schema privado from public, anon;
grant usage on schema privado to authenticated;

-- ── 1. 2FA ──────────────────────────────────────────────────────────────
create or replace function privado.aal_suficiente()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select auth.jwt() ->> 'aal'), 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = (select auth.uid()) and f.status = 'verified'
      );
$$;
revoke all on function privado.aal_suficiente() from public, anon;
grant execute on function privado.aal_suficiente() to authenticated;

do $$
declare t text;
begin
  foreach t in array array['estado_app', 'avisos_push', 'perfiles_publicos', 'publicaciones', 'reacciones', 'comentarios', 'garmin_datos'] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists "2fa si esta activado" on public.%I', t);
      execute format('create policy "2fa si esta activado" on public.%I as restrictive for all to authenticated
                        using ((select privado.aal_suficiente())) with check ((select privado.aal_suficiente()))', t);
    end if;
  end loop;
end $$;

-- ── 2. estado_app: versión y tamaño ─────────────────────────────────────
alter table public.estado_app add column if not exists version bigint not null default 1;

create or replace function privado.estado_app_version()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.version := 1;
  else
    new.version := old.version + 1;
    new.user_id := old.user_id;
  end if;
  new.actualizado := now();
  return new;
end $$;

drop trigger if exists estado_app_version on public.estado_app;
create trigger estado_app_version before insert or update on public.estado_app
  for each row execute function privado.estado_app_version();

alter table public.estado_app drop constraint if exists estado_app_tamano;
alter table public.estado_app add constraint estado_app_tamano check (pg_column_size(datos) < 5000000) not valid;

-- ── 3. sin acceso anónimo ni permisos de más ───────────────────────────
do $$
declare t text;
begin
  foreach t in array array['estado_app', 'avisos_push', 'perfiles_publicos', 'publicaciones', 'reacciones', 'comentarios', 'strava_conexion', 'garmin_conexion', 'garmin_datos'] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I enable row level security', t);
      execute format('revoke all on table public.%I from anon', t);
      execute format('revoke truncate, references, trigger on table public.%I from authenticated', t);
    end if;
  end loop;
end $$;

-- ── 4. Strava: solo el servidor ─────────────────────────────────────────
do $$
begin
  if to_regclass('public.strava_conexion') is not null then
    drop policy if exists "mi strava" on public.strava_conexion;
    revoke all on table public.strava_conexion from anon, authenticated;
    -- Tokens que no estén cifrados (de una versión anterior): fuera.
    delete from public.strava_conexion where access_token not like 'v1.%' or refresh_token not like 'v1.%';
  end if;
end $$;

-- ── 5. comunidad ────────────────────────────────────────────────────────
do $$
begin
  if to_regclass('public.publicaciones') is null then
    raise notice 'Comunidad sin crear: ejecuta comunidad.sql y vuelve a ejecutar este archivo.';
    return;
  end if;

  create or replace function privado.nombre_publico(uid uuid)
  returns text language sql stable security definer set search_path = ''
  as 'select coalesce((select p.nombre from public.perfiles_publicos p where p.user_id = uid), ''Deportista'')';

  create or replace function privado.publicacion_segura()
  returns trigger language plpgsql security definer set search_path = ''
  as $f$
  declare n int;
  begin
    new.nombre := privado.nombre_publico(new.user_id);
    new.creado := now();
    if new.entreno is not null and pg_column_size(new.entreno) > 20000 then
      raise exception 'El entreno adjunto es demasiado grande.' using errcode = '22023';
    end if;
    select count(*) into n from public.publicaciones
      where user_id = new.user_id and creado > now() - interval '1 hour';
    if n >= 20 then
      raise exception 'Demasiadas publicaciones seguidas. Espera un poco.' using errcode = 'P0001';
    end if;
    return new;
  end $f$;
  drop trigger if exists publicacion_segura on public.publicaciones;
  create trigger publicacion_segura before insert on public.publicaciones
    for each row execute function privado.publicacion_segura();

  create or replace function privado.comentario_seguro()
  returns trigger language plpgsql security definer set search_path = ''
  as $f$
  declare n int;
  begin
    new.nombre := privado.nombre_publico(new.user_id);
    new.creado := now();
    select count(*) into n from public.comentarios
      where user_id = new.user_id and creado > now() - interval '1 hour';
    if n >= 60 then
      raise exception 'Demasiados comentarios seguidos. Espera un poco.' using errcode = 'P0001';
    end if;
    return new;
  end $f$;
  drop trigger if exists comentario_seguro on public.comentarios;
  create trigger comentario_seguro before insert on public.comentarios
    for each row execute function privado.comentario_seguro();

  create or replace function privado.reaccion_segura()
  returns trigger language plpgsql security definer set search_path = ''
  as $f$
  declare n int;
  begin
    new.creado := now();
    select count(*) into n from public.reacciones
      where user_id = new.user_id and creado > now() - interval '1 hour';
    if n >= 300 then
      raise exception 'Demasiadas reacciones seguidas. Espera un poco.' using errcode = 'P0001';
    end if;
    return new;
  end $f$;
  drop trigger if exists reaccion_segura on public.reacciones;
  create trigger reaccion_segura before insert on public.reacciones
    for each row execute function privado.reaccion_segura();

  -- Perfil público: tamaños máximos y cifras con sentido en el ranking.
  create or replace function privado.perfil_publico_seguro()
  returns trigger language plpgsql set search_path = ''
  as $f$
  declare k text;
  begin
    new.actualizado := now();
    if pg_column_size(new.avatar) > 2000 or pg_column_size(new.stats) > 2000 then
      raise exception 'Perfil demasiado grande.' using errcode = '22023';
    end if;
    foreach k in array array['racha', 'rachaSemanal', 'mejorRacha', 'dias', 'medallas', 'volumen'] loop
      if new.stats ? k and (jsonb_typeof(new.stats -> k) <> 'number'
          or (new.stats ->> k)::numeric < 0
          or (new.stats ->> k)::numeric > case k when 'volumen' then 100000000 when 'medallas' then 500 else 5000 end) then
        raise exception 'Cifra no válida en el ranking: %', k using errcode = '22023';
      end if;
    end loop;
    return new;
  end $f$;
  drop trigger if exists perfil_publico_seguro on public.perfiles_publicos;
  create trigger perfil_publico_seguro before insert or update on public.perfiles_publicos
    for each row execute function privado.perfil_publico_seguro();
end $$;

-- ── 6. límite de uso de la API ─────────────────────────────────────────
create table if not exists public.api_cupos (
  user_id uuid not null references auth.users (id) on delete cascade,
  accion  text not null,
  inicio  timestamptz not null default now(),
  usos    int not null default 0,
  primary key (user_id, accion)
);
alter table public.api_cupos enable row level security;  -- sin políticas: solo la función
revoke all on table public.api_cupos from anon, authenticated;

-- Los límites los fija la base de datos, no quien llama: así nadie puede
-- reiniciar su contador pidiendo una ventana más corta.
drop function if exists public.consumir_cupo(text, int, int);
create or replace function public.consumir_cupo(p_accion text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  uid uuid := (select auth.uid());
  maximo int;
  ventana interval;
  usos_ahora int;
begin
  select l.maximo, l.ventana into maximo, ventana
  from (values
    ('coach_hora', 40,  interval '1 hour'),
    ('coach_dia',  200, interval '1 day'),
    ('strava',     120, interval '1 hour'),
    ('garmin',     120, interval '1 hour'),
    ('cuenta',     5,   interval '1 hour')
  ) as l(accion, maximo, ventana)
  where l.accion = p_accion;
  if uid is null or maximo is null then
    return false;
  end if;
  insert into public.api_cupos as c (user_id, accion, inicio, usos)
  values (uid, p_accion, now(), 1)
  on conflict (user_id, accion) do update
    set usos   = case when c.inicio < now() - ventana then 1 else c.usos + 1 end,
        inicio = case when c.inicio < now() - ventana then now() else c.inicio end
  returning usos into usos_ahora;
  return usos_ahora <= maximo;
end $$;
revoke all on function public.consumir_cupo(text) from public, anon;
grant execute on function public.consumir_cupo(text) to authenticated;
