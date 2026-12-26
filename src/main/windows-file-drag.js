'use strict';

const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');

// Dedicated STA host: OLE drag must run on a Windows message-loop thread.
// Start it ahead of the gesture, and keep the Electron UI thread available.
const script = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$control = New-Object System.Windows.Forms.Control
$null = $control.Handle
[Console]::WriteLine('ready')
while ($line = [Console]::ReadLine()) {
  try {
    $job = ConvertFrom-Json ([System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($line)))
    $files = New-Object System.Collections.Specialized.StringCollection
    foreach ($file in $job.files) { [void]$files.Add([string]$file) }
    $data = New-Object System.Windows.Forms.DataObject
    $data.SetFileDropList($files)
    if ($job.link) {
      $data.SetText([string]$job.link)
      $urlBytes = [Text.Encoding]::Unicode.GetBytes([string]$job.link + [char]0)
      $data.SetData('UniformResourceLocatorW', $false, [IO.MemoryStream]::new($urlBytes))
    }
    $preferred = if ($job.copy) { 1 } else { 2 }
    $data.SetData('Preferred DropEffect', $false, [System.IO.MemoryStream]::new([BitConverter]::GetBytes([int]$preferred)))
    $allowed = [System.Windows.Forms.DragDropEffects]::Copy -bor [System.Windows.Forms.DragDropEffects]::Move
    $result = $control.DoDragDrop($data, $allowed)
    $effect = if ($result -band 2) { 'move' } elseif ($result -band 1) { 'copy' } else { 'none' }
    $performed = $data.GetData('Performed DropEffect')
    $confirmedMove = $false
    if ($performed -is [System.IO.MemoryStream]) {
      $performed.Position = 0
      $confirmedMove = ($performed.ReadByte() -band 2) -ne 0
    }
    [Console]::WriteLine((@{effect=$effect;confirmedMove=$confirmedMove} | ConvertTo-Json -Compress))
  } catch {
    [Console]::WriteLine((@{effect='none';error=$_.Exception.Message} | ConvertTo-Json -Compress))
  }
}
$control.Dispose()
`;

let child, ready = false, pending;

function start() {
  if (process.platform !== 'win32' || child) return;
  const host = child = spawn('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-STA',
    '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64'),
  ], {
    windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'],
  });
  const lines = createInterface({ input: host.stdout });
  lines.on('line', line => {
    if (line === 'ready') { ready = true; return; }
    if (!pending) return;
    let result;
    try { result = JSON.parse(line); } catch { return; }
    const resolve = pending;
    pending = null;
    resolve(result);
  });
  const ended = () => {
    if (child !== host) return;
    child = null;
    ready = false;
    lines.close();
    const resolve = pending;
    pending = null;
    resolve?.({ effect: 'none' });
  };
  host.on('error', ended);
  host.on('exit', ended);
  host.stdin.on('error', ended);
}

function drag(files, copy, link) {
  if (!child) start();
  if (!ready || pending) return null;
  return new Promise(resolve => {
    pending = resolve;
    child.stdin.write(Buffer.from(JSON.stringify({ files, copy, link }), 'utf8').toString('base64') + '\n');
  });
}

function stop() { child?.kill(); }

module.exports = { start, drag, stop };
