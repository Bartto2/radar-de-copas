-- Radar de Copas: cuentas con roles, pecados (favoritos), rutas y chivatazos de precios.
-- Cada cual ve y toca solo lo suyo; lo que cuenta la gente sale resumido y sin nombres.

-- ---------------------------------------------------------------- Perfiles y roles

create type public.rol as enum ('usuario', 'admin');

create table public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  alias text not null check (char_length(trim(alias)) between 1 and 30),
  rol public.rol not null default 'usuario',
  creado timestamptz not null default now()
);

-- Al registrarse se crea el perfil. El alias es inventado: el nombre de Google o Apple no se copia.
create function public.crea_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfiles (id, alias) values (new.id, 'Ave nocturna ' || (1000 + floor(random() * 9000))::int);
  return new;
end $$;

create trigger al_registrarse after insert on auth.users
for each row execute function public.crea_perfil();

create function public.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles where id = (select auth.uid()) and rol = 'admin')
$$;

-- ---------------------------------------------------------------- Comprobaciones

create function public.locales_validos(ids text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(bool_and(x is not null and x ~ '^[0-9a-f]{12}$'), true) from unnest(ids) as x
$$;

create function public.precios_validos(precios jsonb) returns boolean
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(precios) <> 'object' then false else (
    select coalesce(bool_and(
      k in ('entrada', 'copa', 'coctel', 'cerveza', 'chupito', 'refresco', 'agua', 'cachimba', 'botella', 'guardarropa')
      and case when jsonb_typeof(v) = 'number' then v::numeric between 0 and 2000 else false end
    ), true) from jsonb_each(precios) as e (k, v)
  ) end
$$;

-- ---------------------------------------------------------------- Lo de cada usuario

create table public.favoritos (
  usuario uuid not null default auth.uid() references public.perfiles (id) on delete cascade,
  local_id text not null check (local_id ~ '^[0-9a-f]{12}$'),
  creado timestamptz not null default clock_timestamp(),
  primary key (usuario, local_id)
);

create table public.rutas (
  usuario uuid not null default auth.uid() references public.perfiles (id) on delete cascade,
  id uuid not null,
  nombre text not null check (char_length(trim(nombre)) between 1 and 60),
  paradas text[] not null default '{}' check (cardinality(paradas) <= 20 and public.locales_validos(paradas)),
  creado timestamptz not null default clock_timestamp(),
  primary key (usuario, id)
);

create table public.aportes (
  usuario uuid not null default auth.uid() references public.perfiles (id) on delete cascade,
  local_id text not null check (local_id ~ '^[0-9a-f]{12}$'),
  precios jsonb not null default '{}' check (public.precios_validos(precios)),
  musica text[] not null default '{}' check (musica <@ array[
    'reguetón', 'comercial', 'house', 'techno', 'electrónica', 'latina', 'pop', 'rock', 'indie', 'hip hop',
    '80s-90s', 'funk y soul', 'jazz y blues', 'flamenco', 'reggae']),
  ofrece text[] not null default '{}' check (ofrece <@ array[
    'conciertos', 'dj', 'cócteles', 'terraza', 'karaoke', 'lgtbi', 'reservados', 'varias salas', 'billar', 'dardos',
    'cachimba', 'comida', 'comedia', 'espectáculo', 'piano', 'accesible']),
  horario text check (horario ~ '^(Mo|Tu|We|Th|Fr|Sa|Su)(,(Mo|Tu|We|Th|Fr|Sa|Su))* \d{2}:\d{2}-\d{2}:\d{2}$'),
  cambiado timestamptz not null default now(),
  primary key (usuario, local_id)
);
create index aportes_por_local on public.aportes (local_id);

create function public.pon_fecha() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.cambiado = now();
  return new;
end $$;

create trigger al_cambiar before insert or update on public.aportes
for each row execute function public.pon_fecha();

-- ---------------------------------------------------------------- Quién puede qué

alter table public.perfiles enable row level security;
alter table public.favoritos enable row level security;
alter table public.rutas enable row level security;
alter table public.aportes enable row level security;

revoke all on public.perfiles, public.favoritos, public.rutas, public.aportes from anon, authenticated;
grant select, update (alias) on public.perfiles to authenticated; -- el rol no lo cambia nadie desde la app
grant select, insert, update, delete on public.favoritos, public.rutas, public.aportes to authenticated;

create policy "ver mi perfil" on public.perfiles for select to authenticated
  using (id = (select auth.uid()) or (select public.es_admin()));
create policy "cambiar mi alias" on public.perfiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "mis pecados" on public.favoritos for all to authenticated
  using (usuario = (select auth.uid())) with check (usuario = (select auth.uid()));

create policy "mis rutas" on public.rutas for all to authenticated
  using (usuario = (select auth.uid())) with check (usuario = (select auth.uid()));

create policy "mis chivatazos" on public.aportes for all to authenticated
  using (usuario = (select auth.uid())) with check (usuario = (select auth.uid()));
create policy "un admin los ve todos" on public.aportes for select to authenticated
  using ((select public.es_admin()));
create policy "un admin los retira" on public.aportes for delete to authenticated
  using ((select public.es_admin()));

-- ---------------------------------------------------------------- Lo que cuenta la gente

-- Vista a propósito sin security_invoker: lee todos los chivatazos del último año, pero solo enseña la mediana de
-- cada precio, lo que repite al menos la mitad y cuántos lo dicen. Nunca de quién es cada uno.
create view public.resumen_locales as
with vigentes as (
  select * from public.aportes where cambiado > now() - interval '12 months'
), cuantos as (
  select local_id, count(*)::int as n, mode() within group (order by horario) as horario,
    count(*) filter (where musica <> '{}') as con_musica, count(*) filter (where ofrece <> '{}') as con_ofrece
  from vigentes group by local_id
), precio as (
  select local_id, jsonb_object_agg(concepto, jsonb_build_object('p', p, 'n', n)) as precios
  from (
    select local_id, e.k as concepto, round(percentile_cont(0.5) within group (order by e.v::numeric)::numeric, 2) as p, count(*) as n
    from vigentes cross join lateral jsonb_each_text(precios) as e (k, v)
    group by local_id, e.k
  ) as t group by local_id
), suena as (
  select local_id, m, count(*) as n from vigentes cross join lateral unnest(musica) as m group by local_id, m
), tiene as (
  select local_id, o, count(*) as n from vigentes cross join lateral unnest(ofrece) as o group by local_id, o
)
select c.local_id, coalesce(p.precios, '{}') as precios,
  array(select m from suena as s where s.local_id = c.local_id and s.n * 2 >= c.con_musica order by m) as musica,
  array(select o from tiene as t where t.local_id = c.local_id and t.n * 2 >= c.con_ofrece order by o) as ofrece,
  c.horario, c.n
from cuantos as c left join precio as p using (local_id);

revoke all on public.resumen_locales from anon, authenticated;
grant select on public.resumen_locales to anon, authenticated;

-- ---------------------------------------------------------------- Borrar la cuenta

create function public.borrar_mi_cuenta() returns void
language sql security definer set search_path = '' as $$
  delete from auth.users where id = (select auth.uid())
$$;

revoke execute on function public.crea_perfil(), public.es_admin(), public.pon_fecha(), public.borrar_mi_cuenta() from public, anon;
grant execute on function public.es_admin(), public.borrar_mi_cuenta() to authenticated;
