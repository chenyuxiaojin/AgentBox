#!/bin/bash
# Install system-wide XDG launchers. The browser and Claude keep their standard
# desktop IDs so opening a link and clicking a favorite use the same proxy.
set -euo pipefail
dir=/usr/local/share/applications
install -d -m 755 "$dir"
entry() {
    local dst="$dir/$1.desktop"
    cat >"$dst" <<DESKTOP
[Desktop Entry]
Version=1.0
Type=Application
Name=$2
Comment=$3
Icon=$4
Exec=/usr/local/bin/launch $5
Terminal=false
StartupNotify=false
Categories=$6;
DESKTOP
    if [[ -n ${7:-} ]]; then
        grep -E '^(MimeType|StartupWMClass)=' "/usr/share/applications/$7.desktop" >>"$dst"
    fi
    desktop-file-validate "$dst"
}
entry com.anthropic.Claude Claude '打开 Claude 桌面版' claude-desktop 'desktop %U' Development com.anthropic.Claude
entry agentbox-code 'Claude Code' '在项目目录中运行 Claude Code' org.xfce.terminal code Development
entry agentbox-codex Codex '在项目目录中运行 Codex' applications-development codex Development
# Keep the original icons, translations, web handlers and incognito action.
# Only route the vendor's three Exec lines through the local proxy launcher.
for id in google-chrome com.google.Chrome; do
    file="$dir/$id.desktop"
    sed -e 's|^Exec=/usr/bin/google-chrome-stable --incognito$|Exec=/usr/local/bin/launch private-browser|' \
        -e 's|^Exec=/usr/bin/google-chrome-stable|Exec=/usr/local/bin/launch browser|' \
        "/usr/share/applications/$id.desktop" > "$file"
    grep -Fxq 'Exec=/usr/local/bin/launch browser %U' "$file"
    grep -Fxq 'Icon=google-chrome' "$file"
    desktop-file-validate "$file"
done
entry chromium Chromium '打开 Chromium 浏览器' chromium 'chromium %U' 'Network;WebBrowser' chromium
entry agentbox-work '项目' '打开与 Mac 共享的项目目录' folder-documents files Utility
entry agentbox-inbox '素材' '浏览 Mac 共享的只读素材' folder-download inbox Utility
update-desktop-database "$dir"
