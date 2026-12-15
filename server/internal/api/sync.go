package api

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"time"

	"github.com/google/uuid"
	"github.com/ifeelsam/fitness/server/internal/store"
	"github.com/ifeelsam/fitness/server/internal/sync"
)

const (
	// MinSchemaVersion is the oldest app schema that may sync. 7 is the first version whose tables all sync.
	MinSchemaVersion = 7
	maxPullLimit     = 500
	maxRecordBytes   = 100 * 1024
	maxClockAhead    = 24 * time.Hour
)

// checkSchema turns an app/server version mismatch into a clear "update this side" instead of corrupt data.
func checkSchema(v int) *apiError {
	switch {
	case v < MinSchemaVersion:
		return errf(http.StatusUpgradeRequired, "app_too_old", "This app is too old to sync with this server. Update the app.")
	case v > SchemaVersion:
		return errf(http.StatusUpgradeRequired, "server_too_old", "This server is older than the app. Update the server.")
	}
	return nil
}

func validateRecord(i int, r SyncRecord, now time.Time) (sync.Row, *apiError) {
	bad := func(format string, a ...any) *apiError {
		return errf(http.StatusBadRequest, "bad_record", fmt.Sprintf("Record %d: %s", i, fmt.Sprintf(format, a...)))
	}
	if !r.Table.Valid() {
		return sync.Row{}, bad("%q is not a table that syncs.", r.Table)
	}
	if id, err := uuid.Parse(r.Id); err != nil || id.String() != r.Id {
		return sync.Row{}, bad("id must be a lowercase UUID.")
	}
	if r.UpdatedAt <= 0 {
		return sync.Row{}, bad("updated_at is missing.")
	}
	if r.UpdatedAt > now.Add(maxClockAhead).UnixMilli() {
		return sync.Row{}, errf(http.StatusUnprocessableEntity, "clock_ahead", fmt.Sprintf("Record %d is dated more than a day in the future. Check the phone's clock.", i))
	}
	if r.Data == nil {
		return sync.Row{}, bad("data is missing.")
	}
	data, err := json.Marshal(r.Data)
	if err != nil || len(data) > maxRecordBytes {
		return sync.Row{}, bad("data is too large.")
	}
	return sync.Row{Table: string(r.Table), ID: r.Id, UpdatedAt: r.UpdatedAt, Deleted: r.Deleted, Data: data}, nil
}

func (s *Server) SyncPush(ctx context.Context, req SyncPushRequestObject) (SyncPushResponseObject, error) {
	if bad := checkSchema(req.Body.SchemaVersion); bad != nil {
		return nil, bad
	}
	now := s.now()
	rows := make([]sync.Row, len(req.Body.Records))
	for i, r := range req.Body.Records {
		row, bad := validateRecord(i, r, now)
		if bad != nil {
			return nil, bad
		}
		rows[i] = row
	}

	p := principalFrom(ctx)
	// One transaction: a batch is applied whole or not at all, so a dropped connection never leaves half of it.
	tx, err := s.DB.BeginTx(ctx, nil)
	if err != nil {
		return nil, err
	}
	defer tx.Rollback()
	q := s.q.WithTx(tx)
	seq, err := q.LastSeq(ctx, p.UserID)
	if err != nil {
		return nil, err
	}
	results := make([]PushedRecord, 0, len(rows))
	for _, in := range rows {
		var have *sync.Row
		var haveSeq int64
		cur, err := q.GetRecord(ctx, store.GetRecordParams{UserID: p.UserID, Tbl: in.Table, ID: in.ID})
		switch {
		case err == nil:
			have = &sync.Row{Table: cur.Tbl, ID: cur.ID, UpdatedAt: cur.UpdatedAt, Deleted: cur.Deleted == 1, Data: json.RawMessage(cur.Data)}
			haveSeq = cur.Seq
		case !errors.Is(err, sql.ErrNoRows):
			return nil, err
		}
		keep, changed := sync.Merge(have, in)
		resSeq := haveSeq
		if changed {
			seq++
			resSeq = seq
			err := q.PutRecord(ctx, store.PutRecordParams{UserID: p.UserID, Tbl: keep.Table, ID: keep.ID, Seq: seq, UpdatedAt: keep.UpdatedAt, Deleted: b2i(keep.Deleted), Data: string(keep.Data)})
			if err != nil {
				return nil, err
			}
		}
		results = append(results, PushedRecord{Table: SyncTable(in.Table), Id: in.ID, Seq: resSeq, Applied: changed})
	}
	if err := q.MarkDeviceSynced(ctx, store.MarkDeviceSyncedParams{LastSyncAt: now.UnixMilli(), ID: p.DeviceID}); err != nil {
		return nil, err
	}
	if err := tx.Commit(); err != nil {
		return nil, err
	}
	return SyncPush200JSONResponse{Results: results, ServerTime: now.UnixMilli()}, nil
}

func (s *Server) SyncPull(ctx context.Context, req SyncPullRequestObject) (SyncPullResponseObject, error) {
	if bad := checkSchema(req.Params.SchemaVersion); bad != nil {
		return nil, bad
	}
	var since int64
	if req.Params.Since != nil {
		since = *req.Params.Since
	}
	limit := maxPullLimit
	if req.Params.Limit != nil {
		limit = min(max(*req.Params.Limit, 1), maxPullLimit)
	}
	if since < 0 {
		return nil, errf(http.StatusBadRequest, "bad_request", "since cannot be negative.")
	}
	p := principalFrom(ctx)
	rows, err := s.q.ListRecordsSince(ctx, store.ListRecordsSinceParams{UserID: p.UserID, Seq: since, Limit: int64(limit) + 1})
	if err != nil {
		return nil, err
	}
	hasMore := len(rows) > limit
	if hasMore {
		rows = rows[:limit]
	}
	next := since
	out := make([]SyncRecord, 0, len(rows))
	for _, r := range rows {
		var data map[string]interface{}
		if err := json.Unmarshal([]byte(r.Data), &data); err != nil {
			return nil, fmt.Errorf("stored record %s/%s is not JSON: %w", r.Tbl, r.ID, err)
		}
		seq := r.Seq
		out = append(out, SyncRecord{Table: SyncTable(r.Tbl), Id: r.ID, UpdatedAt: r.UpdatedAt, Deleted: r.Deleted == 1, Data: data, Seq: &seq})
		next = r.Seq
	}
	now := s.now()
	if req.Params.Observe == nil || !*req.Params.Observe { // a dashboard only looking is not a phone syncing
		if err := s.q.MarkDeviceSynced(ctx, store.MarkDeviceSyncedParams{LastSyncAt: now.UnixMilli(), ID: p.DeviceID}); err != nil {
			return nil, err
		}
	}
	return SyncPull200JSONResponse{Records: out, NextSeq: next, HasMore: hasMore, ServerTime: now.UnixMilli()}, nil
}
