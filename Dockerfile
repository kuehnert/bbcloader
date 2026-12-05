# ---------- Frontend build ----------
FROM node:22-bookworm-slim AS frontend
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY frontend/ ./
RUN npm run build

# ---------- Backend dependencies (better-sqlite3 ships prebuilt binaries for x64/arm64) ----------
FROM node:22-bookworm-slim AS backend
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund

# ---------- Runtime ----------
FROM node:22-bookworm-slim
ENV NODE_ENV=production \
    PORT=5000 \
    DB_PATH=/data/bbcloader.db \
    DOWNLOAD_DIR=/downloads \
    DESTINATION_TV=/media/TV \
    DESTINATION_MOVIES=/media/Movies \
    PUBLIC_DIR=/app/public \
    YTDLP_BIN=/usr/local/bin/yt-dlp \
    YTDLP_AUTO_UPDATE=true

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg python3 ca-certificates curl tini \
    && rm -rf /var/lib/apt/lists/* \
    && curl -fsSL https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp -o /usr/local/bin/yt-dlp \
    && chmod a+rx /usr/local/bin/yt-dlp

WORKDIR /app
COPY --from=backend /app/backend/node_modules ./backend/node_modules
COPY backend/ ./backend/
COPY --from=frontend /app/frontend/build ./public
COPY docker-entrypoint.sh /usr/local/bin/docker-entrypoint.sh
RUN chmod +x /usr/local/bin/docker-entrypoint.sh && mkdir -p /data /downloads /media

VOLUME ["/data", "/downloads"]
EXPOSE 5000
HEALTHCHECK --interval=1m --timeout=5s CMD curl -fs http://localhost:${PORT}/api/health || exit 1

ENTRYPOINT ["/usr/bin/tini", "--", "docker-entrypoint.sh"]
CMD ["node", "backend/src/index.js"]
