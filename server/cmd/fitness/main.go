// Command fitness is the self-hosted server: one binary, one port, one data directory.
//
//	fitness                 run the server
//	fitness backup          write a backup now and exit
//	fitness restore FILE    replace the database with a backup (stop the server first)
//	fitness healthcheck     exit 0 if a server on this machine answers (for Docker's HEALTHCHECK)
package main

import (
	"context"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/ifeelsam/fitness/server/internal/api"
	"github.com/ifeelsam/fitness/server/internal/backup"
	"github.com/ifeelsam/fitness/server/internal/config"
	"github.com/ifeelsam/fitness/server/internal/db"
	"github.com/ifeelsam/fitness/server/internal/web"
	"github.com/ifeelsam/fitness/server/migrations"
)

// version is set at build time: -ldflags "-X main.version=1.2.3".
var version = "dev"

func main() {
	cfg, err := config.FromEnv()
	if err != nil {
		log.Fatalf("settings: %v", err)
	}
	if err := os.MkdirAll(cfg.DataDir, 0o755); err != nil {
		log.Fatalf("data dir: %v", err)
	}
	switch {
	case len(os.Args) == 3 && os.Args[1] == "restore":
		restore(cfg, os.Args[2])
	case len(os.Args) == 2 && os.Args[1] == "healthcheck":
		if err := healthcheck(cfg.Addr); err != nil {
			fmt.Fprintln(os.Stderr, err)
			os.Exit(1)
		}
	case len(os.Args) == 2 && os.Args[1] == "backup":
		backupNow(cfg)
	case len(os.Args) == 1:
		serve(cfg)
	default:
		fmt.Fprintln(os.Stderr, "usage: fitness [backup | restore FILE | healthcheck]")
		os.Exit(2)
	}
}

func restore(cfg config.Config, file string) {
	aside, err := backup.Restore(file, cfg.DBPath, time.Now())
	if err != nil {
		log.Fatalf("restore: %v", err)
	}
	log.Printf("restored %s into %s", file, cfg.DBPath)
	if aside != "" {
		log.Printf("the database that was replaced is kept at %s", aside)
	}
}

func backupNow(cfg config.Config) {
	database, err := db.Open(cfg.DBPath, migrations.FS)
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer database.Close()
	file, err := backup.Run(database, cfg.BackupDir, time.Now())
	if err != nil {
		log.Fatalf("backup: %v", err)
	}
	log.Printf("backup written to %s", file)
}

func serve(cfg config.Config) {
	database, err := db.Open(cfg.DBPath, migrations.FS)
	if err != nil {
		log.Fatalf("database: %v", err)
	}
	defer database.Close()

	ctx, stopAll := context.WithCancel(context.Background())
	defer stopAll()
	if cfg.BackupHour >= 0 {
		go backup.Nightly(ctx, database, cfg.BackupDir, cfg.BackupHour, cfg.BackupKeep)
		log.Printf("nightly backup at %02d:00 into %s, keeping %d", cfg.BackupHour, cfg.BackupDir, cfg.BackupKeep)
	}

	apiServer := &api.Server{Version: version, PublicURL: cfg.PublicURL, DB: database}
	srv := &http.Server{
		Addr:              cfg.Addr,
		Handler:           web.Mount(apiServer.Handler(), apiServer.Inviter),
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
	stopAll()
	shutdown, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	srv.Shutdown(shutdown)
}
