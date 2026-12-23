#!/bin/bash
# Package tracked source and the verified release illustration.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
[[ "$(uname -sm)" = 'Darwin arm64' ]] || { echo '需要 Apple 芯片 Mac。' >&2; exit 1; }
[[ -z "$(git status --porcelain --untracked-files=normal)" ]] || { echo '请在干净的版本上打包。' >&2;exit 1; }
git rev-parse --verify HEAD >/dev/null
/bin/bash scripts/compile.sh --offline
test -f node_modules/@novnc/novnc/core/rfb.js
ver=$(node -p 'require("./package.json").version')
[[ "$ver" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]]
out="$PWD/dist"
mkdir -p "$out"
tmp=$(mktemp -d "$out/package-XXXXXX")
trap 'rm -rf "$tmp"' EXIT
dest="$tmp/AgentBox"
mkdir -p "$dest"
check_public_files() (
  cd "$dest"
  if [[ -n "$(find . -type l -print -quit)" ]];then echo '拒绝打包符号链接' >&2;exit 1;fi
  if /usr/bin/grep -aFrl -- "$HOME/" . >/dev/null;then echo '发布文件仍含本机路径。' >&2;exit 1;fi
  if [[ -n "$(find . \( -name '.env*' -o -name '*.env' -o -name '*.env.*' \
    -o -name '*.pem' -o -name '*.key' -o -name '*.p12' -o -name '*.pfx' -o -name '*.pub' \
    -o -name '.ssh' -o -name '.npmrc' -o -name '.git' -o -name 'known_hosts' \
    -o -name 'id_rsa*' -o -name 'id_ed25519*' -o -name 'id_ecdsa*' -o -name 'studio_ed25519*' \
    -o -name 'settings.json' -o -name 'server.json' -o -name 'request.json' -o -name 'open.html' \
    -o -name 'keyring.secret' -o -name '*.local.json' -o -name '*.local.yaml' -o -name '*.local.yml' \
    -o -path './local' -o -path './checks' -o -path './logs' \) -print -quit)" ]];then
    echo '发现本机配置文件，已停止打包。' >&2;exit 1
  fi
)
git archive --format=tar HEAD | tar -xf - -C "$dest"
bash guest/desktop/background.sh
install -m 644 guest/desktop/nightshift.png "$dest/guest/desktop/nightshift.png"
check_public_files
(cd "$tmp" && /usr/bin/zip -q -r -X "AgentBox-source-$ver.zip" AgentBox)
mkdir -p "$dest/target/release"
install -m 755 target/release/abctl "$dest/target/release/abctl"
# Reinstall from the locked tarball. Never package an edited node_modules directory.
(cd "$dest" && npm ci --offline --ignore-scripts --no-audit --no-fund)
rm -f "$dest/node_modules/.package-lock.json"
node scripts/package-licenses.cjs "$dest"
export COPYFILE_DISABLE=1
check_public_files
(
cd "$dest"
LC_ALL=C find . -type f ! -name BUNDLE.SHA256 -print0 |xargs -0 /usr/bin/shasum -a 256 > BUNDLE.SHA256
/usr/bin/shasum -a 256 --quiet -c BUNDLE.SHA256
cd "$tmp"
/usr/bin/zip -q -r -X "AgentBox-Mac-arm64-$ver.zip" AgentBox
for z in ./*.zip;do /usr/bin/unzip -tq "$z" >/dev/null;done
/usr/bin/shasum -a 256 ./*.zip > SHA256SUMS
mv ./*.zip SHA256SUMS "$out/"
)
(cd "$out" && /usr/bin/shasum -a 256 -c SHA256SUMS)
