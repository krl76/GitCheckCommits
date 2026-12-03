package gitexec

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io"
	"net/url"
	"os"
	"os/exec"
	"strings"
	"sync"
)

// GitStatus describes whether git is available on the system and its version/path.
type GitStatus struct {
	Available  bool   `json:"available"`
	Version    string `json:"version"`
	BinaryPath string `json:"binaryPath"`
}

// GitError represents a failed git command execution with redacted stderr.
type GitError struct {
	Args   []string
	Stderr string
	Err    error
}

// Error returns a formatted error message from stderr or the underlying error.
func (e *GitError) Error() string {
	msg := strings.TrimSpace(e.Stderr)
	if msg == "" && e.Err != nil {
		msg = e.Err.Error()
	}
	return fmt.Sprintf("git error: %s", msg)
}

// Unwrap returns the underlying execution error.
func (e *GitError) Unwrap() error { return e.Err }

// StreamCmd wraps a running git command whose stdout is read incrementally.
type StreamCmd struct {
	Stdout io.ReadCloser
	cmd    *exec.Cmd
	stderr *bytes.Buffer
	args   []string
	token  string
}

// Wait waits for the streamed git command to exit and returns a redacted GitError on failure.
func (s *StreamCmd) Wait() error {
	err := s.cmd.Wait()
	if err != nil {
		return &GitError{
			Args:   s.args,
			Stderr: redactSecrets(s.stderr.String(), s.token),
			Err:    err,
		}
	}
	return nil
}

// Runner executes git commands safely without shell interpolation or interactive prompts.
type Runner struct {
	mu     sync.RWMutex
	gitBin string
}

// NewRunner creates a Runner using gitBin (defaulting to "git" if blank).
func NewRunner(gitBin string) *Runner {
	if strings.TrimSpace(gitBin) == "" {
		gitBin = "git"
	}
	return &Runner{gitBin: gitBin}
}

// SetBinary updates the git binary path used by subsequent invocations.
func (r *Runner) SetBinary(path string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if strings.TrimSpace(path) == "" {
		r.gitBin = "git"
		return
	}
	r.gitBin = path
}

func (r *Runner) binary() string {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.gitBin
}

// CheckGit verifies that the configured git binary is reachable and returns its status.
func (r *Runner) CheckGit(ctx context.Context) GitStatus {
	bin := r.binary()
	resolved, err := exec.LookPath(bin)
	if err != nil {
		return GitStatus{Available: false}
	}
	out, err := r.Run(ctx, "", "", "--version")
	if err != nil {
		return GitStatus{Available: false, BinaryPath: resolved}
	}
	return GitStatus{
		Available:  true,
		Version:    strings.TrimSpace(out),
		BinaryPath: resolved,
	}
}

func (r *Runner) prepareCmd(ctx context.Context, dir string, token string, args []string) *exec.Cmd {
	cmd := exec.CommandContext(ctx, r.binary(), args...)
	if dir != "" {
		cmd.Dir = dir
	}
	env := append(os.Environ(),
		"GIT_TERMINAL_PROMPT=0",
		"GCM_INTERACTIVE=never",
		"LC_ALL=C",
	)
	if token != "" {
		// Pass token strictly via process environment (Git 2.31+ GIT_CONFIG_*), never in argv or disk.
		creds := token
		if !strings.Contains(creds, ":") {
			creds = "x-access-token:" + token
		}
		encoded := base64.StdEncoding.EncodeToString([]byte(creds))
		env = append(env,
			"GIT_CONFIG_COUNT=1",
			"GIT_CONFIG_KEY_0=http.extraheader",
			"GIT_CONFIG_VALUE_0=Authorization: Basic "+encoded,
		)
	}
	cmd.Env = env
	setHideWindow(cmd)
	return cmd
}

// Run executes git with the provided arguments and returns stdout or a redacted GitError.
func (r *Runner) Run(ctx context.Context, dir string, token string, args ...string) (string, error) {
	cmd := r.prepareCmd(ctx, dir, token, args)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	if err := cmd.Run(); err != nil {
		return "", &GitError{
			Args:   args,
			Stderr: redactSecrets(stderr.String(), token),
			Err:    err,
		}
	}
	return stdout.String(), nil
}

// StartStream starts git with stdout piped for streaming reads.
func (r *Runner) StartStream(ctx context.Context, dir string, token string, args ...string) (*StreamCmd, error) {
	cmd := r.prepareCmd(ctx, dir, token, args)
	var stderr bytes.Buffer
	cmd.Stderr = &stderr
	stdout, err := cmd.StdoutPipe()
	if err != nil {
		return nil, err
	}
	if err := cmd.Start(); err != nil {
		return nil, err
	}
	return &StreamCmd{
		Stdout: stdout,
		cmd:    cmd,
		stderr: &stderr,
		args:   args,
		token:  token,
	}, nil
}

// SanitizeURL strips embedded credentials from remote URLs while preserving usernames on non-HTTP(S) schemes such as ssh://.
func SanitizeURL(raw string) string {
	trimmed := strings.TrimSpace(raw)
	u, err := url.Parse(trimmed)
	if err != nil || u.Scheme == "" || u.Host == "" {
		return trimmed
	}
	switch strings.ToLower(u.Scheme) {
	case "http", "https":
		u.User = nil
	default:
		if u.User != nil {
			if _, hasPass := u.User.Password(); hasPass {
				if username := u.User.Username(); username != "" {
					u.User = url.User(username)
				} else {
					u.User = nil
				}
			}
		}
	}
	return u.String()
}

// IsAuthError reports whether err indicates a git authentication or permission failure.
func IsAuthError(err error) bool {
	if err == nil {
		return false
	}
	var ge *GitError
	text := err.Error()
	if errors.As(err, &ge) {
		text = ge.Stderr + " " + ge.Error()
	}
	lower := strings.ToLower(text)
	markers := []string{
		"authentication failed",
		"could not read username",
		"could not read password",
		"permission denied (publickey)",
		"repository not found",
		"http basic: access denied",
		"terminal prompts disabled",
		"401",
		"403",
	}
	for _, m := range markers {
		if strings.Contains(lower, m) {
			return true
		}
	}
	return false
}

func redactSecrets(s, token string) string {
	if token == "" {
		return s
	}
	return strings.ReplaceAll(s, token, "***")
}
