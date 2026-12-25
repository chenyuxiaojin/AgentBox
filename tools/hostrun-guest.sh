#!/bin/bash
# Delivered to the running AgentBox desktop as abc by tools/hostrun.sh.
# The existing GoldCage /usr/local/bin/hostrun remains the command runner.
set -euo pipefail
umask 077
[[ "$HOME" == /config && "$(id -u)" == 1000 && -e /.dockerenv ]] || exit 2
cd "$HOME"
action=$1
tag=$2
conf=.config/claude-vm-hostrun
key=.ssh/id_agentbox_host
sock=.agentbox-hostrun-socket
skill=.claude/skills/claude-vm-hostrun/SKILL.md
start='<!-- >>> agentbox-hostrun >>> -->'
end='<!-- <<< agentbox-hostrun <<< -->'
die() { echo "$*" >&2; exit 1; }

# Keep existing SSH configuration and Claude instructions outside our blocks.
block() {
  local file=$1 begin=$2 finish=$3 tmp
  [[ ! -L "$file" ]] || die "Refusing a symlink at $file"
  [[ -f "$file" ]] || { [[ "$action" != disable ]] || return 0; touch "$file"; }
  tmp=$(mktemp "$file.XXXXXX")
  awk -v b="$begin" -v e="$finish" '
    $0==b { if (inside || found) exit 2; inside=1; found=1; next }
    $0==e { if (!inside) exit 2; inside=0; next }
    !inside { print }
    END { if (inside) exit 2 }' "$file" >"$tmp" || { rm -f "$tmp"; die "Invalid markers in $file"; }
  if [[ "$action" != disable ]]; then
    printf '%s\n' "$begin" >>"$tmp"
    cat >>"$tmp"
    printf '%s\n' "$finish" >>"$tmp"
  fi
  chmod --reference="$file" "$tmp"
  mv "$tmp" "$file"
}

if [[ "$action" == disable ]]; then
  block .ssh/config '# >>> agentbox-hostrun' '# <<< agentbox-hostrun'
  block .claude/CLAUDE.md "$start" "$end"
  if [[ -f "$conf/agentbox-pair" && "$(<"$conf/agentbox-pair")" == "$tag" ]]; then
    rm -f "$conf/env" "$conf/transport.py" "$conf/agentbox-pair" .ssh/known_hosts_agentbox "$key" "$key.pub"
    if [[ -f "$skill" ]] && grep -qxF "$start" "$skill"; then rm -f "$skill"; fi
  fi
  exit 0
fi

if [[ "$action" == prepare ]]; then
  host_user=$3
  host_home=$4
  host_public=$5
  [[ -x /usr/local/bin/hostrun && -x /usr/bin/python3 && -x /usr/bin/ssh ]] || die "缺少原版 hostrun 或 OpenSSH"
  for f in .ssh "$conf" "$sock" "$key" "$key.pub" .ssh/config .ssh/known_hosts_agentbox "$conf/env" "$conf/transport.py" "$conf/agentbox-pair" "$skill"; do
    [[ ! -L "$f" ]] || die "Refusing a symlink at $f"
  done
  if [[ -f "$conf/agentbox-pair" ]]; then
    [[ "$(<"$conf/agentbox-pair")" == "$tag" ]] || die "桌面已有其他配对"
  else
    for f in "$key" "$key.pub" .ssh/known_hosts_agentbox "$conf/env" "$conf/transport.py" "$skill"; do
      [[ ! -e "$f" ]] || die "保留已有配置，无法覆盖 $f"
    done
    if [[ -f .ssh/config ]] && grep -Eiq '^[[:space:]]*Host[[:space:]]+host([[:space:]]|$)' .ssh/config; then die "SSH 别名 host 已使用"; fi
  fi
  mkdir -p .ssh "$conf" "$sock"
  chmod 700 .ssh "$sock"
  printf '%s\n' "$tag" > "$conf/agentbox-pair"
  if [[ ! -f "$key" ]]; then ssh-keygen -q -t ed25519 -N '' -C "$tag" -f "$key"; fi
  chmod 600 "$key"
  printf 'agentbox-mac %s\n' "$host_public" > .ssh/known_hosts_agentbox
  # Pass a connected Unix socket directly to OpenSSH, without a local TCP port.
  cat > "$conf/transport.py" <<'PY'
import socket

with socket.socket(socket.AF_UNIX) as link, socket.socket(fileno=1) as control:
    link.connect("/config/.agentbox-hostrun-socket/mac.sock")
    socket.send_fds(control, [b"\0"], [link.fileno()])
PY
  block .ssh/config '# >>> agentbox-hostrun' '# <<< agentbox-hostrun' <<SSH
Host host
  HostName agentbox-mac.invalid
  HostKeyAlias agentbox-mac
  User $host_user
  IdentityFile ~/.ssh/id_agentbox_host
  IdentitiesOnly yes
  IdentityAgent none
  BatchMode yes
  PreferredAuthentications publickey
  ForwardAgent no
  ForwardX11 no
  ClearAllForwardings yes
  StrictHostKeyChecking yes
  HostKeyAlgorithms ssh-ed25519
  UserKnownHostsFile ~/.ssh/known_hosts_agentbox
  GlobalKnownHostsFile /dev/null
  UpdateHostKeys no
  ProxyCommand /usr/bin/python3 -I -B -S /config/.config/claude-vm-hostrun/transport.py
  ProxyUseFdpass yes
  ConnectTimeout 8
  ServerAliveInterval 30
  ServerAliveCountMax 2
SSH
  chmod 600 .ssh/config
  {
    printf 'HOST_ALIAS=host\nHOST_IP=agentbox-mac.invalid\nHOST_USER=%q\nHOST_HOME=%q\n' "$host_user" "$host_home"
    printf 'SHARE_ROOT=""\nSHARE_MAPS=()\nVM_NAME=%q\n' "${tag#hostrun:}"
    printf 'KEYCHAIN=off\nWATCHDOG=off\nREPO=/opt/claude-vm-hostrun\n'
  } > "$conf/env"
  ssh-keygen -y -f "$key" | awk '{print $1, $2}'
  exit 0
fi

[[ "$action" == activate && -S "$sock/mac.sock" && "$(<"$conf/agentbox-pair")" == "$tag" ]] || exit 2
mkdir -p .claude/skills/claude-vm-hostrun
block .claude/CLAUDE.md "$start" "$end" <<'INSTRUCTIONS'
## AgentBox 与 Mac
- Claude 桌面、Claude Code、登录、令牌、会话及 Claude API 请求始终留在 AgentBox 内。线路断开就停止，禁止向 Mac 传递 Claude 凭据、通过 Mac 转发 Claude 流量或在 Mac 启动 Claude。不要改动 Mac 的代理或网络设置。
- 用户授权的普通项目工作优先通过原版 hostrun 在 Mac 执行，使用 Mac 的程序、性能和现有网络。适用于本机文件操作、构建、安装项目依赖、测试、下载和音视频处理。hostrun 失败时说明情况。涉及删除、发布、敏感文件等仍按用户授权范围处理。
- 用 hostrun -H '命令' 在 Mac 主目录执行，用 hostrun -C '/Users/…/项目路径' '命令' 指定 Mac 项目目录。已共享的目录可从文件选择器里的「Mac 桌面」「Mac 下载」「Mac 项目」打开。在其中运行 hostrun 时自动换算路径。未共享的文件和容器临时文件不会自动同步。长任务用 -d，详细用法见 claude-vm-hostrun。
INSTRUCTIONS
cat > "$skill" <<'HELP'
---
name: claude-vm-hostrun
description: 从 AgentBox 通过原版 hostrun 在 Mac 上操作用户指定的本机项目，运行工具、构建、下载、测试、渲染和管理后台任务。
---
<!-- >>> agentbox-hostrun >>> -->
使用容器中的 /usr/local/bin/hostrun。Mac 网络仅用于用户交给 Mac 的普通任务。Claude 登录、账号、凭据和接口访问留在容器，代理出错时停止。不要用本机命令代替 Claude 的网络，也不要更改代理。

- hostrun -H 'uname -sm' 在 Mac 主目录运行。
- hostrun -C '/Users/…/项目目录' '命令' 直接使用 Mac 路径。先核对目标，不遍历无关的个人文件。
- hostrun -H -d jobname '命令' 后台运行。hostrun --wait jobname -T 300 等待，hostrun --log jobname 查看日志。
- 前台中断后先用 hostrun --ls 检查，再用 hostrun --attach 任务名 接回。超时不代表任务已退出。
- 管理台可单独开关共享。先用 hostrun --path 检查路径，已共享的 /workspace/Desktop、/workspace/Downloads 和 /workspace/code 依次对应 Mac 的桌面、下载和项目。对共享目录的修改直接影响 Mac 原件。未共享时用 Mac 路径执行。不要传输登录资料、个人密钥或完整环境变量。
- 连接失败时检查 Mac 和 AgentBox 是否运行，沿用现有 SSH 别名 host。不要修改主机密钥、打开端口、取消隔离或重跑普通版配对脚本。
HELP
if [[ -r /custom-cont-init.d/35-mac-folders ]]; then
  /bin/bash /custom-cont-init.d/35-mac-folders
fi
