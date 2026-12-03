package analytics

import (
	"context"
	"math"
	"path"
	"sort"
	"strings"
	"time"

	"github.com/krl76/GitCheckCommits/internal/filter"
	"github.com/krl76/GitCheckCommits/internal/identity"
	"github.com/krl76/GitCheckCommits/internal/store"
)

type Engine struct {
	store *store.Store
}

func NewEngine(st *store.Store) *Engine {
	return &Engine{store: st}
}

func (e *Engine) GetDashboard(ctx context.Context, q AnalyticsQuery) (DashboardResponse, error) {
	q = normalizeQuery(q)
	if len(q.RepoIDs) == 0 {
		return DashboardResponse{
			ResolvedGranularity: "week",
			FullTimeline:        []TimeBucket{},
			WindowBuckets:       []TimeBucket{},
			Contributors:        []ContributorSummary{},
		}, nil
	}

	// Load full range (unbounded by FromUnix/ToUnix) so FullTimeline always powers the brush slider.
	allCommits, err := e.store.QueryCommitsWithFiles(ctx, q.RepoIDs, q.BranchMode, q.BranchName, q.ExcludeMerges, nil, nil)
	if err != nil {
		return DashboardResponse{}, err
	}
	groups, err := e.store.ListAliasGroups(ctx)
	if err != nil {
		return DashboardResponse{}, err
	}
	noiseRules, err := e.store.ListNoiseRules(ctx)
	if err != nil {
		return DashboardResponse{}, err
	}

	resolver := identity.NewResolver(groups)
	var matcher *filter.Matcher
	activeRules := 0
	for _, r := range noiseRules {
		if r.Enabled {
			activeRules++
		}
	}
	if q.NoiseFilterEnabled {
		matcher = filter.NewMatcher(noiseRules)
	}

	if len(allCommits) == 0 {
		return DashboardResponse{
			ResolvedGranularity: "week",
			FullTimeline:        []TimeBucket{},
			WindowBuckets:       []TimeBucket{},
			Contributors:        []ContributorSummary{},
			NoiseImpact:         NoiseImpactSummary{ActiveRulesCount: activeRules},
		}, nil
	}

	minTS := allCommits[0].AuthoredAt
	maxTS := allCommits[len(allCommits)-1].AuthoredAt
	winStart := minTS
	winEnd := maxTS
	if q.FromUnix != nil && *q.FromUnix > winStart {
		winStart = *q.FromUnix
	}
	if q.ToUnix != nil && *q.ToUnix < winEnd {
		winEnd = *q.ToUnix
	}
	if winStart > winEnd {
		winStart = winEnd
	}

	gran := resolveGranularity(q.Granularity, winStart, winEnd)
	fullKeys := buildBucketKeys(minTS, maxTS, gran)
	fullIdx := make(map[int64]int, len(fullKeys))
	fullTimeline := make([]TimeBucket, len(fullKeys))
	for i, ts := range fullKeys {
		fullIdx[ts] = i
		fullTimeline[i] = TimeBucket{Timestamp: ts}
	}

	winKeys := buildBucketKeys(winStart, winEnd, gran)
	winIdx := make(map[int64]int, len(winKeys))
	winBuckets := make([]TimeBucket, len(winKeys))
	for i, ts := range winKeys {
		winIdx[ts] = i
		winBuckets[i] = TimeBucket{Timestamp: ts}
	}

	type contribAccum struct {
		summary ContributorSummary
		repos   map[int64]*RepoContribution
	}
	contribs := make(map[string]*contribAccum)
	var noiseImpact NoiseImpactSummary
	noiseImpact.ActiveRulesCount = activeRules

	totalCommits, totalAdd, totalDel := 0, 0, 0

	for _, c := range allCommits {
		add, del, exFiles, exAdd, exDel, skip := evaluateCommitFiles(c.Files, matcher, q.HideNoiseOnlyCommits)
		if skip {
			continue
		}
		bKey := bucketFloor(c.AuthoredAt, gran)
		if idx, ok := fullIdx[bKey]; ok {
			fullTimeline[idx].Commits++
			fullTimeline[idx].Additions += add
			fullTimeline[idx].Deletions += del
		}

		if c.AuthoredAt < winStart || c.AuthoredAt > winEnd {
			continue
		}

		noiseImpact.ExcludedFiles += exFiles
		noiseImpact.ExcludedAdditions += exAdd
		noiseImpact.ExcludedDeletions += exDel

		totalCommits++
		totalAdd += add
		totalDel += del

		wIdx, hasWin := winIdx[bKey]
		if hasWin {
			winBuckets[wIdx].Commits++
			winBuckets[wIdx].Additions += add
			winBuckets[wIdx].Deletions += del
		}

		author := resolver.Resolve(c.AuthorEmailNorm, c.AuthorName)
		acc, ok := contribs[author.Key]
		if !ok {
			acc = &contribAccum{
				summary: ContributorSummary{
					Key:           author.Key,
					GroupID:       author.GroupID,
					DisplayName:   author.DisplayName,
					PrimaryEmail:  author.PrimaryEmail,
					AvatarColor:   author.AvatarColor,
					Series:        make([]int, len(winBuckets)),
					RepoBreakdown: []RepoContribution{},
				},
				repos: make(map[int64]*RepoContribution),
			}
			contribs[author.Key] = acc
		}
		acc.summary.Commits++
		acc.summary.Additions += add
		acc.summary.Deletions += del
		if hasWin {
			acc.summary.Series[wIdx] += metricDelta(q.Metric, 1, add, del)
		}

		rc, ok := acc.repos[c.RepoID]
		if !ok {
			rc = &RepoContribution{RepoID: c.RepoID, RepoName: c.RepoName}
			acc.repos[c.RepoID] = rc
		}
		rc.Commits++
		rc.Additions += add
		rc.Deletions += del
	}

	searchLower := strings.ToLower(strings.TrimSpace(q.SearchAuthor))
	list := make([]ContributorSummary, 0, len(contribs))
	sharedMaxY := 0
	for _, acc := range contribs {
		if searchLower != "" &&
			!strings.Contains(strings.ToLower(acc.summary.DisplayName), searchLower) &&
			!strings.Contains(strings.ToLower(acc.summary.PrimaryEmail), searchLower) {
			continue
		}
		for _, v := range acc.summary.Series {
			if v > sharedMaxY {
				sharedMaxY = v
			}
		}
		rb := make([]RepoContribution, 0, len(acc.repos))
		for _, rc := range acc.repos {
			rb = append(rb, *rc)
		}
		sort.Slice(rb, func(i, j int) bool { return rb[i].Commits > rb[j].Commits })
		acc.summary.RepoBreakdown = rb
		list = append(list, acc.summary)
	}

	sort.Slice(list, func(i, j int) bool {
		vi := metricValue(q.Metric, list[i])
		vj := metricValue(q.Metric, list[j])
		if vi != vj {
			return vi > vj
		}
		if list[i].Commits != list[j].Commits {
			return list[i].Commits > list[j].Commits
		}
		if list[i].Additions != list[j].Additions {
			return list[i].Additions > list[j].Additions
		}
		return strings.ToLower(list[i].DisplayName) < strings.ToLower(list[j].DisplayName)
	})
	for i := range list {
		list[i].Rank = i + 1
	}

	return DashboardResponse{
		ResolvedGranularity: gran,
		MinTimestamp:        minTS,
		MaxTimestamp:        maxTS,
		WindowStart:         winStart,
		WindowEnd:           winEnd,
		TotalCommits:        totalCommits,
		TotalAdditions:      totalAdd,
		TotalDeletions:      totalDel,
		FullTimeline:        fullTimeline,
		WindowBuckets:       winBuckets,
		SharedMaxY:          sharedMaxY,
		Contributors:        list,
		NoiseImpact:         noiseImpact,
	}, nil
}

func (e *Engine) GetContributorDetail(ctx context.Context, q ContributorDetailQuery) (ContributorDetailResponse, error) {
	q.AnalyticsQuery = normalizeQuery(q.AnalyticsQuery)
	commits, err := e.store.QueryCommitsWithFiles(ctx, q.RepoIDs, q.BranchMode, q.BranchName, q.ExcludeMerges, q.FromUnix, q.ToUnix)
	if err != nil {
		return ContributorDetailResponse{}, err
	}
	groups, err := e.store.ListAliasGroups(ctx)
	if err != nil {
		return ContributorDetailResponse{}, err
	}
	noiseRules, err := e.store.ListNoiseRules(ctx)
	if err != nil {
		return ContributorDetailResponse{}, err
	}
	resolver := identity.NewResolver(groups)
	var matcher *filter.Matcher
	if q.NoiseFilterEnabled {
		matcher = filter.NewMatcher(noiseRules)
	}

	searchLower := strings.ToLower(strings.TrimSpace(q.SearchText))
	summary := ContributorSummary{
		Series:        []int{},
		RepoBreakdown: []RepoContribution{},
	}
	repos := make(map[int64]*RepoContribution)
	dirStats := make(map[string]*PathStat)
	fileStats := make(map[string]*PathStat)
	langStats := make(map[string]*LanguageStat)
	commitDetails := make([]CommitDetail, 0)

	totalLangLines := 0

	for _, c := range commits {
		author := resolver.Resolve(c.AuthorEmailNorm, c.AuthorName)
		if author.Key != q.AuthorKey {
			continue
		}
		add, del, _, _, _, skip := evaluateCommitFiles(c.Files, matcher, q.HideNoiseOnlyCommits)
		if skip {
			continue
		}
		if summary.Key == "" {
			summary = ContributorSummary{
				Key:           author.Key,
				GroupID:       author.GroupID,
				DisplayName:   author.DisplayName,
				PrimaryEmail:  author.PrimaryEmail,
				AvatarColor:   author.AvatarColor,
				Series:        []int{},
				RepoBreakdown: []RepoContribution{},
			}
		}
		summary.Commits++
		summary.Additions += add
		summary.Deletions += del

		rc, ok := repos[c.RepoID]
		if !ok {
			rc = &RepoContribution{RepoID: c.RepoID, RepoName: c.RepoName}
			repos[c.RepoID] = rc
		}
		rc.Commits++
		rc.Additions += add
		rc.Deletions += del

		seenDirs := make(map[string]bool)
		seenLangs := make(map[string]bool)
		fDetails := make([]CommitFileDetail, 0, len(c.Files))
		for _, f := range c.Files {
			noisy := matcher != nil && matcher.IsNoisy(f.FilePath)
			fDetails = append(fDetails, CommitFileDetail{
				FilePath:  f.FilePath,
				Extension: f.Extension,
				Additions: f.Additions,
				Deletions: f.Deletions,
				IsBinary:  f.IsBinary,
				IsNoisy:   noisy,
			})
			if noisy {
				continue
			}

			fs, ok := fileStats[f.FilePath]
			if !ok {
				fs = &PathStat{Path: f.FilePath}
				fileStats[f.FilePath] = fs
			}
			fs.Commits++
			fs.Additions += f.Additions
			fs.Deletions += f.Deletions

			dirKey := topDirectory(f.FilePath)
			ds, ok := dirStats[dirKey]
			if !ok {
				ds = &PathStat{Path: dirKey}
				dirStats[dirKey] = ds
			}
			if !seenDirs[dirKey] {
				ds.Commits++
				seenDirs[dirKey] = true
			}
			ds.Additions += f.Additions
			ds.Deletions += f.Deletions

			ls, ok := langStats[f.Extension]
			if !ok {
				ls = &LanguageStat{Extension: f.Extension, Language: ExtensionToLanguage(f.Extension)}
				langStats[f.Extension] = ls
			}
			if !seenLangs[f.Extension] {
				ls.Commits++
				seenLangs[f.Extension] = true
			}
			ls.Additions += f.Additions
			ls.Deletions += f.Deletions
			totalLangLines += f.Additions + f.Deletions
		}

		if searchLower == "" || strings.Contains(strings.ToLower(c.Subject), searchLower) || strings.Contains(strings.ToLower(c.SHA), searchLower) {
			short := c.SHA
			if len(short) > 7 {
				short = short[:7]
			}
			commitDetails = append(commitDetails, CommitDetail{
				RepoID:     c.RepoID,
				RepoName:   c.RepoName,
				SHA:        c.SHA,
				ShortSHA:   short,
				AuthoredAt: c.AuthoredAt,
				Subject:    c.Subject,
				IsMerge:    c.IsMerge,
				Additions:  add,
				Deletions:  del,
				Files:      fDetails,
			})
		}
	}

	// Reverse commits so newest appears first
	for i, j := 0, len(commitDetails)-1; i < j; i, j = i+1, j-1 {
		commitDetails[i], commitDetails[j] = commitDetails[j], commitDetails[i]
	}

	summary.RepoBreakdown = make([]RepoContribution, 0, len(repos))
	for _, rc := range repos {
		summary.RepoBreakdown = append(summary.RepoBreakdown, *rc)
	}
	sort.Slice(summary.RepoBreakdown, func(i, j int) bool { return summary.RepoBreakdown[i].Commits > summary.RepoBreakdown[j].Commits })

	topDirs := mapToSortedPathStats(dirStats, 25)
	topFiles := mapToSortedPathStats(fileStats, 40)

	langs := make([]LanguageStat, 0, len(langStats))
	for _, ls := range langStats {
		if totalLangLines > 0 {
			ls.Percentage = math.Round(float64(ls.Additions+ls.Deletions)*1000/float64(totalLangLines)) / 10
		}
		langs = append(langs, *ls)
	}
	sort.Slice(langs, func(i, j int) bool {
		return (langs[i].Additions + langs[i].Deletions) > (langs[j].Additions + langs[j].Deletions)
	})

	return ContributorDetailResponse{
		Summary:        summary,
		Commits:        commitDetails,
		TopDirectories: topDirs,
		TopFiles:       topFiles,
		Languages:      langs,
	}, nil
}

func evaluateCommitFiles(files []store.CommitFileRecord, matcher *filter.Matcher, hideNoiseOnly bool) (add, del, exFiles, exAdd, exDel int, skip bool) {
	if len(files) == 0 {
		return 0, 0, 0, 0, 0, false
	}
	cleanFiles := 0
	for _, f := range files {
		if matcher != nil && matcher.IsNoisy(f.FilePath) {
			exFiles++
			exAdd += f.Additions
			exDel += f.Deletions
			continue
		}
		cleanFiles++
		add += f.Additions
		del += f.Deletions
	}
	if hideNoiseOnly && cleanFiles == 0 {
		return 0, 0, exFiles, exAdd, exDel, true
	}
	return add, del, exFiles, exAdd, exDel, false
}

func normalizeQuery(q AnalyticsQuery) AnalyticsQuery {
	if q.BranchMode == "" {
		q.BranchMode = "default"
	}
	if q.Metric == "" {
		q.Metric = "commits"
	}
	if q.Granularity == "" {
		q.Granularity = "auto"
	}
	return q
}

func resolveGranularity(g string, start, end int64) string {
	if g == "day" || g == "week" || g == "month" {
		return g
	}
	if end-start < 60*86400 {
		return "day"
	}
	return "week"
}

func bucketFloor(unixTS int64, gran string) int64 {
	t := time.Unix(unixTS, 0).UTC()
	switch gran {
	case "day":
		return time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC).Unix()
	case "month":
		return time.Date(t.Year(), t.Month(), 1, 0, 0, 0, 0, time.UTC).Unix()
	default: // Sunday-start week (matches GitHub Contributors)
		d := time.Date(t.Year(), t.Month(), t.Day(), 0, 0, 0, 0, time.UTC)
		return d.AddDate(0, 0, -int(d.Weekday())).Unix()
	}
}

func nextBucket(ts int64, gran string) int64 {
	t := time.Unix(ts, 0).UTC()
	switch gran {
	case "day":
		return t.AddDate(0, 0, 1).Unix()
	case "month":
		return t.AddDate(0, 1, 0).Unix()
	default:
		return t.AddDate(0, 0, 7).Unix()
	}
}

func buildBucketKeys(startTS, endTS int64, gran string) []int64 {
	first := bucketFloor(startTS, gran)
	last := bucketFloor(endTS, gran)
	keys := make([]int64, 0)
	for cur := first; cur <= last; cur = nextBucket(cur, gran) {
		keys = append(keys, cur)
	}
	return keys
}

func metricDelta(metric string, commits, add, del int) int {
	switch metric {
	case "additions":
		return add
	case "deletions":
		return del
	default:
		return commits
	}
}

func metricValue(metric string, c ContributorSummary) int {
	return metricDelta(metric, c.Commits, c.Additions, c.Deletions)
}

func topDirectory(filePath string) string {
	d := path.Dir(strings.ReplaceAll(filePath, "\\", "/"))
	if d == "." || d == "" {
		return "(root)"
	}
	parts := strings.Split(d, "/")
	if len(parts) > 2 {
		return parts[0] + "/" + parts[1]
	}
	return d
}

func mapToSortedPathStats(m map[string]*PathStat, limit int) []PathStat {
	out := make([]PathStat, 0, len(m))
	for _, v := range m {
		out = append(out, *v)
	}
	sort.Slice(out, func(i, j int) bool {
		li := out[i].Additions + out[i].Deletions
		lj := out[j].Additions + out[j].Deletions
		if li != lj {
			return li > lj
		}
		return out[i].Commits > out[j].Commits
	})
	if len(out) > limit {
		out = out[:limit]
	}
	return out
}

func ExtensionToLanguage(ext string) string {
	m := map[string]string{
		".go": "Go", ".ts": "TypeScript", ".tsx": "TypeScript", ".js": "JavaScript", ".jsx": "JavaScript",
		".py": "Python", ".rs": "Rust", ".cs": "C#", ".java": "Java", ".kt": "Kotlin",
		".cpp": "C++", ".c": "C", ".h": "C/C++ Header", ".swift": "Swift", ".rb": "Ruby",
		".php": "PHP", ".html": "HTML", ".css": "CSS", ".scss": "SCSS", ".json": "JSON",
		".yaml": "YAML", ".yml": "YAML", ".toml": "TOML", ".md": "Markdown", ".sql": "SQL",
		".sh": "Shell", ".ps1": "PowerShell", ".xml": "XML", "(none)": "No extension",
	}
	if lang, ok := m[strings.ToLower(ext)]; ok {
		return lang
	}
	return strings.TrimPrefix(strings.ToUpper(ext), ".")
}
