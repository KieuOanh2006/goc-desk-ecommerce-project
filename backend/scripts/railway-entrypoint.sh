#!/bin/sh
set -eu

if [ "$(id -u)" = "0" ]; then
  # Railway pre-deploy containers have no volume. Only the web process prepares it.
  if [ "${1:-}" = "node" ] && [ "${2:-}" = "src/server.js" ]; then
    mkdir -p "${UPLOAD_DIR:-/data/uploads}"
    chown -R node:node "${UPLOAD_DIR:-/data/uploads}"
  fi
  exec gosu node "$@"
fi

exec "$@"
