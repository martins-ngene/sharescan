# Build from the repo root so the shared SDK types are in context:
#   docker build -f backend/Dockerfile -t sharescan-api .
FROM node:22-slim AS build
WORKDIR /repo
COPY packages/sdk ./packages/sdk
COPY backend/package.json backend/package-lock.json ./backend/
RUN cd backend && npm ci
COPY backend ./backend
RUN cd backend && npm run build && npm prune --omit=dev

FROM node:22-slim
ENV NODE_ENV=production DATABASE_PATH=/data/sharescan.sqlite
WORKDIR /app
COPY --from=build /repo/backend/node_modules ./node_modules
COPY --from=build /repo/backend/dist ./dist
COPY backend/package.json ./
RUN mkdir -p /data && chown node:node /data
VOLUME /data
EXPOSE 8787
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
USER node
CMD ["node", "dist/index.js"]
