#!/bin/bash
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
printf 'path-include /usr/share/locale/zh_CN/*\npath-include /usr/share/locale/zh_CN/LC_MESSAGES/*\n' >/etc/dpkg/dpkg.cfg.d/zz-agentbox
printf 'Acquire::Retries "5";\nAcquire::http::Pipeline-Depth "0";\nAcquire::https::Pipeline-Depth "0";\nAcquire::Languages "none";\n' >/etc/apt/apt.conf.d/81agentbox
apt-get -o APT::Update::Error-Mode=any update
# Install the desktop and language files together so the minimal base keeps Chinese menus.
install-debs \
  ca-certificates openssh-server netcat-openbsd dbus-x11 gpg curl xz-utils git jq tmux less unzip \
  tigervnc-standalone-server tigervnc-tools xauth x11-xserver-utils x11-utils x11-xkb-utils \
  xfce4-session xfwm4 xfce4-settings xfce4-panel xfdesktop4 xfconf xfce4-terminal thunar \
  adwaita-icon-theme fonts-noto-cjk fonts-dejavu-core fonts-noto-color-emoji \
  locales fcitx5 fcitx5-chinese-addons fcitx5-frontend-gtk3 fcitx5-frontend-gtk4 \
  libnotify-bin xdg-utils xdg-user-dirs libsecret-tools gnome-keyring wmctrl mousepad \
  procps iproute2 libasound2t64 libgbm1 libgl1 libgl1-mesa-dri \
  arc-theme librsvg2-bin librsvg2-common xclip xdotool fonts-jetbrains-mono \
  libatk-adaptor at-spi2-core
sed -i -E 's/^# (zh_CN.UTF-8 UTF-8|en_US.UTF-8 UTF-8)/\1/g' /etc/locale.gen
locale-gen
install-debs chromium chromium-sandbox chromium-l10n
