package updater

import (
	"encoding/base64"
	"encoding/binary"
	"fmt"
	"strings"
	"unicode/utf16"
)

func escapePowerShellSingleQuoted(s string) string {
	return strings.ReplaceAll(s, "'", "''")
}

// BuildWindowsElevatedUpdateScript constructs the PowerShell script executed
// under UAC elevation to replace exePath with newExePath safely.
// The parent process remains non-elevated and handles relaunching exePath.
func BuildWindowsElevatedUpdateScript(exePath, newExePath string) string {
	return fmt.Sprintf(
		"$ErrorActionPreference = 'Stop'\n"+
			"$exe = '%s'\n"+
			"$new = '%s'\n"+
			"$stage = \"$exe.new\"\n"+
			"$old = \"$exe.old\"\n"+
			"if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Force }\n"+
			"Copy-Item -LiteralPath $new -Destination $stage -Force\n"+
			"if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Force }\n"+
			"Move-Item -LiteralPath $exe -Destination $old -Force\n"+
			"try {\n"+
			"  Move-Item -LiteralPath $stage -Destination $exe -Force\n"+
			"} catch {\n"+
			"  Move-Item -LiteralPath $old -Destination $exe -Force\n"+
			"  throw\n"+
			"}\n",
		escapePowerShellSingleQuoted(exePath),
		escapePowerShellSingleQuoted(newExePath),
	)
}

func encodePowerShellUTF16LE(script string) string {
	units := utf16.Encode([]rune(script))
	buf := make([]byte, len(units)*2)
	for i, u := range units {
		binary.LittleEndian.PutUint16(buf[i*2:], u)
	}
	return base64.StdEncoding.EncodeToString(buf)
}
