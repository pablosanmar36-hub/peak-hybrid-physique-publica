-- Peak Hybrid Physique: comunidad (muro, reacciones, comentarios y ranking).
-- Todo lo ve cualquier cuenta con sesión iniciada; cada cuenta solo crea,
-- cambia o borra lo suyo. Se puede ejecutar varias veces sin romper nada.

-- Perfil público: nombre, avatar y las cifras que salen en el ranking.
create table if not exists public.perfiles_publicos (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  nombre      text not null default 'Deportista' check (char_length(nombre) between 1 and 40),
  avatar      jsonb not null default '{}'::jsonb,
  stats       jsonb not null default '{}'::jsonb,
  actualizado timestamptz not null default now()
);

-- Publicaciones del muro. "entreno" guarda el resumen del día si se adjunta.
create table if not exists public.publicaciones (
  id        bigint generated always as identity primary key,
  user_id   uuid not null references auth.users (id) on delete cascade,
  nombre    text not null default 'Deportista',
  texto     text not null default '' check (char_length(texto) <= 500),
  entreno   jsonb,
  creado    timestamptz not null default now()
);
create index if not exists publicaciones_creado on public.publicaciones (creado desc);

-- Reacciones: una de cada tipo por persona y publicación.
create table if not exists public.reacciones (
  publicacion_id bigint not null references public.publicaciones (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  tipo           text not null check (tipo in ('fuego', 'fuerza', 'aplauso', 'pique')),
  creado         timestamptz not null default now(),
  primary key (publicacion_id, user_id, tipo)
);

-- Comentarios: para animar o picarse.
create table if not exists public.comentarios (
  id             bigint generated always as identity primary key,
  publicacion_id bigint not null references public.publicaciones (id) on delete cascade,
  user_id        uuid not null references auth.users (id) on delete cascade,
  nombre         text not null default 'Deportista',
  texto          text not null check (char_length(texto) between 1 and 300),
  creado         timestamptz not null default now()
);
create index if not exists comentarios_pub on public.comentarios (publicacion_id, creado);

alter table public.perfiles_publicos enable row level security;
alter table public.publicaciones     enable row level security;
alter table public.reacciones        enable row level security;
alter table public.comentarios       enable row level security;

-- Leer: cualquier cuenta con sesión.
drop policy if exists "ver perfiles" on public.perfiles_publicos;
create policy "ver perfiles" on public.perfiles_publicos for select to authenticated using (true);
drop policy if exists "ver publicaciones" on public.publicaciones;
create policy "ver publicaciones" on public.publicaciones for select to authenticated using (true);
drop policy if exists "ver reacciones" on public.reacciones;
create policy "ver reacciones" on public.reacciones for select to authenticated using (true);
drop policy if exists "ver comentarios" on public.comentarios;
create policy "ver comentarios" on public.comentarios for select to authenticated using (true);

-- Escribir: solo lo propio.
drop policy if exists "mi perfil" on public.perfiles_publicos;
create policy "mi perfil" on public.perfiles_publicos for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

drop policy if exists "publicar lo mio" on public.publicaciones;
create policy "publicar lo mio" on public.publicaciones for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "borrar lo mio" on public.publicaciones;
create policy "borrar lo mio" on public.publicaciones for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "reaccionar" on public.reacciones;
create policy "reaccionar" on public.reacciones for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "quitar reaccion" on public.reacciones;
create policy "quitar reaccion" on public.reacciones for delete to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "comentar" on public.comentarios;
create policy "comentar" on public.comentarios for insert to authenticated
  with check ((select auth.uid()) = user_id);
drop policy if exists "borrar mi comentario" on public.comentarios;
create policy "borrar mi comentario" on public.comentarios for delete to authenticated
  using ((select auth.uid()) = user_id);
