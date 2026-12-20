#!/usr/bin/env bash
# Corre toda la batería contra un Postgres LOCAL descartable (base bib_test).
# Uso (desde la raíz del repo, con Postgres corriendo y usuario con permisos):
#   bash docs/reading-tracker/pruebas-sql/correr_pruebas.sh
# NUNCA lo apuntes a tu base real de Supabase: crea y borra una base entera.
set -euo pipefail
cd "$(dirname "$0")/../../.."
D=docs/reading-tracker/pruebas-sql
run() { psql -X -q -v ON_ERROR_STOP=1 -d bib_test -f "$1"; }
psql -X -q -d postgres -c "drop database if exists bib_test" -c "create database bib_test"
run $D/00_stub_supabase.sql
run schema.sql
run $D/05_grants.sql
run $D/06_fixtures.sql
echo "--- migration_12 (sobre datos existentes)"
run migration_12.sql
run $D/10_pruebas_modelo.sql
run $D/11_pruebas_hueco_previo.sql
echo "--- migration_13"
run migration_13_opcional_endurecer_lecturas.sql
run $D/12_pruebas_endurecimiento.sql
echo "--- idempotencia: se vuelven a correr ambas migraciones"
run migration_12.sql
run migration_13_opcional_endurecer_lecturas.sql
run $D/10_pruebas_modelo.sql
run $D/12_pruebas_endurecimiento.sql
echo "=== TODO OK ==="
