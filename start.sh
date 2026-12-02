#!/usr/bin/env bash
cd "$(dirname "$0")"
if command -v open >/dev/null 2>&1; then
  (sleep 1 && open "http://127.0.0.1:3456") &
elif command -v xdg-open >/dev/null 2>&1; then
  (sleep 1 && xdg-open "http://127.0.0.1:3456") &
fi
node server.mjs
