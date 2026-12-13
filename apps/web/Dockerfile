# Expo web build served as static files. Build context: repository root (see .railway/railway.ts).
# Railway passes service variables to the build as build args when they're declared here.
FROM node:22-slim AS build
ARG EXPO_PUBLIC_SUPABASE_URL
ARG EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY
ARG EXPO_PUBLIC_API_URL
WORKDIR /repo
RUN corepack enable
COPY package.json pnpm-workspace.yaml .npmrc pnpm-lock.yaml* ./
COPY apps/web/package.json apps/web/
RUN pnpm install --filter web --frozen-lockfile=false
COPY apps/web apps/web
WORKDIR /repo/apps/web
RUN EXPO_OFFLINE=1 pnpm build:web

FROM node:22-slim
WORKDIR /app
RUN npm install -g serve@14
COPY --from=build /repo/apps/web/dist ./dist
ENV PORT=3000
EXPOSE 3000
CMD ["sh", "-c", "serve dist --single --listen tcp://0.0.0.0:${PORT}"]
