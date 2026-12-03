//go:build windows

package gitexec

import (
	"context"
	"testing"
)

func TestPrepareCmdSetsHideWindow(t *testing.T) {
	r := NewRunner("")
	cmd := r.prepareCmd(context.Background(), "", "", []string{"--version"})
	if cmd.SysProcAttr == nil || !cmd.SysProcAttr.HideWindow {
		t.Fatalf("expected SysProcAttr.HideWindow=true on Windows, got %+v", cmd.SysProcAttr)
	}
}
