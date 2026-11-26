# Microsoft Visual C++ 2015-2022 runtime (x64): her brain (llama.cpp) and her ears (sherpa-onnx) need it, and a clean
# Windows doesn't always have it. Already there: nothing to do. Else winget, else Microsoft's own installer
# (Windows asks for permission once). Exit code 0 when the runtime is there afterwards.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue'
$sys = Join-Path $env:SystemRoot 'System32'
function Have { (Test-Path (Join-Path $sys 'vcruntime140.dll')) -and (Test-Path (Join-Path $sys 'vcruntime140_1.dll')) -and (Test-Path (Join-Path $sys 'msvcp140.dll')) }
if (Have) { exit 0 }
Write-Host 'Ставлю Microsoft Visual C++ Runtime (нужен её мозгу и ушам)...'
try {
  if (Get-Command winget -ErrorAction SilentlyContinue) {
    winget install -e --id Microsoft.VCRedist.2015+.x64 --silent --accept-source-agreements --accept-package-agreements | Out-Host
    if (Have) { exit 0 }
  }
} catch { }
try {
  $exe = Join-Path $env:TEMP 'vc_redist.x64.exe'
  Invoke-WebRequest -UseBasicParsing -TimeoutSec 300 'https://aka.ms/vs/17/release/vc_redist.x64.exe' -OutFile $exe
  $sig = Get-AuthenticodeSignature $exe
  if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'Microsoft') { throw 'the installer is not signed by Microsoft' }
  Start-Process -FilePath $exe -ArgumentList '/install', '/passive', '/norestart' -Verb RunAs -Wait
  Remove-Item $exe -Force -ErrorAction SilentlyContinue
} catch {
  Write-Host "  не вышло: $($_.Exception.Message)"
}
if (Have) { exit 0 } else { exit 1 }
