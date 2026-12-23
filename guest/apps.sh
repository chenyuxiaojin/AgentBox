#!/bin/bash
set -euo pipefail
test "$(id -u)" = 0
test -f /var/lib/agentbox-base
export DEBIAN_FRONTEND=noninteractive
umask 022
t=$(mktemp -d)
trap 'rm -rf "$t"' EXIT
fetch() {
    curl --proto '=https' --proto-redir '=https' -fLsS --connect-timeout 12 --retry 4 --retry-all-errors --retry-max-time 240 --speed-time 35 --speed-limit 512 --max-time 300 -o "$2" "$1"
}
echo '[1/3] 核对 Claude Desktop 的软件签名'
fetch https://downloads.claude.ai/claude-desktop/key.asc "$t/anthropic.asc"
mkdir -m 700 "$t/keys"
key=$(gpg --homedir "$t/keys" --batch --show-keys --with-colons "$t/anthropic.asc" | awk -F: '$1=="fpr"&&++i==1 {print $10}')
test "$key" = 31DDDE24DDFAB679F42D7BD2BAA929FF1A7ECACE || { echo '签名密钥已改变，需重新核实';exit 1; }
install -m 0644 "$t/anthropic.asc" /etc/apt/keyrings/agentbox-claude.asc
echo 'deb [arch=arm64 signed-by=/etc/apt/keyrings/agentbox-claude.asc] https://downloads.claude.ai/claude-desktop/apt/stable stable main' >/etc/apt/sources.list.d/agentbox-claude.list
apt-get update -o APT::Update::Error-Mode=any
install-debs claude-desktop
echo '[2/3] 安装 Node.js LTS'
node_root=/opt/node-v22.24.0-linux-arm64
if ! test -x "$node_root/bin/node"; then
    digest=2c80687029b236cb3db838be270e061391b6cee0bf32ac9aa303a3f15c405152
    archive="/var/cache/agentbox-debs/$digest.tar.xz"
    if ! [[ -r "$archive" ]] || ! echo "$digest  $archive" | sha256sum -c --status -; then
        fetch https://nodejs.org/dist/v22.24.0/node-v22.24.0-linux-arm64.tar.xz "$t/node.tar.xz"
        echo "$digest  $t/node.tar.xz" | sha256sum -c -
        cp "$t/node.tar.xz" "$archive"
    fi
    tar -xJf "$archive" --no-same-owner -C /opt
fi
for tool in node npm npx;do ln -sfn "$node_root/bin/$tool" "/usr/local/bin/$tool"; done
echo '[3/3] 安装 Claude Code 和 Codex'
runuser -u maker -- env HOME=/home/maker PATH=/home/maker/.local/bin:/usr/local/bin:/bin:/usr/bin bash -ec '
cd "$HOME"
npm install -g --cache /var/cache/agentbox-npm --no-fund --no-audit --prefix "$HOME/.local" --fetch-retries=4 --fetch-retry-mintimeout=2000 @anthropic-ai/claude-code@2.1.357 @openai/codex@0.180.0
claude --version
CODEX_HOME=$(mktemp -d)
export CODEX_HOME
codex --version
rm -rf -- "$CODEX_HOME"
'
dpkg-query -W claude-desktop chromium
