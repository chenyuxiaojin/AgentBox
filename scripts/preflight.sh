#!/bin/bash
# Local-only diagnostics. No changes to Docker or the user's proxy.
set -eu
cd "$(dirname "$0")/.."
export PATH="$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin:/usr/bin:/bin:/usr/sbin:/sbin:$PATH"
bad=0
good(){ printf '✓  %s\n' "$1"; }
problem(){ printf '×  %s\n' "$1";bad=1; }
if [[ "$(uname -s)/$(uname -m)" = Darwin/arm64 ]];then good 'Apple 芯片 Mac';else problem '仅支持 Apple 芯片 Mac';fi
d=/Applications/Docker.app/Contents/Resources/bin/docker
if [[ -x "$d" ]];then
  good '已安装 Docker Desktop'
  address=$("$d" context inspect desktop-linux --format '{{.Endpoints.docker.Host}}' 2>/dev/null || :)
  if [[ -n "$address" && "$address" != unix://* ]];then problem 'desktop-linux 不是本机 Unix 套接字，请核对 Docker 上下文'
  elif [[ -n "$address" ]] && "$d" --context desktop-linux info -f '{{.ServerVersion}}' >/dev/null 2>&1;then
    good '本机 Docker 引擎运行中'
    "$d" --context desktop-linux info -f '   {{.NCPU}} 核引擎，内存 {{.MemTotal}} 字节'
  else
    printf '%s\n' '·  Docker Desktop 尚未就绪。启动 Docker 可能会按现有策略自动恢复其他容器。'
  fi
else problem '请先安装 Docker Desktop 并完成首次设置';fi
space=$(df -Pk "$HOME"|awk 'END {print int($4/1024/1024)}')
printf '·  当前用户磁盘约剩余 %s GiB\n' "$space"
if ((space<10));then printf '%s\n' '·  建议为首次构建预留 10 GiB 以上。';fi
if [[ -f BUNDLE.SHA256 ]];then
  if /usr/bin/shasum -a 256 --quiet -c BUNDLE.SHA256;then good '随包程序和界面文件校验通过';else problem '文件缺失或校验失败';fi
else
  for name in rustc cargo node npm;do
    if command -v "$name" >/dev/null;then good "$("$name" --version) ($name)";else problem "源码构建缺少 $name";fi
  done
  if command -v rustc >/dev/null;then
    rustc --version|awk '{split($2,v,".");exit !(v[1]>1||v[1]==1&&v[2]>=85)}' || problem 'Rust 版本应至少为 1.85'
  fi
fi
settings="$HOME/Library/Application Support/AgentBox/settings.json"
if [[ -r "$settings" ]];then
   good '检测到已有 AgentBox 设置，重复安装会保留它'
else
   printf '%s\n' '·  第一次使用，请提供本机 HTTP 或混合代理端口。'
fi
if [[ ${1:-} = --proxy ]];then
   p=${2:-}
   if [[ "$p" =~ ^[1-9][0-9]{3,4}$ ]] && ((p>=1024 && p<=65535)) &&
      /usr/bin/curl -q -fsS -x "http://127.0.0.1:$p" --noproxy '' --max-time 12 -o /dev/null https://deb.debian.org/debian/;then
      good '候选端口可代理 HTTPS 请求'
   else problem '候选端口无效或无法代理 HTTPS 请求';fi
fi
exit "$bad"
