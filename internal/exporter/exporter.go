package exporter

import (
	"encoding/csv"
	"encoding/json"
	"io"
	"strconv"
	"time"

	"github.com/krl76/GitCheckCommits/internal/analytics"
)

// WriteSummaryCSV writes a contributor summary table in CSV format to w.
func WriteSummaryCSV(w io.Writer, dash analytics.DashboardResponse) error {
	cw := csv.NewWriter(w)
	if err := cw.Write([]string{"Rank", "Author", "Email", "Commits", "Additions", "Deletions"}); err != nil {
		return err
	}
	for _, c := range dash.Contributors {
		row := []string{
			strconv.Itoa(c.Rank),
			c.DisplayName,
			c.PrimaryEmail,
			strconv.Itoa(c.Commits),
			strconv.Itoa(c.Additions),
			strconv.Itoa(c.Deletions),
		}
		if err := cw.Write(row); err != nil {
			return err
		}
	}
	cw.Flush()
	return cw.Error()
}

// WriteCommitsCSV writes detailed commit rows in CSV format to w.
func WriteCommitsCSV(w io.Writer, commits []analytics.CommitDetail) error {
	cw := csv.NewWriter(w)
	if err := cw.Write([]string{"Repository", "SHA", "DateUTC", "Subject", "IsMerge", "Additions", "Deletions"}); err != nil {
		return err
	}
	for _, c := range commits {
		row := []string{
			c.RepoName,
			c.SHA,
			time.Unix(c.AuthoredAt, 0).UTC().Format(time.RFC3339),
			c.Subject,
			strconv.FormatBool(c.IsMerge),
			strconv.Itoa(c.Additions),
			strconv.Itoa(c.Deletions),
		}
		if err := cw.Write(row); err != nil {
			return err
		}
	}
	cw.Flush()
	return cw.Error()
}

// WriteReportJSON writes an indented JSON analytics report containing the query and dashboard response to w.
func WriteReportJSON(w io.Writer, q analytics.AnalyticsQuery, dash analytics.DashboardResponse) error {
	payload := map[string]any{
		"exportedAt": time.Now().UTC().Format(time.RFC3339),
		"query":      q,
		"dashboard":  dash,
	}
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	return enc.Encode(payload)
}
