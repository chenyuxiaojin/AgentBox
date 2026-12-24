#!/bin/sh
set -eu

# Only net gets NET_ADMIN. Docker publishes the desktop on the host's loopback.
# Never flush Docker's NAT rules. Restore our filter on every gateway restart.
for fw in iptables ip6tables; do
    "$fw" -P OUTPUT DROP
    "$fw" -F OUTPUT
    "$fw" -A OUTPUT -m conntrack --ctdir REPLY --ctstate ESTABLISHED,RELATED -j ACCEPT
done
iptables -A OUTPUT -o lo -d 127.0.0.1 -j ACCEPT
ip6tables -A OUTPUT -o lo -d ::1 -j ACCEPT

host=$(awk '$2 == "host.docker.internal" && $1 ~ /^[0-9.]+$/ { print $1; exit }' /etc/hosts)
test -n "$host"
proxy=${PROXY_IP:-$host}
port=${PROXY_PORT:?missing proxy}
iptables -A OUTPUT -o eth0 -p tcp -d "$proxy" --dport "$port" -m owner --uid-owner 0 -j ACCEPT
if [ "${HOSTRUN:-0}" = 1 ]; then
    iptables -A OUTPUT -o eth0 -p tcp -d "$host" --dport 22 -j ACCEPT
fi
# Block private destinations before any lookup can be forwarded to the upstream.
for range in 0.0.0.0/8 10.0.0.0/8 100.64.0.0/10 127.0.0.0/8 169.254.0.0/16 172.16.0.0/12 192.168.0.0/16 224.0.0.0/4; do
    iptables -A OUTPUT -d "$range" -j REJECT
done
iptables -A OUTPUT -o tun0 -j ACCEPT

# Replies to the local Selkies connection must go back over Docker's bridge.
# The OUTPUT policy above still denies new direct connections from that port.
ip rule del pref 8000 ipproto tcp sport 3000 lookup main 2>/dev/null || true
ip rule add pref 8000 ipproto tcp sport 3000 lookup main

jq --arg host "$host" --arg ip "$proxy" --argjson port "$port" '
  .outbounds[0] |= (.server=$ip | .server_port=$port) |
  .inbounds[0].route_exclude_address = (["127.0.0.0/8", ($host+"/32"), ($ip+"/32")] | unique)
' /etc/sing-box/template.json >/tmp/gateway.json
exec sing-box run -c /tmp/gateway.json
