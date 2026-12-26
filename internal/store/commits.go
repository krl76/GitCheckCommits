package store

import (
	"context"
	"database/sql"
	"fmt"
	"strings"

	"github.com/krl76/GitCheckCommits/internal/gitlog"
)

func (s *Store) UpsertCommitsBatch(ctx context.Context, repoID int64, commits []gitlog.ParsedCommit) error {
	if len(commits) == 0 {
		return nil
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	stmtCommit, err := tx.PrepareContext(ctx, `
		INSERT OR REPLACE INTO commits(repo_id, sha, author_name, author_email, author_email_norm, authored_at, author_offset_min, first_parent_sha, subject, parent_count, is_merge)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		return err
	}
	defer stmtCommit.Close()

	stmtDelFiles, err := tx.PrepareContext(ctx, `DELETE FROM commit_files WHERE repo_id = ? AND commit_sha = ?`)
	if err != nil {
		return err
	}
	defer stmtDelFiles.Close()

	stmtFile, err := tx.PrepareContext(ctx, `
		INSERT INTO commit_files(repo_id, commit_sha, file_path, extension, additions, deletions, is_binary)
		VALUES (?, ?, ?, ?, ?, ?, ?)`)
	if err != nil {
		return err
	}
	defer stmtFile.Close()

	touchedDays := make(map[int64]struct{})
	for _, c := range commits {
		norm := strings.ToLower(strings.TrimSpace(c.AuthorEmail))
		touchedDays[commitDay(c.AuthoredAt)] = struct{}{}
		if _, err := stmtCommit.ExecContext(ctx, repoID, c.SHA, c.AuthorName, c.AuthorEmail, norm, c.AuthoredAt, c.AuthorOffsetMin, c.FirstParentSHA, c.Subject, c.ParentCount, boolToInt(c.IsMerge)); err != nil {
			return err
		}
		if _, err := stmtDelFiles.ExecContext(ctx, repoID, c.SHA); err != nil {
			return err
		}
		for _, f := range c.Files {
			if _, err := stmtFile.ExecContext(ctx, repoID, c.SHA, f.Path, f.Extension, f.Additions, f.Deletions, boolToInt(f.IsBinary)); err != nil {
				return err
			}
		}
	}
	for day := range touchedDays {
		if err := recomputeCommitDailyDay(ctx, tx, repoID, day); err != nil {
			return err
		}
	}
	return tx.Commit()
}

const daySeconds int64 = 86400

func commitDay(ts int64) int64 {
	return ts - ((ts%daySeconds)+daySeconds)%daySeconds
}

func recomputeCommitDailyDay(ctx context.Context, tx *sql.Tx, repoID, day int64) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM commit_daily WHERE repo_id = ? AND day = ?`, repoID, day); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, `
		INSERT INTO commit_daily(repo_id, day, commits, additions, deletions)
		SELECT c.repo_id, ?, COUNT(DISTINCT c.sha), COALESCE(SUM(cf.additions), 0), COALESCE(SUM(cf.deletions), 0)
		FROM commits c
		LEFT JOIN commit_files cf ON cf.repo_id = c.repo_id AND cf.commit_sha = c.sha
		WHERE c.repo_id = ? AND c.authored_at >= ? AND c.authored_at < ?
		GROUP BY c.repo_id`, day, repoID, day, day+daySeconds)
	return err
}

func (s *Store) QueryCommitDaily(ctx context.Context, repoIDs []int64, fromDay, toDay *int64) ([]CommitDailyStat, error) {
	if len(repoIDs) == 0 {
		return []CommitDailyStat{}, nil
	}
	ph, args := int64Placeholders(repoIDs)
	var qb strings.Builder
	qb.WriteString(`SELECT repo_id, day, commits, additions, deletions FROM commit_daily WHERE repo_id IN (` + ph + `) `)
	if fromDay != nil {
		qb.WriteString(`AND day >= ? `)
		args = append(args, *fromDay)
	}
	if toDay != nil {
		qb.WriteString(`AND day <= ? `)
		args = append(args, *toDay)
	}
	qb.WriteString(`ORDER BY day ASC, repo_id ASC`)
	rows, err := s.db.QueryContext(ctx, qb.String(), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]CommitDailyStat, 0)
	for rows.Next() {
		var stat CommitDailyStat
		if err := rows.Scan(&stat.RepoID, &stat.Day, &stat.Commits, &stat.Additions, &stat.Deletions); err != nil {
			return nil, err
		}
		out = append(out, stat)
	}
	return out, rows.Err()
}

func (s *Store) GetBranchTips(ctx context.Context, repoID int64) (map[string]string, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT branch_name, head_sha FROM branch_tips WHERE repo_id = ?`, repoID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make(map[string]string)
	for rows.Next() {
		var name, sha string
		if err := rows.Scan(&name, &sha); err != nil {
			return nil, err
		}
		out[name] = sha
	}
	return out, rows.Err()
}

func (s *Store) ReplaceBranchCommits(ctx context.Context, repoID int64, branchName string, headSHA string, shas []string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if _, err := tx.ExecContext(ctx, `DELETE FROM branch_commits WHERE repo_id = ? AND branch_name = ?`, repoID, branchName); err != nil {
		return err
	}
	stmt, err := tx.PrepareContext(ctx, `INSERT OR IGNORE INTO branch_commits(repo_id, branch_name, commit_sha) VALUES (?, ?, ?)`)
	if err != nil {
		return err
	}
	defer stmt.Close()
	for _, sha := range shas {
		if _, err := stmt.ExecContext(ctx, repoID, branchName, sha); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, `INSERT OR REPLACE INTO branch_tips(repo_id, branch_name, head_sha) VALUES (?, ?, ?)`, repoID, branchName, headSHA); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) AppendBranchCommits(ctx context.Context, repoID int64, branchName string, headSHA string, newSHAs []string) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	stmt, err := tx.PrepareContext(ctx, `INSERT OR IGNORE INTO branch_commits(repo_id, branch_name, commit_sha) VALUES (?, ?, ?)`)
	if err != nil {
		return err
	}
	defer stmt.Close()
	for _, sha := range newSHAs {
		if _, err := stmt.ExecContext(ctx, repoID, branchName, sha); err != nil {
			return err
		}
	}
	if _, err := tx.ExecContext(ctx, `INSERT OR REPLACE INTO branch_tips(repo_id, branch_name, head_sha) VALUES (?, ?, ?)`, repoID, branchName, headSHA); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) DeleteMissingBranches(ctx context.Context, repoID int64, active map[string]bool) error {
	existing, err := s.GetBranchTips(ctx, repoID)
	if err != nil {
		return err
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for name := range existing {
		if !active[name] {
			if _, err := tx.ExecContext(ctx, `DELETE FROM branch_commits WHERE repo_id = ? AND branch_name = ?`, repoID, name); err != nil {
				return err
			}
			if _, err := tx.ExecContext(ctx, `DELETE FROM branch_tips WHERE repo_id = ? AND branch_name = ?`, repoID, name); err != nil {
				return err
			}
		}
	}
	return tx.Commit()
}

func (s *Store) PruneOrphanCommits(ctx context.Context, repoID int64) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `
		DELETE FROM commits
		WHERE repo_id = ?
		  AND NOT EXISTS (
		    SELECT 1 FROM branch_commits bc
		    WHERE bc.repo_id = commits.repo_id AND bc.commit_sha = commits.sha
		  )`, repoID); err != nil {
		return err
	}
	if err := s.rebuildCommitDailyTx(ctx, tx, repoID); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) RebuildCommitDaily(ctx context.Context, repoID int64) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := s.rebuildCommitDailyTx(ctx, tx, repoID); err != nil {
		return err
	}
	return tx.Commit()
}

func (s *Store) rebuildCommitDailyTx(ctx context.Context, tx *sql.Tx, repoID int64) error {
	if _, err := tx.ExecContext(ctx, `DELETE FROM commit_daily WHERE repo_id = ?`, repoID); err != nil {
		return err
	}
	_, err := tx.ExecContext(ctx, `
		INSERT INTO commit_daily(repo_id, day, commits, additions, deletions)
		SELECT c.repo_id, c.authored_at - (c.authored_at % 86400), COUNT(DISTINCT c.sha), COALESCE(SUM(cf.additions), 0), COALESCE(SUM(cf.deletions), 0)
		FROM commits c
		LEFT JOIN commit_files cf ON cf.repo_id = c.repo_id AND cf.commit_sha = c.sha
		WHERE c.repo_id = ?
		GROUP BY c.repo_id, c.authored_at - (c.authored_at % 86400)`, repoID)
	return err
}

func (s *Store) ListBranchNames(ctx context.Context, repoIDs []int64) ([]string, error) {
	if len(repoIDs) == 0 {
		return []string{}, nil
	}
	ph, args := int64Placeholders(repoIDs)
	rows, err := s.db.QueryContext(ctx, fmt.Sprintf(`
		SELECT DISTINCT branch_name FROM branch_tips WHERE repo_id IN (%s) ORDER BY branch_name ASC`, ph), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]string, 0)
	for rows.Next() {
		var b string
		if err := rows.Scan(&b); err != nil {
			return nil, err
		}
		out = append(out, b)
	}
	return out, rows.Err()
}

func (s *Store) QueryCommitsWithFiles(
	ctx context.Context,
	repoIDs []int64,
	branchMode string,
	branchName string,
	excludeMerges bool,
	fromUnix *int64,
	toUnix *int64,
	firstParent ...bool,
) ([]CommitRecord, error) {
	if len(repoIDs) == 0 {
		return []CommitRecord{}, nil
	}
	fpMode := len(firstParent) > 0 && firstParent[0]
	ph, repoArgs := int64Placeholders(repoIDs)
	var qb strings.Builder
	var args []any
	selectCols := `
		SELECT DISTINCT c.repo_id, r.name, c.sha, c.author_name, c.author_email, c.author_email_norm,
		       c.authored_at, c.author_offset_min, c.first_parent_sha, c.subject, c.parent_count, c.is_merge`
	if fpMode {
		qb.WriteString(`WITH RECURSIVE fp(repo_id, branch_name, sha) AS (
		SELECT bt.repo_id, bt.branch_name, bt.head_sha FROM branch_tips bt
		JOIN repositories r2 ON r2.id = bt.repo_id `)
		switch branchMode {
		case "default":
			qb.WriteString(`WHERE bt.branch_name = r2.default_branch `)
		case "specific":
			qb.WriteString(`WHERE bt.branch_name = ? `)
			args = append(args, branchName)
		}
		qb.WriteString(`UNION
		SELECT fp.repo_id, fp.branch_name, c2.first_parent_sha FROM fp
		JOIN commits c2 ON c2.repo_id = fp.repo_id AND c2.sha = fp.sha
		WHERE c2.first_parent_sha <> '')`)
		qb.WriteString(selectCols)
		qb.WriteString(`
		FROM commits c
		JOIN repositories r ON r.id = c.repo_id
		JOIN fp ON fp.repo_id = c.repo_id AND fp.sha = c.sha `)
		args = append(args, repoArgs...)
	} else {
		args = append(args, repoArgs...)
		qb.WriteString(selectCols)
		qb.WriteString(`
		FROM commits c
		JOIN repositories r ON r.id = c.repo_id `)
		switch branchMode {
		case "default":
			qb.WriteString(`JOIN branch_commits bc ON bc.repo_id = c.repo_id AND bc.commit_sha = c.sha AND bc.branch_name = r.default_branch `)
		case "specific":
			qb.WriteString(`JOIN branch_commits bc ON bc.repo_id = c.repo_id AND bc.commit_sha = c.sha AND bc.branch_name = ? `)
			args = append([]any{branchName}, args...)
		}
	}

	qb.WriteString(fmt.Sprintf(`WHERE c.repo_id IN (%s) `, ph))
	if excludeMerges {
		qb.WriteString(`AND c.is_merge = 0 `)
	}
	if fromUnix != nil {
		qb.WriteString(`AND c.authored_at >= ? `)
		args = append(args, *fromUnix)
	}
	if toUnix != nil {
		qb.WriteString(`AND c.authored_at <= ? `)
		args = append(args, *toUnix)
	}
	qb.WriteString(`ORDER BY c.authored_at ASC`)

	rows, err := s.db.QueryContext(ctx, qb.String(), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	commits := make([]CommitRecord, 0)
	type key struct {
		repoID int64
		sha    string
	}
	index := make(map[key]int)
	for rows.Next() {
		var c CommitRecord
		var isMerge int
		if err := rows.Scan(&c.RepoID, &c.RepoName, &c.SHA, &c.AuthorName, &c.AuthorEmail, &c.AuthorEmailNorm, &c.AuthoredAt, &c.AuthorOffsetMin, &c.FirstParentSHA, &c.Subject, &c.ParentCount, &isMerge); err != nil {
			return nil, err
		}
		c.IsMerge = isMerge == 1
		index[key{c.RepoID, c.SHA}] = len(commits)
		commits = append(commits, c)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(commits) == 0 {
		return commits, nil
	}

	ph2, fargs := int64Placeholders(repoIDs)
	frows, err := s.db.QueryContext(ctx, fmt.Sprintf(`
		SELECT repo_id, commit_sha, file_path, extension, additions, deletions, is_binary
		FROM commit_files WHERE repo_id IN (%s)`, ph2), fargs...)
	if err != nil {
		return nil, err
	}
	defer frows.Close()
	for frows.Next() {
		var repoID int64
		var sha string
		var f CommitFileRecord
		var isBin int
		if err := frows.Scan(&repoID, &sha, &f.FilePath, &f.Extension, &f.Additions, &f.Deletions, &isBin); err != nil {
			return nil, err
		}
		f.IsBinary = isBin == 1
		if idx, ok := index[key{repoID, sha}]; ok {
			commits[idx].Files = append(commits[idx].Files, f)
		}
	}
	return commits, frows.Err()
}
