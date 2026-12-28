#!/bin/sh
# Runs once, when the Postgres data volume is first created. GlitchTip gets its own role and database, and the
# app's database refuses every other role, so GlitchTip cannot read or change it.
set -eu

if [ -z "${GLITCHTIP_DB_PASSWORD-}" ]; then
  echo "10-glitchtip.sh: GLITCHTIP_DB_PASSWORD is empty, set it in Coolify" >&2
  exit 1
fi

psql -v ON_ERROR_STOP=1 -v pw="$GLITCHTIP_DB_PASSWORD" --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<'SQL'
CREATE ROLE glitchtip LOGIN PASSWORD :'pw';
CREATE DATABASE glitchtip OWNER glitchtip;
REVOKE CONNECT ON DATABASE rrc FROM PUBLIC;
SQL
