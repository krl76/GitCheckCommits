package store

import (
	"context"
	"strings"
	"time"
)

func (s *Store) ListWorkspaces(ctx context.Context) ([]Workspace, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, name, created_at FROM workspaces ORDER BY name COLLATE NOCASE ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]Workspace, 0)
	byID := make(map[int64]int)
	for rows.Next() {
		var w Workspace
		if err := rows.Scan(&w.ID, &w.Name, &w.CreatedAt); err != nil {
			return nil, err
		}
		w.RepoIDs = []int64{}
		byID[w.ID] = len(out)
		out = append(out, w)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	rrows, err := s.db.QueryContext(ctx, `SELECT workspace_id, repo_id FROM workspace_repos ORDER BY repo_id ASC`)
	if err != nil {
		return nil, err
	}
	defer rrows.Close()
	for rrows.Next() {
		var wid, rid int64
		if err := rrows.Scan(&wid, &rid); err != nil {
			return nil, err
		}
		if idx, ok := byID[wid]; ok {
			out[idx].RepoIDs = append(out[idx].RepoIDs, rid)
		}
	}
	return out, rrows.Err()
}

func (s *Store) SaveWorkspace(ctx context.Context, w Workspace) (Workspace, error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return Workspace{}, err
	}
	defer tx.Rollback()

	if w.ID == 0 {
		w.CreatedAt = time.Now().Unix()
		res, err := tx.ExecContext(ctx, `INSERT INTO workspaces(name, created_at) VALUES (?, ?)`, strings.TrimSpace(w.Name), w.CreatedAt)
		if err != nil {
			return Workspace{}, err
		}
		w.ID, err = res.LastInsertId()
		if err != nil {
			return Workspace{}, err
		}
	} else {
		if _, err := tx.ExecContext(ctx, `UPDATE workspaces SET name = ? WHERE id = ?`, strings.TrimSpace(w.Name), w.ID); err != nil {
			return Workspace{}, err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM workspace_repos WHERE workspace_id = ?`, w.ID); err != nil {
			return Workspace{}, err
		}
	}
	for _, rid := range w.RepoIDs {
		if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO workspace_repos(workspace_id, repo_id) VALUES (?, ?)`, w.ID, rid); err != nil {
			return Workspace{}, err
		}
	}
	return w, tx.Commit()
}

func (s *Store) DeleteWorkspace(ctx context.Context, id int64) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM workspaces WHERE id = ?`, id)
	return err
}
