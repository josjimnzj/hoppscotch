#!/bin/sh
# Arranque de Hoppscotch AIO en Render (ver RENDER.md).
set -e

# URL pública: APP_URL (dominio propio) o la que inyecta Render.
BASE="${APP_URL:-$RENDER_EXTERNAL_URL}"
BASE="${BASE%/}"
if [ -z "$BASE" ]; then
  echo "Falta APP_URL o RENDER_EXTERNAL_URL" >&2
  exit 1
fi
WS_BASE=$(echo "$BASE" | sed -e 's|^https://|wss://|' -e 's|^http://|ws://|')

# Render inyecta PORT (10000): ahí escucha Caddy. El backend va al 8080 interno.
export HOPP_ALTERNATE_PORT="${PORT:-10000}"
export PORT=8080
export ENABLE_SUBPATH_BASED_ACCESS=true
export VITE_BASE_URL="$BASE"
export VITE_SHORTCODE_BASE_URL="$BASE"
export VITE_ADMIN_URL="$BASE/admin"
export VITE_BACKEND_GQL_URL="$BASE/backend/graphql"
export VITE_BACKEND_WS_URL="$WS_BASE/backend/graphql"
export VITE_BACKEND_API_URL="$BASE/backend/v1"
export WHITELISTED_ORIGINS="$BASE,app://localhost_3200,app://hoppscotch"

cd /dist/backend
./node_modules/.bin/prisma migrate deploy

# El backend se cierra solo tras guardar el onboarding; se relanza aquí.
set +e
while true; do
  node /usr/src/app/aio_run.mjs
  pkill caddy
  pkill webapp-server
  sleep 2
done
