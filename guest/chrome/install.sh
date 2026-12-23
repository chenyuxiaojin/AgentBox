#!/bin/bash
# Install the vendor's ARM64 stable build, never a lookalike or a silent fallback.
set -euo pipefail
[[ $(id -u) = 0 && $(dpkg --print-architecture) = arm64 && -f /var/lib/agentbox-base ]]
export DEBIAN_FRONTEND=noninteractive LC_ALL=C
umask 022
t=$(mktemp -d)
trap 'rm -rf -- "$t"' EXIT
export GNUPGHOME="$t/gnupg"
install -d -m 700 "$GNUPGHOME"
fetch() {
    curl -q -fsSL --proto '=https' --proto-redir '=https' --connect-timeout 12 \
        --max-time 450 --retry 3 --retry-all-errors --speed-limit 512 --speed-time 35 -o "$2" "$1"
}
# https://www.google.com/linuxrepositories/ lists this primary key. Exclude any
# other keys in the download. apt checks the repository's signed metadata.
primary=EB4C1BFD4F042F6DDDCCEC917721F63BD38B4796
ring=/etc/apt/keyrings/agentbox-google.gpg
fetch https://dl.google.com/linux/linux_signing_key.pub "$t/google.asc"
gpg --batch --dearmor --output "$t/candidates.gpg" "$t/google.asc"
gpg --batch --no-autostart --no-default-keyring --keyring "$t/candidates.gpg" --export "$primary" > "$ring"
test -s "$ring"
base=https://dl.google.com/linux/chrome/deb
source_file=/etc/apt/sources.list.d/agentbox-google.list
printf 'deb [arch=arm64 signed-by=%s] %s/ stable main\n' "$ring" "$base" >"$source_file"
# Restrict the application to this one signed source. Dependencies come from Debian.
from_google=(-o Dir::Etc::sourcelist="$source_file" -o Dir::Etc::sourceparts=-)
apt-get "${from_google[@]}" -o APT::Update::Error-Mode=any update
meta=$(apt-cache "${from_google[@]}" show --no-all-versions google-chrome-stable:arm64)
file=$(awk '/^Filename: /{print $2}' <<<"$meta")
hash=$(awk '/^SHA256: /{print $2}' <<<"$meta")
version=$(awk '/^Version: /{print $2}' <<<"$meta")
[[ "$version" =~ ^[0-9.]+-[0-9]+$ && "$hash" =~ ^[a-f0-9]{64}$ &&
   "$file" = "pool/main/g/google-chrome-stable/google-chrome-stable_${version}_arm64.deb" ]]
cache="/var/cache/agentbox-debs/$hash.deb"
verify() { printf '%s  %s\n' "$hash" "$1" | sha256sum -c --status -; }
if [[ ! -f "$cache" ]] || ! verify "$cache"; then
    fetch "$base/$file" "$t/chrome.deb"
    verify "$t/chrome.deb"
    install -m 644 "$t/chrome.deb" "$cache"
fi
# The official installer can otherwise create a duplicate apt entry of its own.
printf 'repo_add_once="false"\nrepo_reenable_on_distupgrade="false"\n' >/etc/default/google-chrome
debian=(-o Dir::Etc::sourcelist=/etc/apt/sources.list.d/debian.sources -o Dir::Etc::sourceparts=-)
apt-get "${debian[@]}" -o APT::Update::Error-Mode=any update
apt-get "${debian[@]}" -y --no-install-recommends install "$cache"
test "$(dpkg-query -W -f='${Version}' google-chrome-stable)" = "$version"
google-chrome-stable --version
