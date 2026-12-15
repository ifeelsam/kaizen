# Build from the repo root:  docker build -f server/Dockerfile -t fitness .
FROM --platform=$BUILDPLATFORM golang:1.26 AS build
ARG TARGETOS TARGETARCH
ARG VERSION=dev
WORKDIR /src
COPY server/go.mod server/go.sum ./server/
RUN cd server && go mod download
COPY api ./api
COPY server ./server
# Pure Go (no cgo), so one setting cross-builds for amd64 and arm64.
RUN cd server && CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH \
    go build -trimpath -ldflags "-s -w -X main.version=$VERSION" -o /out/fitness ./cmd/fitness

FROM gcr.io/distroless/static-debian12:nonroot
COPY --from=build /out/fitness /fitness
VOLUME /data
ENV DATA_DIR=/data
EXPOSE 8080
ENTRYPOINT ["/fitness"]
