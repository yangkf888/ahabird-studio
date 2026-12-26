#!/bin/zsh
# SPDX-License-Identifier: AGPL-3.0-only
# Additional terms under AGPLv3 Section 7 are in the root NOTICE.
set -eu
cd -- "$(dirname -- "$0")"
export PATH="$HOME/.docker/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

if ! docker info >/dev/null 2>&1; then
  print -u2 '请先安装并启动 Docker Desktop，等待引擎运行后再打开此文件。'
  exit 1
fi
if docker compose version >/dev/null 2>&1; then
  compose=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  compose=(docker-compose)
else
  print -u2 '请安装新版 Docker Compose，或更新 Docker Desktop。'
  exit 1
fi

print '正在启动灵光鸟。首次运行需要下载依赖并构建镜像，请保留这个窗口。'
if ! "${compose[@]}" up -d --build --wait --wait-timeout 120; then
  print -u2 '启动失败。请查看上方报错与 docs/docker.md，检查网络和端口设置。'
  exit 1
fi
port=$("${compose[@]}" exec -T studio printenv AHABIRD_STUDIO_PORT)
[[ "$port" = <-> ]] || exit 1
url="http://127.0.0.1:$port"
print "工作台已就绪  $url"
if [[ "${1:-}" != --no-open ]]; then
  /usr/bin/open "$url"
fi
