//go:build windows

package updater

import (
	"errors"
	"fmt"
	"path/filepath"
	"syscall"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

const (
	seeMaskNoCloseProcess = 0x00000040
	seeMaskNoAsync        = 0x00000100
)

type shellExecuteInfo struct {
	cbSize       uint32
	fMask        uint32
	hwnd         syscall.Handle
	lpVerb       *uint16
	lpFile       *uint16
	lpParameters *uint16
	lpDirectory  *uint16
	nShow        int32
	hInstApp     syscall.Handle
	lpIDList     uintptr
	lpClass      *uint16
	hkeyClass    syscall.Handle
	dwHotKey     uint32
	hIcon        syscall.Handle
	hProcess     syscall.Handle
}

var (
	modShell32          = windows.NewLazySystemDLL("shell32.dll")
	procShellExecuteExW = modShell32.NewProc("ShellExecuteExW")
)

// ApplyWindowsUpdateElevated prompts for UAC elevation and atomically replaces
// exePath with newExePath via a hidden PowerShell helper.
func ApplyWindowsUpdateElevated(exePath, newExePath string) error {
	script := BuildWindowsElevatedUpdateScript(exePath, newExePath)
	encoded := encodePowerShellUTF16LE(script)
	params := "-NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand " + encoded

	verbPtr, err := windows.UTF16PtrFromString("runas")
	if err != nil {
		return err
	}
	filePtr, err := windows.UTF16PtrFromString("powershell.exe")
	if err != nil {
		return err
	}
	paramsPtr, err := windows.UTF16PtrFromString(params)
	if err != nil {
		return err
	}

	sei := shellExecuteInfo{
		fMask:        seeMaskNoCloseProcess | seeMaskNoAsync,
		lpVerb:       verbPtr,
		lpFile:       filePtr,
		lpParameters: paramsPtr,
		nShow:        windows.SW_HIDE,
	}
	sei.cbSize = uint32(unsafe.Sizeof(sei))

	r1, _, callErr := procShellExecuteExW.Call(uintptr(unsafe.Pointer(&sei)))
	if r1 == 0 {
		if errors.Is(callErr, windows.ERROR_CANCELLED) {
			return fmt.Errorf("update cancelled: administrator permission is required to update %s", filepath.Dir(exePath))
		}
		return fmt.Errorf("failed to request administrator permission: %w", callErr)
	}

	if sei.hProcess == 0 {
		return fmt.Errorf("elevated updater did not return a process handle")
	}
	h := windows.Handle(sei.hProcess)
	defer func() {
		_ = windows.CloseHandle(h)
	}()

	waitStatus, waitErr := windows.WaitForSingleObject(h, uint32((2*time.Minute)/time.Millisecond))
	if waitErr != nil {
		return fmt.Errorf("failed waiting for elevated updater: %w", waitErr)
	}
	if waitStatus == uint32(windows.WAIT_TIMEOUT) {
		return fmt.Errorf("elevated updater timed out")
	}

	var exitCode uint32
	if err := windows.GetExitCodeProcess(h, &exitCode); err != nil {
		return fmt.Errorf("failed to read elevated updater exit code: %w", err)
	}
	if exitCode != 0 {
		return fmt.Errorf("elevated update failed with exit code %d", exitCode)
	}
	return nil
}
