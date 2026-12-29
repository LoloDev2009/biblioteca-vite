#!/usr/bin/env bash
# Prueba de la capa de datos contra un PostgREST LOCAL (no toca Supabase).
# Requisitos: Postgres local con permiso para crear bases (psql), el binario de
# PostgREST (https://github.com/PostgREST/postgrest/releases) y `npm install`.
#   POSTGREST_BIN=/ruta/postgrest bash tests/api/run.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
: "${POSTGREST_BIN:?Definí POSTGREST_BIN con la ruta al binario de PostgREST}"
export DB_NAME=${DB_NAME:-bib_api} PSQL=${PSQL:-psql} API_URL=http://127.0.0.1:3000
export JWT_SECRET='secreto-de-prueba-secreto-de-prueba-123456'
D=docs/reading-tracker/pruebas-sql
run() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB_NAME" -f "$1"; }

psql -X -q -d postgres -c "drop database if exists $DB_NAME" -c "create database $DB_NAME"
run $D/00_stub_supabase.sql
run $D/schema_previo_al_tracker.sql
run $D/05_grants.sql
run migration_12.sql
run migration_13_opcional_endurecer_lecturas.sql
psql -X -q -d "$DB_NAME" -c "do \$\$ begin if not exists (select from pg_roles where rolname='authenticator') then create role authenticator login noinherit password 'pw'; end if; end \$\$; grant anon, authenticated, service_role to authenticator;"

CONF=$(mktemp)
cat > "$CONF" <<CFG
db-uri = "postgres://authenticator:pw@127.0.0.1:5432/$DB_NAME"
db-schemas = "public"
db-anon-role = "anon"
jwt-secret = "$JWT_SECRET"
server-host = "127.0.0.1"
server-port = 3000
db-max-rows = 1000
CFG
"$POSTGREST_BIN" "$CONF" > /tmp/postgrest.log 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true; rm -f "$CONF"' EXIT
for i in $(seq 1 50); do curl -s -o /dev/null "$API_URL/" && break; sleep 0.2; done

# Se empaqueta con esbuild reemplazando src/lib/supabase por el cliente de prueba.
SALIDA=node_modules/.cache/tracker-api-tests/api.test.mjs
node --input-type=module -e "
import { build } from 'esbuild'
import path from 'node:path'
const cliente = path.resolve('tests/api/cliente.js')
await build({ entryPoints: ['tests/api/api.test.mjs'], bundle: true, platform: 'node', format: 'esm', outfile: '$SALIDA', logLevel: 'warning',
  external: ['node:*'], banner: { js: \"import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);\" },
  plugins: [{ name: 'cliente', setup(b) { b.onResolve({ filter: /^\.\/supabase(\.js)?\$|\/lib\/supabase(\.js)?\$/ }, () => ({ path: cliente })) } }] })
"
node --test --test-force-exit "$PWD/$SALIDA"
