# gm-api and gm-worker: one image, two entry points (Part 6 §6.2, FU-88).
#   gm-api:    node --enable-source-maps apps/api/dist/main.js      (also what runs when no command is given)
#   gm-worker: node --enable-source-maps apps/worker/dist/main.js
# The web app is not here: it goes to Firebase Hosting. No key, token or setting of a project goes into the image;
# Cloud Run gives them at run time (docs/DEV-DEPLOY-RUNBOOK.md §3). What can be copied is listed in .dockerignore.
FROM node:22.22.0-bookworm-slim AS base
WORKDIR /app
COPY package.json package-lock.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/worker/package.json apps/worker/
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
COPY packages/domain/package.json packages/domain/
COPY packages/time/package.json packages/time/

FROM base AS build
RUN npm ci --no-audit --workspace=@gm/api --workspace=@gm/worker
COPY tsconfig.base.json ./
COPY packages packages
COPY apps/api apps/api
COPY apps/worker apps/worker
RUN npm run build --workspace=@gm/api --workspace=@gm/worker

# firebase-admin stays outside the bundles (esbuild --external), so it is installed here; nothing for development.
FROM base AS dependencies
RUN npm ci --no-audit --omit=dev --workspace=@gm/api --workspace=@gm/worker

FROM node:22.22.0-bookworm-slim
# Every address: Cloud Run reaches the container from outside. It sets PORT itself.
ENV NODE_ENV=production HOST=0.0.0.0
WORKDIR /app
COPY --from=dependencies /app/node_modules node_modules
COPY --from=dependencies /app/package.json ./
COPY --from=dependencies /app/apps/api/package.json apps/api/
COPY --from=dependencies /app/apps/worker/package.json apps/worker/
COPY --from=build /app/apps/api/dist apps/api/dist
COPY --from=build /app/apps/worker/dist apps/worker/dist
USER node
CMD ["node", "--enable-source-maps", "apps/api/dist/main.js"]
