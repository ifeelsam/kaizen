// Package migrations carries the SQL migrations inside the binary.
package migrations

import "embed"

//go:embed *.sql
var FS embed.FS
