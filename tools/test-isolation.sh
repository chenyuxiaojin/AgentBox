#!/bin/bash
# Exercise the real network stack with a blank desktop. Never stop a user's project.
set -euo pipefail
cd "$(dirname "$0")/.."
name=${1:-default}
check_ssh=${2:-}
[[ -z "$check_ssh" || "$check_ssh" == --hostrun ]] || exit 2
[[ "$name" =~ ^[a-z0-9][a-z0-9-]{0,19}$ ]] || exit 2
env_file="instances/$name/.env"
if [[ "$name" == default ]]; then env_file=.env; fi
test -f "$env_file"
case "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" in
  unix://*) ;;
  *) echo "仅在本机 Docker 中测试" >&2; exit 2 ;;
esac
[[ -z "${DOCKER_HOST:-}" || "$DOCKER_HOST" == unix://* ]] || exit 2

# Reuse only the pinned endpoint, its read-only configuration and the installed image.
unset COMPOSE_FILE COMPOSE_PROFILES COMPOSE_PROJECT_NAME AGENTBOX_EGRESS_LOCK SINGBOX_CONFIG PROXY_URL DESKTOP_IMAGE
unset AGENTBOX_MAC_FOLDERS AGENTBOX_INSTALL_MASK
config=$(docker compose --env-file "$env_file" config --format json | jq -ce '
  select(.services.local.network_mode=="none" and .services.net.network_mode=="service:local"
    and .services.desktop.network_mode=="service:local") |
  {pin:.services.relay.environment.TARGET, build:.services.relay.environment.BUILD_ENDPOINT,
   paired:(.services | has("hostrun")), image:.services.desktop.image,
   file:(.services.relay.volumes[]|select(.target=="/etc/agentbox/upstream.json")|.source)}')
if [[ -n "$check_ssh" ]]; then
  jq -e '.paired' <<< "$config" >/dev/null || { echo "该实例未启用 hostrun"; exit 2; }
  export COMPOSE_PROFILES=hostrun
fi
AGENTBOX_EGRESS_LOCK=$(jq -er .pin <<< "$config")
PROXY_URL=$(jq -er .build <<< "$config")
DESKTOP_IMAGE=$(jq -er .image <<< "$config")
SINGBOX_CONFIG=$(jq -er .file <<< "$config")
export AGENTBOX_EGRESS_LOCK PROXY_URL DESKTOP_IMAGE SINGBOX_CONFIG
[[ "$AGENTBOX_EGRESS_LOCK" =~ ^127\.0\.0\.1:[0-9]{1,5}$ ]] || exit 2
port=${AGENTBOX_EGRESS_LOCK##*:}
tag=ab-check-$(uuidgen | tr 'A-Z' 'a-z')
export BOX_HOSTNAME=isolated-test DESKTOP_PORT=0 DATA_VOLUME="${tag}_data"
export DATA_DIR= SKILLS_DIR= DESKTOP_DIR= DOWNLOADS_DIR= CODE_DIR= LICENSE_KEY=

# No external volumes, user directories, account or application startup.
dc() {
  docker compose -p "$tag" --env-file /dev/null -f compose.yaml -f compose.isolated.yaml -f - "$@" <<'YAML'
services:
  desktop:
    entrypoint: ["/usr/bin/python3", "-I", "-B", "-S", "-m", "http.server", "3000", "--bind", "127.0.0.1", "--directory", "/tmp"]
    command: []
volumes:
  data: !override {}
YAML
}
dc config --format json | jq -e --arg tag "$tag" --arg ssh "$check_ssh" '
 .name==$tag and (.services | has("hostrun")==($ssh=="--hostrun"))
 and ($ssh=="" or ((.services.hostrun.ports // [])==[] and
   any(.services.hostrun.volumes[]; .target=="/wire" and .source=="data" and .volume.subpath==".agentbox-hostrun-socket")))
 and .services.local.network_mode=="none" and .services.desktop.network_mode=="service:local"
 and .services.net.network_mode=="service:local" and .services.relay.ports[0].published=="0"
 and all(.volumes[]; (.name|startswith($tag+"_")) and (.external!=true))
 and all(.services.desktop.volumes[]; .type=="volume" or
    ((.target=="/etc/resolv.conf" or .target=="/custom-cont-init.d/35-mac-folders") and .read_only))' >/dev/null
test -z "$(docker ps -aq --filter "label=com.docker.compose.project=$tag")"
test -z "$(docker volume ls -q --filter "name=^${tag}_")"
trap 'dc down -t 3 --volumes >/dev/null' EXIT
trap 'exit 130' INT TERM
boot() { dc up -d --no-build --pull never --wait --wait-timeout 40; }
ssh_wire() {
  [[ -n "$check_ssh" ]] || return 0
  dc exec -T hostrun sh -ec '
    grep -q "^CapBnd:.*0000000000000000" /proc/1/status
    grep -q "^Uid:[[:space:]]*1000" /proc/1/status
    test "$(iptables -S OUTPUT | wc -l)" = 2
    test "$(ip6tables -S OUTPUT)" = "-P OUTPUT DROP"
    iptables -S OUTPUT | grep -q "^-P OUTPUT DROP"
    iptables -C OUTPUT -o eth0 -p tcp -d "$1" --dport 22 -j ACCEPT
  ' sh "$host"
  # Only identify our own Mac's SSH service. No keys or login in this copy.
  dc exec -T -u 1000:1000 desktop timeout 8 perl -MIO::Socket::UNIX -e '
    die "Unexpected key" if -e "/config/.ssh/id_agentbox_host";
    my $s = IO::Socket::UNIX->new(Peer=>"/config/.agentbox-hostrun-socket/mac.sock") or die $!;
    die "No host SSH" unless <$s> =~ /^SSH-2[.]0-OpenSSH/;
    print "Dedicated SSH transport OK (no authentication)\n";'
}
ui() { curl -q --noproxy '*' -fsS --retry 3 --retry-all-errors --retry-delay 1 -m 4 -o /dev/null -w 'UI HTTP %{http_code}\n' "http://$(dc port relay 3000)/"; }
online() {
  ui
  ssh_wire
  dc exec -T desktop bash -ec '
    set -o pipefail
    test ! -e /sys/class/net/eth0
    ip -4 -o route get 1.1.1.1 | grep "dev tun0"
    nc -n -z -w 2 127.0.0.1 3000
    for dst in "$1" 10.0.0.1 172.17.0.1 169.254.169.254 2606:4700:4700::1111; do
      if ip route get "$dst" >/dev/null 2>&1; then exit 3; fi
    done
    if nc -n -z -w 2 "$1" "$2"; then exit 4; fi
    # Never print the public IP. Verify HTTPS through the tunnel without
    # making the test depend on one third-party diagnostic endpoint.
    for attempt in 1 2 3 4; do
      if [[ "$(curl -q --noproxy "*" -4 -fsS --connect-timeout 12 -m 20 -o /dev/null -w "%{http_code}" https://www.gstatic.com/generate_204)" == 204 ]]; then
        echo "Tunnel HTTPS 204"; exit 0
      fi
      if curl -q --noproxy "*" -4 -fsS --connect-timeout 12 -m 20 https://www.cloudflare.com/cdn-cgi/trace | grep -q "^ip="; then
        echo "Tunnel HTTPS trace verified"; exit 0
      fi
    done
    exit 10
  ' bash "$host" "$port"
}
offline() {
  ssh_wire
  dc exec -T desktop bash -ec '
    test ! -e /sys/class/net/eth0
    for dst in 1.1.1.1 www.cloudflare.com www.gstatic.com; do
      if curl -q --noproxy "*" -4 -s -o /dev/null -m 5 -w "$dst HTTP %{http_code}\n" "https://$dst/cdn-cgi/trace"; then exit 5; fi
    done
    if timeout 5 getent ahostsv4 www.iana.org >/dev/null; then exit 6; fi
  '
}
echo "Testing $name in $tag"
if [[ -n "$check_ssh" ]]; then
  dc up -d --no-build --pull never --wait --wait-timeout 40 desktop
  dc exec -T desktop install -d -o 1000 -g 1000 -m 700 /config/.agentbox-hostrun-socket
fi
boot
host=$(dc exec -T relay awk '/[[:space:]]host.docker.internal($|[[:space:]])/{print $1;exit}' /etc/hosts)
test -n "$host"
dc exec -T relay sh -ec '
  grep -q "^CapBnd:.*0000000000000000" /proc/1/status
  test "$(iptables -S OUTPUT | wc -l)" = 3
  iptables -S OUTPUT | grep "^-P OUTPUT DROP"
  ip6tables -S OUTPUT | grep "^-P OUTPUT DROP"
  iptables -C OUTPUT -o eth0 -p tcp -d "$1" --dport "$2" -j ACCEPT
' sh "$host" "$port"
online

echo 'Upstream unavailable'
block=(-p tcp --dport "$port" -j REJECT --reject-with tcp-reset)
dc exec -T relay iptables -I OUTPUT 1 "${block[@]}"
offline
dc exec -T relay iptables -nvL OUTPUT | awk '$3=="REJECT" && $1>0 {print "Rejected packets:",$1; hit=1} END {exit !hit}'
dc exec -T relay iptables -D OUTPUT "${block[@]}"

echo 'Gateway stopped'
dc stop -t 3 net
dc exec -T desktop sh -ec 'test ! -e /sys/class/net/tun0; ! ip route get 1.1.1.1 2>/dev/null'
dc exec -T desktop sh -ec 'if curl -q -s --proxy socks5h://127.0.0.1:15481 --noproxy "" -m 4 -o /dev/null https://1.1.1.1/; then exit 7;fi'
offline
ui
boot
echo 'Gateway crash and recovery'
dc exec -T desktop bash -c '
  up=0; down=0; other=0
  for n in {1..160}; do
    route=$(ip -4 -o route get 1.1.1.1 2>/dev/null || true)
    case "$route" in *" dev tun0 "*) ((up++));; "") ((down++));; *) ((other++));; esac
    if [[ -e /sys/class/net/eth0 ]] || ip -6 route get 2606:4700:4700::1111 >/dev/null 2>&1;then ((other++));fi
    sleep .05
  done
  echo "Tunnel=$up offline=$down unexpected=$other"
  ((up>0 && down>0 && other==0))
' & monitor=$!
dc kill -s SIGKILL net
dc stop -t 2 net
boot
wait "$monitor"
online
echo 'Cold start'
dc stop -t 3
boot
online
echo "PASS $name"
