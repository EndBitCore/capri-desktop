'use strict';

// When Windows won't let a file go ("файл открыт в другой программе"): she finds out which programs hold it, the way
// Explorer's own "file in use" box does (Windows' Restart Manager), closes them like "End task" in Task Manager, and
// tries again. Used when deleting a file or folder, and when removing a program (its own processes are closed first,
// and whatever still holds its folder if the uninstaller fails).
//
// Never closed: Windows' own core processes (closing them would crash or log out the PC), the antivirus, and Capri
// herself. Explorer, when it's the one holding a file (a program's menu in it, a folder open), is restarted after.

const fs = require('node:fs');
const path = require('node:path');

const WIN = process.platform === 'win32';

// Restart Manager, from PowerShell: [Capri.Rm]::Who(files) -> the ids of the processes that have them open
const RM = `if (-not ('Capri.Rm' -as [type])) { Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Text;
namespace Capri {
  public static class Rm {
    [StructLayout(LayoutKind.Sequential)]
    struct UNIQUE { public int Pid; public System.Runtime.InteropServices.ComTypes.FILETIME Start; }
    [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
    struct INFO {
      public UNIQUE Process;
      [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 256)] public string App;
      [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 64)] public string Service;
      public int Type; public uint Status; public uint Session;
      [MarshalAs(UnmanagedType.Bool)] public bool Restartable;
    }
    [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmStartSession(out uint handle, int flags, StringBuilder key);
    [DllImport("rstrtmgr.dll")] static extern int RmEndSession(uint handle);
    [DllImport("rstrtmgr.dll", CharSet = CharSet.Unicode)] static extern int RmRegisterResources(uint handle, uint nFiles, string[] files, uint nApps, UNIQUE[] apps, uint nServices, string[] services);
    [DllImport("rstrtmgr.dll")] static extern int RmGetList(uint handle, out uint needed, ref uint count, [In, Out] INFO[] info, ref uint reasons);
    public static int[] Who(string[] files) {
      var found = new List<int>();
      uint h;
      if (files == null || files.Length == 0 || RmStartSession(out h, 0, new StringBuilder(64)) != 0) return found.ToArray();
      try {
        for (int at = 0; at < files.Length; at += 500) {
          var part = new string[Math.Min(500, files.Length - at)];
          Array.Copy(files, at, part, 0, part.Length);
          if (RmRegisterResources(h, (uint)part.Length, part, 0, null, 0, null) != 0) return found.ToArray();
        }
        uint needed = 0, count = 0, reasons = 0;
        int r = RmGetList(h, out needed, ref count, null, ref reasons);
        if (r == 234 && needed > 0) {
          var info = new INFO[needed];
          count = needed;
          if (RmGetList(h, out needed, ref count, info, ref reasons) == 0)
            for (int i = 0; i < count; i++) found.Add(info[i].Process.Pid);
        }
      } finally { RmEndSession(h); }
      return found.ToArray();
    }
  }
}
'@ }`;

// Capri-Free: closes what runs from a folder (or that .exe), and with -Locks also whatever has a file of it open.
// Prints "закрыт процесс: name" / "оставлен (системный): name" / "не закрылся: name" for each.
const FREE = `function Capri-Free([string]$Target, [int[]]$Skip = @(), [string]$SelfDir = '', [switch]$Locks, [switch]$Running) {
  $ErrorActionPreference = 'SilentlyContinue' # (the path of a system process can't be read: no red lines for that)
  if (-not $Target -or -not (Test-Path -LiteralPath $Target)) { return }
  $t = (Get-Item -LiteralPath $Target -Force).FullName.TrimEnd('\\')
  $isDir = Test-Path -LiteralPath $t -PathType Container
  $ids = @()
  $ids += @(Get-Process | Where-Object { $_.Path -and ($_.Path -eq $t -or ($isDir -and $_.Path.StartsWith($t + '\\', [StringComparison]::OrdinalIgnoreCase))) } | ForEach-Object { $_.Id })
  if (-not $Running -and ($Locks -or -not $isDir)) {
    $files = if ($isDir) { @(Get-ChildItem -LiteralPath $t -Recurse -File -Force -ErrorAction SilentlyContinue | Select-Object -First 3000 | ForEach-Object { $_.FullName }) } else { @($t) }
    if ($files.Count) { try { $ids += [Capri.Rm]::Who([string[]]$files) } catch { } }
  }
  $core = 'System','Idle','smss','csrss','wininit','winlogon','services','lsass','lsaiso','svchost','dwm','fontdrvhost','Registry','MemCompression','MsMpEng','NisSrv','SecurityHealthService','SecurityHealthSystray','spoolsv','audiodg','sihost','ctfmon','conhost','taskhostw','RuntimeBroker','StartMenuExperienceHost','ShellExperienceHost','SearchHost','TextInputHost'
  $explorer = $false
  foreach ($id in @($ids | Sort-Object -Unique)) {
    if ($id -le 4 -or $Skip -contains $id) { continue }
    $p = Get-Process -Id $id -ErrorAction SilentlyContinue
    if (-not $p) { continue }
    if ($SelfDir -and $p.Path -and $p.Path.StartsWith($SelfDir, [StringComparison]::OrdinalIgnoreCase)) { continue }
    if ($core -contains $p.ProcessName) { "оставлен (системный): $($p.ProcessName)"; continue }
    if ($p.ProcessName -eq 'explorer') { $explorer = $true }
    try { Stop-Process -Id $id -Force -ErrorAction Stop; "закрыт процесс: $($p.ProcessName)" } catch { "не закрылся: $($p.ProcessName)" }
  }
  if ($explorer) { Start-Sleep -Milliseconds 900; if (-not (Get-Process explorer -ErrorAction SilentlyContinue)) { Start-Process explorer.exe }; 'перезапущен проводник' }
  Start-Sleep -Milliseconds 400
}`;

const q = (s) => String(s).replace(/'/g, "''");

/** The PowerShell for a script of her own that calls Capri-Free (Capri herself is never closed). */
function prelude() {
  return `${RM}\n${FREE}\n$CapriSkip = @(${process.pid}); $CapriSelf = '${q(path.dirname(process.execPath))}'`;
}
/** A call of Capri-Free for this file or folder, in a script that has the prelude. */
const call = (target, { locks = false, running = false } = {}) => `Capri-Free -Target '${q(target)}' -Skip $CapriSkip -SelfDir $CapriSelf${locks ? ' -Locks' : ''}${running ? ' -Running' : ''}`;

/** What a Capri-Free printed: { killed: [names], kept: [names], failed: [names], explorer } */
function read(output) {
  const lines = String(output || '').split(/\r?\n/).map((l) => l.trim());
  const take = (re) => [...new Set(lines.map((l) => re.exec(l)?.[1]).filter(Boolean))];
  return {
    killed: take(/^закрыт процесс: (.+)$/),
    kept: take(/^оставлен \(системный\): (.+)$/),
    failed: take(/^не закрылся: (.+)$/),
    explorer: lines.includes('перезапущен проводник'),
  };
}

/** Closes what holds this file or folder (and what runs from it). { killed, kept, failed, explorer } */
async function free(target, { locks = true, running = false } = {}) {
  if (!WIN) return { killed: [], kept: [], failed: [], explorer: false };
  const { ps } = require('./doctor');
  const res = await ps(`${prelude()}\n${call(target, { locks, running })}`, 90000);
  return read(res.output);
}

// (v95) a program runs from what's being deleted (that .exe, or one inside that folder)? Windows lets a running
// program's file be MOVED (the Recycle Bin is a move on the same disk), so it used to go to the bin while the program
// went on running from there. Whatever runs from it is closed first, then it's deleted.
const RUNNABLE = /\.(exe|com|scr|dll|bat|cmd|ps1|jar|msi)$/i;
function mayRun(file) {
  try { return fs.statSync(file).isDirectory() || RUNNABLE.test(file); } catch { return false; }
}

// Electron's trashItem reports a Windows shell failure as "Operation was aborted",
// including when the shell cannot move a locked folder to the Recycle Bin.
const locked = (err) => /EBUSY|EPERM|EACCES|used by another process|being used|in use|используется|занят|access is denied|отказано в доступе|could not|failed|operation was aborted/i.test(String(err?.code || '') + String(err?.message || ''));

// As administrator (Windows asks "allow?"): read-only/system marks off, then deleted (to the Recycle Bin or for good);
// still there (owned by Windows / TrustedInstaller, no rights): ownership taken for the Administrators group, full
// rights given to it, and again. Prints GONE or LEFT.
function adminScript(file, toBin) {
  const p = q(file);
  const del = toBin
    ? `Add-Type -AssemblyName Microsoft.VisualBasic; try { if (Test-Path -LiteralPath $p -PathType Container) { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteDirectory($p, 'OnlyErrorDialogs', 'SendToRecycleBin') } else { [Microsoft.VisualBasic.FileIO.FileSystem]::DeleteFile($p, 'OnlyErrorDialogs', 'SendToRecycleBin') } } catch { }`
    : 'Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction SilentlyContinue';
  return `$ErrorActionPreference = 'SilentlyContinue'
$p = '${p}'
function Unmark { try { (Get-Item -LiteralPath $p -Force).Attributes = 'Normal' } catch { }; if (Test-Path -LiteralPath $p -PathType Container) { Get-ChildItem -LiteralPath $p -Recurse -Force | ForEach-Object { try { $_.Attributes = 'Normal' } catch { } } } }
Unmark
${del}
if (Test-Path -LiteralPath $p) {
  $dir = Test-Path -LiteralPath $p -PathType Container
  $yes = if ((Get-UICulture).TwoLetterISOLanguageName -eq 'ru') { 'Д' } else { 'Y' }
  if ($dir) { takeown /f "$p" /a /r /d $yes 2>&1 | Out-Null; icacls "$p" /grant '*S-1-5-32-544:(OI)(CI)F' /t /c /q 2>&1 | Out-Null }
  else { takeown /f "$p" /a 2>&1 | Out-Null; icacls "$p" /grant '*S-1-5-32-544:F' /c /q 2>&1 | Out-Null }
  Unmark
  ${del}
}
if (Test-Path -LiteralPath $p) { 'LEFT' } else { 'GONE' }`;
}

/** Deletes it as administrator (the Windows prompt first). { ok, declined } */
async function removeAsAdmin(file, { toBin = false } = {}) {
  protectApplication(file);
  const res = await require('./doctor').admin(adminScript(file, toBin), 5 * 60000);
  if (res.declined) return { ok: false, declined: true };
  return { ok: /GONE/.test(res.output) && !fs.existsSync(file) };
}

const denied = (err) => /EPERM|EACCES|access is denied|отказано в доступе|permission|no rights|try as administrator|still there/i.test(String(err?.code || '') + String(err?.message || ''));

function protectApplication(file) {
  const target = path.resolve(file).toLowerCase();
  const appRoot = path.resolve(__dirname, '../..').toLowerCase();
  const executable = path.resolve(process.execPath).toLowerCase();
  const contains = (parent, child) => parent === child || child.startsWith(parent + path.sep);
  if (contains(target, appRoot) || contains(appRoot, target) || contains(target, executable)) {
    throw Object.assign(new Error('Это файлы работающей Капри. Их удаление повредит приложение. Выберите другую папку.'), { code: 'CAPRI_SELF_DELETE' });
  }
}

/**
 * Deletes a file or folder (for good, or to the Recycle Bin with `trash(file)`); if Windows says it's in use, closes
 * what holds it and tries once more; if it still won't go for want of rights (and `elevate`), as administrator: Windows
 * asks you first. { ok, killed, kept, admin } — throws if it still can't (err.code 'DECLINED' when you said no).
 */
async function remove(file, { forever = false, trash, elevate = true } = {}) {
  protectApplication(file);
  const attempt = async () => {
    if (forever || !trash) fs.rmSync(file, { recursive: true, force: true, maxRetries: 2, retryDelay: 200 });
    else await trash(file);
    if (fs.existsSync(file)) throw Object.assign(new Error('still there (in use?)'), { code: 'EBUSY' });
  };
  let killed = [];
  if (WIN && mayRun(file)) {
    const pre = await free(file, { locks: false, running: true }).catch(() => null);
    if (pre?.killed.length) {
      killed = [...pre.killed];
      await new Promise((r) => setTimeout(r, 500)); // a moment for Windows to let go of their files
    }
  }
  try {
    await attempt();
    return { ok: true, killed };
  } catch (first) {
    if (!WIN) throw first;
    let err = first;
    if (locked(err)) {
      // (v68) up to three rounds: what holds it is closed, a moment for Windows to let go, again. A program that opens
      // the file again right away (a launcher, a watchdog) is closed again in the next round.
      let explorerRestarted = false;
      for (let round = 0; round < 3; round++) {
        const freed = await free(file, { locks: true });
        killed = [...new Set([...killed, ...freed.killed])];
        explorerRestarted ||= freed.explorer;
        if (!freed.killed.length && !freed.explorer) {
          if (freed.kept.length) err = Object.assign(new Error(`${err.message} (held by Windows itself: ${freed.kept.join(', ')})`), { code: err.code, kept: freed.kept });
          break;
        }
        await new Promise((r) => setTimeout(r, 700 * (round + 1)));
        try {
          await attempt();
          return { ok: true, killed, explorerRestarted };
        } catch (again) { err = again; }
      }
    }
    // no rights to it (or nothing found holding it): as administrator, after Windows asks you
    if (elevate && (denied(err) || locked(err)) && fs.existsSync(file)) {
      const r = await removeAsAdmin(file, { toBin: !forever && Boolean(trash) });
      if (r.ok) return { ok: true, killed, admin: true };
      if (r.declined) throw Object.assign(new Error('administrator rights needed: the Windows prompt was declined'), { code: 'DECLINED' });
      throw Object.assign(new Error(`${err.message} (even as administrator it stayed: Windows protects it, or it is in use by the system)`), { code: 'PROTECTED' });
    }
    throw err;
  }
}

module.exports = { free, remove, removeAsAdmin, adminScript, prelude, call, read, RM, FREE, locked };
