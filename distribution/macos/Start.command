#!/bin/sh
# Ordinary native macOS launcher; use the exact included signed Node.
set -eu
root="$(cd "$(dirname "$0")" && pwd -P)"
work="$HOME/PAIR-data"
if [ "$#" -ne 0 ]; then
  [ "$#" -eq 2 ] && [ "$1" = "--work" ] || { echo "用法：Start.command [--work 绝对路径]"; exit 2; }
  work="$2"
fi
case "$work" in /*) ;; *) echo "请选择个人数据的绝对路径。"; exit 2;; esac
[ "$(/usr/bin/uname -s)" = Darwin ] && [ "$(/usr/bin/uname -m)" = arm64 ] || { echo "此安装包仅支持 Apple Silicon Mac。"; exit 1; }
[ -f "$root/bin/node" ] && [ ! -L "$root/bin/node" ] || { echo "官方 Node 运行时缺失，请重新获取批准的完整包。"; exit 1; }
actual="$(/usr/bin/shasum -a 256 "$root/bin/node")"
[ "${actual%% *}" = ba7073582822078d8c90bca3facacc46690bc5366fab4b815aeef9148cd6e854 ] || { echo "Node 校验失败，请重新获取批准的完整包。"; exit 1; }
unset NODE_OPTIONS NODE_PATH
echo "正在检查 PAIR 运行文件并启动。请保持窗口打开，停止时按 Ctrl+C。"
exec "$root/bin/node" "$root/pair-runtime-prototype.mjs" start --runtime "$root" --work "$work" --open-browser
