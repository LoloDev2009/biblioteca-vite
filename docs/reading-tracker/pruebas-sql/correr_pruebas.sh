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
run $D/schema_previo_al_tracker.sql   # el esquema que ya tenías, ANTES del tracker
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
echo "--- instalación NUEVA: solo schema.sql (sin migraciones ni permisos extra) debe pasar lo mismo"
psql -X -q -d postgres -c "drop database if exists bib_nuevo" -c "create database bib_nuevo"
runN() { psql -X -q -v ON_ERROR_STOP=1 -d bib_nuevo -f "$1"; }
runN $D/00_stub_supabase.sql
runN schema.sql
runN $D/06_fixtures.sql
runN $D/10_pruebas_modelo.sql
runN $D/12_pruebas_endurecimiento.sql
echo "--- la instalación nueva y la migrada tienen el mismo esquema"
for base in bib_test bib_nuevo; do
  psql -X -q -t -A -d $base -c "
    select 'col ' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default,'')
      from information_schema.columns where table_schema='public' and table_name in ('libros','lecturas','perfiles','sesiones_lectura','objetivos_lectura')
    union all select 'con ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace
    union all select 'idx ' || indexname from pg_indexes where schemaname='public'
    union all select 'pol ' || tablename || ' ' || policyname || ' ' || coalesce(qual,'') || ' ' || coalesce(with_check,'') from pg_policies where schemaname='public'
    union all select 'trg ' || event_object_table || ' ' || trigger_name from information_schema.triggers where trigger_schema='public'
    union all select 'fn ' || proname from pg_proc where pronamespace='public'::regnamespace and proname not like 'unaccent%'
    union all select 'grant ' || table_name || ' ' || grantee || ' ' || privilege_type from information_schema.role_table_grants where table_schema='public' and grantee in ('authenticated','service_role','anon') and table_name in ('sesiones_lectura','objetivos_lectura','lecturas','libros')
    order by 1" > /tmp/esquema_$base.txt
done
if diff -q /tmp/esquema_bib_test.txt /tmp/esquema_bib_nuevo.txt > /dev/null; then echo "esquemas idénticos ($(wc -l < /tmp/esquema_bib_nuevo.txt) elementos comparados)"; else echo "DIFERENCIAS entre instalación nueva y migrada:"; diff /tmp/esquema_bib_test.txt /tmp/esquema_bib_nuevo.txt | head -30; exit 1; fi
echo "--- deshacer: esquema original -> migrar -> deshacer debe volver EXACTAMENTE al original"
psql -X -q -d postgres -c "drop database if exists bib_origen" -c "drop database if exists bib_deshecho" -c "create database bib_origen" -c "create database bib_deshecho"
for base in bib_origen bib_deshecho; do
  psql -X -q -v ON_ERROR_STOP=1 -d $base -f $D/00_stub_supabase.sql
  psql -X -q -v ON_ERROR_STOP=1 -d $base -f $D/schema_previo_al_tracker.sql
  psql -X -q -v ON_ERROR_STOP=1 -d $base -f $D/05_grants.sql
done
# datos de prueba en la base que se va a migrar y deshacer: una lectura terminada con puntuación
psql -X -q -v ON_ERROR_STOP=1 -d bib_deshecho -f $D/06_fixtures.sql
psql -X -q -v ON_ERROR_STOP=1 -d bib_deshecho -f migration_12.sql -f migration_13_opcional_endurecer_lecturas.sql
psql -X -q -v ON_ERROR_STOP=1 -d bib_deshecho -c "insert into lecturas (user_id,libro_id,perfil_id,estado) values ('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-0000000000b1','a0000000-0000-0000-0000-0000000000a1','leyendo')"
psql -X -q -v ON_ERROR_STOP=1 -d bib_deshecho -f docs/reading-tracker/deshacer_reading_tracker.sql
listar() { psql -X -q -t -A -d "$1" -c "
    select 'col ' || table_name || '.' || column_name || ' ' || data_type || ' ' || is_nullable || ' ' || coalesce(column_default,'') from information_schema.columns where table_schema='public'
    union all select 'con ' || conrelid::regclass || ' ' || conname || ' ' || pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace
    union all select 'idx ' || indexname from pg_indexes where schemaname='public'
    union all select 'pol ' || tablename || ' ' || policyname || ' ' || coalesce(qual,'') || ' ' || coalesce(with_check,'') from pg_policies where schemaname='public'
    union all select 'trg ' || event_object_table || ' ' || trigger_name from information_schema.triggers where trigger_schema='public'
    union all select 'fn ' || proname from pg_proc where pronamespace='public'::regnamespace
    union all select 'grant ' || table_name || ' ' || grantee || ' ' || privilege_type from information_schema.role_table_grants where table_schema='public' and grantee in ('authenticated','service_role','anon')
    order by 1"; }
listar bib_origen > /tmp/esq_origen.txt; listar bib_deshecho > /tmp/esq_deshecho.txt
if diff -q /tmp/esq_origen.txt /tmp/esq_deshecho.txt > /dev/null; then echo "deshacer OK: esquema idéntico al original ($(wc -l < /tmp/esq_origen.txt) elementos)"; else echo "DIFERENCIAS tras deshacer:"; diff /tmp/esq_origen.txt /tmp/esq_deshecho.txt | head -20; exit 1; fi
echo "datos tras deshacer: $(psql -X -q -t -A -d bib_deshecho -c "select count(*) || ' lectura(s), todas con puntuación ' || coalesce(max(puntuacion)::text,'-') from lecturas")"
echo "=== TODO OK ==="
