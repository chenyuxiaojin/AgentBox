#!/bin/zsh -f
set -eu
cd "${0:A:h}"
exec /bin/bash scripts/install.sh --desktop
