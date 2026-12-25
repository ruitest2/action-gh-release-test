#!/usr/bin/env bash
# Same loopback and cidfile isolation as gitea-overwrite-harness.sh, without
# admin credentials, an authenticated git remote, container logs or action code.
set -euo pipefail
[[ $GITEA_VERSION == 1.24.7 || $GITEA_VERSION == 1.26.4 ]]
work=$(mktemp -d)
cleanup() {
  local result=$? cid volumes remaining volume
  trap - EXIT
  if [[ -s $work/cid ]]; then
    cid=$(<"$work/cid")
    [[ $cid =~ ^[0-9a-f]{64}$ ]] || exit 1
    volumes=$(docker inspect -f '{{range .Mounts}}{{if eq .Type "volume"}}{{println .Name}}{{end}}{{end}}' "$cid") || result=1
    docker rm --force --volumes "$cid" >/dev/null || result=1
    remaining=$(docker container ls -aq --filter "id=$cid")
    [[ -z $remaining ]]
    while IFS= read -r volume; do
      [[ -n $volume ]] || continue
      remaining=$(docker volume ls -q --filter "name=^${volume}$")
      [[ -z $remaining ]]
    done <<<"$volumes"
    echo 'Run-owned Gitea container and inspected volumes absent.'
  fi
  rm -rf "$work"
  exit "$result"
}
trap cleanup EXIT
trap 'exit 1' INT TERM
url=http://127.0.0.1:3000
docker run --detach --cidfile "$work/cid" --publish 127.0.0.1:3000:3000 \
  --env GITEA__actions__ENABLED=false --env GITEA__database__DB_TYPE=sqlite3 \
  --env GITEA__security__INSTALL_LOCK=true --env GITEA__server__OFFLINE_MODE=true \
  --env GITEA__server__ROOT_URL="$url/" --env GITEA__service__DISABLE_REGISTRATION=true \
  "docker.gitea.com/gitea:$GITEA_VERSION" >/dev/null
cid=$(<"$work/cid")
[[ $cid =~ ^[0-9a-f]{64}$ ]]
for _ in {1..90}; do
  if curl -fs --max-time 3 "$url/api/v1/version" >"$work/version"; then break; fi
  sleep 2
done
jq -e --arg version "$GITEA_VERSION" '.version == $version' "$work/version" >/dev/null
password="Aa1!$(openssl rand -hex 24)"
docker exec --user git "$cid" gitea admin user create --username release-harness \
  --password "$password" --email release-harness@example.invalid --must-change-password=false >/dev/null 2>&1
GITEA_PASSWORD="$password" node scripts/replacement-providers.cjs gitea
