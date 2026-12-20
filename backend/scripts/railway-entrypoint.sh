#!/bin/sh
set -eu

if [ "$(id -u)" = "0" ]; then
  # Railway pre-deploy containers have no volume. Only the web process prepares it.
  if [ "${1:-}" = "node" ] && [ "${2:-}" = "src/server.js" ]; then
    upload_dir="${UPLOAD_DIR:-/data/uploads}"
    setup_share_dir="${SETUP_SHARE_UPLOAD_DIR:-/data/setup-shares}"
    mkdir -p "$upload_dir" "$setup_share_dir"
    chown -R node:node "$upload_dir" "$setup_share_dir"
  fi
  exec gosu node "$@"
fi

exec "$@"
