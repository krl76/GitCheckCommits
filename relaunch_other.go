//go:build !windows

package main

import (
	"errors"
	"syscall"
	"time"
)

func waitForRelaunchParent(args []string) {
	pid := parseWaitPID(args)
	if pid <= 0 {
		return
	}
	waitForProcessExit(pid, 10*time.Second)
}

func waitForProcessExit(pid int, timeout time.Duration) {
	deadline := time.Now().Add(timeout)
	for time.Now().Before(deadline) {
		err := syscall.Kill(pid, 0)
		if errors.Is(err, syscall.ESRCH) {
			return
		}
		time.Sleep(100 * time.Millisecond)
	}
}
