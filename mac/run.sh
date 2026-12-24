#!/bin/bash
# GoldCage by jidouqie · AgentBox student launcher
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.docker/bin:/Applications/Docker.app/Contents/Resources/bin"
umask 077

arch=$(uname -m)
case "$arch" in
  arm64) docker_arch=arm64; sha=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14 ;;
  x86_64) arch=x64; docker_arch=amd64; sha=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272 ;;
  *) echo "请使用 Apple 芯片或 Intel 64 位 Mac。"; exit 1 ;;
esac

# Install only into this working copy if the student's Node is missing or too old.
node_bin=$(command -v node || true)
if ! "$node_bin" -e 'process.exit(+process.versions.node.split(".")[0] >= 22 ? 0 : 1)' 2>/dev/null; then
  dist="node-v24.24.0-darwin-$arch"
  node_bin="$PWD/.agentbox/tools/$dist/bin/node"
  if [ ! -x "$node_bin" ]; then
    echo "正在下载 Node.js 到本项目，并校验官方 SHA-256。"
    mkdir -p .agentbox/tools
    file=$(mktemp .agentbox/tools/node.XXXXXXXX)
    trap 'rm -f "$file"' EXIT
    curl -qfSL --retry 2 "https://nodejs.org/dist/v24.24.0/$dist.tar.gz" -o "$file"
    printf '%s  %s\n' "$sha" "$file" | shasum -a 256 -c -
    tar -xzf "$file" -C .agentbox/tools "$dist/bin/node" "$dist/LICENSE"
    rm -f "$file"
    trap - EXIT
  fi
fi

if ! command -v docker >/dev/null; then
  echo "缺少 Docker Desktop。正在下载官方安装包，请在系统弹窗中确认安装。"
  (
    tmp=$(mktemp -d)
    mount="$tmp/docker"
    trap 'hdiutil detach "$mount" -quiet 2>/dev/null || true; rm -f "$tmp/Docker.dmg"; rmdir "$mount" "$tmp" 2>/dev/null || true' EXIT
    curl -qfSL --retry 2 "https://desktop.docker.com/mac/main/$docker_arch/Docker.dmg" -o "$tmp/Docker.dmg"
    hdiutil attach -readonly -nobrowse -mountpoint "$mount" "$tmp/Docker.dmg" -quiet
    codesign --verify --strict -R='anchor apple generic and identifier "com.docker.docker" and certificate leaf[subject.OU] = "9BNSXJN65R"' "$mount/Docker.app"
    osascript - "$mount/Docker.app/Contents/MacOS/install" <<'APPLESCRIPT'
on run argv
  do shell script (quoted form of (item 1 of argv)) with administrator privileges
end run
APPLESCRIPT
  )
  open -a Docker
fi

if [ "$1" = config ] && [ "$#" = 1 ]; then set -- setup; fi
if [ "$#" -eq 2 ] && [[ "$2" != -* ]]; then
  if [ "$2" = all ]; then set -- "$1" --all; else set -- "$1" --name "$2"; fi
fi
if [ "${NO_BROWSER:-0}" = 1 ]; then set -- "$@" --no-open; fi
exec "$node_bin" agentbox.mjs "$@"
