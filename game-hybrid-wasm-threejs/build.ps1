param([switch]$Online)
$ErrorActionPreference = 'Stop'
$project = $PSScriptRoot
$workspace = Split-Path -Parent $project
$localCargo = Join-Path $workspace '.rust-tools/cargo/bin/cargo.exe'
if (Test-Path $localCargo) {
    $env:RUSTUP_HOME = Join-Path $workspace '.rust-tools/rustup'
    $env:CARGO_HOME = Join-Path $workspace '.rust-tools/cargo'
    $cargo = $localCargo
} else {
    $cargo = (Get-Command cargo -ErrorAction Stop).Source
}
$buildArgs = @('build', '--release', '--target', 'wasm32-unknown-unknown', '--manifest-path', (Join-Path $project 'core/Cargo.toml'))
if (-not $Online) { $buildArgs += '--offline' }
& $cargo @buildArgs
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Copy-Item -LiteralPath (Join-Path $project 'core/target/wasm32-unknown-unknown/release/br2_hybrid_core.wasm') -Destination (Join-Path $project 'web/core.wasm') -Force
Write-Host 'Updated web/core.wasm'
