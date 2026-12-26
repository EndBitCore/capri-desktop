param(
  [string]$Project = (Split-Path -Parent $PSScriptRoot),
  [switch]$PackagesOnly
)
$ErrorActionPreference = 'Stop'
try {
  $manifest = Get-Content -LiteralPath (Join-Path $Project 'package.json') -Raw | ConvertFrom-Json
  $modules = Join-Path $Project 'node_modules'
  $missing = @()
  $packages = @($manifest.dependencies.PSObject.Properties.Name) + @('electron', 'resedit')
  foreach ($name in $packages) {
    if (-not (Test-Path -LiteralPath (Join-Path $modules "$name/package.json") -PathType Leaf)) {
      $missing += $name
    }
  }
  # npm may place an optional native package under its parent or at the root.
  $arch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
  $native = if ($arch -eq 'AMD64') { 'sherpa-onnx-win-x64' } elseif ($arch -eq 'x86') { 'sherpa-onnx-win-ia32' } else { $null }
  if ($native -and $manifest.dependencies.'sherpa-onnx-node') {
    $rootNative = Join-Path $modules "$native/package.json"
    $nestedNative = Join-Path $modules "sherpa-onnx-node/node_modules/$native/package.json"
    if (-not (Test-Path -LiteralPath $rootNative) -and -not (Test-Path -LiteralPath $nestedNative)) {
      $missing += $native
    }
  }
  if ($missing.Count) {
    if ($env:CAPRI_BOOTSTRAP_VERBOSE) { Write-Host ('Missing packages: ' + ($missing -join ', ')) }
    exit 1
  }
  if ($PackagesOnly) { exit 0 }
  # Setup attempts to download FFmpeg, but a failed media download cannot block launch.
  if (-not (Test-Path -LiteralPath (Join-Path $modules 'electron/dist/electron.exe') -PathType Leaf)) { exit 1 }
  exit 0
} catch {
  if ($env:CAPRI_BOOTSTRAP_VERBOSE) { Write-Host $_.Exception.Message }
  exit 1
}
