//go:build windows

package main

import (
	"time"

	"golang.org/x/sys/windows"
)

func waitForRelaunchParent(args []string) {
	pid := parseWaitPID(args)
	if pid <= 0 {
		return
	}
	waitForProcessExit(pid, 10*time.Second)
}

func waitForProcessExit(pid int, timeout time.Duration) {
	h, err := windows.OpenProcess(windows.SYNCHRONIZE, false, uint32(pid))
	if err != nil {
		return
	}
	defer func() {
		_ = windows.CloseHandle(h)
	}()
	ms := uint32(timeout / time.Millisecond)
	_, _ = windows.WaitForSingleObject(h, ms)
}
