#!/bin/bash
# 多开与每套独立身份（被 mac/*.command 调用：source mac/lib-instance.sh）。兼容 macOS 自带的 bash 3.2。
#
# 实例：
#   default    项目根目录的 .env + proxy/sing-box.json，compose 项目名 agentbox-claude
#   <名字>     instances/<名字>/.env + instances/<名字>/sing-box.json，compose 项目名 agentbox-claude-<名字>
# 每套有自己的端口、数据卷（登录状态彼此独立，可以登录不同账号）、主机名、硬件身份和上游代理配置。
# 配置格式修订：yyzjjeYv1BO0Kta9lWOL4_sL

INSTANCES_DIR="instances"
# shellcheck source=lib-dirs.sh
. mac/lib-dirs.sh   # get_env / set_env / setup_dirs，都作用于 $ENV_FILE

fail() { echo; echo "✗ $*"; [ -t 0 ] && { echo "按回车关闭"; read -r; }; exit 1; }

# ---------- 启动提示与旧版桌面快捷方式偏好 ----------
NOTICE_OWNER_SHA256=2f1792f6f93acdbae1c68d219296b179a6f3851d2bb3b49c6e14f055606a66d7
# 沿用原项目作者自用时不创建桌面快捷方式的偏好。
is_author() {
  local k
  k="$(grep -E '^LICENSE_KEY=' .env 2>/dev/null | tail -n1 | cut -d= -f2-)"
  [ -n "$k" ] && [ "$(printf %s "$k" | shasum -a 256 | cut -d' ' -f1)" = "$NOTICE_OWNER_SHA256" ]
}
show_notice() {
  if is_author; then return 0; fi
  echo
  echo "────────────────────────────────────────────────────────────"
  echo " AgentBox Claude · 隔离桌面"
  echo " https://github.com/chenyuxiaojin/AgentBox"
  echo "────────────────────────────────────────────────────────────"
}

instance_list() {
  echo default
  local d
  for d in "$INSTANCES_DIR"/*/; do [ -f "${d}.env" ] && basename "$d"; done 2>/dev/null
}

# 切换到某个实例：设置 INSTANCE / ENV_FILE / PROJECT
instance_use() {
  INSTANCE="$1"
  if [ "$INSTANCE" = default ]; then ENV_FILE=".env"; PROJECT="agentbox-claude"
  else ENV_FILE="$INSTANCES_DIR/$INSTANCE/.env"; PROJECT="agentbox-claude-$INSTANCE"; fi
  [ -f "$ENV_FILE" ] || { echo "找不到实例 $INSTANCE 的配置：$ENV_FILE"; return 1; }
}

dc() { docker compose -p "$PROJECT" --env-file "$ENV_FILE" "$@"; }

desktop_port() { get_env DESKTOP_PORT 13100; }
desktop_image() { get_env DESKTOP_IMAGE agentbox-claude:local; }
port_of() { ( instance_use "$1" >/dev/null 2>&1 && desktop_port ); }

# 选择实例：参数里给了就用参数；只有一套时直接用；否则列出来让用户选。ALLOW_ALL=1 时多一个"全部"。
# 结果放在 PICKED（实例名或 all）
instance_pick() {
  local arg="${1:-}" names=() n i ans name
  if [ -n "$arg" ]; then PICKED="$arg"; return 0; fi
  for name in $(instance_list); do names+=("$name"); done
  n=${#names[@]}
  if [ "$n" -le 1 ]; then PICKED=default; return 0; fi
  echo
  echo "【选择实例】"
  for ((i = 0; i < n; i++)); do printf '  %d) %-14s http://127.0.0.1:%s\n' $((i + 1)) "${names[$i]}" "$(port_of "${names[$i]}")"; done
  [ "${ALLOW_ALL:-0}" = 1 ] && echo "  a) 全部"
  read -r -p "  请输入编号（直接回车选 1）：" ans
  ans="${ans:-1}"
  if [ "${ALLOW_ALL:-0}" = 1 ] && [[ "$ans" == [aA] ]]; then PICKED=all; return 0; fi
  if [[ "$ans" =~ ^[0-9]+$ ]] && [ "$ans" -ge 1 ] && [ "$ans" -le "$n" ]; then PICKED="${names[$((ans - 1))]}"; return 0; fi
  fail "无效的编号：$ans"
}

# ---------- 身份 ----------

# 像真实 Linux 电脑的主机名：常见英文名 + 常见后缀，例如 maya-desktop。不用 box-3f9a 这种一眼可识别的格式。
gen_hostname() {
  local names=(alex amy andrew anna ben beth brian carlos chris claire daniel david diana emily emma eric ethan
    grace hannah henry isaac jack james jason jen jenny jessica john jordan josh julia kate kevin kyle laura leo
    linda lucas luke maria mark matt maya megan michael mike nate nick nina noah olivia omar paul peter rachel
    ryan sam sara sean sophia steve tom tony tyler victor will zoe aaron adam alan amber angela ashley austin
    blake brandon caleb cameron chloe cody colin dan derek dylan elena eli evan felix frank gavin hailey ian
    ivan jake jared jeff joel kai karen leah lily logan mason max mia nathan owen quinn ray riley rob ruby
    scott seth simon tara theo tim tina wes xavier yuri zack)
  local suf=(desktop desktop desktop pc pc workstation linux debian dev home office tower)
  local n="${names[$((RANDOM % ${#names[@]}))]}"
  if [ $((RANDOM % 10)) -eq 0 ]; then printf '%s\n' "$n"
  else printf '%s-%s\n' "$n" "${suf[$((RANDOM % ${#suf[@]}))]}"; fi
}

# 旧版本 .env.example / compose 的固定默认值：碰到就当成没设置，重新生成
is_old_default_hostname() { case "$1" in ""|debian-desktop) return 0 ;; esac; return 1; }

# 确保当前实例有自己的主机名和数据卷名（只在缺失或还是旧默认值时生成，之后保持不变）
ensure_identity() {
  local h
  h="$(get_env BOX_HOSTNAME)"
  if is_old_default_hostname "$h"; then
    h="$(gen_hostname)"; set_env BOX_HOSTNAME "$h"
    echo "  已为实例 $INSTANCE 生成主机名：$h"
  fi
  [ -n "$(get_env DATA_VOLUME)" ] || set_env DATA_VOLUME "$(instance_volume)"
}

instance_volume() {
  if [ "$INSTANCE" = default ]; then echo agentbox_claude_default
  else echo "${PROJECT}_config"; fi
}

# ---------- 新建实例 ----------

port_in_use() {
  local p="$1" i
  for i in $(instance_list); do [ "$(port_of "$i")" = "$p" ] && return 0; done
  lsof -nP -iTCP:"$p" -sTCP:LISTEN >/dev/null 2>&1
}

free_port() { local p=13101; while port_in_use "$p"; do p=$((p + 1)); done; echo "$p"; }

new_instance() {
  local name="$1" dir base_env base_sb port cur
  [[ "$name" =~ ^[a-z0-9][a-z0-9-]{0,19}$ ]] || fail "实例名只能用小写字母、数字和连字符，最多 20 个字符：$name"
  [ "$name" != default ] || fail "default 是默认实例的名字，请换一个"
  dir="$INSTANCES_DIR/$name"
  [ ! -e "$dir" ] || fail "实例 $name 已经存在：$dir"

  base_env=".env"; [ -f "$base_env" ] || base_env=".env.example"
  base_sb="proxy/sing-box.json"; [ -f "$base_sb" ] || base_sb="proxy/sing-box.json.example"
  mkdir -p "$dir" || fail "无法创建 $dir"
  # 新建实例单独选线路、授权共享。绝不复制另一台桌面的 Mac 文件夹和 hostrun。
  (umask 077; awk '!/^(AGENTBOX_EGRESS_LOCK|AGENTBOX_MAC_FOLDERS|AGENTBOX_INSTALL_MASK|DESKTOP_DIR|DOWNLOADS_DIR|CODE_DIR|SKILLS_DIR)=/ &&
    !/^COMPOSE_PROFILES=hostrun$/ && !/^COMPOSE_FILE=compose.yaml:compose.isolated.yaml$/' \
    "$base_env" > "$dir/.env") || fail "无法创建实例配置"
  cp "$base_sb" "$dir/sing-box.json"
  chmod 600 "$dir/.env"

  instance_use "$name" || fail "实例配置创建失败"
  port="$(free_port)"
  set_env DESKTOP_PORT "$port"
  set_env BOX_HOSTNAME "$(gen_hostname)"
  set_env DATA_VOLUME "$(instance_volume)"
  set_env SINGBOX_CONFIG "./$dir/sing-box.json"
  set_env DATA_DIR ""      # 数据放在这套自己的 Docker 数据卷里

  local cur_host def
  cur_host="$(sed -nE '/"outbounds"/,/\}/ s/.*"server": "([^"]*)".*/\1/p' "$dir/sing-box.json" | head -n1)"
  cur="$(sed -nE 's/.*"server_port": ([0-9]+).*/\1/p' "$dir/sing-box.json" | head -n1)"
  def="${cur:-7890}"
  if [ -n "$cur_host" ] && [ "$cur_host" != host.docker.internal ]; then def="${cur_host}:${def}"; fi
  echo
  echo "【实例 $name 的上游代理】"
  echo "  这套桌面的全部流量会经这个代理出去。不同实例可以用不同的代理（不同的出口）。"
  ask_proxy "$dir/sing-box.json" "$def"

  echo
  echo "  已创建实例 ${name}：端口 ${port}，主机名 $(get_env BOX_HOSTNAME)，数据卷 $(get_env DATA_VOLUME)"
  echo "  提示：每多开一套，建议在 Docker Desktop 里多分配 4–6 GB 内存，并按需调低 $dir/.env 里的 MEM_LIMIT。"
}

# ---------- 启动 ----------

ensure_docker() {
  if ! docker info >/dev/null 2>&1; then
    echo "正在启动 Docker Desktop..."
    open -a Docker
    local _
    for _ in $(seq 1 60); do docker info >/dev/null 2>&1 && break; sleep 2; done
  fi
  docker info >/dev/null 2>&1 || fail "Docker 没有启动成功，请手动打开 Docker Desktop 后重试"
}

# 询问上游代理，写进 <sing-box.json> 的出站和当前 $ENV_FILE 的 PROXY_URL（构建镜像时用）。
# 代理软件在这台 Mac 上只填端口；在局域网另一台电脑上填 IP:端口。填完从 Mac 这一侧试连一次。
# 用法：ask_proxy <sing-box.json> <回车时的默认值，例如 7890 或 192.168.1.10:7890>；结果说明放在 PROXY_SHOWN
ask_proxy() {
  local sb="$1" def="$2" ans yn host port test_host code
  [ -z "$(get_env AGENTBOX_EGRESS_LOCK)" ] || fail "该实例已锁定代理，不能切换线路"
  echo "  代理软件装在这台 Mac 上：只填端口，例如 7890"
  echo "  代理在局域网另一台电脑上：填 IP:端口，例如 192.168.1.10:7890（那台电脑的代理要开启「允许局域网连接」）"
  while true; do
    read -r -p "  请输入代理（直接回车用 ${def}）：" ans || fail "没有读到输入，请双击 mac/start.command 运行"
    ans="${ans:-$def}"; ans="${ans// /}"; ans="${ans#*://}"; ans="${ans%/}"
    if [[ "$ans" =~ ^[0-9]{1,5}$ ]]; then
      host=host.docker.internal; port="$ans"
    elif [[ "$ans" =~ ^([A-Za-z0-9.-]+):([0-9]{1,5})$ ]]; then
      host="${BASH_REMATCH[1]}"; port="${BASH_REMATCH[2]}"
    else
      echo "  ✗ 格式不对：只填端口（7890），或者填 IP:端口（192.168.1.10:7890）"; continue
    fi
    if [ "$port" -lt 1 ] || [ "$port" -gt 65535 ]; then echo "  ✗ 端口要在 1 到 65535 之间"; continue; fi
    # 容器里的 127.0.0.1 是容器自己，本机代理要经 host.docker.internal 访问
    case "$host" in localhost|127.0.0.1) host=host.docker.internal ;; esac
    test_host="$host"; [ "$host" = host.docker.internal ] && test_host=127.0.0.1
    printf '  正在测试代理...'
    code="$(curl -s -o /dev/null -m 8 -w '%{http_code}' --socks5-hostname "${test_host}:${port}" https://www.gstatic.com/generate_204 2>/dev/null)"
    if [ "$code" = 204 ]; then echo " 可以连通"; break; fi
    echo " 连不通"
    read -r -p "  请确认代理软件开着、端口没填错。直接回车重新填写，输入 y 仍然使用这个地址：" yn || fail "没有读到输入，请双击 mac/start.command 运行"
    case "$yn" in [yY]*) break ;; esac
  done
  # 只改出站那一段的 server（DNS 那段也有一个 server，不能动）
  sed -i '' -E "/\"outbounds\"/,/\}/ s/\"server\": \"[^\"]*\"/\"server\": \"${host}\"/" "$sb"
  sed -i '' -E "s/\"server_port\": [0-9]+/\"server_port\": ${port}/" "$sb"
  set_env PROXY_URL "http://${host}:${port}"
  if [ "$host" = host.docker.internal ]; then PROXY_SHOWN="本机端口 ${port}"; else PROXY_SHOWN="${host}:${port}"; fi
}

# 首次克隆仓库时：从模板生成默认实例的配置，并询问上游代理
first_run_default() {
  if [ ! -f .env ] && [ -f .env.example ]; then
    cp .env.example .env
    chmod 600 .env
  fi
  if [ ! -f proxy/sing-box.json ] && [ -f proxy/sing-box.json.example ]; then
    # 先写到临时文件，填完才放到位：中途关掉窗口的话，下次还会重新询问
    local tmp; tmp="$(mktemp)"
    cp proxy/sing-box.json.example "$tmp"
    echo
    echo "【首次配置：上游代理】"
    echo "  容器的全部流量会经 sing-box 透明网关转发到这个代理，它要同时支持 SOCKS5 和 HTTP（混合端口）。"
    ask_proxy "$tmp" 7890
    chmod 644 "$tmp"
    mv "$tmp" proxy/sing-box.json
    echo "  已写入上游代理：${PROXY_SHOWN}"
  fi
}

# Docker 虚拟机里有 DMI 硬件信息时，启用伪造覆盖层（对所有实例生效）
apply_dmi_override() {
  local img
  rm -f compose.override.yaml
  img="$(desktop_image)"
  if docker run --rm --entrypoint test "$img" -d /sys/devices/virtual/dmi/id 2>/dev/null; then
    cp compose.dmi.yaml compose.override.yaml
  fi
}

# 用独立窗口打开桌面（NO_BROWSER=1 时不打开）
open_desktop() {
  [ "${NO_BROWSER:-0}" = 1 ] && return 0
  if [ -d "/Applications/Google Chrome.app" ]; then open -na "Google Chrome" --args "--app=http://127.0.0.1:$1"
  else open "http://127.0.0.1:$1"; fi
}

start_instance() {
  local port img t0 told base wait_limit
  instance_use "$1" || fail "没有这个实例：$1"
  port="$(desktop_port)"
  echo
  echo "======== 实例 $INSTANCE ========"
  # 容器常驻后台：已经在运行就直接打开窗口
  if dc ps --status running -q desktop | grep -q . && curl -qfs --noproxy '*' -o /dev/null -m 2 "http://127.0.0.1:$port"; then
    echo "实例 $INSTANCE 已在运行，正在打开桌面..."
    open_desktop "$port"
    return 0
  fi
  setup_dirs
  ensure_identity
  # 平时直接用本机已有的镜像启动，不检查更新（更新镜像请双击 mac/rebuild.command）；只有第一次没有镜像时才构建
  img="$(desktop_image)"
  if ! docker image inspect "$img" >/dev/null 2>&1; then
    echo "第一次运行要下载并构建桌面镜像（约 6 GB），通常需要 10–30 分钟，请不要关闭这个窗口。"
    # Docker Desktop can pull an image even when BuildKit's metadata request fails.
    # Seed an empty local cache without changing an existing tag or daemon settings.
    base="$(sed -n 's/^ARG BASE_IMAGE=//p' desktop/Dockerfile | head -n1)"
    if [ -n "$base" ] && ! docker image inspect "$base" >/dev/null 2>&1; then
      docker pull "$base" || echo "基础镜像预下载没有完成，正在由构建器重试…"
    fi
    dc build || fail "镜像构建失败，请根据上面的报错排查，或附上这段输出到项目 Issue 反馈"
  fi
  apply_dmi_override
  docker volume create "$(get_env DATA_VOLUME)" >/dev/null 2>&1 || true
  dc up -d || fail "启动失败，请根据上面的报错排查，或附上这段输出到项目 Issue 反馈"
  echo "等待桌面就绪..."
  t0=$SECONDS; told=0
  wait_limit=300
  if [ "${AGENTBOX_INSTALLING:-0}" = 1 ]; then wait_limit=1800; fi
  while [ $((SECONDS - t0)) -lt "$wait_limit" ]; do
    curl -qfs --noproxy '*' -o /dev/null -m 2 "http://127.0.0.1:$port" && break
    sleep 2
    if [ "$told" = 0 ] && [ $((SECONDS - t0)) -gt 30 ]; then
      echo "（新数据卷第一次启动时，要在桌面里装好 Claude Code，网络慢时需要几分钟）"; told=1
    fi
  done
  curl -qfsS --noproxy '*' -o /dev/null -m 3 "http://127.0.0.1:$port" || fail "桌面未就绪，请检查代理与 desktop 日志"
  open_desktop "$port"
  echo "实例 $INSTANCE 已启动：http://127.0.0.1:$port"
}

# ---------- 桌面图标 ----------
# 安装和手动启动共用同一个图标。日常双击只唤醒原桌面，不进入管理台。
ensure_desktop_app() {
  [ -f .env ] && [ -d "$HOME/Desktop" ] || return 0
  if is_author; then return 0; fi
  if command -v node >/dev/null 2>&1; then
    node manager/app.mjs shortcut --if-needed
  else
    echo "桌面已启动。安装 Node.js 20 或更新版本后可生成桌面图标。"
  fi
}
