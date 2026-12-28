package api

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/ifeelsam/fitness/server/internal/auth"
	"github.com/ifeelsam/fitness/server/internal/store"
	"modernc.org/sqlite"
)

const inviteLifetimeMs = 7 * 24 * 60 * 60 * 1000

func newID() string { return uuid.Must(uuid.NewV7()).String() }

func b2i(b bool) int64 {
	if b {
		return 1
	}
	return 0
}

// checkCredentials trims and validates what a person typed. Messages are shown to them as written.
func checkCredentials(c Credentials) (name, device string, err *apiError) {
	name = strings.TrimSpace(c.Name)
	if n := utf8.RuneCountInString(name); n < 1 || n > 40 {
		return "", "", errf(http.StatusBadRequest, "bad_name", "Pick a name of 1 to 40 characters.")
	}
	if n := utf8.RuneCountInString(c.Password); n < 8 || len(c.Password) > 200 {
		return "", "", errf(http.StatusBadRequest, "bad_password", "The password needs at least 8 characters.")
	}
	device = strings.TrimSpace(c.DeviceName)
	if device == "" {
		device = "Unknown device"
	}
	if utf8.RuneCountInString(device) > 60 {
		device = string([]rune(device)[:60])
	}
	return name, device, nil
}

func isUnique(err error) bool {
	var se *sqlite.Error
	// 2067 = SQLITE_CONSTRAINT_UNIQUE, 1555 = SQLITE_CONSTRAINT_PRIMARYKEY
	return errors.As(err, &se) && (se.Code() == 2067 || se.Code() == 1555)
}

func toUser(id, name string, isAdmin, createdAt int64) User {
	return User{Id: id, Name: name, IsAdmin: isAdmin == 1, CreatedAt: createdAt}
}

// startSession gives this phone its own token. q may be a transaction's queries.
func (s *Server) startSession(ctx context.Context, q *store.Queries, u User, deviceName string) (Session, error) {
	token, hash := auth.NewToken()
	now := s.now().UnixMilli()
	d := Device{Id: newID(), Name: deviceName, CreatedAt: now, LastSeenAt: now, Current: true}
	if err := q.CreateDevice(ctx, store.CreateDeviceParams{ID: d.Id, UserID: u.Id, Name: d.Name, TokenHash: hash, CreatedAt: now, LastSeenAt: now}); err != nil {
		return Session{}, err
	}
	return Session{Token: token, User: u, Device: d}, nil
}

func (s *Server) GetSetup(ctx context.Context, _ GetSetupRequestObject) (GetSetupResponseObject, error) {
	n, err := s.q.CountUsers(ctx)
	if err != nil {
		return nil, err
	}
	return GetSetup200JSONResponse{NeedsSetup: n == 0}, nil
}

func (s *Server) PostSetup(ctx context.Context, req PostSetupRequestObject) (PostSetupResponseObject, error) {
	name, device, bad := checkCredentials(*req.Body)
	if bad != nil {
		return nil, bad
	}
	hash, err := auth.HashPassword(req.Body.Password)
	if err != nil {
		return nil, err
	}
	now := s.now().UnixMilli()
	id := newID()
	// One statement that only inserts while the table is empty, so two setups at once cannot both win.
	n, err := s.q.CreateFirstAdmin(ctx, store.CreateFirstAdminParams{ID: id, Name: name, PasswordHash: hash, CreatedAt: now})
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, errf(http.StatusConflict, "already_set_up", "This server already has an admin. Sign in instead.")
	}
	sess, err := s.startSession(ctx, s.q, toUser(id, name, 1, now), device)
	if err != nil {
		return nil, err
	}
	return PostSetup200JSONResponse{SessionResponseJSONResponse(sess)}, nil
}

// A hash to check against when the name is unknown, so a wrong name takes as long as a wrong password.
var dummyHash, _ = auth.HashPassword("no such user")

func (s *Server) PostLogin(ctx context.Context, req PostLoginRequestObject) (PostLoginResponseObject, error) {
	name := strings.TrimSpace(req.Body.Name)
	device := strings.TrimSpace(req.Body.DeviceName)
	if device == "" {
		device = "Unknown device"
	}
	key := strings.ToLower(name)
	now := s.now()
	if s.logins.blocked(key, now) {
		return nil, errf(http.StatusTooManyRequests, "too_many_attempts", "Too many wrong passwords. Try again in 15 minutes.")
	}
	u, err := s.q.GetUserByName(ctx, name)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		auth.CheckPassword(req.Body.Password, dummyHash)
		s.logins.fail(key, now)
		return nil, errf(http.StatusUnauthorized, "bad_credentials", "Wrong name or password.")
	case err != nil:
		return nil, err
	}
	if !auth.CheckPassword(req.Body.Password, u.PasswordHash) {
		s.logins.fail(key, now)
		return nil, errf(http.StatusUnauthorized, "bad_credentials", "Wrong name or password.")
	}
	s.logins.clear(key)
	sess, err := s.startSession(ctx, s.q, toUser(u.ID, u.Name, u.IsAdmin, u.CreatedAt), device)
	if err != nil {
		return nil, err
	}
	return PostLogin200JSONResponse{SessionResponseJSONResponse(sess)}, nil
}

func (s *Server) PostLogout(ctx context.Context, _ PostLogoutRequestObject) (PostLogoutResponseObject, error) {
	p := principalFrom(ctx)
	if _, err := s.q.DeleteDevice(ctx, store.DeleteDeviceParams{ID: p.DeviceID, UserID: p.UserID}); err != nil {
		return nil, err
	}
	return PostLogout204Response{}, nil
}

func (s *Server) GetMe(ctx context.Context, _ GetMeRequestObject) (GetMeResponseObject, error) {
	p := principalFrom(ctx)
	return GetMe200JSONResponse(User{Id: p.UserID, Name: p.UserName, IsAdmin: p.IsAdmin, CreatedAt: p.UserCreatedAt}), nil
}

func (s *Server) DeleteMe(ctx context.Context, _ DeleteMeRequestObject) (DeleteMeResponseObject, error) {
	p := principalFrom(ctx)
	if p.IsAdmin {
		admins, err := s.q.CountAdmins(ctx)
		if err != nil {
			return nil, err
		}
		users, err := s.q.CountUsers(ctx)
		if err != nil {
			return nil, err
		}
		if admins == 1 && users > 1 {
			return nil, errf(http.StatusConflict, "last_admin", "You are the only admin. Remove the other members first.")
		}
	}
	// Devices, invites and records go with the user: foreign keys cascade.
	if _, err := s.q.DeleteUser(ctx, p.UserID); err != nil {
		return nil, err
	}
	return DeleteMe204Response{}, nil
}

func (s *Server) ListDevices(ctx context.Context, _ ListDevicesRequestObject) (ListDevicesResponseObject, error) {
	p := principalFrom(ctx)
	rows, err := s.q.ListDevices(ctx, p.UserID)
	if err != nil {
		return nil, err
	}
	out := make([]Device, 0, len(rows))
	for _, d := range rows {
		out = append(out, Device{Id: d.ID, Name: d.Name, CreatedAt: d.CreatedAt, LastSeenAt: d.LastSeenAt, LastSyncAt: d.LastSyncAt, Current: d.ID == p.DeviceID})
	}
	return ListDevices200JSONResponse(out), nil
}

func (s *Server) RevokeDevice(ctx context.Context, req RevokeDeviceRequestObject) (RevokeDeviceResponseObject, error) {
	p := principalFrom(ctx)
	n, err := s.q.DeleteDevice(ctx, store.DeleteDeviceParams{ID: req.Id, UserID: p.UserID})
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, errf(http.StatusNotFound, "not_found", "No such device.")
	}
	return RevokeDevice204Response{}, nil
}

func (s *Server) ListUsers(ctx context.Context, _ ListUsersRequestObject) (ListUsersResponseObject, error) {
	rows, err := s.q.ListUsers(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]User, 0, len(rows))
	for _, r := range rows {
		u := toUser(r.ID, r.Name, r.IsAdmin, r.CreatedAt)
		u.LastSyncAt = &r.LastSyncAt
		out = append(out, u)
	}
	return ListUsers200JSONResponse(out), nil
}

func (s *Server) RemoveUser(ctx context.Context, req RemoveUserRequestObject) (RemoveUserResponseObject, error) {
	if req.Id == principalFrom(ctx).UserID {
		return nil, errf(http.StatusBadRequest, "cannot_remove_self", "You cannot remove yourself.")
	}
	// Devices, invites and (later) records go with the user: foreign keys cascade.
	n, err := s.q.DeleteUser(ctx, req.Id)
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, errf(http.StatusNotFound, "not_found", "No such member.")
	}
	return RemoveUser204Response{}, nil
}

func toInvite(i store.Invite) Invite {
	return Invite{Id: i.ID, CreatedAt: i.CreatedAt, ExpiresAt: i.ExpiresAt}
}

func (s *Server) CreateInvite(ctx context.Context, _ CreateInviteRequestObject) (CreateInviteResponseObject, error) {
	token, hash := auth.NewToken()
	now := s.now().UnixMilli()
	inv := store.Invite{ID: newID(), TokenHash: hash, CreatedBy: principalFrom(ctx).UserID, CreatedAt: now, ExpiresAt: now + inviteLifetimeMs}
	if err := s.q.CreateInvite(ctx, store.CreateInviteParams{ID: inv.ID, TokenHash: hash, CreatedBy: inv.CreatedBy, CreatedAt: now, ExpiresAt: inv.ExpiresAt}); err != nil {
		return nil, err
	}
	return CreateInvite201JSONResponse(InviteCreated{Invite: toInvite(inv), Token: token, Url: strings.TrimRight(s.PublicURL, "/") + "/invite/" + token}), nil
}

func (s *Server) ListInvites(ctx context.Context, _ ListInvitesRequestObject) (ListInvitesResponseObject, error) {
	rows, err := s.q.ListPendingInvites(ctx, s.now().UnixMilli())
	if err != nil {
		return nil, err
	}
	out := make([]Invite, 0, len(rows))
	for _, r := range rows {
		out = append(out, toInvite(r))
	}
	return ListInvites200JSONResponse(out), nil
}

func (s *Server) DeleteInvite(ctx context.Context, req DeleteInviteRequestObject) (DeleteInviteResponseObject, error) {
	n, err := s.q.DeleteInvite(ctx, req.Id)
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, errf(http.StatusNotFound, "not_found", "No such invite.")
	}
	return DeleteInvite204Response{}, nil
}

// Inviter is the name of whoever made an invite that still works, for the invite page and its link preview. Looking does not
// use the invite up. Empty if there is no such invite. Only someone holding the link can ask. Call Handler first.
func (s *Server) Inviter(ctx context.Context, token string) string {
	name, err := s.q.GetInviterName(ctx, store.GetInviterNameParams{TokenHash: auth.HashToken(token), ExpiresAt: s.now().UnixMilli()})
	if err != nil {
		return ""
	}
	return name
}

func (s *Server) AcceptInvite(ctx context.Context, req AcceptInviteRequestObject) (AcceptInviteResponseObject, error) {
	b := req.Body
	name, device, bad := checkCredentials(Credentials{Name: b.Name, Password: b.Password, DeviceName: b.DeviceName})
	if bad != nil {
		return nil, bad
	}
	hash, err := auth.HashPassword(b.Password)
	if err != nil {
		return nil, err
	}
	// The invite is used and the account made together: a taken name does not burn the invite.
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	q := s.q.WithTx(tx)
	now := s.now().UnixMilli()
	n, err := q.UseInvite(ctx, store.UseInviteParams{UsedAt: sql.NullInt64{Int64: now, Valid: true}, TokenHash: auth.HashToken(b.InviteToken), ExpiresAt: now})
	if err != nil {
		return nil, err
	}
	if n == 0 {
		return nil, errf(http.StatusGone, "invite_invalid", "This invite is used, expired or does not exist. Ask for a new one.")
	}
	id := newID()
	if err := q.CreateUser(ctx, store.CreateUserParams{ID: id, Name: name, PasswordHash: hash, CreatedAt: now}); err != nil {
		if isUnique(err) {
			return nil, errf(http.StatusConflict, "name_taken", "Someone already has that name. Pick another.")
		}
		return nil, err
	}
	sess, err := s.startSession(ctx, q, toUser(id, name, 0, now), device)
	if err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return AcceptInvite200JSONResponse{SessionResponseJSONResponse(sess)}, nil
}
