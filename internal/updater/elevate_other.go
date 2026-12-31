//go:build !windows

package updater

import "fmt"

// ApplyWindowsUpdateElevated is only implemented on Windows.
func ApplyWindowsUpdateElevated(_, _ string) error {
	return fmt.Errorf("elevated update is only supported on Windows")
}
