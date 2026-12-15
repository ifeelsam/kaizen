package api

import (
	"sync"
	"time"
)

// throttle stops password guessing: after `max` failed sign-ins for one name within `window`, further tries
// are refused until the window passes. In memory and per process (ponytail: fine for one container; a shared
// store if the server is ever run as several copies).
type throttle struct {
	mu     sync.Mutex
	max    int
	window time.Duration
	fails  map[string][]time.Time
}

func newThrottle(max int, window time.Duration) *throttle {
	return &throttle{max: max, window: window, fails: map[string][]time.Time{}}
}

func (t *throttle) recent(key string, now time.Time) []time.Time {
	keep := t.fails[key][:0]
	for _, at := range t.fails[key] {
		if now.Sub(at) < t.window {
			keep = append(keep, at)
		}
	}
	if len(keep) == 0 {
		delete(t.fails, key)
	} else {
		t.fails[key] = keep
	}
	return keep
}

func (t *throttle) blocked(key string, now time.Time) bool {
	t.mu.Lock()
	defer t.mu.Unlock()
	return len(t.recent(key, now)) >= t.max
}

func (t *throttle) fail(key string, now time.Time) {
	t.mu.Lock()
	defer t.mu.Unlock()
	t.recent(key, now)
	t.fails[key] = append(t.fails[key], now)
}

func (t *throttle) clear(key string) {
	t.mu.Lock()
	defer t.mu.Unlock()
	delete(t.fails, key)
}
