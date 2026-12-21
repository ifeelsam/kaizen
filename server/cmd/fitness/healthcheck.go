package main

import (
	"fmt"
	"net"
	"net/http"
	"time"
)

// healthURL is where a server listening on addr (":8420", "0.0.0.0:8420", "[::]:8420") can be asked, from the same machine.
func healthURL(addr string) string {
	host, port, err := net.SplitHostPort(addr)
	if err != nil {
		return "http://127.0.0.1:8420/api/health"
	}
	if host == "" || host == "0.0.0.0" || host == "::" {
		host = "127.0.0.1"
	}
	return "http://" + net.JoinHostPort(host, port) + "/api/health"
}

func healthcheck(addr string) error {
	c := http.Client{Timeout: 3 * time.Second}
	res, err := c.Get(healthURL(addr))
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("health check: status %d", res.StatusCode)
	}
	return nil
}
