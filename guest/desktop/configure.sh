#!/bin/bash
# Sourced once per login, before xfce4-session starts. Seed files before xfconfd
# is activated and leave the user's panel, wallpaper and shortcuts editable.
assets=/opt/agentbox/desktop
panel=.config/xfce4/xfconf/xfce-perchannel-xml/xfce4-panel.xml
# Early builds briefly used a six-item panel with a 36px "应用" menu.
# Preserve it inside the home volume. Never reset other panel layouts.
if [[ -f .config/agentbox-style-2 && ! -e .config/agentbox-xfce-v1 &&
      -f $panel && ! -L $panel && ! -e $panel.before-agentbox ]] &&
   grep -Fq 'name="size" type="uint" value="36"' "$panel" &&
   grep -Fq 'name="button-title" type="string" value="应用"' "$panel" &&
   [[ $(sed -n 's/.*name="plugin-[0-9]*" type="string" value="\([^"]*\)".*/\1/p' "$panel" | paste -sd, -) = applicationsmenu,tasklist,separator,systray,clock,showdesktop ]]; then
    mv -n "$panel" "$panel.before-agentbox"
fi
if [[ ! -e $panel ]]; then
    install -Dm600 "$assets/panel.xml" "$panel"
    menu=.config/xfce4/panel/whiskermenu-1.rc
    if [[ ! -e $menu ]]; then install -Dm600 "$assets/whiskermenu.rc" "$menu"; fi
fi

prop() { xfconf-query -c "$1" -p "$2" -n -t "$3" -s "$4"; }
current() { xfconf-query -c "$1" -p "$2" 2>/dev/null || :; }
if [[ ! -e .config/agentbox-style-2 ]]; then
    prop xsettings /Net/ThemeName string Arc-Dark
    prop xsettings /Gtk/FontName string 'Noto Sans CJK SC 10'
    prop xsettings /Gtk/DecorationLayout string 'menu:minimize,maximize,close'
    prop xsettings /Xft/Antialias int 1
    prop xsettings /Xft/Hinting int 1
    prop xfwm4 /general/placement_ratio int 100
    prop xfwm4 /general/button_layout string 'O|HMC'
    prop xfwm4 /general/title_font string 'Noto Sans CJK SC Medium 10'
    prop xfwm4 /general/snap_to_border bool true
    prop xfwm4 /general/show_dock_shadow bool false
    prop xfce4-desktop /backdrop/single-workspace-mode bool true
    prop xfce4-terminal /font-name string 'JetBrains Mono 11'
    prop xfce4-terminal /font-use-system bool false
    prop xfce4-terminal /color-background string '#181920'
    prop xfce4-terminal /color-foreground string '#f0f4fb'
    prop xfce4-terminal /color-cursor string '#f6ad75'
    prop xfce4-terminal /misc-menubar-default bool false
    prop xfce4-terminal /misc-show-unsafe-paste-dialog bool true
    prop xfce4-terminal /scrolling-lines uint 20000
    touch .config/agentbox-style-2
fi

if [[ ! -e .config/agentbox-xfce-v1 ]]; then
    case "$(current xsettings /Net/IconThemeName)" in
        ''|Tango|Adwaita) prop xsettings /Net/IconThemeName string elementary-xfce ;;
    esac
    case "$(current xfwm4 /general/workspace_count)" in
        ''|1|4) prop xfwm4 /general/workspace_count int 2 ;;
    esac
    for group in default custom; do
        binding="/commands/$group/<Alt>F1"
        if [[ $(current xfce4-keyboard-shortcuts "$binding") = xfce4-popup-applicationsmenu ]]; then
            prop xfce4-keyboard-shortcuts "$binding" string xfce4-popup-whiskermenu
        fi
    done
    prop xfwm4 /general/vblank_mode string off
    prop xfce4-session /general/SaveOnExit bool false
    prop xfce4-session /startup/ssh-agent/enabled bool false
    prop xfce4-desktop /desktop-icons/style int 2
    prop xfce4-desktop /desktop-icons/icon-size uint 40
    prop xfce4-desktop /desktop-icons/font-size double 9.5
    prop xfce4-desktop /desktop-icons/use-custom-font-size bool true
    prop xfce4-desktop /desktop-icons/file-icons/show-home bool true
    prop xfce4-desktop /desktop-icons/file-icons/show-filesystem bool true
    prop xfce4-desktop /desktop-icons/file-icons/show-trash bool true
    prop xfce4-desktop /desktop-icons/file-icons/show-removable bool false
    prop xfce4-desktop /desktop-menu/show bool true
    for output in VNC-0 0; do
        k="/backdrop/screen0/monitor$output/workspace0"
        case "$(current xfce4-desktop "$k/last-image")" in
            ''|"$assets/summit.png")
                # Both 0.1 and 0.2 resolve this location inside their own image.
                prop xfce4-desktop "$k/last-image" string "$assets/summit.png"
                prop xfce4-desktop "$k/image-style" int 5
                prop xfce4-desktop "$k/image-show" bool true ;;
        esac
    done
    if [[ ! -e .config/user-dirs.dirs ]]; then
        xdg-user-dirs-update --set DESKTOP "$HOME/Desktop"
    fi
    desk=$(xdg-user-dir DESKTOP)
    if [[ $desk = "$HOME/"?* && -d $desk && ! -L $desk ]]; then
        for id in agentbox-work com.anthropic.Claude agentbox-code agentbox-codex google-chrome; do
            src="/usr/local/share/applications/$id.desktop"
            dst="$desk/$id.desktop"
            if [[ ! -e $dst && ! -L $dst ]]; then
                install -m 755 "$src" "$dst"
                checksum=$(sha256sum "$src" | cut -d' ' -f1)
                gio set -t string "$dst" metadata::xfce-exe-checksum "$checksum" || :
            fi
        done
    fi
    marks=.config/gtk-3.0/bookmarks
    for item in 'file:///work 项目' 'file:///inbox 素材'; do
        if ! grep -Fq "${item%% *} " "$marks" 2>/dev/null; then printf '%s\n' "$item" >>"$marks"; fi
    done
    touch .config/agentbox-xfce-v1
fi
bash /opt/agentbox/chrome/shortcuts.sh
if [[ -f .config/agentbox-paused-icons ]]; then
    prop xfce4-desktop /desktop-icons/style int 2
    rm -f .config/agentbox-paused-icons
fi
case "$(current xfwm4 /general/theme)" in
    ''|Default|AgentBox-1|AgentBox-2) prop xfwm4 /general/theme string "AgentBox-$AB_SCALE" ;;
esac
prop xsettings /Gdk/WindowScalingFactor int "$AB_SCALE"
prop xsettings /Gtk/CursorThemeSize int "$((24*AB_SCALE))"
