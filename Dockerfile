# SPDX-License-Identifier: AGPL-3.0-only
# Additional terms under AGPLv3 Section 7 are in the root NOTICE.
FROM node:24-bookworm-slim AS build
WORKDIR /build
COPY package.json ./
COPY server/package*.json ./server/
COPY web/package*.json ./web/
COPY packages/frontend-core/package.json ./packages/frontend-core/
COPY packages/generation-schema/package.json ./packages/generation-schema/
COPY packages/model-catalog/package.json ./packages/model-catalog/
RUN npm run setup

COPY . .
RUN npm run verify:release && npm run build && node server/scripts/package-local.mjs --directory

FROM node:24-bookworm-slim AS runtime
RUN apt-get update \
 && apt-get install -y --no-install-recommends ca-certificates ffmpeg util-linux \
 && rm -rf /var/lib/apt/lists/* \
 && install -d -m 0700 -o node -g node /data
WORKDIR /opt/studio
COPY --from=build /build/output/AhaBird-Studio/ ./
COPY docker/serve.mjs docker/serve.mjs
ENV NODE_ENV=production HOME=/data AHABIRD_STUDIO_PORT=17826
USER node
HEALTHCHECK --interval=20s --timeout=5s --start-period=10s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:'+process.env.AHABIRD_STUDIO_PORT+'/api/info',{headers:{'X-Studio-Client':'local'},redirect:'error'}).then(async r=>{if(!r.ok||!(await r.json()).workspaceId) process.exit(1)}).catch(()=>process.exit(1))"]
# Lock the volume itself instead of recording a PID that a new container could reuse.
CMD ["flock", "--nonblock", "--no-fork", "/data", "node", "docker/serve.mjs"]
