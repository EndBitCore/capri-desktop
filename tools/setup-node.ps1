# Node.js for Capri on a clean PC, with no admin rights and no winget needed: the current Node 22 LTS, portable,
# into %LOCALAPPDATA%\Capri\node (checked against nodejs.org's own SHA-256 list). nodejs.org first, then a mirror.
# Prints the folder with node.exe on success; exit code 1 on failure.
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$ProgressPreference = 'SilentlyContinue' # the progress bar makes Invoke-WebRequest many times slower on PowerShell 5
$dest = Join-Path $env:LOCALAPPDATA 'Capri'
$target = Join-Path $dest 'node'
if (Test-Path (Join-Path $target 'node.exe')) { Write-Output $target; exit 0 }
New-Item -ItemType Directory -Force $dest | Out-Null
$arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } else { 'x64' }
foreach ($base in @('https://nodejs.org/dist/latest-v22.x/', 'https://registry.npmmirror.com/-/binary/node/latest-v22.x/', 'https://npmmirror.com/mirrors/node/latest-v22.x/')) {
  try {
    Write-Host "Node.js: $base"
    $sums = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 30 ($base + 'SHASUMS256.txt')).Content
    if ($sums -is [byte[]]) { $sums = [Text.Encoding]::UTF8.GetString($sums) }
    $line = ($sums -split "`n" | Where-Object { $_ -match "node-v[\d.]+-win-$arch\.zip\s*$" } | Select-Object -First 1)
    if (-not $line) { throw 'no Windows build listed' }
    $sha, $name = $line.Trim() -split '\s+'
    $zip = Join-Path $env:TEMP $name
    Invoke-WebRequest -UseBasicParsing -TimeoutSec 600 ($base + $name) -OutFile $zip
    if ((Get-FileHash $zip -Algorithm SHA256).Hash -ine $sha) { Remove-Item $zip -Force; throw 'checksum mismatch' }
    $unpacked = Join-Path $dest ($name -replace '\.zip$', '')
    if (Test-Path $unpacked) { Remove-Item -Recurse -Force $unpacked }
    Expand-Archive -LiteralPath $zip -DestinationPath $dest -Force
    Remove-Item $zip -Force
    if (Test-Path $target) { Remove-Item -Recurse -Force $target }
    Rename-Item $unpacked 'node'
    Write-Output $target
    exit 0
  } catch {
    Write-Host "  не вышло: $($_.Exception.Message)"
  }
}
exit 1
