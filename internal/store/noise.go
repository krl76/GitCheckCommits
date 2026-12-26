package store

import (
	"context"
	"strings"
)

var DefaultNoisePresets = []NoiseRule{
	{Pattern: "**/package-lock.json", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/yarn.lock", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/pnpm-lock.yaml", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/go.sum", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/Cargo.lock", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/poetry.lock", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/composer.lock", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "**/Gemfile.lock", Category: "lockfile", Enabled: true, IsPreset: true},
	{Pattern: "vendor/**", Category: "build", Enabled: true, IsPreset: true},
	{Pattern: "**/node_modules/**", Category: "build", Enabled: true, IsPreset: true},
	{Pattern: "dist/**", Category: "build", Enabled: true, IsPreset: true},
	{Pattern: "build/**", Category: "build", Enabled: true, IsPreset: true},
	{Pattern: ".next/**", Category: "build", Enabled: true, IsPreset: true},
	{Pattern: "out/**", Category: "build", Enabled: true, IsPreset: true},
	{Pattern: "**/*.min.js", Category: "generated", Enabled: true, IsPreset: true},
	{Pattern: "**/*.min.css", Category: "generated", Enabled: true, IsPreset: true},
	{Pattern: "**/*.map", Category: "generated", Enabled: true, IsPreset: true},
	{Pattern: "**/*.pb.go", Category: "generated", Enabled: true, IsPreset: true},
	{Pattern: "**/*.generated.*", Category: "generated", Enabled: true, IsPreset: true},
}

func (s *Store) ListNoiseRules(ctx context.Context) ([]NoiseRule, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT id, pattern, category, enabled, is_preset FROM noise_rules ORDER BY is_preset DESC, category ASC, pattern ASC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]NoiseRule, 0)
	for rows.Next() {
		var r NoiseRule
		var enabled, preset int
		if err := rows.Scan(&r.ID, &r.Pattern, &r.Category, &enabled, &preset); err != nil {
			return nil, err
		}
		r.Enabled = enabled == 1
		r.IsPreset = preset == 1
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) SaveNoiseRules(ctx context.Context, rules []NoiseRule) error {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.ExecContext(ctx, `DELETE FROM noise_rules`); err != nil {
		return err
	}
	for _, r := range rules {
		p := strings.TrimSpace(r.Pattern)
		if p == "" {
			continue
		}
		cat := r.Category
		if cat == "" {
			cat = "custom"
		}
		if _, err := tx.ExecContext(ctx, `INSERT OR REPLACE INTO noise_rules(pattern, category, enabled, is_preset) VALUES (?, ?, ?, ?)`,
			p, cat, boolToInt(r.Enabled), boolToInt(r.IsPreset)); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func (s *Store) ResetNoiseRulesToDefault(ctx context.Context) ([]NoiseRule, error) {
	if err := s.SaveNoiseRules(ctx, DefaultNoisePresets); err != nil {
		return nil, err
	}
	return s.ListNoiseRules(ctx)
}
