#!/usr/bin/env bash
# Prueba la base de datos y sus permisos en un Postgres de usar y tirar, con lo justo de Supabase simulado.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=${PG_BIN:-$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)}
DIR=$(mktemp -d)
# Postgres no arranca como root
como() { if [ "$(id -u)" = 0 ]; then runuser -u postgres -- "$@"; else "$@"; fi; }
[ "$(id -u)" = 0 ] && chown postgres "$DIR"
trap 'como "$BIN/pg_ctl" -D "$DIR/datos" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
como "$BIN/initdb" -D "$DIR/datos" -U postgres -A trust --no-sync >/dev/null
como "$BIN/pg_ctl" -D "$DIR/datos" -o "-c listen_addresses='' -c unix_socket_directories='$DIR' -c fsync=off" -l "$DIR/log" -w start >/dev/null
sql() { como "$BIN/psql" -h "$DIR" -U postgres -v ON_ERROR_STOP=1 -q -o /dev/null "$@"; }
sql < tests/supabase_simulado.sql
sql < supabase/migrations/0001_inicial.sql
sql < tests/bd.sql
echo "Base de datos: todo en orden"
