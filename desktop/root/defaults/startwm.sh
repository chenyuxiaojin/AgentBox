#!/bin/bash
# 桌面会话入口（由 Selkies 以 `bash /defaults/startwm.sh` 启动）。
# 先清掉只给容器初始化和 Selkies 用的环境变量，再交给底座原来的启动脚本（构建时改名为 startwm.base.sh）。
# 这样桌面里的程序（包括 Claude）看到的是一个普通桌面的环境，而不是容器的配置参数。
# 清理清单修订：wpfXoXZ_YRPLhypQSd1dVNzS

for v in $(compgen -e); do
  case "$v" in
    # 会话需要：Selkies 的会话总线和输入转发（LD_PRELOAD）
    SELKIES_SESSION_BUS|SELKIES_SESSION_ID) ;;
    # 容器配置、Selkies 画面参数、底座内部变量：桌面程序用不到
    SELKIES_*|BOX_*|HOST_*|TITLE|LICENSE_KEY|LSIO_*|S6_*|VIRTUAL_ENV|PUID|PGID|START_DOCKER|DISABLE_DRI3|NVIDIA_*|FAKE_UDEV_LIB)
      unset "$v" ;;
  esac
done

# PATH 里去掉底座内部用的目录
clean=""
IFS=: read -r -a parts <<<"$PATH"
for p in "${parts[@]}"; do
  case "$p" in /lsiopy/bin|/command|"") continue ;; esac
  clean="${clean:+$clean:}$p"
done
export PATH="$clean"

# 新桌面由底座从 /defaults/xfce 复制配置。已有桌面只迁移原装的十项面板，保留原文件。
# 必须在 xfconfd 启动前完成，避免它退出时把内存中的旧布局写回来。
panel="$HOME/.config/xfce4/xfconf/xfce-perchannel-xml/xfce4-panel.xml"
menu="$HOME/.config/xfce4/panel/whiskermenu-1.rc"
if [[ ! -e "$HOME/.config/agentbox-nightshift-v1" ]]; then
  [[ -e "$panel" ]] || touch "$HOME/.config/agentbox-arrange-once"
  if [[ -f "$panel" && ! -L "$panel" && ! -e "$panel.before-agentbox" ]] &&
     grep -Fq 'name="size" type="uint" value="26"' "$panel" &&
     [[ $(sed -n 's/.*name="plugin-[0-9]*" type="string" value="\([^"]*\)".*/\1/p' "$panel" | paste -sd, -) = applicationsmenu,tasklist,separator,pager,separator,systray,separator,clock,separator,actions ]]; then
    cp -p "$panel" "$panel.before-agentbox" && install -m 600 /defaults/xfce/xfce4-panel.xml "$panel"
  fi
  [[ -e "$menu" ]] || install -Dm600 /opt/agentbox/desktop/whiskermenu.rc "$menu"
  # 不让地区语言改变启动器所在的目录。已有的用户设置保留。
  [[ -e "$HOME/.config/user-dirs.dirs" ]] || xdg-user-dirs-update --set DESKTOP "$HOME/Desktop"
  css="$HOME/.config/gtk-3.0/gtk.css"
  if [[ ! -e "$css" ]]; then
    mkdir -p "$(dirname "$css")"
    printf '%s\n' 'XfdesktopIconView.view { -XfdesktopIconView-cell-text-width-proportion: 2.6; }' > "$css"
  fi
fi

exec bash /defaults/startwm.base.sh "$@"
