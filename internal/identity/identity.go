package identity

import (
	"crypto/md5"
	"encoding/hex"
	"fmt"
	"hash/fnv"
	"net/url"
	"regexp"
	"sort"
	"strings"

	"github.com/krl76/GitCheckCommits/internal/store"
)

var palette = []string{
	"#1f6feb", "#238636", "#8957e5", "#d29922",
	"#db61a2", "#39c5cf", "#f78166", "#58a6ff",
}

// ResolvedAuthor represents a canonical author identity after alias resolution.
type ResolvedAuthor struct {
	Key              string   `json:"key"`
	DisplayName      string   `json:"displayName"`
	PrimaryEmail     string   `json:"primaryEmail"`
	AvatarColor      string   `json:"avatarColor"`
	AvatarCandidates []string `json:"avatarCandidates"`
	GroupID          int64    `json:"groupId"`
}

// MailmapEntry represents a parsed line from a Git .mailmap file.
type MailmapEntry struct {
	ProperName  string
	ProperEmail string
	CommitEmail string
}

// DuplicateSuggestion describes a candidate set of author emails that likely belong to one person.
type DuplicateSuggestion struct {
	Reason        string   `json:"reason"`
	SuggestedName string   `json:"suggestedName"`
	Emails        []string `json:"emails"`
}

type resolvedEntry struct {
	author  ResolvedAuthor
	members []string
}

// Resolver maps raw commit author emails to canonical ResolvedAuthor identities.
type Resolver struct {
	byEmail map[string]resolvedEntry
}

// NewResolver builds a Resolver from persisted alias groups.
func NewResolver(groups []store.AliasGroup) *Resolver {
	r := &Resolver{byEmail: make(map[string]resolvedEntry)}
	for _, g := range groups {
		color := g.AvatarColor
		if color == "" {
			color = ColorForKey(g.CanonicalEmail)
		}
		primaryEmail := strings.ToLower(strings.TrimSpace(g.CanonicalEmail))
		ra := ResolvedAuthor{
			Key:              fmt.Sprintf("group:%d", g.ID),
			DisplayName:      g.CanonicalName,
			PrimaryEmail:     primaryEmail,
			AvatarColor:      color,
			AvatarCandidates: BuildAvatarCandidates(g.CanonicalName, primaryEmail, g.MemberEmails),
			GroupID:          g.ID,
		}
		entry := resolvedEntry{author: ra, members: g.MemberEmails}
		for _, m := range g.MemberEmails {
			r.byEmail[strings.ToLower(strings.TrimSpace(m))] = entry
		}
	}
	return r
}

// Resolve returns the canonical author for emailNorm, falling back to fallbackName if ungrouped
// or if a legacy group's CanonicalName was stored as an email address.
func (r *Resolver) Resolve(emailNorm, fallbackName string) ResolvedAuthor {
	norm := strings.ToLower(strings.TrimSpace(emailNorm))
	fb := strings.TrimSpace(fallbackName)
	if r != nil {
		if entry, ok := r.byEmail[norm]; ok {
			ra := entry.author
			if (strings.TrimSpace(ra.DisplayName) == "" || strings.Contains(ra.DisplayName, "@")) && fb != "" && !strings.Contains(fb, "@") {
				ra.DisplayName = fb
				ra.AvatarCandidates = BuildAvatarCandidates(fb, ra.PrimaryEmail, entry.members)
			}
			return ra
		}
	}
	name := fb
	if name == "" {
		name = norm
	}
	return ResolvedAuthor{
		Key:              "email:" + norm,
		DisplayName:      name,
		PrimaryEmail:     norm,
		AvatarColor:      ColorForKey(norm),
		AvatarCandidates: BuildAvatarCandidates(name, norm, nil),
		GroupID:          0,
	}
}

var (
	githubNoreplyRe  = regexp.MustCompile(`^(?:(\d+)\+)?([^@]+)@users\.noreply\.github\.com$`)
	githubUsernameRe = regexp.MustCompile(`^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$`)
)

// BuildAvatarCandidates produces an ordered, deduplicated list of candidate avatar URLs:
// 1. GitHub noreply user ID / username across primary & member emails
// 2. GitHub profile avatar matching displayName (when valid GitHub username syntax)
// 3. Gravatar MD5 fallback (d=404 so UI cleanly falls back to colored initials)
func BuildAvatarCandidates(displayName, primaryEmail string, memberEmails []string) []string {
	out := make([]string, 0, 4)
	seen := make(map[string]bool)
	add := func(u string) {
		if u != "" && !seen[u] {
			seen[u] = true
			out = append(out, u)
		}
	}

	allEmails := make([]string, 0, 1+len(memberEmails))
	if e := strings.ToLower(strings.TrimSpace(primaryEmail)); e != "" {
		allEmails = append(allEmails, e)
	}
	for _, m := range memberEmails {
		if e := strings.ToLower(strings.TrimSpace(m)); e != "" {
			allEmails = append(allEmails, e)
		}
	}

	// 1. GitHub noreply emails (most reliable direct match)
	for _, e := range allEmails {
		if m := githubNoreplyRe.FindStringSubmatch(e); len(m) == 3 {
			if m[1] != "" {
				add("https://avatars.githubusercontent.com/u/" + m[1] + "?s=80")
			}
			add("https://github.com/" + url.PathEscape(m[2]) + ".png?size=80")
		}
	}

	// 2. DisplayName as GitHub username (e.g. seaG7, krl76, xAFK-BOTx)
	name := strings.TrimSpace(displayName)
	if name != "" && !strings.Contains(name, "@") && githubUsernameRe.MatchString(name) {
		add("https://github.com/" + url.PathEscape(name) + ".png?size=80")
	}

	// 3. Gravatar MD5 for non-noreply emails
	for _, e := range allEmails {
		if strings.HasSuffix(e, "@users.noreply.github.com") {
			continue
		}
		sum := md5.Sum([]byte(e))
		add("https://www.gravatar.com/avatar/" + hex.EncodeToString(sum[:]) + "?s=80&d=404")
	}

	return out
}

// ColorForKey deterministically selects an avatar color from the palette for a key.
func ColorForKey(key string) string {
	h := fnv.New32a()
	_, _ = h.Write([]byte(key))
	return palette[int(h.Sum32())%len(palette)]
}

var mailmapEmailRe = regexp.MustCompile(`<([^>]+)>`)

// ParseMailmap parses .mailmap content into normalized MailmapEntry records.
func ParseMailmap(content string) []MailmapEntry {
	var out []MailmapEntry
	for _, rawLine := range strings.Split(content, "\n") {
		line := strings.TrimSpace(rawLine)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		matches := mailmapEmailRe.FindAllStringSubmatchIndex(line, -1)
		if len(matches) < 2 {
			continue
		}
		properEmail := strings.ToLower(strings.TrimSpace(line[matches[0][2]:matches[0][3]]))
		commitEmail := strings.ToLower(strings.TrimSpace(line[matches[len(matches)-1][2]:matches[len(matches)-1][3]]))
		properName := strings.TrimSpace(line[:matches[0][0]])
		if properName == "" {
			properName = properEmail
		}
		out = append(out, MailmapEntry{
			ProperName:  properName,
			ProperEmail: properEmail,
			CommitEmail: commitEmail,
		})
	}
	return out
}

// SuggestDuplicates finds ungrouped author identities sharing a display name or email/GitHub handle.
func SuggestDuplicates(identities []store.RawAuthorIdentity, groups []store.AliasGroup) []DuplicateSuggestion {
	grouped := make(map[string]bool)
	for _, g := range groups {
		for _, m := range g.MemberEmails {
			grouped[strings.ToLower(strings.TrimSpace(m))] = true
		}
	}

	ungrouped := make([]store.RawAuthorIdentity, 0)
	for _, id := range identities {
		norm := strings.ToLower(strings.TrimSpace(id.EmailNorm))
		if norm == "" || grouped[norm] {
			continue
		}
		id.EmailNorm = norm
		ungrouped = append(ungrouped, id)
	}

	byName := make(map[string][]store.RawAuthorIdentity)
	byHandle := make(map[string][]store.RawAuthorIdentity)
	for _, id := range ungrouped {
		nameKey := strings.ToLower(strings.TrimSpace(id.LatestName))
		if nameKey != "" {
			byName[nameKey] = append(byName[nameKey], id)
		}
		handle := extractHandle(id.EmailNorm)
		if handle != "" {
			byHandle[handle] = append(byHandle[handle], id)
		}
	}

	seenPair := make(map[string]bool)
	var suggestions []DuplicateSuggestion

	addGroup := func(list []store.RawAuthorIdentity, reason string) {
		if len(list) < 2 {
			return
		}
		emails := make([]string, 0, len(list))
		for _, item := range list {
			emails = append(emails, item.EmailNorm)
		}
		sort.Strings(emails)
		key := strings.Join(emails, "|")
		if seenPair[key] {
			return
		}
		seenPair[key] = true
		suggestedName := strings.TrimSpace(list[0].LatestName)
		if suggestedName == "" {
			suggestedName = emails[0]
		}
		suggestions = append(suggestions, DuplicateSuggestion{
			Reason:        reason,
			SuggestedName: suggestedName,
			Emails:        emails,
		})
	}

	nameKeys := make([]string, 0, len(byName))
	for k := range byName {
		nameKeys = append(nameKeys, k)
	}
	sort.Strings(nameKeys)
	for _, k := range nameKeys {
		addGroup(byName[k], "Matching author name")
	}

	handleKeys := make([]string, 0, len(byHandle))
	for k := range byHandle {
		handleKeys = append(handleKeys, k)
	}
	sort.Strings(handleKeys)
	for _, k := range handleKeys {
		addGroup(byHandle[k], "Matching email / GitHub noreply handle")
	}

	return suggestions
}

func extractHandle(email string) string {
	at := strings.Index(email, "@")
	if at <= 0 {
		return ""
	}
	local := email[:at]
	domain := email[at+1:]
	if domain == "users.noreply.github.com" {
		if plus := strings.Index(local, "+"); plus != -1 {
			local = local[plus+1:]
		}
	}
	return strings.ToLower(strings.TrimSpace(local))
}
