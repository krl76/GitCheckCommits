package store

import (
	"context"
	"database/sql"
	"strings"

	"github.com/krl76/GitCheckCommits/internal/store/sqlcgen"
	_ "github.com/ncruces/go-sqlite3/driver"
)

type Store struct {
	db *sql.DB
	q  *sqlcgen.Queries
}

func withDSNPragmas(dsn string) string {
	if strings.Contains(dsn, "_pragma=") {
		return dsn
	}
	separator := "?"
	if strings.Contains(dsn, "?") {
		separator = "&"
	}
	return dsn + separator + "_pragma=busy_timeout(5000)&_pragma=foreign_keys(1)&_pragma=journal_mode(WAL)&_pragma=synchronous(NORMAL)"
}

func Open(dsn string) (*Store, error) {
	if !strings.HasPrefix(dsn, "file:") && dsn != ":memory:" {
		dsn = "file:" + dsn
	}
	db, err := sql.Open("sqlite3", withDSNPragmas(dsn))
	if err != nil {
		return nil, err
	}
	db.SetMaxOpenConns(4)
	if _, err := db.Exec(`PRAGMA foreign_keys = ON; PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;`); err != nil {
		_ = db.Close()
		return nil, err
	}
	if err := runGooseMigrations(context.Background(), db); err != nil {
		_ = db.Close()
		return nil, err
	}
	s := &Store{db: db, q: sqlcgen.New(db)}
	if err := s.migrateColumns(context.Background()); err != nil {
		_ = db.Close()
		return nil, err
	}
	if err := s.migrateCommitColumns(context.Background()); err != nil {
		_ = db.Close()
		return nil, err
	}
	if err := s.migrateProfileColumns(context.Background()); err != nil {
		_ = db.Close()
		return nil, err
	}
	if err := s.migrateProfileUniqueness(context.Background()); err != nil {
		_ = db.Close()
		return nil, err
	}
	if err := s.seedDefaults(context.Background()); err != nil {
		_ = db.Close()
		return nil, err
	}
	if err := s.repairEmailCanonicalNames(context.Background()); err != nil {
		_ = db.Close()
		return nil, err
	}
	return s, nil
}

func (s *Store) Close() error { return s.db.Close() }

func (s *Store) Optimize(ctx context.Context) error {
	if _, err := s.db.ExecContext(ctx, "PRAGMA optimize"); err != nil {
		return err
	}
	_, err := s.db.ExecContext(ctx, "ANALYZE")
	return err
}

type rowScanner interface {
	Scan(dest ...any) error
}

func boolToInt(b bool) int {
	if b {
		return 1
	}
	return 0
}

func int64Placeholders(ids []int64) (string, []any) {
	ph := make([]string, len(ids))
	args := make([]any, len(ids))
	for i, id := range ids {
		ph[i] = "?"
		args[i] = id
	}
	return strings.Join(ph, ","), args
}
