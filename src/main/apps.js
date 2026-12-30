'use strict';

// Closing an app when you ask her to (chat.js), after you've confirmed with a click. The apps with
// a window, by name; closing one the way its own close button does (it can still ask you to save),
// and only if you ask again, forcing it. Windows only.

const { execFile, spawn } = require('node:child_process');

// never these: the desktop itself, Windows' own pieces, her (Capri), Claude (she watches it) and
// Ollama (she talks through it)
const KEEP = new Set([
  'explorer', 'applicationframehost', 'textinputhost', 'shellexperiencehost', 'startmenuexperiencehost',
  'searchhost', 'searchapp', 'lockapp', 'dwm', 'capri', 'electron', 'claude', 'codex', 'ollama', 'ollama app',
]);

// --- PowerShell, kept running ----------------------------------------------------------------------
// Starting powershell.exe and compiling her bits of Windows code (Add-Type) took 1-2 s for every key she pressed,
// every click, every look at the Recycle Bin. Up to two PowerShells take her scripts one after the
// other: Windows code is compiled once, a script runs in milliseconds. One stuck past its time is killed and
// a fresh one takes its place.

const HOST = `
$ErrorActionPreference = 'Continue'; $ProgressPreference = 'SilentlyContinue'
[Console]::OutputEncoding = [Text.Encoding]::UTF8; [Console]::InputEncoding = [Text.Encoding]::UTF8
while ($true) {
  $line = [Console]::In.ReadLine(); if ($null -eq $line) { break }
  $parts = $line.Split(' '); $id = $parts[0]; $merge = $parts[1] -eq '1'
  $src = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($parts[2]))
  $ok = 1
  try {
    Set-Location -LiteralPath $HOME
    $global:LASTEXITCODE = 0
    if ($merge) { $out = & ([scriptblock]::Create($src)) 2>&1 | Out-String -Width 400 }
    else { $out = & ([scriptblock]::Create($src)) 2>$null | Out-String -Width 4096 }
    if ($merge -and $global:LASTEXITCODE) { $ok = 0 }
  } catch { $ok = 0; $out = ($_ | Out-String) }
  [Console]::Out.WriteLine("@@capri $id $ok " + [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes([string]$out)))
  [Console]::Out.Flush()
}`;
const POOL = 2;
const EXTRA_HOST_IDLE_MS = 5 * 60_000;
const hosts = []; // { child, busy, buffer, waiting: { id, resolve, reject, timer } }
const queue = [];
let nextId = 1;
let failedStarts = 0;
let retryAfter = 0;
let stopping = false;

function rejectQueued(error) {
  for (const job of queue.splice(0)) job.reject(error);
}

// Keep one warm host for input and periodic checks. The extra process is only
// needed for overlapping jobs and can exit cleanly at the next stdin read.
function releaseExtraHostLater(host) {
  if (hosts.length < 2 || hosts[0] === host || stopping) return;
  host.idleTimer = setTimeout(() => {
    const index = hosts.indexOf(host);
    if (index <= 0 || host.busy || host.waiting || queue.length || stopping) return;
    hosts.splice(index, 1);
    host.child.stdin.end();
  }, EXTRA_HOST_IDLE_MS);
  host.idleTimer.unref();
}

function startHost() {
  const child = spawn('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', Buffer.from(HOST, 'utf16le').toString('base64')], { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
  const host = { child, busy: false, buffer: '', waiting: null, replied: false };
  child.stdout.setEncoding('utf8');
  child.stdout.on('data', (d) => {
    host.buffer += d;
    let nl;
    while ((nl = host.buffer.indexOf('\n')) >= 0) {
      const line = host.buffer.slice(0, nl).trim();
      host.buffer = host.buffer.slice(nl + 1);
      // trim() removes the final separator when a successful command has no stdout.
      const m = /^@@capri (\d+) ([01])(?: (\S*))?$/.exec(line);
      if (!m || !host.waiting || Number(m[1]) !== host.waiting.id) continue;
      const w = host.waiting;
      host.replied = true;
      failedStarts = 0;
      host.waiting = null;
      host.busy = false;
      clearTimeout(w.timer);
      const out = Buffer.from(m[3] || '', 'base64').toString('utf8').trim();
      if (m[2] === '1') w.resolve(out); else w.reject(Object.assign(new Error(out || 'PowerShell error'), { output: out }));
      pump();
      if (!host.busy) releaseExtraHostLater(host);
    }
  });
  child.stderr.on('data', () => {}); // errors of a script: not ours to show
  child.stdin.on('error', () => {});
  const ended = (error) => {
    clearTimeout(host.idleTimer);
    const i = hosts.indexOf(host);
    if (i < 0) return;
    hosts.splice(i, 1);
    if (host.waiting) {
      clearTimeout(host.waiting.timer);
      host.waiting.reject(error);
      host.waiting = null;
    }
    if (!stopping && !host.replied && ++failedStarts >= POOL) {
      retryAfter = Date.now() + 15000;
      rejectQueued(error);
    }
    pump();
  };
  child.once('exit', () => ended(Object.assign(new Error('the PowerShell session ended (exit?)'), { output: '' })));
  child.once('error', ended);
  hosts.push(host);
  return host;
}

function pump() {
  if (stopping || Date.now() < retryAfter) return;
  while (queue.length) {
    let host = hosts.find((h) => !h.busy && h.child.exitCode === null);
    if (!host && hosts.length < POOL) host = startHost();
    if (!host) return;
    const job = queue.shift();
    clearTimeout(host.idleTimer);
    host.busy = true;
    host.waiting = job;
    job.timer = setTimeout(() => {
      if (host.waiting !== job) return;
      host.waiting = null;
      job.reject(Object.assign(new Error(`timed out after ${Math.round(job.timeout / 1000)} s`), { killed: true, output: '' }));
      try { host.child.kill(); } catch { /* gone */ }
    }, job.timeout);
    host.child.stdin.write(`${job.id} ${job.merge ? 1 : 0} ${Buffer.from(String(job.script), 'utf8').toString('base64')}\n`);
  }
}

/** A script in her PowerShell: its output (trimmed); rejects on an error or after `timeout` ms.
 *  merge: errors in the output too, and a failing exit code rejects (for commands the user sees). */
function powershell(script, timeout = 15000, { merge = false, interactive = false } = {}) {
  if (process.platform !== 'win32') return Promise.reject(new Error('only on Windows'));
  if (stopping || Date.now() < retryAfter) return Promise.reject(new Error('the PowerShell session is unavailable'));
  return new Promise((resolve, reject) => {
    const job={ id: nextId++, script, timeout, merge, resolve, reject, interactive };
    const index=interactive?queue.findIndex(item=>!item.interactive):-1;
    if(index<0)queue.push(job);else queue.splice(index,0,job);
    pump();
  });
}

/** Her PowerShells closed (she's quitting). */
function stopPowershell() {
  stopping = true;
  rejectQueued(new Error('the PowerShell session ended'));
  for (const h of [...hosts]) { try { h.child.kill(); } catch { /* gone */ } }
}

/** One started ahead, so her first key press or click doesn't wait for it. */
function warmPowershell() {
  if (process.platform === 'win32' && !hosts.length) powershell('"ok"', 20000).catch(() => {});
}

// [{ name, process, ids }]: one per program with a window open ("AM Music", "Discord"...)
async function list() {
  if (process.platform !== 'win32') return [];
  const out = await powershell(
    'Get-Process | Where-Object { $_.MainWindowHandle -ne 0 -and $_.MainWindowTitle } | '
    + 'ForEach-Object { [pscustomobject]@{ id = $_.Id; name = $_.ProcessName; label = $_.Description } } | '
    + 'ConvertTo-Json -Compress',
  );
  const rows = [].concat(out ? JSON.parse(out) : []);
  const apps = new Map();
  for (const { id, name, label } of rows) {
    if (id === process.pid || KEEP.has(name.toLowerCase())) continue;
    const app = apps.get(name) || { name, process: name, label: label || '', ids: [] };
    app.ids.push(id);
    apps.set(name, app);
  }
  return [...apps.values()];
}

const simple = (text) => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// The open app that `wanted` names, by its name or its description ("am music", "YouTube Music").
async function find(wanted) {
  const key = simple(wanted);
  if (key.length < 2) return null;
  const apps = await list();
  const score = (app) => {
    const names = [simple(app.name), simple(app.label)].filter(Boolean);
    if (names.includes(key)) return 3;
    if (names.some((n) => n.startsWith(key) || key.startsWith(n))) return 2;
    if (key.length >= 3 && names.some((n) => n.includes(key) || key.includes(n))) return 1;
    return 0;
  };
  const best = apps.map((app) => [score(app), app]).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0])[0];
  return best ? best[1] : null;
}

// Closes it like its close button would; `force` ends it outright (unsaved work is lost).
// Resolves with what's left: { running } (true when it stayed open, or hid in the tray).
async function close(name, { force = false } = {}) {
  const app = (await list()).find((a) => a.process === name);
  if (!app) return { running: false, closed: false };
  const ids = app.ids.join(',');
  const out = await powershell(force
    ? `Stop-Process -Id ${ids} -Force -ErrorAction SilentlyContinue; Start-Sleep -Milliseconds 600; `
      + `@(Get-Process -Id ${ids} -ErrorAction SilentlyContinue).Count`
    : `foreach ($p in @(Get-Process -Id ${ids} -ErrorAction SilentlyContinue)) { [void]$p.CloseMainWindow() }; `
      + 'Start-Sleep -Milliseconds 2500; '
      + `@(Get-Process -Name '${name.replace(/'/g, "''")}' -ErrorAction SilentlyContinue).Count`);
  const remaining = /^\d+$/.test(out.trim()) ? Number(out) : null;
  return { running: remaining > 0, closed: remaining === 0 };
}

// --- "End task" in Task Manager: the process killed at once, no saving, no asking it to close --------------------
// Names said aloud or typed in Russian: the program's process name.
const PROC_ALIAS = {
  хром: 'chrome', гугл: 'chrome', 'гугл хром': 'chrome', дискорд: 'discord', стим: 'steam', телеграм: 'telegram', телега: 'telegram',
  ворд: 'winword', word: 'winword', эксель: 'excel', повер: 'powerpnt', powerpoint: 'powerpnt', блокнот: 'notepad', проводник: 'explorer',
  яндекс: 'browser', 'яндекс браузер': 'browser', опера: 'opera', эдж: 'msedge', edge: 'msedge', фаерфокс: 'firefox', файрфокс: 'firefox',
  спотифай: 'spotify', вскод: 'code', 'вс код': 'code', vscode: 'code', обс: 'obs64', obs: 'obs64', зум: 'zoom', скайп: 'skype',
  ватсап: 'whatsapp', вайбер: 'viber', эпик: 'epicgameslauncher', роблокс: 'robloxplayerbeta', майнкрафт: 'javaw', minecraft: 'javaw',
  кс: 'cs2', дота: 'dota2', 'диспетчер задач': 'taskmgr', калькулятор: 'calculatorapp', пейнт: 'mspaint', paint: 'mspaint', вlc: 'vlc', влц: 'vlc',
};
// never these: Windows itself would fall over (or she would)
const NEVER_KILL = /^(?:system|idle|smss|csrss|wininit|winlogon|services|lsass|lsaiso|svchost|dwm|fontdrvhost|registry|memory compression|secure system|sihost|ctfmon|audiodg|conhost|capri|electron)$/i;
const LAT = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch', ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya' };

/** Which process a name means: 'chrome' for "хром", the name itself otherwise (Cyrillic spelled out in Latin too). */
function processNames(name) {
  const said = String(name || '').toLowerCase().replace(/\.exe$/i, '').replace(/[«»"']/g, '').trim();
  const out = new Set();
  if (PROC_ALIAS[said]) out.add(PROC_ALIAS[said]);
  if (said) out.add(said.replace(/\s+/g, ''));
  if (/[а-яё]/.test(said)) out.add([...said.replace(/\s+/g, '')].map((ch) => LAT[ch] ?? ch).join(''));
  return [...out].filter((n) => n.length >= 2);
}

/** Kills every process of that program (by process name, or by its window title), like "End task". */
async function kill(name) {
  const names = processNames(name);
  if (!names.length) return { ok: false, error: 'kill what?' };
  const list = names.map((n) => `'${n.replace(/'/g, "''")}'`).join(',');
  const out = await powershell(`$names = @(${list}); $me = $PID
$ps = @(Get-Process | Where-Object { $p = $_; $_.Id -ne $me -and ($names | Where-Object { $p.ProcessName -like $_ -or $p.ProcessName -like ($_ + '*') -or ($p.MainWindowTitle -and $p.MainWindowTitle -like ('*' + $_ + '*')) }) })
$ps = @($ps | Where-Object { $_.ProcessName -notmatch '${NEVER_KILL.source.replace(/'/g, "''")}' })
$killed = @($ps | ForEach-Object { $_.ProcessName } | Sort-Object -Unique)
$ps | Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Milliseconds 400
$left = @($ps | Where-Object { Get-Process -Id $_.Id -ErrorAction SilentlyContinue }).Count
"$($killed -join ',')|$($ps.Count)|$left"`, 20000);
  const [killedNames = '', count = '0', left = '0'] = String(out).trim().split('\n').pop().split('|');
  if (!Number(count)) return { ok: false, error: `no process like "${name}" is running` };
  if (Number(left)) return { ok: false, error: `${left} of them would not die (run as admin for those)`, killed: killedNames };
  return { ok: true, killed: killedNames, processes: Number(count) };
}

module.exports = { list, find, close, kill, processNames, powershell, stopPowershell, warmPowershell };
