#!/bin/bash
# Normal installs never modify a global registry, shell profile, proxy, or SSH config.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
fail() { printf '%s\n' "$*" >&2; exit 1; }
[[ "$(uname -s)/$(uname -m)" = Darwin/arm64 ]] || fail '此版需要 Apple 芯片 Mac。'
[[ -x /Applications/Docker.app/Contents/Resources/bin/docker ]] || fail '缺少 Docker Desktop，请安装并完成首次设置。'
settings="$HOME/Library/Application Support/AgentBox/settings.json"
port=
desktop=no
open=yes
source_build=no
while (( $# ));do
  case "$1" in
    --proxy) [[ $# -ge 2 ]] || fail '缺少本机端口'; port=$2;shift 2;;
    --desktop) desktop=yes;shift;;
    --from-source) source_build=yes;shift;;
    --no-open) open=no;shift;;
    *) fail "不支持的参数 $1";;
  esac
done
if [[ -f "$settings" ]];then
  old=$(/usr/bin/plutil -extract proxy raw -o - "$settings") || fail '配置文件不可读，已保留原文件。'
  [[ -z "$port" || "$port" = "$old" ]] || fail '已有工作舱。请在控制台的「连接与自检」中切换端口。'
  port=$old
fi
if [[ -z "$port" && -t 0 ]];then read -r -p 'Mac 本机的 HTTP 或混合代理端口？ ' port;fi
[[ "$port" =~ ^[1-9][0-9]{3,4}$ ]] && ((port>=1024 && port<=65535)) || fail '需要 --proxy 后跟本机的 HTTP 或混合端口。'
proxy="http://127.0.0.1:$port"
printf '%s\n' '1/5  检测指定代理'
/usr/bin/curl -q --noproxy '' -x "$proxy" -fsS --max-time 12 -o /dev/null https://deb.debian.org/debian/ || fail '该端口未通过 HTTP 代理检查，未更改 Mac 配置。'
box=./target/release/abctl
if [[ -f BUNDLE.SHA256 && "$source_build" = no ]];then
  printf '%s\n' '2/5  检查随包提供的本地程序和界面文件'
  /usr/bin/shasum -a 256 --quiet -c BUNDLE.SHA256 || fail '文件校验失败，请重新取得完整安装包。'
  [[ -x "$box" ]] || fail '打包程序没有执行权限，请使用系统归档实用工具完整解压。'
else
  printf '%s\n' '2/5  安装显示组件，编译本机控制台'
  for app in cargo rustc npm node;do command -v "$app" >/dev/null || fail "缺少 $app，请安装开发工具或使用 Apple 芯片版安装包。";done
  npm ci --ignore-scripts --no-audit --no-fund --registry=https://registry.npmjs.org --proxy "$proxy" --https-proxy "$proxy"
  CARGO_HTTP_PROXY="$proxy" /bin/bash scripts/compile.sh
fi
"$box" init --proxy "$port"
printf '%s\n' '3/5  准备独立 Docker 镜像，首次下载较大'
"$box" ensure-image
printf '%s\n' '4/5  启动工作舱'
"$box" start --no-open
printf '%s\n' '5/5  检查 SSH、目录、网络及应用'
"$box" check
if [[ "$desktop" = yes ]];then
  /bin/bash scripts/launcher.sh || printf '%s\n' '桌面图标生成未完成。可双击项目中的「启动 AgentBox.command」。'
fi
if [[ "$open" = yes ]];then "$box" open;fi
printf '%s\n' '安装完成。下次双击桌面上的 AgentBox 或项目中的「启动 AgentBox.command」。'
