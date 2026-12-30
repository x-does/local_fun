#!/usr/bin/env bash
set -euo pipefail
export PORT=13100 WATCH=1 KART_URL=http://127.0.0.1:13100/games/kart/
unset DB_HOST PUBLIC_ORIGIN KART_ENV
for test in online amsterdam-browser public-browser garage-browser split-browser pit-browser extra-pit tilt; do
  node --import tsx server.ts &
  pid=$!
  trap 'kill "$pid" 2>/dev/null || true' EXIT
  curl -fsS --retry 5 --retry-connrefused --retry-delay 1 "${KART_URL}health"
  kill -0 "$pid"
  node --import tsx "tests/$test.ts"
  kill "$pid"
  wait "$pid" || true
  trap - EXIT
done
