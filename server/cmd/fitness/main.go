// Command fitness is the self-hosted server: one binary, one port, one data directory.
package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/ifeelsam/fitness/server/internal/api"
	"github.com/ifeelsam/fitness/server/internal/config"
	"github.com/ifeelsam/fitness/server/internal/db"
	"github.com/ifeelsam/fitness/server/migrations"
)

// version is set at build time: -ldflags "-X main.version=1.2.3".
var version = "dev"

func main() {
	cfg := config.FromEnv()
	if err := os.MkdirAll(cfg.DataDir, 0o755); err != nil {
		log.Fatalf("data dir: %v", err)
	}
	database, err := db.Open(cfg.DBPath, migrations.FS)
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer database.Close()

	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           (&api.Server{Version: version, PublicURL: cfg.PublicURL, DB: database}).Handler(),
		ReadHeaderTimeout: 10 * time.Second,
	}
	go func() {
		log.Printf("fitness %s listening on %s, data in %s", version, cfg.Addr, cfg.DataDir)
		if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("server: %v", err)
		}
	}()

	stop := make(chan os.Signal, 1)
	signal.Notify(stop, syscall.SIGINT, syscall.SIGTERM)
	<-stop
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	srv.Shutdown(ctx)
}
