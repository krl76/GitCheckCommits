package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
	"time"

	"github.com/krl76/GitCheckCommits/internal/store/sqlcgen"
)

func (s *Store) CreateRepo(ctx context.Context, r Repository) (Repository, error) {
	now := time.Now().Unix()
	if r.CreatedAt == 0 {
		r.CreatedAt = now
	}
	if r.CloneMode == "" {
		r.CloneMode = "full"
	}
	res, err := s.db.ExecContext(ctx, `
		INSERT INTO repositories(name, source_type, source_location, cache_path, clone_mode, default_branch, owner_name, owner_avatar_url, has_token, last_synced_at, last_error, group_id, sort_order, created_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		r.Name, r.SourceType, r.SourceLocation, r.CachePath, r.CloneMode, r.DefaultBranch, r.OwnerName, r.OwnerAvatarURL, boolToInt(r.HasToken), r.LastSyncedAt, r.LastError, r.GroupID, r.SortOrder, r.CreatedAt,
	)
	if err != nil {
		return Repository{}, err
	}
	r.ID, err = res.LastInsertId()
	return r, err
}

func mapSQLCRepo(r sqlcgen.Repository) Repository {
	repo := Repository{
		ID:             r.ID,
		Name:           r.Name,
		SourceType:     r.SourceType,
		SourceLocation: r.SourceLocation,
		CachePath:      r.CachePath,
		CloneMode:      r.CloneMode,
		DefaultBranch:  r.DefaultBranch,
		OwnerName:      r.OwnerName,
		OwnerAvatarURL: r.OwnerAvatarUrl,
		HasToken:       r.HasToken == 1,
		LastError:      r.LastError,
		SortOrder:      int(r.SortOrder),
		CreatedAt:      r.CreatedAt,
	}
	if repo.CloneMode == "" {
		repo.CloneMode = "full"
	}
	if r.LastSyncedAt.Valid {
		v := r.LastSyncedAt.Int64
		repo.LastSyncedAt = &v
	}
	if r.GroupID.Valid {
		v := r.GroupID.Int64
		repo.GroupID = &v
	}
	return repo
}

func (s *Store) GetRepo(ctx context.Context, id int64) (Repository, error) {
	r, err := s.q.GetRepo(ctx, id)
	if err != nil {
		return Repository{}, err
	}
	return mapSQLCRepo(r), nil
}

func (s *Store) ListRepos(ctx context.Context) ([]Repository, error) {
	rows, err := s.q.ListRepos(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]Repository, 0, len(rows))
	for _, r := range rows {
		out = append(out, mapSQLCRepo(r))
	}
	return out, nil
}

func (s *Store) UpdateRepoSyncState(ctx context.Context, id int64, defaultBranch string, syncedAt *int64, lastErr string, hasToken *bool) error {
	if hasToken != nil {
		_, err := s.db.ExecContext(ctx, `
			UPDATE repositories SET default_branch = COALESCE(NULLIF(?, ''), default_branch),
			last_synced_at = COALESCE(?, last_synced_at), last_error = ?, has_token = ?
			WHERE id = ?`, defaultBranch, syncedAt, lastErr, boolToInt(*hasToken), id)
		return err
	}
	_, err := s.db.ExecContext(ctx, `
		UPDATE repositories SET default_branch = COALESCE(NULLIF(?, ''), default_branch),
		last_synced_at = COALESCE(?, last_synced_at), last_error = ?
		WHERE id = ?`, defaultBranch, syncedAt, lastErr, id)
	return err
}

func (s *Store) UpdateRepoOwner(ctx context.Context, id int64, ownerName, ownerAvatarURL string) error {
	_, err := s.db.ExecContext(ctx, `
		UPDATE repositories SET owner_name = ?, owner_avatar_url = ? WHERE id = ?`,
		ownerName, ownerAvatarURL, id)
	return err
}

func (s *Store) ListRepoGroups(ctx context.Context) ([]RepoGroup, error) {
	rows, err := s.q.ListRepoGroups(ctx)
	if err != nil {
		return nil, err
	}
	out := make([]RepoGroup, 0, len(rows))
	for _, g := range rows {
		out = append(out, RepoGroup{
			ID:        g.ID,
			Name:      g.Name,
			Color:     g.Color,
			Collapsed: g.Collapsed == 1,
			SortOrder: int(g.SortOrder),
			CreatedAt: g.CreatedAt,
		})
	}
	return out, nil
}

func (s *Store) CreateRepoGroup(ctx context.Context, name, color string) (RepoGroup, error) {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" {
		return RepoGroup{}, fmt.Errorf("group name cannot be empty")
	}
	color = strings.TrimSpace(color)
	var nextOrder int
	if err := s.db.QueryRowContext(ctx, `SELECT COALESCE(MAX(sort_order), -1) + 1 FROM repo_groups`).Scan(&nextOrder); err != nil {
		return RepoGroup{}, err
	}
	createdAt := time.Now().Unix()
	res, err := s.db.ExecContext(ctx, `
		INSERT INTO repo_groups(name, color, collapsed, sort_order, created_at)
		VALUES (?, ?, 0, ?, ?)`, trimmed, color, nextOrder, createdAt)
	if err != nil {
		return RepoGroup{}, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return RepoGroup{}, err
	}
	return RepoGroup{
		ID:        id,
		Name:      trimmed,
		Color:     color,
		Collapsed: false,
		SortOrder: nextOrder,
		CreatedAt: createdAt,
	}, nil
}

func (s *Store) UpdateRepoGroup(ctx context.Context, id int64, name, color string, collapsed bool) error {
	trimmed := strings.TrimSpace(name)
	if trimmed == "" {
		return fmt.Errorf("group name cannot be empty")
	}
	color = strings.TrimSpace(color)
	_, err := s.db.ExecContext(ctx, `
		UPDATE repo_groups
		SET name = ?, color = ?, collapsed = ?
		WHERE id = ?`, trimmed, color, boolToInt(collapsed), id)
	return err
}

func (s *Store) DeleteRepoGroup(ctx context.Context, id int64) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM repo_groups WHERE id = ?`, id)
	return err
}

func (s *Store) ReorderRepoGroups(ctx context.Context, groupIDs []int64) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	stmt, err := tx.PrepareContext(ctx, `UPDATE repo_groups SET sort_order = ? WHERE id = ?`)
	if err != nil {
		return err
	}
	defer stmt.Close()
	for i, gid := range groupIDs {
		if _, err := stmt.ExecContext(ctx, i, gid); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *Store) MoveRepos(ctx context.Context, groupID *int64, orderedRepoIDs []int64) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if groupID != nil {
		var exists int
		if err := tx.QueryRowContext(ctx, `SELECT 1 FROM repo_groups WHERE id = ?`, *groupID).Scan(&exists); err != nil {
			if err == sql.ErrNoRows {
				return fmt.Errorf("group %d not found", *groupID)
			}
			return err
		}
	}
	stmt, err := tx.PrepareContext(ctx, `UPDATE repositories SET group_id = ?, sort_order = ? WHERE id = ?`)
	if err != nil {
		return err
	}
	defer stmt.Close()
	for i, rid := range orderedRepoIDs {
		if _, err := stmt.ExecContext(ctx, groupID, i, rid); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *Store) AutoGroupReposByOwner(ctx context.Context) (int, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()

	groupByKey := make(map[string]int64)
	grows, err := tx.QueryContext(ctx, `SELECT id, name FROM repo_groups`)
	if err != nil {
		return 0, err
	}
	for grows.Next() {
		var id int64
		var name string
		if err := grows.Scan(&id, &name); err != nil {
			_ = grows.Close()
			return 0, err
		}
		groupByKey[strings.ToLower(strings.TrimSpace(name))] = id
	}
	if err := grows.Err(); err != nil {
		_ = grows.Close()
		return 0, err
	}
	_ = grows.Close()

	var nextOrder int
	if err := tx.QueryRowContext(ctx, `SELECT COALESCE(MAX(sort_order), -1) + 1 FROM repo_groups`).Scan(&nextOrder); err != nil {
		return 0, err
	}

	type ungroupedRepo struct {
		id    int64
		owner string
	}
	rrows, err := tx.QueryContext(ctx, `
		SELECT id, owner_name
		FROM repositories
		WHERE group_id IS NULL AND TRIM(owner_name) != ''
		ORDER BY sort_order ASC, name COLLATE NOCASE ASC`)
	if err != nil {
		return 0, err
	}
	var targets []ungroupedRepo
	for rrows.Next() {
		var r ungroupedRepo
		if err := rrows.Scan(&r.id, &r.owner); err != nil {
			_ = rrows.Close()
			return 0, err
		}
		targets = append(targets, r)
	}
	if err := rrows.Err(); err != nil {
		_ = rrows.Close()
		return 0, err
	}
	_ = rrows.Close()

	now := time.Now().Unix()
	moved := 0
	for _, t := range targets {
		ownerTrim := strings.TrimSpace(t.owner)
		key := strings.ToLower(ownerTrim)
		gid, ok := groupByKey[key]
		if !ok {
			res, err := tx.ExecContext(ctx, `
				INSERT INTO repo_groups(name, color, collapsed, sort_order, created_at)
				VALUES (?, '', 0, ?, ?)`, ownerTrim, nextOrder, now)
			if err != nil {
				return 0, err
			}
			gid, err = res.LastInsertId()
			if err != nil {
				return 0, err
			}
			groupByKey[key] = gid
			nextOrder++
		}
		if _, err := tx.ExecContext(ctx, `UPDATE repositories SET group_id = ? WHERE id = ?`, gid, t.id); err != nil {
			return 0, err
		}
		moved++
	}
	if err := tx.Commit(); err != nil {
		return 0, err
	}
	return moved, nil
}

func (s *Store) DeleteRepo(ctx context.Context, id int64) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM repositories WHERE id = ?`, id)
	return err
}
