#!/bin/bash
# Release archives include the artwork. Plain Git clones fetch just the pinned
# illustration from the source archive, never commands or a binary to execute.
set -euo pipefail
cd "$(dirname "$0")"
file=nightshift.png
digest=da5345abad2c7ff8c3c373d987426056fda503732b5b0883d9589f412259f5e9
url=https://github.com/chenyuxiaojin/AgentBox/releases/download/v0.2.0/AgentBox-source-0.2.0.zip
verify() {
    if command -v sha256sum >/dev/null; then
        printf '%s  %s\n' "$digest" "$1" | sha256sum -c --status -
    else
        printf '%s  %s\n' "$digest" "$1" | /usr/bin/shasum -a 256 --quiet -c -
    fi
}
if [[ -f $file ]]; then
    verify "$file" || { echo '壁纸校验失败，请使用原始发布包。' >&2; exit 1; }
    exit 0
fi
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
if curl -q --proto '=https' --proto-redir '=https' -fsSL --retry 2 --connect-timeout 8 \
        --max-time 60 --max-filesize 8388608 -o "$tmp/source.zip" "$url" &&
   unzip -p "$tmp/source.zip" "AgentBox/guest/desktop/$file" | head -c 2097152 > "$tmp/$file" &&
   verify "$tmp/$file"; then
    install -m644 "$tmp/$file" "$file"
elif [[ ${1:-} = --fallback && -s /usr/share/backgrounds/xfce/xfce-cp-dark.svg ]]; then
    echo '未取得通过核验的壁纸，使用 Xfce 随附的背景。' >&2
    rsvg-convert -w 2880 /usr/share/backgrounds/xfce/xfce-cp-dark.svg -o "$file"
else
    echo '请使用包含原始壁纸的源码发布包。' >&2
    exit 1
fi
