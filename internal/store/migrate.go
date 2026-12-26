package store

import (
	"context"
	"database/sql"
	"embed"
	"fmt"
	"io/fs"
	"strings"

	"github.com/pressly/goose/v3"
)

//go:embed migrations/*.sql
var migrationsFS embed.FS

// baselineSQL returns the contents of migrations/00001_baseline.sql so there
// is a single source of truth for the baseline schema.
func baselineSQL() (string, error) {
	data, err := migrationsFS.ReadFile("migrations/00001_baseline.sql")
	if err != nil {
		return "", err
	}
	return strings.ReplaceAll(string(data), "-- +goose Up", ""), nil
}

const githubProfilesTableSQL = `CREATE TABLE IF NOT EXISTS github_profiles (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    provider          TEXT NOT NULL DEFAULT 'github',
    base_url          TEXT NOT NULL DEFAULT '' COLLATE NOCASE,
    login             TEXT NOT NULL COLLATE NOCASE,
    display_name      TEXT NOT NULL DEFAULT '',
    avatar_url        TEXT NOT NULL DEFAULT '',
    bio               TEXT NOT NULL DEFAULT '',
    company           TEXT NOT NULL DEFAULT '',
    location          TEXT NOT NULL DEFAULT '',
    blog              TEXT NOT NULL DEFAULT '',
    html_url          TEXT NOT NULL DEFAULT '',
    public_repos      INTEGER NOT NULL DEFAULT 0,
    followers         INTEGER NOT NULL DEFAULT 0,
    following         INTEGER NOT NULL DEFAULT 0,
    github_created_at INTEGER,
    is_self           INTEGER NOT NULL DEFAULT 0,
    has_token         INTEGER NOT NULL DEFAULT 0,
    last_synced_at    INTEGER,
    last_error        TEXT NOT NULL DEFAULT '',
    created_at        INTEGER NOT NULL,
    UNIQUE(provider, base_url, login)
);`

func runGooseMigrations(ctx context.Context, db *sql.DB) error {
	var legacyTables int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='commits'`).Scan(&legacyTables); err != nil {
		return err
	}
	var gooseTables int
	if err := db.QueryRowContext(ctx, `SELECT COUNT(*) FROM sqlite_master WHERE type='table' AND name='goose_db_version'`).Scan(&gooseTables); err != nil {
		return err
	}
	if legacyTables > 0 && gooseTables == 0 {
		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `CREATE TABLE goose_db_version (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			version_id INTEGER NOT NULL,
			is_applied INTEGER NOT NULL,
			tstamp TIMESTAMP DEFAULT (datetime('now'))
		)`); err != nil {
			_ = tx.Rollback()
			return err
		}
		if _, err := tx.ExecContext(ctx, `INSERT INTO goose_db_version (version_id, is_applied) VALUES (0, 1), (1, 1)`); err != nil {
			_ = tx.Rollback()
			return err
		}
		if err := tx.Commit(); err != nil {
			return err
		}
	}
	if legacyTables > 0 {
		// Older releases created commits without goose_db_version, or had version 1
		// stamped without running newer baseline tables (e.g. github_profiles, repo_groups).
		// 00001_baseline.sql uses CREATE TABLE/INDEX IF NOT EXISTS, so applying it fills any gaps.
		base, err := baselineSQL()
		if err != nil {
			return err
		}
		if _, err := db.ExecContext(ctx, base); err != nil {
			return err
		}
	}
	sub, err := fs.Sub(migrationsFS, "migrations")
	if err != nil {
		return err
	}
	provider, err := goose.NewProvider(goose.DialectSQLite3, db, sub)
	if err != nil {
		return err
	}
	_, err = provider.Up(ctx)
	return err
}

func (s *Store) migrateColumns(ctx context.Context) error {
	rows, err := s.db.QueryContext(ctx, `PRAGMA table_info(repositories)`)
	if err != nil {
		return err
	}
	defer rows.Close()
	existing := make(map[string]bool)
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull, pk int
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err != nil {
			return err
		}
		existing[strings.ToLower(name)] = true
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if !existing["owner_name"] {
		if _, err := s.db.ExecContext(ctx, `ALTER TABLE repositories ADD COLUMN owner_name TEXT NOT NULL DEFAULT ''`); err != nil {
			return err
		}
	}
	if !existing["owner_avatar_url"] {
		if _, err := s.db.ExecContext(ctx, `ALTER TABLE repositories ADD COLUMN owner_avatar_url TEXT NOT NULL DEFAULT ''`); err != nil {
			return err
		}
	}
	if !existing["group_id"] {
		if _, err := s.db.ExecContext(ctx, `ALTER TABLE repositories ADD COLUMN group_id INTEGER REFERENCES repo_groups(id) ON DELETE SET NULL`); err != nil {
			return err
		}
	}
	if !existing["sort_order"] {
		if _, err := s.db.ExecContext(ctx, `ALTER TABLE repositories ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0`); err != nil {
			return err
		}
	}
	if !existing["clone_mode"] {
		if _, err := s.db.ExecContext(ctx, `ALTER TABLE repositories ADD COLUMN clone_mode TEXT NOT NULL DEFAULT 'full'`); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) migrateCommitColumns(ctx context.Context) error {
	rows, err := s.db.QueryContext(ctx, `PRAGMA table_info(commits)`)
	if err != nil {
		return err
	}
	defer rows.Close()
	hasOffset := false
	hasFirstParent := false
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull, pk int
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err != nil {
			return err
		}
		if strings.EqualFold(name, "author_offset_min") {
			hasOffset = true
		}
		if strings.EqualFold(name, "first_parent_sha") {
			hasFirstParent = true
		}
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if !hasOffset {
		if _, err := s.db.ExecContext(ctx, `ALTER TABLE commits ADD COLUMN author_offset_min INTEGER NOT NULL DEFAULT 0`); err != nil {
			return err
		}
	}
	if !hasFirstParent {
		if _, err := s.db.ExecContext(ctx, `ALTER TABLE commits ADD COLUMN first_parent_sha TEXT NOT NULL DEFAULT ''`); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) migrateProfileColumns(ctx context.Context) error {
	rows, err := s.db.QueryContext(ctx, `PRAGMA table_info(github_profiles)`)
	if err != nil {
		return err
	}
	defer rows.Close()
	existing := make(map[string]bool)
	for rows.Next() {
		var cid int
		var name, ctype string
		var notnull, pk int
		var dflt sql.NullString
		if err := rows.Scan(&cid, &name, &ctype, &notnull, &dflt, &pk); err != nil {
			return err
		}
		existing[strings.ToLower(name)] = true
	}
	if err := rows.Err(); err != nil {
		return err
	}
	if !existing["provider"] {
		if _, err := s.db.ExecContext(ctx, `ALTER TABLE github_profiles ADD COLUMN provider TEXT NOT NULL DEFAULT 'github'`); err != nil {
			return err
		}
	}
	if !existing["base_url"] {
		if _, err := s.db.ExecContext(ctx, `ALTER TABLE github_profiles ADD COLUMN base_url TEXT NOT NULL DEFAULT ''`); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) migrateProfileUniqueness(ctx context.Context) error {
	legacy, err := s.hasLegacyProfileLoginUnique(ctx)
	if err != nil {
		return err
	}
	if !legacy {
		return nil
	}
	if _, err := s.db.ExecContext(ctx, `PRAGMA foreign_keys = OFF`); err != nil {
		return err
	}
	defer func() {
		_, _ = s.db.ExecContext(context.Background(), `PRAGMA foreign_keys = ON`)
	}()
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	createSQL := strings.Replace(githubProfilesTableSQL, "CREATE TABLE IF NOT EXISTS github_profiles", "CREATE TABLE github_profiles_new", 1)
	if _, err := tx.ExecContext(ctx, createSQL); err != nil {
		return err
	}
	const cols = `id, provider, base_url, login, display_name, avatar_url, bio, company, location, blog, html_url, public_repos, followers, following, github_created_at, is_self, has_token, last_synced_at, last_error, created_at`
	if _, err := tx.ExecContext(ctx, `INSERT INTO github_profiles_new (`+cols+`) SELECT `+cols+` FROM github_profiles`); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `DROP TABLE github_profiles`); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, `ALTER TABLE github_profiles_new RENAME TO github_profiles`); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) hasLegacyProfileLoginUnique(ctx context.Context) (bool, error) {
	rows, err := s.db.QueryContext(ctx, `PRAGMA index_list(github_profiles)`)
	if err != nil {
		return false, err
	}
	var uniqueIndexes []string
	for rows.Next() {
		var seq, unique, partial int
		var name, origin string
		if err := rows.Scan(&seq, &name, &unique, &origin, &partial); err != nil {
			rows.Close()
			return false, err
		}
		if unique == 1 {
			uniqueIndexes = append(uniqueIndexes, name)
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return false, err
	}
	rows.Close()
	for _, idx := range uniqueIndexes {
		irows, err := s.db.QueryContext(ctx, fmt.Sprintf(`PRAGMA index_info("%s")`, strings.ReplaceAll(idx, `"`, `""`)))
		if err != nil {
			return false, err
		}
		var cols []string
		for irows.Next() {
			var seqno, cid int
			var colName string
			if err := irows.Scan(&seqno, &cid, &colName); err != nil {
				irows.Close()
				return false, err
			}
			cols = append(cols, strings.ToLower(colName))
		}
		if err := irows.Err(); err != nil {
			irows.Close()
			return false, err
		}
		irows.Close()
		if len(cols) == 1 && cols[0] == "login" {
			return true, nil
		}
	}
	return false, nil
}

func (s *Store) seedDefaults(ctx context.Context) error {
	var count int
	if err := s.db.QueryRowContext(ctx, `SELECT COUNT(*) FROM noise_rules`).Scan(&count); err != nil {
		return err
	}
	if count == 0 {
		if _, err := s.ResetNoiseRulesToDefault(ctx); err != nil {
			return err
		}
	}
	defaults := map[string]string{
		"theme":                  "dark",
		"avatars_online_enabled": "true",
		"git_binary_path":        "",
	}
	for k, v := range defaults {
		if _, err := s.db.ExecContext(ctx, `INSERT OR IGNORE INTO settings(key, value) VALUES(?, ?)`, k, v); err != nil {
			return err
		}
	}
	return nil
}
