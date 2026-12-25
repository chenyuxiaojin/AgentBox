#!/bin/bash
# Run once from a stable local checkout. No global PATH or proxy changes.
set -euo pipefail
cd "$(dirname "$0")/.." || exit 1
fail() { printf '%s\n' "$*" >&2; exit 1; }
[[ "$(uname -s)" == Darwin ]] || fail "请在 Mac 上运行安装程序。"
[[ -f manager/app.mjs && -f mac/AgentBox ]] || fail "安装文件不完整，请重新下载 main 分支。"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:/opt/homebrew/opt/node@24/bin:/usr/local/opt/node@24/bin:/Applications/Docker.app/Contents/Resources/bin:$HOME/Applications/Docker.app/Contents/Resources/bin:$HOME/.docker/bin:$HOME/.local/bin"
node_ready() { node -e 'process.exit(Number(process.versions.node.split(".")[0]) < 20 ? 1 : 0)' >/dev/null 2>&1; }

if ! node_ready; then
  export PATH="/opt/homebrew/opt/node@24/bin:/usr/local/opt/node@24/bin:$PATH"
  if ! node_ready; then
    command -v brew >/dev/null || fail "缺少 Node.js 20 或更高版本。请由安装助手从 https://nodejs.org/ 安装 LTS 版后重试。"
    echo "正在安装 Node.js…"
    brew install node@24
    export PATH="$(brew --prefix node@24)/bin:$PATH"
    node_ready || fail "Node.js 尚未就绪，请检查安装结果。"
  fi
fi

if [[ ! -d /Applications/Docker.app && ! -d "$HOME/Applications/Docker.app" ]]; then
  command -v brew >/dev/null || fail "缺少 Docker Desktop。请由安装助手从 https://www.docker.com/products/docker-desktop/ 安装 Mac 版后重试。"
  echo "正在安装 Docker Desktop，系统授权和许可请本人确认。"
  brew install --cask docker-desktop
fi
command -v docker >/dev/null || fail "未找到 Docker Desktop 的命令行工具，请检查安装结果。"
# Preserve existing student installations and their separately owned volumes.
if compgen -G '.agentbox/*.json' >/dev/null; then
  [[ ! -f .env ]] || fail "检测到两套配置，请分别从原安装目录打开，未改动任何数据。"
  exec node agentbox.mjs install "$@"
fi
exec node manager/app.mjs install "$@"
