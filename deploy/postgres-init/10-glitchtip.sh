#!/bin/sh
# Runs once, when the Postgres data volume is first created. GlitchTip gets its own role and database, and the
# app's database refuses every other role, so GlitchTip cannot read or change it.
set -eu

: "${GLITCHTIP_DB_PASSWORD:?set GLITCHTIP_DB_PASSWORD in Coolify}"

psql -v ON_ERROR_STOP=1 -v pw="$GLITCHTIP_DB_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE glitchtip LOGIN PASSWORD :'pw';
CREATE DATABASE glitchtip OWNER glitchtip;
REVOKE CONNECT ON DATABASE rrc FROM PUBLIC;
SQL
