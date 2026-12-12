# PiSign production image — works on Render, Railway, Fly.io, or any
# Docker host. Includes LibreOffice for DOCX → PDF conversion.
#
# NEXT_PUBLIC_* values are compiled into the browser bundle, so they are
# build args, not runtime env. Rebuild when switching sandbox ↔ Pi Browser.
#   docker build --build-arg NEXT_PUBLIC_PI_SANDBOX=false -t pisign .
# Runtime secrets (MONGODB_URI, SESSION_JWT_SECRET, PI_SERVER_API_KEY,
# PI_VALIDATION_KEY, ...) are passed only at `docker run` / in the host's
# dashboard — never baked into the image.

FROM node:20-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY scripts ./scripts
RUN npm ci --no-audit --no-fund

FROM node:20-bookworm-slim AS build
WORKDIR /app
ARG NEXT_PUBLIC_PI_SANDBOX=false
ARG NEXT_PUBLIC_PI_SDK_VERSION=2.0
ARG NEXT_PUBLIC_SUPPORT_EMAIL=
ENV NEXT_PUBLIC_PI_SANDBOX=$NEXT_PUBLIC_PI_SANDBOX \
    NEXT_PUBLIC_PI_SDK_VERSION=$NEXT_PUBLIC_PI_SDK_VERSION \
    NEXT_PUBLIC_SUPPORT_EMAIL=$NEXT_PUBLIC_SUPPORT_EMAIL \
    NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:20-bookworm-slim AS runner
WORKDIR /app
RUN apt-get update \
 && apt-get install -y --no-install-recommends libreoffice-writer-nogui fonts-dejavu-core fonts-liberation \
 && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0 \
    HOME=/tmp
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
COPY --from=build --chown=node:node /app/public ./public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
