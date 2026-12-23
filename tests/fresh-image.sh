#!/bin/bash
# Disposable offline install. Do not attach the existing profile or any user directory.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
docker_bin=/Applications/Docker.app/Contents/Resources/bin/docker
local_docker(){ "$docker_bin" --context desktop-linux "$@"; }
[[ "$(local_docker context inspect desktop-linux --format '{{.Endpoints.docker.Host}}')" = unix:///* ]]
ref=agentbox-local:candidate
[[ "$(local_docker image inspect --format '{{index .Config.Labels "app.agentbox.owner"}}' "$ref")" = local-v1 ]]
img=$(local_docker image inspect --format '{{.Id}}' "$ref")
tmp=$(mktemp -d)
id=''
cleanup(){
  if [[ -n "$id" ]];then local_docker stop -t 8 "$id" >/dev/null || :;fi
  rm -rf "$tmp"
}
trap cleanup EXIT
ssh-keygen -t ed25519 -N '' -q -C test -f "$tmp/key"
id=$(local_docker run --detach --rm --network none --hostname agentbox --init \
  --name "agentbox-check-$$" --security-opt=no-new-privileges:true \
  --security-opt "seccomp=$PWD/security/browser.json" --cpus 2 --memory 4096m \
  --shm-size 768m --pids-limit 1024 --env TZ=UTC --env AB_SCALE=2 \
  --mount "type=bind,src=$tmp/key.pub,dst=/run/agentbox.pub,readonly" "$img")
as_maker(){ local_docker exec -u maker -e HOME=/home/maker "$id" /bin/bash -ec "source /etc/profile.d/agentbox.sh; $1"; }
for _ in {1..90};do
  if as_maker 'pgrep -x xfwm4 >/dev/null && pgrep -x xfdesktop >/dev/null && pgrep -x fcitx5 >/dev/null' 2>/dev/null;then break;fi
  sleep .4
done
as_maker '
isolated
test "$(id -un)" = maker
test "$AB_SCALE" = 2
test -s ~/.local/share/keyrings/login.keyring
ss -ltnH | grep -q "127.0.0.1:2222 "
ss -ltnH | grep -q "127.0.0.1:5901 "
xdpyinfo | grep dimensions
timeout 12 claude --version
timeout 12 codex --version
chromium --version
test -x /usr/bin/claude-desktop
timeout 15 chromium --headless --disable-gpu --no-first-run --user-data-dir=/tmp/empty-profile --dump-dom about:blank 2>/dev/null | grep -q "<body>"
launch terminal
launch browser
launch desktop
for n in {1..30};do
  if inspect | jq -e ".display and (.apps | contains([\"desktop\",\"browser\",\"terminal\"]))" >/dev/null;then break;fi
  sleep .6
done
inspect | jq -ce "select(.display and .oom==0 and .forward==false and (.apps | contains([\"desktop\",\"browser\",\"terminal\"]))) | {display,forward,oom,apps,memory}"
'
echo 'PASS: fresh home, separate identity, offline desktop, browser sandbox and CLI launch'
