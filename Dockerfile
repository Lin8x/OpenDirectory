# OpenDirectory Management Server with the web Admin Center.
#
#   docker build -t opendirectory .
#   docker run -d -p 8443:8443 -v opendirectory-data:/var/lib/opendirectory opendirectory
#
# Then open https://<host>:8443 and create your domain. See docs/DOCKER.md.

# ---- web Admin Center (React)
FROM node:25-bookworm-slim AS ui
WORKDIR /src/apps/admin-center
COPY apps/admin-center/package.json apps/admin-center/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY apps/admin-center/ ./
# Shared window-size breakpoints (docs/adaptive-layout.md).
COPY apps/window-shapes.json ../window-shapes.json
COPY design/icons/sections.json ../../design/icons/sections.json
RUN npx tsc -b && npx vite build

# ---- server and CLI (Rust)
FROM rust:1-bookworm AS build
WORKDIR /src
COPY . .
RUN --mount=type=cache,target=/usr/local/cargo/registry \
    --mount=type=cache,target=/src/target,sharing=locked \
    cargo build --release --locked -p od-server -p od-cli \
 && mkdir -p /out/empty && cp target/release/opendirectory-server target/release/od /out/

# ---- runtime: distroless (no shell, no package manager), about 25 MB plus the binaries
FROM gcr.io/distroless/cc-debian12 AS runtime
# The data folder is owned by uid 10001, the same user earlier images used, so
# existing volumes keep working.
COPY --from=build --chown=10001:10001 /out/empty /var/lib/opendirectory
COPY --from=build /out/opendirectory-server /out/od /usr/local/bin/
COPY --from=ui /src/apps/admin-center/dist /usr/share/opendirectory/web
ENV OD_DATA_DIR=/var/lib/opendirectory \
    OD_LISTEN=0.0.0.0:8443 \
    OD_WEB_UI=/usr/share/opendirectory/web \
    OD_IN_CONTAINER=1
VOLUME ["/var/lib/opendirectory"]
EXPOSE 8443 8444 8445
USER 10001:10001
HEALTHCHECK --interval=30s --timeout=6s --start-period=30s --start-interval=2s --retries=3 \
  CMD ["/usr/local/bin/opendirectory-server", "healthcheck"]
# The server handles SIGTERM itself, so it can run as PID 1 without an init.
ENTRYPOINT ["/usr/local/bin/opendirectory-server"]
CMD ["run"]

LABEL org.opencontainers.image.title="OpenDirectory Management Server" \
      org.opencontainers.image.description="Directory, Group Policy and endpoint management for every OS, with the web Admin Center" \
      org.opencontainers.image.source="https://github.com/Lin8x/OpenDirectory" \
      org.opencontainers.image.licenses="Apache-2.0" \
      org.opencontainers.image.vendor="Lin8x"
