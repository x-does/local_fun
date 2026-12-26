#!/usr/bin/env bash
# Called under the deployment lock by release.sh, from /opt/local-fun.
set -euo pipefail
src=$(dirname "$(dirname "$0")")
rev=$1
[[ $rev =~ ^[0-9a-f]{40}$ ]]
current=$(sed -nE 's/.*proxy_pass http:\/\/127.0.0.1:([0-9]+);/\1/p' deploy/kart.conf)
guest=$(sed -nE 's/.*proxy_pass http:\/\/127.0.0.1:([0-9]+)\/games\/kart\/;/\1/p' deploy/coast-preview.conf)
[[ $current =~ ^[0-9]+$ && $guest =~ ^[0-9]+$ ]]
idle() {
  local connections
  connections=$(ss -Htn state established "( dport = :$1 or sport = :$1 or dport = :$2 or sport = :$2 )") || return 1
  [[ -z $connections ]] || { echo "Connections on $1/$2; refusing replacement" >&2; return 1; }
}
idle "$current" "$guest"
for port in 3120 3122 3124; do
  listeners=$(ss -Hltn "( sport = :$port or sport = :$((port+1)) )")
  [[ -n $listeners ]] || break
done
[[ -z $listeners ]] || { echo 'No free release slot'; exit 1; }
project=kart-$port
[[ -z $(docker ps -aq --filter "label=com.docker.compose.project=$project") ]] || exit 1
tag=local-fun:$rev
docker build --build-arg REVISION="$rev" -t "$tag" "$src"
id=$(docker image inspect -f '{{.Id}}' "$tag")
export KART_IMAGE=$tag KART_PORT=$port PREVIEW_PORT=$((port+1))
compose=(docker compose --env-file /opt/local-fun/.env -p "$project" -f "$src/compose.yaml")
backup=$(mktemp -d /opt/local-fun/previous.XXXXXXXX)
cp deploy/{kart,coast-preview}.conf "$backup/"
switched=0
recover() {
  if (( switched )); then
    cp "$backup"/*.conf deploy/
    nginx -t && systemctl reload nginx || { echo 'Manual Nginx recovery required'; return 1; }
  fi
  if idle "$port" "$PREVIEW_PORT"; then "${compose[@]}" down; fi
}
trap recover EXIT
"${compose[@]}" up -d --no-build --pull never backend preview
for service in backend preview; do
  container=$("${compose[@]}" ps -q "$service")
  [[ $(docker inspect -f '{{.Image}}' "$container") == "$id" ]]
done
check() {
  curl -fsS --max-time 5 --retry 5 --retry-all-errors --retry-delay 1 "${1}health" >/dev/null
  docker run --rm -i --network host --entrypoint node "$id" --input-type=module - "$1" "$rev" "$2" < "$src/deploy/check.mjs"
}
check "http://127.0.0.1:$port/games/kart/" backend
check "http://127.0.0.1:$PREVIEW_PORT/games/kart/" preview
idle "$current" "$guest"
switched=1
sed -i "s/127.0.0.1:$current;/127.0.0.1:$port;/" deploy/kart.conf
sed -i "s|127.0.0.1:$guest/games|127.0.0.1:$PREVIEW_PORT/games|" deploy/coast-preview.conf
nginx -t
systemctl reload nginx
for route in kart kart-preview; do
  for attempt in {1..10}; do
    if curl -fsS --max-time 5 "https://dev.xdoes.space/games/$route/version" | grep -q "$rev"; then break; fi
    sleep 1
  done
done
check https://dev.xdoes.space/games/kart/ backend
check https://dev.xdoes.space/games/kart-preview/ preview
trap - EXIT
echo "Live: $rev ($id); previous routing: $backup"
# Keep the previous pair for rollback. Retire only older managed slots.
for old in 3120 3122 3124; do
  [[ $old != "$current" && $old != "$port" ]] || continue
  if idle "$old" "$((old+1))"; then
    docker compose --env-file /opt/local-fun/.env -p "kart-$old" -f "$src/compose.yaml" down
  fi
done
if [[ $current != 3112 && $guest != 3113 ]] && idle 3112 3113; then
  for legacy in kart-recovery-backend-1 kart-recovery-preview; do
    if docker container inspect "$legacy" >/dev/null 2>&1; then
      docker stop "$legacy"
      docker rm "$legacy"
    fi
  done
fi
