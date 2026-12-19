# Build native dependencies against the same Debian release as the runtime.
FROM node:26-trixie-slim AS base

# Compile a dependency-free notice collector for the native build platform.
FROM golang:1.27.5-bookworm AS notice-builder
COPY --from=helper-source tools/license-notices/main.go /license-notices.go
RUN CGO_ENABLED=0 go build -o /license-notices /license-notices.go

# The named context is restricted by services/cli/.dockerignore.
FROM golang:1.27.5-bookworm AS helper-builder
WORKDIR /src
COPY --from=helper-source go.mod go.sum ./
RUN go mod download
COPY --from=helper-source . .
ARG VERSION=dev
ARG REVISION=unknown
ARG SOURCE_REPOSITORY=happticde/gamehub
COPY --from=license-source . /licensing
RUN GAMEHUB_LICENSE_DIR=/licensing GAMEHUB_SOURCE_REVISION="$REVISION" \
    GAMEHUB_SOURCE_REPOSITORY="$SOURCE_REPOSITORY" sh scripts/package-macos-helper.sh /downloads "$VERSION"

# Install dependencies only when needed
FROM base AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

# Rebuild the source code only when needed
FROM base AS builder
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Source references are public build metadata, never application credentials.
ARG VERSION=dev
ARG REVISION=unknown
ARG SOURCE_REPOSITORY=happticde/gamehub
COPY --from=license-source . /licensing
COPY --from=notice-builder /license-notices /usr/local/bin/license-notices
ENV GAMEHUB_NOTICE_GENERATOR=/usr/local/bin/license-notices
RUN GAMEHUB_LICENSE_DIR=/licensing GAMEHUB_BUILD_VERSION="$VERSION" \
    GAMEHUB_SOURCE_REVISION="$REVISION" GAMEHUB_SOURCE_REPOSITORY="$SOURCE_REPOSITORY" npm run build

# Distroless provides Node as its entrypoint, without a shell or package manager.
FROM gcr.io/distroless/nodejs26-debian13:nonroot@sha256:1999add58ac3e8267655ac284abb7a518edd4bc39c2d41fa77beb50844421661 AS runner
ARG VERSION=dev
ARG REVISION=unknown
LABEL org.opencontainers.image.version=$VERSION \
      org.opencontainers.image.revision=$REVISION \
      org.opencontainers.image.source="https://github.com/happticde/gamehub" \
      org.opencontainers.image.licenses="AGPL-3.0-only"
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Compose probes and the operator readiness command invoke node by name.
ENV PATH="/nodejs/bin:${PATH}"

# Copy necessary files from the builder
COPY --from=builder /app/public ./public
# Runtime-only downloads let BuildKit build Next.js and the Go helper independently.
COPY --from=helper-builder /downloads ./public/downloads/helper
COPY --from=builder --chown=1001:1001 /app/.next/standalone ./
COPY --from=builder --chown=1001:1001 /app/.next/static ./.next/static
COPY --from=builder /app/lib/mcp-managed-config.mjs ./lib/mcp-managed-config.mjs
COPY --from=builder /app/scripts/mcp-readiness.mjs ./scripts/mcp-readiness.mjs

# Keep the owner expected by the managed frontend state volume.
USER 1001:1001

EXPOSE 3000
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# server.js is created by next build from the standalone output
CMD ["server.js"]
