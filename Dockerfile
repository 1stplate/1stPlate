# Single image: Next.js standalone server that applies migrations on boot.
FROM node:24-slim AS build
RUN npm install -g pnpm@10.18.3
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
COPY packages/fitness-md/package.json packages/fitness-md/
RUN pnpm install --frozen-lockfile
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm build

FROM node:24-slim
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=3000
WORKDIR /app
COPY --from=build /repo/apps/web/.next/standalone ./
COPY --from=build /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build /repo/apps/web/public ./apps/web/public
COPY --from=build /repo/packages/db/migrations ./packages/db/migrations
COPY --from=build /repo/packages/db/seed ./packages/db/seed
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
