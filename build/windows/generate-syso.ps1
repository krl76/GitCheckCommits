param(
    [string]$Version = "0.0.0",
    [string]$Arch = "amd64",
    [string]$Out = "rsrc_windows_$Arch.syso"
)

$ErrorActionPreference = "Stop"

$winVer = if ($Version -match '^v?(\d+\.\d+\.\d+)') { $Matches[1] } else { "0.0.0" }
$sysoDir = Join-Path ([System.IO.Path]::GetTempPath()) "gcc-winres"
New-Item -ItemType Directory -Force -Path $sysoDir | Out-Null

try {
    $replacements = @{
        '{{.Name}}'                = 'GitCheckCommits'
        '{{.Info.ProductVersion}}' = $winVer
        '{{.Info.CompanyName}}'    = 'krl76'
        '{{.Info.ProductName}}'    = 'GitCheckCommits'
        '{{.Info.Copyright}}'      = "Copyright $([char]0x00A9) 2026 krl76"
        '{{.Info.Comments}}'       = 'Git repository analytics, contributor insights and team activity reports'
    }

    $manifest = Get-Content -Raw -Encoding UTF8 "build/windows/wails.exe.manifest"
    $info = Get-Content -Raw -Encoding UTF8 "build/windows/info.json"
    foreach ($kv in $replacements.GetEnumerator()) {
        $manifest = $manifest.Replace($kv.Key, $kv.Value)
        $info = $info.Replace($kv.Key, $kv.Value)
    }

    $manifestPath = Join-Path $sysoDir "wails.exe.manifest"
    $infoPath = Join-Path $sysoDir "info.json"
    $utf8NoBom = [System.Text.UTF8Encoding]::new($false)
    [System.IO.File]::WriteAllText($manifestPath, $manifest, $utf8NoBom)
    [System.IO.File]::WriteAllText($infoPath, $info, $utf8NoBom)

    wails3 generate syso -arch $Arch -icon "build/windows/icon.ico" -manifest $manifestPath -info $infoPath -out $Out
    if ($LASTEXITCODE -ne 0) {
        throw "wails3 generate syso exited with code $LASTEXITCODE"
    }
} finally {
    Remove-Item -Recurse -Force -ErrorAction SilentlyContinue $sysoDir
}
