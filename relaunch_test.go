package main

import (
	"fmt"
	"os"
	"strings"
	"testing"
)

func TestParseWaitPID(t *testing.T) {
	cases := []struct {
		name string
		args []string
		want int
	}{
		{name: "empty", args: nil, want: 0},
		{name: "missing", args: []string{"--foo", "bar"}, want: 0},
		{name: "valid", args: []string{"--other", "--wait-pid=12345"}, want: 12345},
		{name: "invalid", args: []string{"--wait-pid=abc"}, want: 0},
		{name: "zero", args: []string{"--wait-pid=0"}, want: 0},
		{name: "negative", args: []string{"--wait-pid=-7"}, want: 0},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := parseWaitPID(tc.args); got != tc.want {
				t.Fatalf("parseWaitPID(%v) = %d, want %d", tc.args, got, tc.want)
			}
		})
	}
}

func TestRelaunchFlagMatchesCurrentPID(t *testing.T) {
	want := fmt.Sprintf("--wait-pid=%d", os.Getpid())
	if got := relaunchFlag(); got != want {
		t.Fatalf("relaunchFlag() = %q, want %q", got, want)
	}
}

func TestTrayNotificationCopy(t *testing.T) {
	for _, lang := range []string{"en", "ru", "es", "zh", ""} {
		title, body := trayNotificationCopy(lang)
		if title != "GitCheckCommits" {
			t.Fatalf("lang=%q unexpected title %q", lang, title)
		}
		if strings.TrimSpace(body) == "" {
			t.Fatalf("lang=%q expected non-empty body", lang)
		}
	}
	_, ruBody := trayNotificationCopy("ru")
	if !strings.Contains(ruBody, "трее") {
		t.Fatalf("expected Russian copy to mention tray, got %q", ruBody)
	}
}
