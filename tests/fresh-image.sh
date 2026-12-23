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
  if as_maker 'pgrep -x xfwm4 >/dev/null && pgrep -x xfdesktop >/dev/null && pgrep -x xfce4-session >/dev/null && pgrep -x xfce4-panel >/dev/null && pgrep -x fcitx5 >/dev/null' 2>/dev/null;then break;fi
  sleep .4
done
as_maker '
isolated
test "$(id -un)" = maker
test "$AB_SCALE" = 2
test ! -e /opt/agentbox/desktop/proxy.env
test "$http_proxy" = http://127.0.0.1:18080
test "$http_proxy" = "$https_proxy" && test "$HTTP_PROXY" = "$http_proxy" && test "$HTTPS_PROXY" = "$http_proxy"
test "$no_proxy" = localhost,127.0.0.1,::1 && test "$NO_PROXY" = "$no_proxy"
test -s ~/.local/share/keyrings/login.keyring
test "$(xfconf-query -c xfce4-panel -p /plugins/plugin-1)" = whiskermenu
test "$(xfconf-query -c xfce4-desktop -p /desktop-icons/style)" = 2
test -s "$(xfconf-query -c xfce4-desktop -p /backdrop/screen0/monitorVNC-0/workspace0/last-image)"
test "$(xfconf-query -c xfce4-keyboard-shortcuts -p "/commands/custom/<Alt>F1")" = xfce4-popup-whiskermenu
test "$(xdg-settings get default-web-browser)" = google-chrome.desktop
test "$(xdg-mime query default x-scheme-handler/claude)" = com.anthropic.Claude.desktop
for entry in agentbox-work agentbox-code agentbox-codex google-chrome com.anthropic.Claude; do
  file="$(xdg-user-dir DESKTOP)/$entry.desktop"
  test -x "$file"
  desktop-file-validate "$file"
  cmp "$file" "/usr/local/share/applications/$entry.desktop"
  gio info -a metadata::xfce-exe-checksum "$file" | grep -Fq "$(sha256sum "$file" |cut -d " " -f1)"
done
grep -Fxq "file:///work 项目" ~/.config/gtk-3.0/bookmarks
grep -Fxq "file:///inbox 素材" ~/.config/gtk-3.0/bookmarks
ss -ltnH | grep -q "127.0.0.1:2222 "
ss -ltnH | grep -q "127.0.0.1:5901 "
xdpyinfo | grep dimensions
timeout 12 claude --version
timeout 12 codex --version
google-chrome-stable --version
test ! -e /etc/opt/chrome/policies/managed/agentbox-claude.json
test "$(/opt/agentbox/chrome/extension status)" = "manual pending"
test -x /usr/bin/claude-desktop
timeout 15 google-chrome-stable --headless --disable-gpu --no-first-run --user-data-dir=/tmp/empty-profile --dump-dom about:blank 2>/dev/null | grep -q "<body>"
launch terminal
gio launch "$(xdg-user-dir DESKTOP)/google-chrome.desktop"
gio launch "$(xdg-user-dir DESKTOP)/com.anthropic.Claude.desktop"
gio launch "$(xdg-user-dir DESKTOP)/agentbox-work.desktop"
gio launch "$(xdg-user-dir DESKTOP)/agentbox-code.desktop"
gio launch "$(xdg-user-dir DESKTOP)/agentbox-codex.desktop"
for n in {1..30};do
  if inspect | jq -e ".display and (.apps | contains([\"desktop\",\"browser\",\"terminal\",\"files\",\"code\",\"codex\"]))" >/dev/null;then break;fi
  sleep .6
done
inspect | jq -ce "select(.display and .native and .oom==0 and .forward==false and (.apps | contains([\"desktop\",\"browser\",\"terminal\",\"files\",\"code\",\"codex\"]))) | {display,native,forward,oom,apps,memory}"
'
echo 'PASS: fresh home, separate identity, Xfce panel, trusted launchers, browser sandbox and offline apps'
