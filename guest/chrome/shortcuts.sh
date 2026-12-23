#!/bin/bash
# Run as maker once at migration. The Mac CLI also carries this small script so a
# rollback to a pre-Chrome image can restore its launcher without touching profiles.
set -eu
cd "$HOME"
marker=.config/agentbox-chrome-v1
backup=.config/agentbox-v02-chromium.desktop
previous=c15231311882e08f84d544b55439c9cd633f402e1f91a1affcdb044e041f6275
if [[ -x /usr/bin/google-chrome-stable ]]; then
    [[ ! -e $marker && ! -L $marker ]] || exit 0
    from=chromium
    to=google-chrome
else
    [[ -f $marker && ! -L $marker && -f /opt/agentbox/desktop/panel.xml ]] || exit 0
    source /etc/profile.d/agentbox.sh
    from=google-chrome
    to=chromium
fi
checksum() { sha256sum "$1" | cut -d' ' -f1; }
desk=$(xdg-user-dir DESKTOP)
old="$desk/$from.desktop"
dst="$desk/$to.desktop"
src="/usr/local/share/applications/$to.desktop"
if [[ $desk = "$HOME/"?* && -d $desk && ! -L $desk && -f $old && ! -L $old &&
      ! -e $dst && ! -L $dst && -f $src ]]; then
    if [[ $to = google-chrome && $(checksum "$old") = "$previous" && ! -e $backup && ! -L $backup ]];then
        install -m 755 "$src" "$dst"
        mv -n "$old" "$backup"
        checksum "$dst" >"$marker"
    elif [[ $to = chromium && -f $backup && ! -L $backup && $(checksum "$backup") = "$previous" &&
            $(checksum "$old") = "$(cat "$marker")" ]]; then
        mv -n "$backup" "$dst"
        rm -- "$old"
    fi
    if [[ -f $dst && ! -L $dst ]] && cmp -s "$src" "$dst";then
        gio set -t string "$dst" metadata::xfce-exe-checksum "$(checksum "$dst")" || :
    fi
fi
helpers=.config/xfce4/helpers.rc
if [[ -f $helpers && ! -L $helpers ]] && grep -Fxq "WebBrowser=$from" "$helpers";then
    sed -i "s/^WebBrowser=$from\$/WebBrowser=$to/" "$helpers"
fi
menu=.config/xfce4/panel/whiskermenu-1.rc
if [[ -f $menu && ! -L $menu ]] && grep -Fq "$from.desktop" "$menu"; then
    sed -E -i "/^favorites=/s/(=|,)$from\\.desktop(,|$)/\\1$to.desktop\\2/" "$menu"
fi
# Only migrate the factory list. Never discard custom favorites.
fav=/plugins/plugin-1/favorites
if [[ $(xfconf-query -c xfce4-panel -p /plugins/plugin-1 2>/dev/null || :) = whiskermenu ]];then
    mapfile -t items < <(xfconf-query -c xfce4-panel -p "$fav" 2>/dev/null | grep -E '\.desktop$' || :)
    defaults=(com.anthropic.Claude agentbox-code agentbox-codex "$from" xfce4-terminal agentbox-work agentbox-inbox org.xfce.mousepad xfce4-screenshooter xfce4-taskmanager)
    expected=("${defaults[@]/%/.desktop}")
    if [[ "${items[*]}" = "${expected[*]}" ]];then
        items[3]=$to.desktop
        args=()
        for item in "${items[@]}";do args+=(-t string -s "$item");done
        xfconf-query -c xfce4-panel -p "$fav" -a "${args[@]}"
    fi
fi
if [[ $to = google-chrome ]];then touch "$marker";else rm -f -- "$marker";fi
