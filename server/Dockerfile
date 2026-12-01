# syntax=docker/dockerfile:1
# ---- Stage 1: install production dependencies only ----
FROM node:22-alpine AS deps
WORKDIR /app
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts

# ---- Stage 2: lightweight runtime image ----
FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
# Run as an unprivileged user
RUN addgroup -S app && adduser -S app -G app
COPY --from=deps /app/node_modules ./node_modules
COPY server/package.json ./
COPY server/src ./src
COPY server/scripts ./scripts
# Uploaded files live on a volume mounted at /app/uploads
RUN mkdir -p /app/uploads && chown -R app:app /app/uploads
USER app
EXPOSE 5000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:5000/readyz || exit 1
CMD ["node", "src/server.js"]
