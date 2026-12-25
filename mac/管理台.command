#!/bin/bash
cd "$(dirname "$0")/.." || exit 1
export PATH="/opt/homebrew/opt/node@24/bin:/usr/local/opt/node@24/bin:/opt/homebrew/bin:/usr/local/bin:/Applications/Docker.app/Contents/Resources/bin:$HOME/Applications/Docker.app/Contents/Resources/bin:$HOME/.docker/bin:$HOME/.local/bin:$PATH"
if ! node -e 'process.exit(Number(process.versions.node.split(".")[0])<20?1:0)' 2>/dev/null; then
  echo '请先安装 Node.js 20 或更新版本，建议使用 Node.js 24 LTS。'
  read -r
  exit 1
fi
exec node manager/app.mjs open
