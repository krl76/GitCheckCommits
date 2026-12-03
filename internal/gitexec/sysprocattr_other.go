//go:build !windows

package gitexec

import "os/exec"

func setHideWindow(cmd *exec.Cmd) {}
