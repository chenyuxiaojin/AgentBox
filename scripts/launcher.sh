#!/bin/bash
# Build a local Finder shortcut. All desktop services continue to run in Docker.
set -euo pipefail
umask 077
cd "$(dirname "$0")/.."
repo="$PWD"
desktop="$HOME/Desktop"
dest="$desktop/AgentBox.app"
if [[ ! -d "$desktop" ]];then echo '没有桌面目录，可用项目内的启动入口。';exit 0;fi
if [[ -e "$dest" || -L "$dest" ]];then
  if [[ ! -L "$dest" && -f "$dest/Contents/Resources/AgentBox-Docker-v1" &&
         "$(cat "$dest/Contents/Resources/AgentBox-Docker-v1")" = "$repo" ]];then
    echo '已保留当前项目的桌面图标。'
  else echo '桌面已有同名应用，未覆盖。请从项目目录启动。';fi
  exit 0
fi
stage=$(mktemp -d "$desktop/.agentbox-XXXXXX")
trap 'rm -rf "$stage"' EXIT
bundle="$stage/AgentBox.app/Contents"
icons="$stage/AgentBox.iconset"
mkdir -p "$bundle"/{MacOS,Resources} "$icons"
printf '%s\n' "$repo" > "$bundle/Resources/AgentBox-Docker-v1"
# Local path is written here only at install time. No account or runtime files go into the app.
cat >"$bundle/MacOS/AgentBox" <<'LAUNCH'
#!/bin/bash
set -eu
umask 077
export PATH=/usr/bin:/bin:/usr/sbin:/sbin:/usr/local/bin:/opt/homebrew/bin:/Applications/Docker.app/Contents/Resources/bin
root=$(cat "$(dirname "$0")/../Resources/AgentBox-Docker-v1")
if [[ -x "$root/target/release/abctl" && -s "$root/node_modules/@novnc/novnc/core/rfb.js" ]];then
  if cd "$root" && ./target/release/abctl start;then exit 0;fi
  /usr/bin/osascript -e 'display alert "AgentBox 未能启动" message "请检查 Docker Desktop 是否可用。双击项目中的「启动 AgentBox.command」可查看详细原因。" as warning'
else
  /usr/bin/osascript -e 'display alert "找不到 AgentBox 项目" message "请确认安装目录还在原处。若移动过项目，请移除旧桌面图标，再在新位置运行「安装 AgentBox.command」。" as warning'
fi
exit 1
LAUNCH
chmod 755 "$bundle/MacOS/AgentBox"
cat >"$bundle/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleDisplayName</key><string>AgentBox</string>
<key>CFBundleName</key><string>AgentBox</string>
<key>CFBundleExecutable</key><string>AgentBox</string>
<key>CFBundleIdentifier</key><string>local.agentbox.docker.launcher</string>
<key>CFBundleIconFile</key><string>AgentBox.icns</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>0.3.0</string>
<key>CFBundleVersion</key><string>3</string>
<key>LSUIElement</key><true/>
</dict></plist>
PLIST
/usr/bin/plutil -lint -s "$bundle/Info.plist"
# Use the existing vector mark. The icon is generated locally by macOS.
sed 's/<svg /<svg width="1024" height="1024" /' ui/mark.svg > "$stage/mark.svg"
/usr/bin/sips -s format png "$stage/mark.svg" --out "$stage/mark.png" >/dev/null
for size in 16 32 128 256 512; do
  for n in 1 2;do
    suffix='';if ((n==2));then suffix='@2x';fi
    /usr/bin/sips -Z "$((size*n))" "$stage/mark.png" --out "$icons/icon_${size}x$size$suffix.png" >/dev/null
  done
done
/usr/bin/iconutil -c icns "$icons" -o "$bundle/Resources/AgentBox.icns"
[[ ! -e "$dest" && ! -L "$dest" ]] || exit 1
mv -n "$stage/AgentBox.app" "$dest"
echo '桌面上已添加 AgentBox 图标。请保留项目目录。'
