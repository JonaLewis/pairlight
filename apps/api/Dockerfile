# Build context: repository root (see .railway/railway.ts).
FROM node:22-slim AS build
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-workspace.yaml .npmrc pnpm-lock.yaml* ./
COPY apps/api/package.json apps/api/
RUN pnpm install --filter api --frozen-lockfile=false
COPY apps/api apps/api
RUN pnpm --filter api build

FROM node:22-slim
WORKDIR /repo
ENV NODE_ENV=production
COPY --from=build /repo /repo
WORKDIR /repo/apps/api
EXPOSE 8080
CMD ["node", "dist/index.js"]
