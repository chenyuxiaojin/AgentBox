#!/bin/bash
# 用已构建的本地镜像验证桌面与钥匙环，不接入网络、不加载用户卷、不启动管理台实例。
set -euo pipefail
docker run --pull never --rm --network none -i --entrypoint /bin/bash \
  -e REGION_TAG=en-US -e TITLE=Desktop -e GDK_SCALE=2 "${1:-agentbox-claude:local}" -seu <<'TEST'
mkdir -p /run/s6/container_environment /config/Desktop /config/.local/bin /config/.local/share/applications
ln -s /bin/true /config/.local/bin/claude
notice=/usr/local/share/notice
cp "$notice/notice.txt" /config/Desktop/关于本桌面·免费开源.txt
cp "$notice/about.desktop" /config/.local/share/applications/about-this-desktop.desktop
cp "$notice/terminal.sh" /etc/profile.d/zz-notice.sh
cp "$notice/notice.txt" /etc/motd
echo custom >/config/Desktop/免费开源·禁止商用.txt
bash /custom-cont-init.d/30-user-setup
for i in 1 2; do bash /custom-cont-init.d/40-notice; done
web="$(cat /run/s6/container_environment/SELKIES_WEB_ROOT)"
test -s /opt/agentbox/desktop/nightshift.png
test ! -e /config/Desktop/关于本桌面·免费开源.txt
test ! -e /config/.local/share/applications/about-this-desktop.desktop
test ! -e /etc/profile.d/zz-notice.sh
test ! -e /etc/motd
grep -qx custom /config/Desktop/免费开源·禁止商用.txt
test "$(grep -oF '/*dpr*/2/*/dpr*/' "$web/index.html" | wc -l)" -eq 1
if grep -qiE 'gc-notice|GoldCage|jidouqie' "$web/index.html"; then exit 1; fi
jq -e '.name == "AgentBox"' "$web/manifest.json" >/dev/null
grep -qx 'Exec=/usr/local/bin/agentbox-keyring' /config/.config/autostart/gnome-keyring-unlock.desktop
grep -q '^Exec=/usr/local/bin/agentbox-keyring --claude .*--password-store=gnome-libsecret' /config/Desktop/com.anthropic.Claude.desktop
echo '通过：旧版迁移、桌面入口、缩放与署名'

s6-setuidgid abc env HOME=/config bash -seu <<'USER'
umask 077
export XDG_DATA_HOME="$HOME/.local/share" XDG_STATE_HOME="$HOME/.local/state"
mkdir -p "$XDG_DATA_HOME/keyrings"
echo personal >"$XDG_DATA_HOME/keyrings/personal.keyring"
dbus-run-session -- /usr/local/bin/agentbox-keyring
test ! -e "$XDG_STATE_HOME/agentbox/login.key"
grep -qx personal "$XDG_DATA_HOME/keyrings/personal.keyring"
mv "$XDG_DATA_HOME/keyrings/personal.keyring" "$XDG_DATA_HOME/personal.fixture"
echo '通过：用户自建钥匙环未被接管'

for round in first restarted activated; do
  export XDG_RUNTIME_DIR="$HOME/.local/rt-$round"
  mkdir -m 700 "$XDG_RUNTIME_DIR"
  dbus-run-session -- bash -seu -o pipefail -- "$round" <<'SESSION'
if [[ $1 == activated ]]; then
  gdbus call --session --dest org.freedesktop.secrets --object-path /org/freedesktop/secrets \
    --method org.freedesktop.Secret.Service.ReadAlias default >/dev/null
fi
/usr/local/bin/agentbox-keyring &
one=$!
/usr/local/bin/agentbox-keyring &
two=$!
wait "$one"
wait "$two"
test "$(stat -c %a "$XDG_STATE_HOME/agentbox/login.key")" = 600
test "$(stat -c %a "$XDG_STATE_HOME/agentbox")" = 700
if [[ $1 == first ]]; then
  printf disposable | timeout 5 secret-tool store --label='AgentBox test' app agentbox-test
fi
timeout 5 secret-tool lookup app agentbox-test | grep -qx disposable
if pgrep -x gcr-prompter >/dev/null; then exit 1; fi
echo "通过：并发启动、自动解锁与测试数据读取 ($1)"
SESSION
done

# 在另一个空白目录模拟解锁信息损坏，使用假启动器，避免打开真实应用。
export XDG_STATE_HOME="$HOME/.local/bad-state"
mkdir -p "$XDG_STATE_HOME/agentbox" "$XDG_STATE_HOME/bin"
printf damaged > "$XDG_STATE_HOME/agentbox/login.key"
printf '#!/bin/bash\ntouch "$XDG_STATE_HOME/alert"\n' > "$XDG_STATE_HOME/bin/notify-send"
printf '#!/bin/bash\ntouch "$XDG_STATE_HOME/launched"\n' > "$XDG_STATE_HOME/bin/claude-desktop"
chmod 700 "$XDG_STATE_HOME/bin/"*
export PATH="$XDG_STATE_HOME/bin:$PATH"
if dbus-run-session -- /usr/local/bin/agentbox-keyring --claude 2>"$XDG_STATE_HOME/error"; then exit 1; fi
test -f "$XDG_STATE_HOME/alert"
test ! -e "$XDG_STATE_HOME/launched"
grep -qx damaged "$XDG_STATE_HOME/agentbox/login.key"
echo '通过：解锁失败时有提示、保留数据并停止启动'
USER

# Simulate a broken download and a retry without reaching an external service.
unlink /config/.local/bin/claude
mkdir -p /tmp/fixture
cat >/tmp/fixture/curl <<'CURL'
#!/bin/bash
set -eu
while [[ "$1" != -o ]]; do shift; done
if [[ ! -e /tmp/fixture-attempt ]]; then
  touch /tmp/fixture-attempt
  echo 'touch /tmp/broken-ran' >"$2"
  exit 35
fi
cat >"$2" <<'INSTALL'
set -eu
test "$CURL_HOME" != "$HOME"
grep -qx retry-all-errors "$CURL_HOME/.curlrc"
echo "$CURL_HOME" >/tmp/fixture-curl-home
ln -s /bin/true "$HOME/.local/bin/claude"
INSTALL
CURL
chmod 755 /tmp/fixture/curl
for i in 1 2; do
  s6-setuidgid abc env HOME=/config PATH="/tmp/fixture:$PATH" /usr/local/bin/agentbox-install-cli
done
test -f /tmp/fixture-attempt
test ! -e /tmp/broken-ran
test ! -e "$(cat /tmp/fixture-curl-home)"
test -x /config/.local/bin/claude
echo '通过：不运行下载了一半的脚本，重试成功后复用 CLI'
TEST
