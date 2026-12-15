#!/bin/sh
# Regenerates the Go server code from api/openapi.yaml and the SQL in migrations/ + queries/.
# Generated files are committed so a plain `go build` works; never edit them by hand.
# The generators live in their own module (tools/) so their dependencies stay out of the server's.
set -e
cd "$(dirname "$0")"
go tool -modfile=tools/go.mod oapi-codegen -config oapi.yaml ../api/openapi.yaml
if [ -d queries ]; then go tool -modfile=tools/go.mod sqlc generate -f sqlc.yaml; fi
