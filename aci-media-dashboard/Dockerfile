# The server image: the app, its nightly backup and its server commands. Built on GitHub or on a PC, never on the server.
# It holds no secret and no client data: .dockerignore lets in only what the build needs.
FROM node:22.24.0-bookworm-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN BUILD_STANDALONE=1 npm run build
# The server commands as plain files, so the image needs no tsx. libsql stays outside: it loads its own Linux binary.
RUN npx esbuild scripts/restore-backup.ts scripts/admin-reset.ts scripts/hash-password.ts scripts/server/backup.mjs scripts/server/health.mjs scripts/server/new-keys.mjs \
    --bundle --platform=node --target=node22 --format=cjs --external:libsql --entry-names=[name] --out-extension:.js=.cjs --outdir=commands

FROM base AS server
# update.sh finds old versions of this image by this label.
LABEL org.opencontainers.image.title=media-mind
ENV NODE_ENV=production TZ=Asia/Dhaka HOSTNAME=0.0.0.0 PORT=3000
RUN groupadd --gid 10001 app && useradd --uid 10001 --gid app --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin app
# Only what runs. The standalone folder also holds a copy of the source, which the server never reads.
COPY --from=build /app/.next/standalone/server.js /app/.next/standalone/package.json ./
COPY --from=build /app/.next/standalone/node_modules ./node_modules
COPY --from=build --chown=app:app /app/.next/standalone/.next ./.next
COPY --from=build /app/.next/static ./.next/static
COPY --from=build /app/public ./public
COPY --from=build /app/assets/fonts ./assets/fonts
COPY --from=build /app/drizzle-store ./drizzle-store
COPY --from=build /app/commands ./commands
COPY scripts/server/entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod 755 /usr/local/bin/entrypoint.sh && node -e "require('libsql')"
USER app
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=10s --retries=3 --start-period=90s --start-interval=3s CMD ["node", "/app/commands/health.cjs"]
ENTRYPOINT ["entrypoint.sh"]
CMD ["node", "server.js"]
