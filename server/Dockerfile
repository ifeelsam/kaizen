# Build from the repo root:  docker build -f server/Dockerfile -t fitness .
# Two architectures:         docker buildx build --platform linux/amd64,linux/arm64 -f server/Dockerfile -t fitness .

# 1. The web dashboard, built to static files.
FROM --platform=$BUILDPLATFORM node:24-slim AS web
RUN corepack enable
WORKDIR /src
COPY . .
RUN pnpm install --frozen-lockfile --filter "@fitness/web..." && pnpm --filter @fitness/web build

# 2. The Go server with the dashboard embedded. Pure Go (no cgo), so one setting cross-builds for amd64 and arm64.
FROM --platform=$BUILDPLATFORM golang:1.26 AS build
ARG TARGETOS TARGETARCH
ARG VERSION=dev
WORKDIR /src
COPY server/go.mod server/go.sum ./server/
RUN cd server && go mod download
COPY api ./api
COPY server ./server
COPY --from=web /src/apps/web/dist ./server/internal/web/dist
RUN cd server && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH \
    go build -trimpath -ldflags "-s -w -X main.version=$VERSION" -o /out/fitness ./cmd/fitness
# An empty /data owned by the image's user, so a named Docker volume mounted there is writable out of the box.
RUN mkdir /out/data

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/fitness /fitness
COPY --from=build --chown=nonroot:nonroot /out/data /data
VOLUME /data
ENV DATA_DIR=/data
EXPOSE 8420
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 CMD ["/fitness", "healthcheck"]
ENTRYPOINT ["/fitness"]
