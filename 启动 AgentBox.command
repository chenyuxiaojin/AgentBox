#!/bin/zsh -f
set -eu
umask 077
cd "${0:A:h}"
if [[ ! -x ./target/release/abctl || ! -s ./node_modules/@novnc/novnc/core/rfb.js ]]; then
  print '请先运行 scripts/install.sh 完成首次安装。'
  exit 1
fi
print '正在启动 AgentBox…'
./target/release/abctl up
./target/release/abctl open
print '控制台已打开，可以关闭这个终端窗口。'
