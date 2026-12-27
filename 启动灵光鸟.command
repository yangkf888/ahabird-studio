#!/bin/zsh
# SPDX-License-Identifier: AGPL-3.0-only
# Additional terms under AGPLv3 Section 7 are in the root NOTICE.
set -eu
cd -- "$(dirname -- "$0")"
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
if ! command -v node >/dev/null 2>&1 || ! node -e 'const [major,minor]=process.versions.node.split(".").map(Number);process.exit(major>22||major===22&&minor>=13?0:1)'; then
  printf '%s\n' "请先安装 Node.js 24，然后重新双击打开。"
  exit 1
fi
if [[ ! -f web/dist/index.html || ! -d server/node_modules/jsonrepair || ! -d server/node_modules/fflate || ! -d server/node_modules/aws4fetch || ! -d server/node_modules/quickjs-emscripten-core || ! -f server/node_modules/@jitl/quickjs-wasmfile-release-sync/dist/emscripten-module.wasm || ( -f package.json && ! -d server/node_modules/@modelcontextprotocol/sdk ) ]]; then
  printf '%s\n' '首次启动正在准备工作台，请保留窗口。'
  npm run setup
  npm run build
fi
exec node server/scripts/start.mjs --open "$@"
