package updater

import (
	"encoding/base64"
	"encoding/binary"
	"strings"
	"testing"
	"unicode/utf16"
)

func TestBuildWindowsElevatedUpdateScriptEscapesQuotesAndSpaces(t *testing.T) {
	exe := `C:\Program Files\Git'Check\GitCheckCommits.exe`
	newExe := `C:\Users\тест\AppData\Local\Temp\gcc-update-1\GitCheckCommits-windows-amd64.exe`

	script := BuildWindowsElevatedUpdateScript(exe, newExe)

	wantExe := `$exe = 'C:\Program Files\Git''Check\GitCheckCommits.exe'`
	wantNew := `$new = 'C:\Users\тест\AppData\Local\Temp\gcc-update-1\GitCheckCommits-windows-amd64.exe'`
	if !strings.Contains(script, wantExe) {
		t.Fatalf("script missing escaped exe line:\n%s", script)
	}
	if !strings.Contains(script, wantNew) {
		t.Fatalf("script missing escaped new line:\n%s", script)
	}
	if !strings.Contains(script, "Copy-Item -LiteralPath $new -Destination $stage -Force") {
		t.Fatalf("script missing cross-volume Copy-Item staging:\n%s", script)
	}
	if !strings.Contains(script, "Move-Item -LiteralPath $old -Destination $exe -Force") {
		t.Fatalf("script missing rollback in catch block:\n%s", script)
	}
}

func TestEncodePowerShellUTF16LERoundTrip(t *testing.T) {
	input := "Write-Output 'привет'"
	encoded := encodePowerShellUTF16LE(input)
	raw, err := base64.StdEncoding.DecodeString(encoded)
	if err != nil {
		t.Fatalf("decode base64: %v", err)
	}
	if len(raw)%2 != 0 {
		t.Fatalf("expected even UTF-16LE byte length, got %d", len(raw))
	}
	units := make([]uint16, len(raw)/2)
	for i := range units {
		units[i] = binary.LittleEndian.Uint16(raw[i*2:])
	}
	got := string(utf16.Decode(units))
	if got != input {
		t.Fatalf("round-trip mismatch: got %q, want %q", got, input)
	}
}

func TestCanWriteDir(t *testing.T) {
	dir := t.TempDir()
	if !CanWriteDir(dir) {
		t.Fatalf("expected temp dir %q to be writable", dir)
	}
}
