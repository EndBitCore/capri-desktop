'use strict';

// What she knows of your PC from the start: its drives (letters, names, space), where your folders really are
// (Desktop, Documents, Downloads… also when moved to D: or to OneDrive), Windows, your account. Read once at
// launch and every few minutes after, and put in her prompt: she doesn't have to guess "C:\Users\…\Downloads"
// or look for the D: drive before doing what you asked.

const os = require('node:os');
const { ps } = require('./doctor');

const WIN = process.platform === 'win32';
const EVERY_MS = 30 * 60 * 1000;

const SCRIPT = `$sh = New-Object -ComObject Shell.Application
$folder = { param($n) try { $sh.NameSpace("shell:$n").Self.Path } catch { $null } }
$os = Get-CimInstance Win32_OperatingSystem
[ordered]@{
  os = "$($os.Caption) $($os.Version)"
  pc = $env:COMPUTERNAME
  user = $env:USERNAME
  home = $env:USERPROFILE
  onedrive = $env:OneDrive
  folders = [ordered]@{
    Desktop = & $folder 'Desktop'; Documents = & $folder 'Personal'; Downloads = & $folder 'Downloads'
    Pictures = & $folder 'My Pictures'; Music = & $folder 'My Music'; Videos = & $folder 'My Video'
    Screenshots = & $folder 'Screenshots'; StartMenu = & $folder 'Programs'; Startup = & $folder 'Startup'
    ProgramFiles = $env:ProgramFiles; ProgramFilesX86 = \${env:ProgramFiles(x86)}; AppData = $env:APPDATA; LocalAppData = $env:LOCALAPPDATA; Temp = $env:TEMP
  }
  drives = @(Get-CimInstance Win32_LogicalDisk | Where-Object { $_.DriveType -in 2,3,4,5 } | ForEach-Object {
    [ordered]@{ letter = $_.DeviceID; label = $_.VolumeName; kind = @{2='removable';3='disk';4='network';5='cd'}[[int]$_.DriveType]; fs = $_.FileSystem; free = [int64]$_.FreeSpace; size = [int64]$_.Size }
  })
  steam = (Get-ItemProperty 'HKCU:\\Software\\Valve\\Steam' -ErrorAction SilentlyContinue).SteamPath
} | ConvertTo-Json -Depth 4 -Compress`;

let facts = null;
let readAt = 0;
let reading = null;

const gb = (n) => `${Math.round(n / 1024 ** 3)} GB`;

/** Reads them (again, if older than a few minutes). Resolves with the facts, or null off Windows. */
function refresh(force = false) {
  if (!WIN) return Promise.resolve(null);
  if (reading) return reading;
  if (!force && facts && Date.now() - readAt < EVERY_MS) return Promise.resolve(facts);
  reading = ps(SCRIPT, 30000, { raw: true }).then((res) => {
    try {
      const f = JSON.parse(res.output);
      f.drives = [].concat(f.drives || []).filter(Boolean);
      facts = f;
      readAt = Date.now();
    } catch { /* keep the last ones */ }
    return facts;
  }).finally(() => { reading = null; });
  return reading;
}

/** Them in a few lines for her prompt (English: her prompt's language), or '' if not read yet. */
function text() {
  if (!WIN) return '';
  if (!facts || Date.now() - readAt > EVERY_MS) refresh().catch(() => {});
  if (!facts) return `THIS PC: Windows, user ${os.userInfo().username}, home ${os.homedir()}.`;
  const f = facts;
  const drives = f.drives.map((d) => `${d.letter}${d.label ? ` "${d.label}"` : ''} (${d.kind}${d.size ? `, ${gb(d.free)} free of ${gb(d.size)}` : ''})`).join('; ');
  const folders = Object.entries(f.folders || {}).filter(([, p]) => p).map(([k, p]) => `${k}=${p}`).join('; ');
  return [
    `THIS PC (known facts, use them, don't ask): ${f.pc}, ${f.os}, user ${f.user}, home ${f.home}${f.onedrive ? `, OneDrive ${f.onedrive}` : ''}.`,
    `Drives: ${drives || 'unknown'}.`,
    `Folders: ${folders}.`,
    f.steam ? `Steam: ${f.steam.replace(/\//g, '\\')}.` : '',
    'File index: every file of your folders and other drives is indexed by name AND by the text inside (Word, PDF, Excel, PowerPoint, txt…): find_files finds a file by a word of its name or a sentence in it, at once.',
  ].filter(Boolean).join('\n');
}

module.exports = { refresh, text, facts: () => facts };
