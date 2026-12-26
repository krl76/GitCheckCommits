package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"
)

func (s *Store) ListRawAuthorIdentities(ctx context.Context) ([]RawAuthorIdentity, error) {
	rows, err := s.db.QueryContext(ctx, `
		SELECT author_email_norm, author_name AS latest_name, cnt
		FROM (
			SELECT author_email_norm,
			       author_name,
			       COUNT(*) OVER (PARTITION BY author_email_norm) AS cnt,
			       ROW_NUMBER() OVER (PARTITION BY author_email_norm ORDER BY authored_at DESC, rowid DESC) AS rn
			FROM commits
		)
		WHERE rn = 1
		ORDER BY cnt DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]RawAuthorIdentity, 0)
	for rows.Next() {
		var r RawAuthorIdentity
		if err := rows.Scan(&r.EmailNorm, &r.LatestName, &r.CommitCount); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) ListAliasGroups(ctx context.Context) ([]AliasGroup, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, canonical_name, canonical_email, avatar_color FROM alias_groups ORDER BY canonical_name COLLATE NOCASE ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	groups := make([]AliasGroup, 0)
	byID := make(map[int64]int)
	for rows.Next() {
		var g AliasGroup
		if err := rows.Scan(&g.ID, &g.CanonicalName, &g.CanonicalEmail, &g.AvatarColor); err != nil {
			return nil, err
		}
		g.MemberEmails = []string{}
		byID[g.ID] = len(groups)
		groups = append(groups, g)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	mrows, err := s.db.QueryContext(ctx, `SELECT group_id, match_email_norm FROM alias_members ORDER BY match_email_norm ASC`)
	if err != nil {
		return nil, err
	}
	defer mrows.Close()
	for mrows.Next() {
		var gid int64
		var email string
		if err := mrows.Scan(&gid, &email); err != nil {
			return nil, err
		}
		if idx, ok := byID[gid]; ok {
			groups[idx].MemberEmails = append(groups[idx].MemberEmails, email)
		}
	}
	return groups, mrows.Err()
}

func (s *Store) SaveAliasGroup(ctx context.Context, g AliasGroup, source string) (AliasGroup, error) {
	seen := make(map[string]bool)
	cleaned := make([]string, 0, len(g.MemberEmails))
	for _, m := range g.MemberEmails {
		norm := strings.ToLower(strings.TrimSpace(m))
		if norm == "" || seen[norm] {
			continue
		}
		seen[norm] = true
		cleaned = append(cleaned, norm)
	}
	if g.ID == 0 && len(cleaned) == 0 {
		return AliasGroup{}, fmt.Errorf("alias group requires at least one member email")
	}

	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return AliasGroup{}, err
	}
	defer tx.Rollback()

	g.CanonicalName = strings.TrimSpace(g.CanonicalName)
	if (g.CanonicalName == "" || strings.Contains(g.CanonicalName, "@")) && len(cleaned) > 0 {
		if best := bestAuthorNameForEmails(ctx, tx, cleaned); best != "" {
			g.CanonicalName = best
		}
	}
	if g.CanonicalName == "" && len(cleaned) > 0 {
		g.CanonicalName = cleaned[0]
	}

	if g.ID == 0 {
		res, err := tx.ExecContext(ctx, `INSERT INTO alias_groups(canonical_name, canonical_email, avatar_color) VALUES (?, ?, ?)`,
			g.CanonicalName, strings.ToLower(strings.TrimSpace(g.CanonicalEmail)), g.AvatarColor)
		if err != nil {
			return AliasGroup{}, err
		}
		g.ID, err = res.LastInsertId()
		if err != nil {
			return AliasGroup{}, err
		}
	} else {
		if _, err := tx.ExecContext(ctx, `UPDATE alias_groups SET canonical_name = ?, canonical_email = ?, avatar_color = ? WHERE id = ?`,
			g.CanonicalName, strings.ToLower(strings.TrimSpace(g.CanonicalEmail)), g.AvatarColor, g.ID); err != nil {
			return AliasGroup{}, err
		}
		if _, err := tx.ExecContext(ctx, `DELETE FROM alias_members WHERE group_id = ?`, g.ID); err != nil {
			return AliasGroup{}, err
		}
	}

	for _, norm := range cleaned {
		if _, err := tx.ExecContext(ctx, `INSERT OR REPLACE INTO alias_members(group_id, match_email_norm, source) VALUES (?, ?, ?)`, g.ID, norm, source); err != nil {
			return AliasGroup{}, err
		}
	}
	if _, err := tx.ExecContext(ctx, `DELETE FROM alias_groups WHERE id NOT IN (SELECT DISTINCT group_id FROM alias_members)`); err != nil {
		return AliasGroup{}, err
	}
	g.MemberEmails = cleaned
	return g, tx.Commit()
}

func (s *Store) DeleteAliasGroup(ctx context.Context, id int64) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM alias_groups WHERE id = ?`, id)
	return err
}

func (s *Store) repairEmailCanonicalNames(ctx context.Context) error {
	groups, err := s.ListAliasGroups(ctx)
	if err != nil {
		return err
	}
	for _, g := range groups {
		if strings.TrimSpace(g.CanonicalName) != "" && !strings.Contains(g.CanonicalName, "@") {
			continue
		}
		if len(g.MemberEmails) == 0 {
			continue
		}
		if best := bestAuthorNameForEmails(ctx, s.db, g.MemberEmails); best != "" {
			if _, err := s.db.ExecContext(ctx, `UPDATE alias_groups SET canonical_name = ? WHERE id = ?`, best, g.ID); err != nil {
				return err
			}
		}
	}
	return nil
}

type queryRower interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
}

func bestAuthorNameForEmails(ctx context.Context, q queryRower, emails []string) string {
	if len(emails) == 0 {
		return ""
	}
	ph := make([]string, len(emails))
	args := make([]any, len(emails))
	for i, e := range emails {
		ph[i] = "?"
		args[i] = strings.ToLower(strings.TrimSpace(e))
	}
	var name string
	err := q.QueryRowContext(ctx, fmt.Sprintf(`
		SELECT author_name
		FROM commits
		WHERE author_email_norm IN (%s)
		  AND TRIM(author_name) != ''
		  AND author_name NOT LIKE '%%@%%'
		GROUP BY author_name
		ORDER BY COUNT(*) DESC, MAX(authored_at) DESC
		LIMIT 1`, strings.Join(ph, ",")), args...).Scan(&name)
	if err != nil {
		return ""
	}
	return strings.TrimSpace(name)
}
