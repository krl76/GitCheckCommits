package providers

// ProfileData holds normalized git hosting user profile metadata.
type ProfileData struct {
	Login       string
	DisplayName string
	AvatarURL   string
	Bio         string
	Company     string
	Location    string
	Blog        string
	HTMLURL     string
	PublicRepos int
	Followers   int
	Following   int
	CreatedAt   *int64
}

// RepoData holds normalized git hosting repository metadata.
type RepoData struct {
	RepoName    string
	FullName    string
	Description string
	Language    string
	Stars       int
	Forks       int
	OpenIssues  int
	IsPrivate   bool
	IsFork      bool
	CloneURL    string
	HTMLURL     string
	PushedAt    *int64
}

// ActivityDay aggregates public activity counts for a UTC calendar day.
type ActivityDay struct {
	ProfileID int64  `json:"profileId"`
	DayBucket string `json:"dayBucket"`
	Commits   int    `json:"commits"`
	PRs       int    `json:"prs"`
	Issues    int    `json:"issues"`
}

// YearRepoContribution holds per-repository commit totals for a calendar year.
type YearRepoContribution struct {
	FullName  string `json:"fullName"`
	Commits   int    `json:"commits"`
	IsPrivate bool   `json:"isPrivate"`
	Language  string `json:"language"`
}

// YearActivityPayload holds full-year contribution calendar and top repos.
type YearActivityPayload struct {
	Year     int                    `json:"year"`
	Activity []ActivityDay          `json:"activity"`
	TopRepos []YearRepoContribution `json:"topRepos"`
	Total    int                    `json:"total"`
}

// ProfilePayload bundles a user's profile, repositories, and aggregated activity.
type ProfilePayload struct {
	Profile  ProfileData
	Repos    []RepoData
	Activity []ActivityDay
}

// DeviceCodeResponse holds the OAuth device authorization payload.
type DeviceCodeResponse struct {
	DeviceCode      string `json:"deviceCode"`
	UserCode        string `json:"userCode"`
	VerificationURI string `json:"verificationUri"`
	ExpiresIn       int    `json:"expiresIn"`
	Interval        int    `json:"interval"`
}
