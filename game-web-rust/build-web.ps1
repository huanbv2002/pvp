$ErrorActionPreference = 'Stop'
$toolsRoot = Join-Path (Split-Path $PSScriptRoot -Parent) '.rust-tools'
if (Test-Path $toolsRoot) {
    $env:RUSTUP_HOME = Join-Path $toolsRoot 'rustup'
    $env:CARGO_HOME = Join-Path $toolsRoot 'cargo'
    $env:PATH = "$env:CARGO_HOME\bin;$toolsRoot\trunk;C:\Program Files\Git\bin;$env:PATH"
}
$env:CARGO_BUILD_JOBS = '1'
$env:CARGO_NET_GIT_FETCH_WITH_CLI = 'true'
$vswhere = Join-Path ${env:ProgramFiles(x86)} 'Microsoft Visual Studio\Installer\vswhere.exe'
if (Test-Path $vswhere) {
    $vsPath = & $vswhere -latest -products '*' -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath
    if ($vsPath) {
        $vcvars = Join-Path $vsPath 'VC\Auxiliary\Build\vcvars64.bat'
        $lines = & cmd.exe /d /c "call `"$vcvars`" >nul && set"
        if ($LASTEXITCODE -ne 0) { throw 'Không khởi tạo được Visual Studio Build Tools.' }
        foreach ($line in $lines) {
            $pos = $line.IndexOf('=')
            if ($pos -gt 0) {
                [Environment]::SetEnvironmentVariable($line.Substring(0, $pos), $line.Substring($pos + 1), 'Process')
            }
        }
    }
}
foreach ($tool in @('cargo', 'rustup', 'trunk', 'sh')) {
    if (-not (Get-Command $tool -ErrorAction SilentlyContinue)) {
        throw "Thiếu công cụ trong PATH: $tool. Xem PROJECT_PLAN_VI.md."
    }
}
$targets = & rustup target list --installed
if ($LASTEXITCODE -ne 0 -or $targets -notcontains 'wasm32-unknown-unknown') {
    throw 'Thiếu Rust target wasm32-unknown-unknown.'
}
Push-Location $PSScriptRoot
try {
    & trunk build --release --public-url ./
    if ($LASTEXITCODE -ne 0) { throw "Trunk thất bại với mã $LASTEXITCODE" }
} finally {
    Pop-Location
}
