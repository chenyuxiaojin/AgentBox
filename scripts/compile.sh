#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
# Release artifacts should never contain the builder's home or checkout path.
export CARGO_ENCODED_RUSTFLAGS="--remap-path-prefix=$PWD=/agentbox"$'\x1f'"--remap-path-prefix=$HOME=/builder"
exec cargo build --release --locked "$@"
