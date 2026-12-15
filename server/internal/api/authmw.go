package api

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/ifeelsam/fitness/server/internal/auth"
	"github.com/ifeelsam/fitness/server/internal/store"
)

// Principal is who is making the request, set for every operation the contract marks as secured.
type Principal struct {
	UserID, UserName, DeviceID string
	IsAdmin                    bool
	UserCreatedAt              int64
}

type principalKey struct{}

func principalFrom(ctx context.Context) Principal {
	p, _ := ctx.Value(principalKey{}).(Principal)
	return p
}

// access is what the contract says an operation needs: nothing, a signed-in device, or an admin.
type access int

const (
	open access = iota
	signedIn
	adminOnly
)

// accessRules reads each operation's `security` from api/openapi.yaml, so the contract, not a second list in Go,
// decides who may call what. An operation with no `security` is open.
func accessRules() (map[string]access, error) {
	spec, err := GetSwagger()
	if err != nil {
		return nil, err
	}
	rules := map[string]access{}
	for _, item := range spec.Paths.Map() {
		for _, op := range item.Operations() {
			a := open
			if op.Security != nil {
				for _, req := range *op.Security {
					if scopes, ok := req["bearerAuth"]; ok {
						a = signedIn
						for _, s := range scopes {
							if s == "admin" {
								a = adminOnly
							}
						}
					}
				}
			}
			rules[exported(op.OperationID)] = a
		}
	}
	return rules, nil
}

// The generated handlers name operations with a capital first letter (getHealth becomes GetHealth).
func exported(id string) string { return strings.ToUpper(id[:1]) + id[1:] }

func (s *Server) authMiddleware(rules map[string]access) StrictMiddlewareFunc {
	return func(next StrictHandlerFunc, operationID string) StrictHandlerFunc {
		need, known := rules[operationID]
		if !known { // an operation missing from the contract is closed, not open
			need = adminOnly
		}
		return func(ctx context.Context, w http.ResponseWriter, r *http.Request, req any) (any, error) {
			if need == open {
				return next(ctx, w, r, req)
			}
			p, err := s.authenticate(ctx, r)
			if err != nil {
				return nil, err
			}
			if need == adminOnly && !p.IsAdmin {
				return nil, errf(http.StatusForbidden, "forbidden", "Only the admin can do this.")
			}
			return next(context.WithValue(ctx, principalKey{}, p), w, r, req)
		}
	}
}

func (s *Server) authenticate(ctx context.Context, r *http.Request) (Principal, error) {
	unauth := errf(http.StatusUnauthorized, "unauthorized", "Sign in again.")
	h := r.Header.Get("Authorization")
	token, ok := strings.CutPrefix(h, "Bearer ")
	if !ok || token == "" {
		return Principal{}, unauth
	}
	row, err := s.q.GetDeviceByToken(ctx, auth.HashToken(token))
	if errors.Is(err, sql.ErrNoRows) {
		return Principal{}, unauth
	}
	if err != nil {
		return Principal{}, err
	}
	now := s.now().UnixMilli()
	if now-row.LastSeenAt > int64(time.Minute/time.Millisecond) { // at most one write a minute per device
		if err := s.q.TouchDevice(ctx, store.TouchDeviceParams{LastSeenAt: now, ID: row.DeviceID}); err != nil {
			return Principal{}, err
		}
	}
	return Principal{UserID: row.UserID, UserName: row.UserName, DeviceID: row.DeviceID, IsAdmin: row.IsAdmin == 1, UserCreatedAt: row.UserCreatedAt}, nil
}
