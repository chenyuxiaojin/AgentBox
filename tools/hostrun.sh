#!/bin/bash
# Pair one existing, locked AgentBox desktop. No changes to macOS proxy,
# Remote Login, shell startup files, keychain, or other instances.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
unset COMPOSE_FILE COMPOSE_PROJECT_NAME COMPOSE_PROFILES DATA_VOLUME DATA_DIR DESKTOP_IMAGE
. mac/lib-instance.sh
die() { printf '%s\n' "$*" >&2; exit 1; }
mode=${1:-status}
name=${2:-default}
[[ "$mode" == enable || "$mode" == disable || "$mode" == status ]] || die "用法：bash tools/hostrun.sh enable|disable|status [default]"
[[ "$name" =~ ^[a-z0-9][a-z0-9-]{0,19}$ ]] || die "实例名称无效"
instance_use "$name"
[[ "$(uname -s)" == Darwin && "$(id -u)" != 0 ]] || die "请使用 Mac 本人账户运行"
[[ "$(docker context inspect --format '{{.Endpoints.docker.Host}}')" == unix://* ]] || die "需要本机 Docker"
[[ -z "${DOCKER_HOST:-}" || "$DOCKER_HOST" == unix://* ]] || die "需要本机 Docker"
tag="hostrun:agentbox-claude-$name"
auth="$HOME/.ssh/authorized_keys"
[[ ! -L "$HOME/.ssh" && ! -L "$auth" ]] || die "为保护现有 SSH 配置，拒绝修改符号链接"
if [[ -e "$auth" ]]; then
  [[ -f "$auth" && -O "$auth" && -w "$auth" ]] || die "无法管理当前 Mac 用户的 SSH 公钥文件"
fi

paired() { [[ -f "$auth" ]] && grep -qF " $tag" "$auth" && awk -v mark="$tag" '$NF==mark {found=1} END {exit !found}' "$auth"; }
revoke() {
  paired || return 0
  local tmp
  tmp=$(mktemp "$auth.XXXXXXXX")
  awk -v mark="$tag" '$NF!=mark' "$auth" > "$tmp"
  chmod 600 "$tmp"
  mv "$tmp" "$auth"
}
desktop() { dc exec -T -u abc -w /config -e HOME=/config desktop "$@"; }
guest() { desktop /bin/bash -s -- "$1" "$tag" "${@:2}" < tools/hostrun-guest.sh; }
wire() { dc --profile hostrun "$@"; }
connected() { [[ "$(desktop timeout 24 hostrun -H 'uname -sm')" == "$(uname -sm)" ]]; }
if [[ "$mode" == status ]]; then
  if ! paired; then echo "$name 未授权 hostrun"; exit 0; fi
  [[ "$(get_env COMPOSE_PROFILES)" == hostrun ]] || die "已授权，实例没有启用 hostrun 服务"
  connected || die "已授权，Mac 命令执行未通过"
  echo "$name hostrun 已启用，Mac 实测通过"
  exit 0
fi
if [[ "$mode" == disable ]]; then
  revoke
  if [[ "$(get_env COMPOSE_PROFILES)" == hostrun ]]; then
    wire rm -sf hostrun
    set_env COMPOSE_PROFILES ""
    if [[ -n "$(dc ps -q --status running desktop)" ]]; then guest disable; fi
  fi
  echo "$name 已撤销 hostrun 登录授权，已在 Mac 启动的后台任务不受影响"
  exit 0
fi

[[ -n "$(get_env AGENTBOX_EGRESS_LOCK)" && "$(get_env COMPOSE_FILE)" == compose.yaml:compose.isolated.yaml ]] || die "仅支持已锁定网络的实例"
[[ -z "$(get_env DATA_DIR)" ]] || die "只支持命名数据卷"
profile=$(get_env COMPOSE_PROFILES)
[[ -z "$profile" || "$profile" == hostrun ]] || die "保留其他 Compose 配置，请先检查 COMPOSE_PROFILES"
[[ -n "$(dc ps -q --status running desktop)" ]] || die "请先启动对应桌面"
volume=$(wire config --format json | jq -er '
  select(.services.desktop.network_mode=="service:local" and .services.local.network_mode=="none"
    and .services.hostrun.network_mode=="bridge" and (.services.hostrun.ports // [] | length)==0
    and any(.services.hostrun.volumes[]; .target=="/wire" and .source=="data" and .volume.subpath==".agentbox-hostrun-socket"))
  | .volumes.data.name')
actual=$(docker inspect --format '{{range .Mounts}}{{if eq .Destination "/config"}}{{.Name}}{{end}}{{end}}' "$(dc ps -q desktop)")
[[ -n "$actual" && "$actual" == "$volume" ]] || die "实例数据卷与当前桌面不一致"
hostkey=$(awk '$1=="ssh-ed25519" && length($2)==68 {print $1, $2}' /etc/ssh/ssh_host_ed25519_key.pub)
[[ -n "$hostkey" ]] || die "未读到 Mac 本机 SSH 公钥"
command -v tmux >/dev/null || die "Mac 上需要安装 tmux"
user=$(id -un)
[[ "$user" =~ ^[a-zA-Z0-9._-]+$ ]] || die "不支持该用户名"
pub=$(guest prepare "$user" "$HOME" "$hostkey")
[[ "$pub" =~ ^ssh-ed25519\ [A-Za-z0-9+/]{68}$ ]] || die "实例返回的公钥格式无效"
printf '%s\n' "$pub" | /usr/bin/ssh-keygen -lf - >/dev/null
# Only this key gets a Homebrew PATH. No shell profile or proxy environment
# is copied. The command itself remains unrestricted, as in upstream hostrun.
options='from="127.0.0.1,::1",restrict,pty,command="export PATH=/opt/homebrew/bin:/opt/homebrew/sbin:/usr/local/bin:$HOME/.local/bin:$PATH; exec /bin/zsh -c \"${SSH_ORIGINAL_COMMAND:-exec /bin/zsh -l}\""'
line="$options $pub $tag"
added=0
rollback() {
  local code=$?
  if [[ "$code" -ne 0 ]]; then
    if [[ "$added" == 1 ]]; then revoke; fi
    if [[ -z "$profile" ]]; then wire rm -sf hostrun >/dev/null 2>&1 || true; fi
  fi
}
trap rollback EXIT
wire up -d --no-deps --no-build --pull never --wait --wait-timeout 25 hostrun
if paired; then
  grep -qxF "$line" "$auth" || die "现有授权与桌面不一致，未覆盖旧密钥"
else
  mkdir -p "$HOME/.ssh"
  if [[ -s "$auth" && -n "$(tail -c1 "$auth")" ]]; then printf '\n' >> "$auth"; fi
  added=1
  printf '%s\n' "$line" >> "$auth"
fi
desktop ssh -n host 'test "$(uname -s)" = Darwin && command -v tmux >/dev/null' || die "SSH 或 tmux 不可用"
connected || die "原版 hostrun 测试没有通过"
guest activate
if [[ "$profile" != hostrun ]]; then set_env COMPOSE_PROFILES hostrun; fi
echo "$name 已配对，原版 hostrun 已在 Mac 执行成功"
