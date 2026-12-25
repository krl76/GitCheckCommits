package gitlab

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/krl76/GitCheckCommits/internal/github"

	"github.com/krl76/GitCheckCommits/internal/retryhttp"
)

const (
	DefaultBaseURL        = "https://gitlab.com"
	defaultTimeout        = 30 * time.Second
	defaultUserAgent      = "GitCheckCommits"
	maxLanguageProjects   = 25
	maxConcurrentRequests = 5
	maxEventPagesPerYear  = 20
	eventsPerPage         = 100
)

// Client fetches profile, project, and event data from the GitLab REST API v4.
type Client struct {
	BaseURL              string
	HTTPClient           *http.Client
	pollIntervalOverride time.Duration
}

// ParseProfileInput extracts a GitLab instance base URL and username from a handle or profile URL.
func ParseProfileInput(input string) (baseURL, username string, err error) {
	s := strings.TrimSpace(input)
	if s == "" {
		return "", "", fmt.Errorf("GitLab username cannot be empty")
	}
	s = strings.TrimPrefix(s, "@")
	if s == "" {
		return "", "", fmt.Errorf("GitLab username cannot be empty")
	}

	lower := strings.ToLower(s)
	switch {
	case strings.HasPrefix(lower, "http://") || strings.HasPrefix(lower, "https://"):
		u, parseErr := url.Parse(s)
		if parseErr != nil {
			return "", "", fmt.Errorf("invalid GitLab profile URL %q: %w", input, parseErr)
		}
		if u.Host == "" {
			return "", "", fmt.Errorf("invalid GitLab profile URL %q: missing host", input)
		}
		baseURL = strings.ToLower(u.Scheme) + "://" + u.Host
		path := strings.Trim(u.Path, "/")
		if path == "" {
			return "", "", fmt.Errorf("GitLab profile URL %q is missing a username", input)
		}
		username = strings.SplitN(path, "/", 2)[0]

	case strings.HasPrefix(lower, "gitlab.com/"):
		u, parseErr := url.Parse("https://" + s)
		if parseErr != nil {
			return "", "", fmt.Errorf("invalid GitLab profile URL %q: %w", input, parseErr)
		}
		baseURL = DefaultBaseURL
		path := strings.Trim(u.Path, "/")
		if path == "" {
			return "", "", fmt.Errorf("GitLab profile URL %q is missing a username", input)
		}
		username = strings.SplitN(path, "/", 2)[0]

	default:
		baseURL = DefaultBaseURL
		username = s
	}

	username = strings.TrimSpace(strings.TrimPrefix(username, "@"))
	if username == "" {
		return "", "", fmt.Errorf("GitLab username cannot be empty")
	}
	if strings.ContainsAny(username, "/\\ \t\r\n") {
		return "", "", fmt.Errorf("invalid GitLab username %q", username)
	}
	return baseURL, username, nil
}

// FetchProfile loads a GitLab user's profile, projects, and recent events.
// When token is provided and belongs to username, private projects are included.
func (c *Client) FetchProfile(ctx context.Context, baseURL, username, token string) (github.ProfilePayload, error) {
	var out github.ProfilePayload
	base := c.resolveBaseURL(baseURL)
	tok := strings.TrimSpace(token)

	rawUser, isAuthedSelf, err := c.resolveUser(ctx, base, username, tok)
	if err != nil {
		return out, err
	}

	var projectsPath string
	if isAuthedSelf {
		projectsPath = "/api/v4/projects?membership=true&per_page=100&order_by=last_activity_at"
	} else {
		projectsPath = fmt.Sprintf("/api/v4/users/%d/projects?per_page=100&order_by=last_activity_at", rawUser.ID)
	}

	var rawProjects []glProject
	if _, err := c.getJSON(ctx, base, projectsPath, tok, &rawProjects); err != nil {
		return out, err
	}

	out.Repos = make([]github.RepoData, 0, len(rawProjects))
	for _, p := range rawProjects {
		out.Repos = append(out.Repos, github.RepoData{
			RepoName:    p.Path,
			FullName:    p.PathWithNamespace,
			Description: p.Description,
			Stars:       p.StarCount,
			Forks:       p.ForksCount,
			OpenIssues:  p.OpenIssuesCount,
			IsPrivate:   p.Visibility != "public",
			IsFork:      p.ForkedFromProject != nil,
			CloneURL:    p.HTTPURLToRepo,
			HTMLURL:     p.WebURL,
			PushedAt:    parseTimestamp(p.LastActivityAt),
		})
	}

	c.populatePrimaryLanguages(ctx, base, tok, rawProjects, out.Repos)

	out.Profile = github.ProfileData{
		Login:       rawUser.Username,
		DisplayName: rawUser.Name,
		AvatarURL:   rawUser.AvatarURL,
		Bio:         rawUser.Bio,
		Company:     rawUser.Organization,
		Location:    rawUser.Location,
		Blog:        rawUser.WebsiteURL,
		HTMLURL:     rawUser.WebURL,
		PublicRepos: len(out.Repos),
		Followers:   rawUser.Followers,
		Following:   rawUser.Following,
		CreatedAt:   parseTimestamp(rawUser.CreatedAt),
	}

	var rawEvents []glEvent
	for page := 1; page <= maxEventPagesPerYear; page++ {
		eventsPath := fmt.Sprintf("/api/v4/users/%d/events?per_page=%d&page=%d", rawUser.ID, eventsPerPage, page)
		var pageEvents []glEvent
		status, err := c.getJSON(ctx, base, eventsPath, tok, &pageEvents)
		if err != nil {
			if status == http.StatusForbidden || status == http.StatusNotFound {
				if page == 1 {
					out.Activity = []github.ActivityDay{}
					return out, nil
				}
				break
			}
			return out, err
		}
		rawEvents = append(rawEvents, pageEvents...)
		if len(pageEvents) < eventsPerPage {
			break
		}
	}

	pushed := c.prefetchPushCommits(ctx, base, tok, rawEvents, c.authorMatcher(ctx, base, tok, rawUser, isAuthedSelf))
	out.Activity, _, _ = aggregateEventsWithResolver(rawEvents, 0, func(ev glEvent) ([]glPushCommit, bool) {
		commits, ok := pushed[pushCacheKey(ev)]
		return commits, ok
	})
	return out, nil
}

// FetchContributionsForYear aggregates a GitLab user's push events for a calendar year.
func (c *Client) FetchContributionsForYear(ctx context.Context, baseURL, username, token string, year int) (github.YearActivityPayload, error) {
	out := github.YearActivityPayload{
		Year:     year,
		Activity: []github.ActivityDay{},
		TopRepos: []github.YearRepoContribution{},
	}
	base := c.resolveBaseURL(baseURL)
	tok := strings.TrimSpace(token)

	rawUser, isAuthedSelf, err := c.resolveUser(ctx, base, username, tok)
	if err != nil {
		return out, err
	}

	var allEvents []glEvent
	for page := 1; page <= maxEventPagesPerYear; page++ {
		eventsPath := fmt.Sprintf(
			"/api/v4/users/%d/events?after=%d-12-31&before=%d-01-01&per_page=%d&page=%d",
			rawUser.ID, year-1, year+1, eventsPerPage, page,
		)
		var pageEvents []glEvent
		status, err := c.getJSON(ctx, base, eventsPath, tok, &pageEvents)
		if err != nil {
			if status == http.StatusForbidden || status == http.StatusNotFound {
				if page == 1 {
					return out, nil
				}
				break
			}
			return out, err
		}
		allEvents = append(allEvents, pageEvents...)
		if len(pageEvents) < eventsPerPage {
			break
		}
	}

	pushed := c.prefetchPushCommits(ctx, base, tok, allEvents, c.authorMatcher(ctx, base, tok, rawUser, isAuthedSelf))

	var projectCommits map[int64]int
	out.Activity, out.Total, projectCommits = aggregateEventsWithResolver(allEvents, year, func(ev glEvent) ([]glPushCommit, bool) {
		commits, ok := pushed[pushCacheKey(ev)]
		return commits, ok
	})
	out.TopRepos = c.resolveTopRepos(ctx, base, tok, projectCommits)
	return out, nil
}

func (c *Client) resolveUser(ctx context.Context, base, username, token string) (glUser, bool, error) {
	if token != "" {
		var me glUser
		status, err := c.getJSON(ctx, base, "/api/v4/user", token, &me)
		if err != nil {
			if status == http.StatusUnauthorized {
				return glUser{}, false, err
			}
		} else if strings.EqualFold(me.Username, username) {
			return me, true, nil
		}
	}

	var users []glUser
	usersPath := "/api/v4/users?username=" + url.QueryEscape(username)
	status, err := c.getJSON(ctx, base, usersPath, token, &users)
	if err != nil {
		if status == http.StatusNotFound {
			return glUser{}, false, fmt.Errorf("GitLab user %q not found", username)
		}
		return glUser{}, false, err
	}
	if len(users) == 0 {
		return glUser{}, false, fmt.Errorf("GitLab user %q not found", username)
	}
	return users[0], false, nil
}

func (c *Client) populatePrimaryLanguages(ctx context.Context, base, token string, projects []glProject, repos []github.RepoData) {
	limit := len(projects)
	if limit > len(repos) {
		limit = len(repos)
	}
	if limit > maxLanguageProjects {
		limit = maxLanguageProjects
	}
	if limit == 0 {
		return
	}

	sem := make(chan struct{}, maxConcurrentRequests)
	var wg sync.WaitGroup
	for i := 0; i < limit; i++ {
		if projects[i].ID <= 0 {
			continue
		}
		wg.Add(1)
		go func(idx int, projectID int64) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			langPath := fmt.Sprintf("/api/v4/projects/%d/languages", projectID)
			var langs map[string]float64
			if _, err := c.getJSON(ctx, base, langPath, token, &langs); err != nil {
				return
			}
			repos[idx].Language = pickPrimaryLanguage(langs)
		}(i, projects[i].ID)
	}
	wg.Wait()
}

func pickPrimaryLanguage(langs map[string]float64) string {
	bestLang := ""
	bestPct := -1.0
	for lang, pct := range langs {
		if pct > bestPct || (pct == bestPct && (bestLang == "" || lang < bestLang)) {
			bestLang = lang
			bestPct = pct
		}
	}
	return bestLang
}

func (c *Client) resolveTopRepos(ctx context.Context, base, token string, projectCommits map[int64]int) []github.YearRepoContribution {
	if len(projectCommits) == 0 {
		return []github.YearRepoContribution{}
	}

	ids := make([]int64, 0, len(projectCommits))
	for id := range projectCommits {
		ids = append(ids, id)
	}

	resolved := make([]github.YearRepoContribution, len(ids))
	sem := make(chan struct{}, maxConcurrentRequests)
	var wg sync.WaitGroup
	for i, id := range ids {
		wg.Add(1)
		go func(idx int, projectID int64) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()

			entry := github.YearRepoContribution{
				FullName: fmt.Sprintf("project-%d", projectID),
				Commits:  projectCommits[projectID],
			}
			var proj glProject
			if _, err := c.getJSON(ctx, base, fmt.Sprintf("/api/v4/projects/%d", projectID), token, &proj); err == nil {
				if proj.PathWithNamespace != "" {
					entry.FullName = proj.PathWithNamespace
				}
				entry.IsPrivate = proj.Visibility != "public"
			}
			resolved[idx] = entry
		}(i, id)
	}
	wg.Wait()

	sort.Slice(resolved, func(i, j int) bool {
		if resolved[i].Commits != resolved[j].Commits {
			return resolved[i].Commits > resolved[j].Commits
		}
		return resolved[i].FullName < resolved[j].FullName
	})
	return resolved
}

func (c *Client) resolveBaseURL(override string) string {
	if s := strings.TrimSpace(override); s != "" {
		return strings.TrimRight(s, "/")
	}
	if c != nil && strings.TrimSpace(c.BaseURL) != "" {
		return strings.TrimRight(c.BaseURL, "/")
	}
	return DefaultBaseURL
}

func (c *Client) httpClient() *http.Client {
	if c != nil && c.HTTPClient != nil {
		return c.HTTPClient
	}
	return retryhttp.NewClient(defaultTimeout)
}

func (c *Client) getJSON(ctx context.Context, base, pathWithQuery, token string, dst any) (int, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, base+pathWithQuery, nil)
	if err != nil {
		return 0, fmt.Errorf("build GitLab request for %s: %w", pathWithQuery, err)
	}
	req.Header.Set("Accept", "application/json")
	req.Header.Set("User-Agent", defaultUserAgent)
	if tok := strings.TrimSpace(token); tok != "" {
		if strings.HasPrefix(tok, "glpat-") {
			req.Header.Set("PRIVATE-TOKEN", tok)
		} else {
			req.Header.Set("Authorization", "Bearer "+tok)
		}
	}

	resp, err := c.httpClient().Do(req)
	if err != nil {
		return 0, fmt.Errorf("GitLab API request failed for %s: %w", pathWithQuery, err)
	}
	defer resp.Body.Close()

	if resp.StatusCode >= 400 {
		_, _ = io.Copy(io.Discard, resp.Body)
		switch resp.StatusCode {
		case http.StatusUnauthorized:
			return resp.StatusCode, fmt.Errorf("GitLab authentication failed: invalid or expired token")
		case http.StatusForbidden, http.StatusTooManyRequests:
			return resp.StatusCode, fmt.Errorf("GitLab API rate limit or forbidden error")
		case http.StatusNotFound:
			return resp.StatusCode, fmt.Errorf("GitLab resource not found for %s", pathWithQuery)
		default:
			return resp.StatusCode, fmt.Errorf("GitLab API error %d for %s", resp.StatusCode, pathWithQuery)
		}
	}

	if err := json.NewDecoder(resp.Body).Decode(dst); err != nil {
		return resp.StatusCode, fmt.Errorf("decode GitLab response for %s: %w", pathWithQuery, err)
	}
	return resp.StatusCode, nil
}

const maxCreatedBranchCommits = 50

// maxComparePages bounds how many 100-commit pages one push may pull (4000 commits).
const maxComparePages = 40

// compareTimeout is the per-request budget for a compare call: it may carry a
// whole branch history, so it gets more than the default 15 s.
const compareTimeout = 90 * time.Second

// A busy self-hosted instance answers 500/504 or drops the connection when
// several big compares run at once; without a retry the push fell back to its
// commit_count and drew a spike. 404/401/403 are answers, not accidents.
const (
	compareAttempts  = 3
	compareRetryWait = 2 * time.Second
)

// maxUnresolvedPushCommits: a push this large that cannot be resolved is a
// merge of history that is already counted on its authoring days, so it is
// skipped instead of being dumped on the push date as one fake spike.
const maxUnresolvedPushCommits = 100

// pushCacheKey identifies the commit range a push event stands for.
func pushCacheKey(ev glEvent) string {
	if ev.PushData == nil || ev.ProjectID <= 0 {
		return ""
	}
	from := strings.TrimSpace(ev.PushData.CommitFrom)
	to := strings.TrimSpace(ev.PushData.CommitTo)
	ref := strings.TrimSpace(ev.PushData.Ref)
	action := strings.ToLower(strings.TrimSpace(ev.PushData.Action))
	if to == "" {
		return ""
	}
	if from == "" {
		if action != "created" || strings.TrimSpace(ev.PushData.RefType) == "tag" || ev.PushData.CommitCount > maxCreatedBranchCommits {
			return ""
		}
		return fmt.Sprintf("%d|ref|%s|%s", ev.ProjectID, ref, to)
	}
	return fmt.Sprintf("%d|range|%s|%s", ev.ProjectID, from, to)
}

// prefetchPushCommits resolves every push event's commits concurrently, once
// per distinct range.
func (c *Client) prefetchPushCommits(ctx context.Context, base, token string, events []glEvent, matchers ...func(glPushCommit) bool) map[string][]glPushCommit {
	var keep func(glPushCommit) bool
	if len(matchers) > 0 {
		keep = matchers[0]
	}
	jobs := make(map[string]glEvent)
	for _, ev := range events {
		if key := pushCacheKey(ev); key != "" {
			jobs[key] = ev
		}
	}
	if len(jobs) == 0 {
		return nil
	}
	results := make(map[string][]glPushCommit, len(jobs))
	var mu sync.Mutex
	var wg sync.WaitGroup
	sem := make(chan struct{}, maxConcurrentRequests)
	for key, ev := range jobs {
		wg.Add(1)
		go func(key string, ev glEvent) {
			defer wg.Done()
			sem <- struct{}{}
			defer func() { <-sem }()
			if commits, ok := c.resolvePushCommits(ctx, base, token, ev); ok {
				if keep != nil {
					own := make([]glPushCommit, 0, len(commits))
					for _, cm := range commits {
						if keep(cm) {
							own = append(own, cm)
						}
					}
					commits = own
				}
				mu.Lock()
				results[key] = commits
				mu.Unlock()
			}
		}(key, ev)
	}
	wg.Wait()
	return results
}

// resolvePushCommits returns the commits a push carried. For a push to an
// existing branch the compare API gives the exact range; for a newly created
// branch the ref's newest commits are taken instead.
func (c *Client) resolvePushCommits(ctx context.Context, base, token string, ev glEvent) ([]glPushCommit, bool) {
	pd := ev.PushData
	if pd == nil || ev.ProjectID <= 0 {
		return nil, false
	}
	from := strings.TrimSpace(pd.CommitFrom)
	to := strings.TrimSpace(pd.CommitTo)
	if to == "" {
		return nil, false
	}
	if from != "" {
		return c.compareCommits(ctx, base, token, ev.ProjectID, from, to)
	}
	if strings.ToLower(strings.TrimSpace(pd.Action)) != "created" || strings.TrimSpace(pd.RefType) == "tag" {
		return nil, false
	}
	limit := pd.CommitCount
	if limit <= 0 || limit > maxCreatedBranchCommits || strings.TrimSpace(pd.Ref) == "" {
		return nil, false
	}
	path := fmt.Sprintf("/api/v4/projects/%d/repository/commits?ref_name=%s&per_page=%d", ev.ProjectID, url.QueryEscape(pd.Ref), limit)
	var commits []glPushCommit
	status, err := c.getJSON(ctx, base, path, token, &commits)
	if err != nil || status != http.StatusOK || len(commits) == 0 {
		return nil, false
	}
	return commits, true
}

// compareCommits lists the commits between two revisions (compare API).
func (c *Client) compareCommits(ctx context.Context, base, token string, projectID int64, from, to string) ([]glPushCommit, bool) {
	// A merge of a long-lived branch can span thousands of commits (3 MB of
	// JSON, ~20 s). The default 15 s timeout cut that off and the push fell
	// back to its commit_count — the very spike this resolver exists to kill.
	slow := *c
	slow.HTTPClient = retryhttp.WithTimeout(c.httpClient(), compareTimeout)
	out := make([]glPushCommit, 0, 32)
	seen := make(map[string]struct{}, 64)
	for page := 1; page <= maxComparePages; page++ {
		path := fmt.Sprintf(
			"/api/v4/projects/%d/repository/compare?from=%s&to=%s&straight=true&per_page=%d&page=%d",
			projectID, url.QueryEscape(from), url.QueryEscape(to), eventsPerPage, page,
		)
		var resp struct {
			Commits []glPushCommit `json:"commits"`
		}
		var status int
		var err error
		for attempt := 0; attempt < compareAttempts; attempt++ {
			status, err = slow.getJSON(ctx, base, path, token, &resp)
			if err == nil && status == http.StatusOK {
				break
			}
			if status == http.StatusNotFound || status == http.StatusUnauthorized || status == http.StatusForbidden {
				break
			}
			if attempt < compareAttempts-1 {
				time.Sleep(time.Duration(attempt+1) * compareRetryWait)
			}
		}
		if err != nil || status != http.StatusOK {
			if page == 1 {
				return nil, false
			}
			break
		}
		// A server that ignores page returns the whole range again on every
		// request: stop as soon as a page brings nothing new instead of
		// asking maxComparePages times for the same 900 commits.
		added := 0
		for _, cm := range resp.Commits {
			sha := strings.TrimSpace(cm.ID)
			if sha == "" {
				out = append(out, cm)
				added++
				continue
			}
			if _, dup := seen[sha]; dup {
				continue
			}
			seen[sha] = struct{}{}
			out = append(out, cm)
			added++
		}
		if added == 0 || len(resp.Commits) < eventsPerPage {
			break
		}
	}
	if len(out) == 0 {
		return nil, false
	}
	return out, true
}

func aggregateEvents(events []glEvent) []github.ActivityDay {
	activity, _, _ := aggregateEventsWithOptions(events, 0)
	return activity
}

// aggregateEventsWithOptions aggregates GitLab events into daily activity buckets.
// When filterYear > 0, only events whose UTC year matches filterYear are included.
// Push events are filtered to skip tag pushes, branch/tag removals, duplicate commit_to SHAs,
// and newly created branches that report existing repository history (> maxCreatedBranchCommits).
func aggregateEventsWithOptions(events []glEvent, filterYear int) ([]github.ActivityDay, int, map[int64]int) {
	return aggregateEventsWithResolver(events, filterYear, nil)
}

// aggregateEventsWithResolver aggregates GitLab events into daily buckets.
//
// A push event only says how many commits were pushed and when — not when they
// were written. Counting commit_count on the push day put a whole branch's
// history on a single date (the spikes) and counted the same commits again
// whenever they were pushed to another branch. When resolve returns the actual
// commits, each one is counted once, on its own authoring day, like GitHub's
// contribution calendar. Events the resolver cannot resolve keep the old
// heuristic.
func aggregateEventsWithResolver(events []glEvent, filterYear int, resolve func(glEvent) ([]glPushCommit, bool)) ([]github.ActivityDay, int, map[int64]int) {
	buckets := make(map[string]*github.ActivityDay)
	projectCommits := make(map[int64]int)
	seenCommits := make(map[string]struct{})
	totalCommits := 0

	addCommits := func(day string, projectID int64, commits int) {
		if commits <= 0 {
			return
		}
		ensureBucket(buckets, day).Commits += commits
		totalCommits += commits
		if projectID > 0 {
			projectCommits[projectID] += commits
		}
	}

	for _, ev := range events {
		t, err := time.Parse(time.RFC3339, ev.CreatedAt)
		if err != nil {
			continue
		}
		utc := t.UTC()
		if filterYear > 0 && utc.Year() != filterYear {
			continue
		}
		day := utc.Format("2006-01-02")
		action := strings.ToLower(strings.TrimSpace(ev.ActionName))

		switch {
		case strings.HasPrefix(action, "pushed") || (ev.PushData != nil && ev.PushData.CommitCount > 0):
			if ev.PushData != nil {
				pushAction := strings.ToLower(strings.TrimSpace(ev.PushData.Action))
				refType := strings.ToLower(strings.TrimSpace(ev.PushData.RefType))
				if pushAction == "removed" || refType == "tag" {
					continue
				}
				if pushAction == "created" && ev.PushData.CommitCount > maxCreatedBranchCommits {
					continue
				}
				if resolve != nil {
					if commits, ok := resolve(ev); ok {
						counted := 0
						for _, cm := range commits {
							sha := strings.TrimSpace(cm.ID)
							if sha == "" {
								continue
							}
							if _, dup := seenCommits[sha]; dup {
								continue
							}
							seenCommits[sha] = struct{}{}
							at, err := time.Parse(time.RFC3339, cm.AuthoredDate)
							if err != nil {
								continue
							}
							authoredUTC := at.UTC()
							if filterYear > 0 && authoredUTC.Year() != filterYear {
								continue
							}
							addCommits(authoredUTC.Format("2006-01-02"), ev.ProjectID, 1)
							counted++
						}
						// GitLab's own calendar counts the push itself, so a day
						// where the user only pushed teammates' branches is still
						// an active day. Without this the calendar emptied out:
						// 21 days instead of the 152 days GitLab shows for 2026.
						if counted == 0 {
							addCommits(day, ev.ProjectID, 1)
						}
						continue
					}
				}
				commitTo := strings.TrimSpace(ev.PushData.CommitTo)
				if commitTo != "" {
					if _, dup := seenCommits[commitTo]; dup {
						continue
					}
					seenCommits[commitTo] = struct{}{}
				}
			}
			commits := 0
			if ev.PushData != nil {
				commits = ev.PushData.CommitCount
			}
			if resolve != nil && commits > maxUnresolvedPushCommits {
				continue
			}
			if commits == 0 {
				commits = 1
			}
			addCommits(day, ev.ProjectID, commits)
		case ev.TargetType == "MergeRequest":
			ensureBucket(buckets, day).PRs++
		case ev.TargetType == "Issue":
			ensureBucket(buckets, day).Issues++
		}
	}

	keys := make([]string, 0, len(buckets))
	for k := range buckets {
		keys = append(keys, k)
	}
	sort.Strings(keys)

	out := make([]github.ActivityDay, 0, len(keys))
	for _, k := range keys {
		out = append(out, *buckets[k])
	}
	return out, totalCommits, projectCommits
}

func ensureBucket(buckets map[string]*github.ActivityDay, day string) *github.ActivityDay {
	b, ok := buckets[day]
	if !ok {
		b = &github.ActivityDay{DayBucket: day}
		buckets[day] = b
	}
	return b
}

func parseTimestamp(raw string) *int64 {
	if strings.TrimSpace(raw) == "" {
		return nil
	}
	t, err := time.Parse(time.RFC3339, raw)
	if err != nil {
		return nil
	}
	unix := t.Unix()
	return &unix
}

type glUser struct {
	ID           int64  `json:"id"`
	Username     string `json:"username"`
	Name         string `json:"name"`
	AvatarURL    string `json:"avatar_url"`
	Bio          string `json:"bio"`
	Organization string `json:"organization"`
	Location     string `json:"location"`
	WebsiteURL   string `json:"website_url"`
	WebURL       string `json:"web_url"`
	Followers    int    `json:"followers"`
	Following    int    `json:"following"`
	CreatedAt    string `json:"created_at"`
}

type glProject struct {
	ID                int64            `json:"id"`
	Path              string           `json:"path"`
	PathWithNamespace string           `json:"path_with_namespace"`
	Description       string           `json:"description"`
	StarCount         int              `json:"star_count"`
	ForksCount        int              `json:"forks_count"`
	OpenIssuesCount   int              `json:"open_issues_count"`
	Visibility        string           `json:"visibility"`
	ForkedFromProject *json.RawMessage `json:"forked_from_project"`
	HTTPURLToRepo     string           `json:"http_url_to_repo"`
	WebURL            string           `json:"web_url"`
	LastActivityAt    string           `json:"last_activity_at"`
}

type glEvent struct {
	ActionName string      `json:"action_name"`
	TargetType string      `json:"target_type"`
	CreatedAt  string      `json:"created_at"`
	ProjectID  int64       `json:"project_id"`
	PushData   *glPushData `json:"push_data"`
}

type glPushData struct {
	CommitCount int    `json:"commit_count"`
	Action      string `json:"action"`
	RefType     string `json:"ref_type"`
	Ref         string `json:"ref"`
	CommitFrom  string `json:"commit_from"`
	CommitTo    string `json:"commit_to"`
}

// glPushCommit is the part of a GitLab commit needed to place a pushed commit
// on the day it was written.
type glPushCommit struct {
	ID           string `json:"id"`
	AuthoredDate string `json:"authored_date"`
	AuthorEmail  string `json:"author_email"`
	AuthorName   string `json:"author_name"`
}

/*
 * authorMatcher decides whether a pushed commit belongs to the profile owner.
 * A merge of dev into a feature branch carries the whole team's history, so
 * without this filter one afternoon of merges counted as hundreds of the
 * owner's commits. Emails are the exact key; the name/username match is the
 * fallback when the token cannot list the user's emails. An empty matcher
 * means "cannot tell" and keeps every commit rather than zeroing the chart.
 */
func (c *Client) authorMatcher(ctx context.Context, base, token string, user glUser, isAuthedSelf bool) func(glPushCommit) bool {
	emails := map[string]struct{}{}
	if isAuthedSelf {
		var list []struct {
			Email string `json:"email"`
		}
		if status, err := c.getJSON(ctx, base, "/api/v4/user/emails", token, &list); err == nil && status == http.StatusOK {
			for _, e := range list {
				if mail := strings.ToLower(strings.TrimSpace(e.Email)); mail != "" {
					emails[mail] = struct{}{}
				}
			}
		}
	}
	name := strings.ToLower(strings.TrimSpace(user.Name))
	login := strings.ToLower(strings.TrimSpace(user.Username))
	if len(emails) == 0 && name == "" && login == "" {
		return nil
	}
	return func(cm glPushCommit) bool {
		if mail := strings.ToLower(strings.TrimSpace(cm.AuthorEmail)); mail != "" && len(emails) > 0 {
			if _, ok := emails[mail]; ok {
				return true
			}
			// a known email list that does not contain this one is decisive
			// only when the name also fails to match
		}
		author := strings.ToLower(strings.TrimSpace(cm.AuthorName))
		if author == "" {
			return false
		}
		return (name != "" && author == name) || (login != "" && author == login)
	}
}
