#!/bin/bash
# Install the session, file metadata service, application finder and Xfce's native menu.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive
apt-get -o APT::Update::Error-Mode=any -o Dir::Etc::sourcelist=/etc/apt/sources.list.d/debian.sources -o Dir::Etc::sourceparts=- update
install-debs \
  xfce4-appfinder xfce4-whiskermenu-plugin xfce4-taskmanager xfce4-notifyd \
  xfce4-screenshooter gvfs libglib2.0-bin elementary-xfce-icon-theme \
  tumbler ristretto xarchiver thunar-archive-plugin scrot desktop-file-utils
