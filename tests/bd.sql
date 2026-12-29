create schema prueba;
grant usage on schema prueba to anon, authenticated;

/** Falla si no se cumple. */
create function prueba.vale(que text, ok boolean) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FALLA: %', que; end if;
end $$;

/** Falla si la orden no da error. */
create function prueba.prohibido(que text, orden text) returns void language plpgsql as $$
begin
  begin
    execute orden;
  exception when insufficient_privilege or check_violation or object_not_in_prerequisite_state then return;
  end;
  raise exception 'FALLA, ha dejado: %', que;
end $$;

create procedure prueba.soy(quien uuid) language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', coalesce(quien::text, ''), false);
end $$;

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@ejemplo.es'), ('00000000-0000-0000-0000-00000000000b', 'beto@ejemplo.es'),
  ('00000000-0000-0000-0000-00000000000c', 'carla@ejemplo.es'), ('00000000-0000-0000-0000-00000000000d', 'jefa@ejemplo.es');
update public.perfiles set rol = 'admin' where id = '00000000-0000-0000-0000-00000000000d';
select prueba.vale('cada cuenta estrena perfil de usuario', (select count(*) = 4 and count(*) filter (where rol = 'usuario') = 3 from public.perfiles));
select prueba.vale('el alias no copia el correo', (select bool_and(alias ~ '^Ave nocturna \d{4}$') from public.perfiles));

-- ---- Ana
set role authenticated;
call prueba.soy('00000000-0000-0000-0000-00000000000a');
insert into public.favoritos (usuario, local_id) values ('00000000-0000-0000-0000-00000000000a', 'aaaaaaaaaaaa'), ('00000000-0000-0000-0000-00000000000a', 'bbbbbbbbbbbb');
-- Como lo hace la app: insertar sin repetir y pisar lo que ya había
insert into public.favoritos (usuario, local_id) values ('00000000-0000-0000-0000-00000000000a', 'aaaaaaaaaaaa') on conflict (usuario, local_id) do nothing;
insert into public.rutas (usuario, id, nombre, paradas) values ('00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Cumple', '{aaaaaaaaaaaa}');
insert into public.rutas (usuario, id, nombre, paradas) values ('00000000-0000-0000-0000-00000000000a', '11111111-1111-1111-1111-111111111111', 'Cumple de Ana', '{aaaaaaaaaaaa,bbbbbbbbbbbb}')
  on conflict (usuario, id) do update set nombre = excluded.nombre, paradas = excluded.paradas;
insert into public.aportes (usuario, local_id, precios, musica, horario) values ('00000000-0000-0000-0000-00000000000a', 'aaaaaaaaaaaa', '{"copa": 9, "entrada": 0}', '{techno,house}', 'Fr,Sa 24:30-30:00');
insert into public.aportes (usuario, local_id, precios, musica, horario) values ('00000000-0000-0000-0000-00000000000a', 'aaaaaaaaaaaa', '{"copa": 10, "entrada": 0}', '{techno}', 'Fr,Sa 24:30-30:00')
  on conflict (usuario, local_id) do update set precios = excluded.precios, musica = excluded.musica, horario = excluded.horario;
select prueba.vale('Ana ve lo suyo', (select count(*) = 2 from public.favoritos) and (select nombre = 'Cumple de Ana' and cardinality(paradas) = 2 from public.rutas));
update public.perfiles set alias = 'La Ana' where id = '00000000-0000-0000-0000-00000000000a';
select prueba.vale('Ana cambia su alias', (select alias = 'La Ana' from public.perfiles));

select prueba.prohibido('hacerse admin', $$update public.perfiles set rol = 'admin'$$);
select prueba.prohibido('crear perfiles a mano', $$insert into public.perfiles (id, alias) values (gen_random_uuid(), 'x')$$);
select prueba.prohibido('pecar en nombre de otro', $$insert into public.favoritos (usuario, local_id) values ('00000000-0000-0000-0000-00000000000b', 'aaaaaaaaaaaa')$$);
select prueba.prohibido('regalar una ruta a otro', $$update public.rutas set usuario = '00000000-0000-0000-0000-00000000000b'$$);
select prueba.prohibido('chivarse en nombre de otro', $$insert into public.aportes (usuario, local_id) values ('00000000-0000-0000-0000-00000000000b', 'aaaaaaaaaaaa')$$);
select prueba.prohibido('ver las cuentas', $$select * from auth.users$$);
select prueba.prohibido('un local que no lo es', $$insert into public.favoritos (local_id) values ('<script>')$$);
select prueba.prohibido('precio negativo', $$insert into public.aportes (local_id, precios) values ('cccccccccccc', '{"copa": -1}')$$);
select prueba.prohibido('precio de texto', $$insert into public.aportes (local_id, precios) values ('cccccccccccc', '{"copa": "gratis"}')$$);
select prueba.prohibido('concepto inventado', $$insert into public.aportes (local_id, precios) values ('cccccccccccc', '{"beso": 1}')$$);
select prueba.prohibido('precios que no son un objeto', $$insert into public.aportes (local_id, precios) values ('cccccccccccc', '[1]')$$);
select prueba.prohibido('música inventada', $$insert into public.aportes (local_id, musica) values ('cccccccccccc', '{gregoriano}')$$);
select prueba.prohibido('horario raro', $$insert into public.aportes (local_id, horario) values ('cccccccccccc', 'cuando quiera')$$);
select prueba.prohibido('ruta sin nombre', $$insert into public.rutas (id, nombre) values (gen_random_uuid(), '  ')$$);
select prueba.prohibido('ruta de 21 paradas', $$insert into public.rutas (id, nombre, paradas) values (gen_random_uuid(), 'x', array_fill('aaaaaaaaaaaa'::text, array[21]))$$);
select prueba.prohibido('parada que no es un local', $$insert into public.rutas (id, nombre, paradas) values (gen_random_uuid(), 'x', array['nada', null])$$);

-- ---- Beto y Carla
call prueba.soy('00000000-0000-0000-0000-00000000000b');
select prueba.vale('Beto no ve nada de Ana', (select count(*) from public.favoritos) + (select count(*) from public.rutas) + (select count(*) from public.aportes) = 0);
select prueba.vale('Beto solo ve su perfil', (select count(*) = 1 from public.perfiles));
delete from public.favoritos;
update public.rutas set nombre = 'Mía';
delete from public.aportes;
insert into public.aportes (local_id, precios, musica) values ('aaaaaaaaaaaa', '{"copa": 12.5}', '{techno,rock}'), ('dddddddddddd', '{"cerveza": 4}', '{}');
call prueba.soy('00000000-0000-0000-0000-00000000000c');
insert into public.aportes (local_id, precios, musica) values ('aaaaaaaaaaaa', '{"copa": 50}', '{techno}');

-- ---- Sin cuenta
reset role;
set role anon;
call prueba.soy(null);
select prueba.vale('el resumen es público: mediana de la copa y cuántos lo dicen',
  (select precios -> 'copa' = '{"n": 3, "p": 12.50}' and precios -> 'entrada' = '{"n": 1, "p": 0.00}' and n = 3 and horario = 'Fr,Sa 24:30-30:00' from public.resumen_locales where local_id = 'aaaaaaaaaaaa'));
select prueba.vale('solo sale la música que repite la mitad', (select musica = '{techno}' from public.resumen_locales where local_id = 'aaaaaaaaaaaa'));
select prueba.vale('el resumen no dice de quién es', not exists (select 1 from information_schema.columns where table_name = 'resumen_locales' and column_name in ('usuario', 'cambiado')));
select prueba.prohibido('leer chivatazos sin cuenta', 'select * from public.aportes');
select prueba.prohibido('leer perfiles sin cuenta', 'select * from public.perfiles');
select prueba.prohibido('leer pecados sin cuenta', 'select * from public.favoritos');
select prueba.prohibido('escribir sin cuenta', $$insert into public.favoritos (usuario, local_id) values ('00000000-0000-0000-0000-00000000000a', 'eeeeeeeeeeee')$$);
select prueba.prohibido('escribir en el resumen', $$insert into public.resumen_locales (local_id) values ('eeeeeeeeeeee')$$);
select prueba.prohibido('borrar cuentas sin cuenta', 'select public.borrar_mi_cuenta()');

-- ---- La jefa
reset role;
select prueba.vale('nadie ha tocado lo de Ana', (select count(*) = 2 from public.favoritos) and (select nombre = 'Cumple de Ana' from public.rutas));
set role authenticated;
call prueba.soy('00000000-0000-0000-0000-00000000000d');
select prueba.vale('un admin ve todos los chivatazos y perfiles', (select count(*) = 4 from public.aportes) and (select count(*) = 4 from public.perfiles));
select prueba.vale('pero no los pecados ajenos', (select count(*) = 0 from public.favoritos));
delete from public.aportes where usuario = '00000000-0000-0000-0000-00000000000c' and local_id = 'aaaaaaaaaaaa';
select prueba.vale('un admin retira un chivatazo', (select count(*) = 3 from public.aportes));
update public.aportes set precios = '{}';
select prueba.vale('pero no lo reescribe', (select count(*) = 0 from public.aportes where precios = '{}'));

-- ---- Ana se borra
call prueba.soy('00000000-0000-0000-0000-00000000000a');
select public.borrar_mi_cuenta();
reset role;
select prueba.vale('al borrar la cuenta se va todo lo suyo y nada más',
  (select count(*) = 3 from auth.users) and (select count(*) = 3 from public.perfiles) and (select count(*) = 0 from public.favoritos)
  and (select count(*) = 0 from public.rutas) and (select count(*) = 2 from public.aportes));
