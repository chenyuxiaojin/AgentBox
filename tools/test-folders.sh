#!/bin/bash
# End-to-end folder test using an empty, disposable Compose project on this Mac.
# No account, actual Mac folders, SSH keys, app launch or external requests.
set -euo pipefail
cd "$(dirname "$0")/.."
[[ -z "${DOCKER_HOST:-}" || "$DOCKER_HOST" == unix://* ]] || exit 2
[[ "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" == unix://* ]] || exit 2
export DOCKER_CONFIG="${DOCKER_CONFIG:-$HOME/.docker}"
unset COMPOSE_FILE COMPOSE_PROFILES COMPOSE_PROJECT_NAME DATA_VOLUME DESKTOP_PORT DATA_DIR
unset DESKTOP_DIR DOWNLOADS_DIR CODE_DIR SKILLS_DIR AGENTBOX_MAC_FOLDERS AGENTBOX_INSTALL_MASK
unset SINGBOX_CONFIG BOX_HOSTNAME AGENTBOX_EGRESS_LOCK PROXY_URL DESKTOP_IMAGE
export DESKTOP_IMAGE="${1:-agentbox-claude:local}"
name="files-$(uuidgen | tr A-Z a-z | cut -c1-10)"
proj="agentbox-claude-$name"
tmp=$(mktemp -d -t agentbox-folders)
tmp=$(cd "$tmp" && pwd -P)
export HOME="$tmp/Test Mac"
app="$HOME/项目/安装测试/AgentBox Demo"
mkdir -p "$HOME/Desktop" "$HOME/Downloads" "$app"/{desktop/root/custom-cont-init.d,proxy,instances/"$name"}
cp -R manager "$app/"
cp compose.isolated.yaml "$app/"
cp proxy/{resolv.conf,isolated.json,relay.py} "$app/proxy/"
cp desktop/root/custom-cont-init.d/35-mac-folders "$app/desktop/root/custom-cont-init.d/"
jq '.outbounds[0].server="host.docker.internal" | .outbounds[0].server_port=1' \
  proxy/sing-box.json.example > "$app/instances/$name/sing-box.json"
awk '/^    entrypoint: .*region-init/ {print "    entrypoint: [\"/bin/bash\", \"/fixture.sh\"]";next}
     /35-mac-folders:ro/ {print "      - ./fixture.sh:/fixture.sh:ro"} {print}' compose.yaml > "$app/compose.yaml"
cd "$app"
cat > fixture.sh <<'SH'
set -eu
# Match the image's /etc/s6-overlay/s6-rc.d/init-adduser/run.
usermod -o -u 1000 abc
cd /config
mkdir -p .config/claude-vm-hostrun .config/gtk-3.0
if [[ ! -f sentinel ]]; then
  echo preserved >sentinel
  echo "file:///tmp Personal" >.config/gtk-3.0/bookmarks
  echo fixture >.config/claude-vm-hostrun/agentbox-pair
  printf 'HOST_HOME="/Users/Mock Mac"\nSHARE_ROOT=""\nSHARE_MAPS=()\n' >.config/claude-vm-hostrun/env
  chown -R 1000:1000 /config
fi
/custom-cont-init.d/35-mac-folders
exec /usr/bin/python3 -I -B -S -m http.server 3000 --bind 127.0.0.1 --directory /tmp
SH
envfile="instances/$name/.env"
port=$(node -e 'const s=require("node:net").createServer().listen(0,"127.0.0.1",()=>{console.log(s.address().port);s.close()})')
cat > "$envfile" <<ENV
COMPOSE_FILE=compose.yaml:compose.isolated.yaml
AGENTBOX_EGRESS_LOCK=127.0.0.1:1
PROXY_URL=http://host.docker.internal:1
BOX_HOSTNAME=ab-folder-test
DESKTOP_PORT=$port
DATA_VOLUME=${proj}_test
SINGBOX_CONFIG=./instances/$name/sing-box.json
MEM_LIMIT=512m
ENV
cp "$envfile" original
dc() { docker compose -p "$proj" --env-file "$envfile" "$@"; }
dc config --format json | jq -e --arg name "$proj" '
  .name==$name and .volumes.data.name==($name+"_test") and (.services|has("hostrun")|not)
    and .services.desktop.entrypoint[1]=="/fixture.sh" and
    .services.relay.environment.TARGET=="127.0.0.1:1"' >/dev/null
test -z "$(docker ps -aq --filter "label=com.docker.compose.project=$proj")"
test -z "$(docker volume ls -q --filter "name=^${proj}_")"
cleanup() {
  dc down -t 2 -v >/dev/null 2>&1 || true
  docker volume rm "${proj}_test" >/dev/null 2>&1 || true
  cd /
  [[ -n "$tmp" && -f "$app/fixture.sh" ]] && rm -rf "$tmp"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
docker volume create "${proj}_test" >/dev/null
dc up -d --no-build --pull never --wait --wait-timeout 40
for i in {1..20}; do
  if curl -q --noproxy '*' -fs --max-time 1 -o /dev/null "http://127.0.0.1:$port/"; then break; fi
  sleep 1
done
switch_folders() {
  node --input-type=module -e '
    import { action, state } from "./manager/core.mjs";
    const [name, ...folders] = process.argv.slice(1);
    console.log(await action({ op: "folders", name, folders }, console.log));
    const [item] = (await state()).items;
    if (!item.ready || !item.locked || item.folders.selected.join()!==folders.join()) process.exit(1);
  ' "$name" "$@"
}
guest() { dc exec -T -u abc -w /config -e HOME=/config desktop bash -ec "$1"; }
before=$(dc ps -q local net relay)
echo "from Mac" >"$HOME/Desktop/共享 测试.txt"
switch_folders desktop downloads projects
guest 'grep -qx "from Mac" "/workspace/Desktop/共享 测试.txt"; echo updated >>"/workspace/Desktop/共享 测试.txt"
  echo download >/workspace/Downloads/receipt; echo project >/workspace/code/project
  test ! -e "/workspace/code/安装测试/AgentBox Demo/fixture.sh"
  test -f "Desktop/Mac 文件夹/项目/project"
  test "$(grep -c "^file:///workspace/" .config/gtk-3.0/bookmarks)" = 3
  test "$(hostrun --path "/workspace/Desktop/共享 测试.txt")" = "/Users/Mock Mac/Desktop/共享 测试.txt"
  test "$(hostrun --path /workspace/code/project)" = "/Users/Mock Mac/项目/project"'
grep -qx updated "$HOME/Desktop/共享 测试.txt"
grep -qx download "$HOME/Downloads/receipt"
grep -qx project "$HOME/项目/project"
switch_folders projects
guest 'test ! -e "/workspace/Desktop/共享 测试.txt"; test ! -e /workspace/Downloads/receipt
  test -f /workspace/code/project; test "$(grep -c "^file:///workspace/" .config/gtk-3.0/bookmarks)" = 1'
switch_folders
guest 'test ! -e /workspace/code/project; test ! -e "Desktop/Mac 文件夹"
  grep -qx preserved sentinel; grep -qx "file:///tmp Personal" .config/gtk-3.0/bookmarks
  grep -qx "SHARE_MAPS=()" .config/claude-vm-hostrun/env'
test "$(dc ps -q local net relay)" = "$before"
grep -qx updated "$HOME/Desktop/共享 测试.txt"
cmp "$envfile" original
echo "PASS: read/write, bookmarks, path translation, private install, selective off, full off, account volume and gateway"
