# HelpDesk Pro API — multi-stage build (Node 22, non-root)
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine
ENV NODE_ENV=production PORT=3000 UPLOAD_DIR=/data/uploads
WORKDIR /app
RUN apk add --no-cache tini && mkdir -p /data/uploads && chown node:node /data/uploads
COPY --from=build --chown=node:node /app/package.json ./
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
USER node
EXPOSE 3000
VOLUME ["/data/uploads"]
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/v1/health || exit 1
# tini forwards SIGTERM so the graceful shutdown (jobs → sockets → Mongo → HTTP) runs
ENTRYPOINT ["/sbin/tini", "--"]
CMD ["node", "dist/server.js"]
