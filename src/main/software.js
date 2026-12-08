'use strict';

// Programs in and out: installed with winget (Windows' own package manager), removed the way Windows removes
// them (winget, else the program's own uninstaller, else a Store app's package). Each job runs in a console
// window you can see (so "открой cmd и удали edge" shows it happening), and its result is checked afterwards:
// she says it's done only if the program really is there, or really gone.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { ps } = require('./doctor');
const { sound } = require('./launch');

const WIN = process.platform === 'win32';

// the programs people ask for most, by the names they say them: [what you say, winget id, its name]
const KNOWN = [
  [/^(?:google ?)?chrome$|^(?:гугл ?)?хром$|^гугл$/, 'Google.Chrome', 'Google Chrome'],
  [/^(?:mozilla ?)?firefox$|^(?:мозилл?а ?)?(?:фаерфокс|файрфокс)$|^мозилл?а$/, 'Mozilla.Firefox', 'Firefox'],
  [/^(?:microsoft ?)?edge$|^(?:майкрософт ?)?(?:эдж|едж|эйдж)$/, 'Microsoft.Edge', 'Microsoft Edge'],
  [/^(?:yandex|яндекс)(?: ?(?:browser|браузер))?$/, 'Yandex.Browser', 'Yandex'],
  [/^opera(?: gx)?$|^опера(?: gx| джи икс)?$/, 'Opera.Opera', 'Opera'],
  [/^brave$|^брейв$/, 'Brave.Brave', 'Brave'],
  [/^discord$|^дискорд$|^дс$/, 'Discord.Discord', 'Discord'],
  [/^telegram$|^телеграм$|^телега$|^тг$/, 'Telegram.TelegramDesktop', 'Telegram'],
  [/^steam$|^стим$/, 'Valve.Steam', 'Steam'],
  [/^epic(?: games)?(?: launcher)?$|^эпик(?: геймс)?$/, 'EpicGames.EpicGamesLauncher', 'Epic Games Launcher'],
  [/^spotify$|^спотифай$/, 'Spotify.Spotify', 'Spotify'],
  [/^vlc$|^влц$|^влс$/, 'VideoLAN.VLC', 'VLC'],
  [/^7 ?-?zip$|^7 ?зип$|^севен ?зип$/, '7zip.7zip', '7-Zip'],
  [/^winrar$|^винрар$/, 'RARLab.WinRAR', 'WinRAR'],
  [/^obs(?: studio)?$|^обс$/, 'OBSProject.OBSStudio', 'OBS Studio'],
  [/^zoom$|^зум$/, 'Zoom.Zoom', 'Zoom'],
  [/^(?:visual studio code|vs ?code|vscode|вс ?код)$/, 'Microsoft.VisualStudioCode', 'Visual Studio Code'],
  [/^notepad\+\+$|^нотпад ?плюс ?плюс$/, 'Notepad++.Notepad++', 'Notepad++'],
  [/^python$|^питон$/, 'Python.Python.3.12', 'Python'],
  [/^node(?:\.?js)?$|^нод(?: ?джс)?$/, 'OpenJS.NodeJS.LTS', 'Node.js'],
  [/^git$|^гит$/, 'Git.Git', 'Git'],
  [/^qbittorrent$|^кубиторрент$|^торрент$/, 'qBittorrent.qBittorrent', 'qBittorrent'],
  [/^anydesk$|^энидеск$/, 'AnyDeskSoftwareGmbH.AnyDesk', 'AnyDesk'],
  [/^teamviewer$|^тимвьюв?ер$/, 'TeamViewer.TeamViewer', 'TeamViewer'],
  [/^whatsapp$|^(?:вотсап|ватсап|воцап)$/, '9NKSQGP7F2NH', 'WhatsApp'],
  [/^powertoys$|^пауэр ?тойс$/, 'Microsoft.PowerToys', 'PowerToys'],
  [/^paint\.?net$|^паинт нет$/, 'dotPDN.PaintDotNet', 'Paint.NET'],
  [/^gimp$|^гимп$/, 'GIMP.GIMP', 'GIMP'],
  [/^blender$|^блендер$/, 'BlenderFoundation.Blender', 'Blender'],
  [/^audacity$|^аудасити$/, 'Audacity.Audacity', 'Audacity'],
  [/^minecraft(?: launcher)?$|^майнкрафт$/, 'Mojang.MinecraftLauncher', 'Minecraft Launcher'],
  [/^roblox$|^роблокс$/, 'Roblox.Roblox', 'Roblox'],
  [/^(?:battle\.?net|батл ?нет)$/, 'Blizzard.BattleNet', 'Battle.net'],
  [/^(?:ea(?: app| desktop)?|еа)$/, 'ElectronicArts.EADesktop', 'EA app'],
  [/^(?:ubisoft(?: connect)?|юбисофт)$/, 'Ubisoft.Connect', 'Ubisoft Connect'],
  [/^libreoffice$|^либре ?офис$/, 'TheDocumentFoundation.LibreOffice', 'LibreOffice'],
  [/^(?:everything|эвритинг)$/, 'voidtools.Everything', 'Everything'],
  [/^(?:msi )?afterburner$|^афтербернер$/, 'Guru3D.Afterburner', 'MSI Afterburner'],
  [/^cpu-?z$|^цпу ?з$/, 'CPUID.CPU-Z', 'CPU-Z'],
  [/^(?:teams|microsoft teams|тимс)$/, 'Microsoft.Teams', 'Microsoft Teams'],
  [/^(?:skype|скайп)$/, 'Microsoft.Skype', 'Skype'],
  [/^(?:java|джава|ява)$/, 'Oracle.JavaRuntimeEnvironment', 'Java'],
  [/^(?:onedrive|ван ?драйв|уан ?драйв)$/, 'Microsoft.OneDrive', 'OneDrive'],
];

/** What you said, as a program's name: "браузер edge" -> "edge", "программу дискорд" -> "дискорд". */
function cleanName(text) {
  return String(text || '').toLowerCase()
    .replace(/[«»"'“”.!?]+$/g, '').replace(/[«»"'“”]/g, '')
    .replace(/(?<![\p{L}])(?:программ[ауы]?|приложени[ея]|прогу|утилит[уы]|браузер|the|app|program|application|с (?:моего |этого )?(?:пк|компа|компьютера)|из (?:системы|windows|винды)|полностью|насовсем|пожалу[йи]ста|please|мне|себе)(?![\p{L}])/gu, ' ')
    .replace(/\s+/g, ' ').trim();
}

/** A program you named, if it's one she knows: { id, name }. */
function known(text) {
  const said = cleanName(text);
  const hit = KNOWN.find(([re]) => re.test(said));
  return hit ? { id: hit[1], name: hit[2] } : null;
}

const isEdge = (text) => known(text)?.id === 'Microsoft.Edge';

// A visible console window running a PowerShell script (as administrator if asked: Windows' own prompt), what it
// printed kept in a file. { ok, exitCode, output, declined }
async function consoleJob(title, script, { asAdmin = false, timeout = 40 * 60000 } = {}) {
  if (!WIN) return { ok: false, output: 'only on Windows' };
  const id = `${process.pid}-${Date.now()}`;
  const file = path.join(os.tmpdir(), `capri-job-${id}.ps1`);
  const out = path.join(os.tmpdir(), `capri-job-${id}.txt`);
  const q = (s) => s.replace(/'/g, "''");
  const body = [
    '[Console]::OutputEncoding = [Text.Encoding]::UTF8',
    "$ProgressPreference = 'SilentlyContinue'",
    `$Host.UI.RawUI.WindowTitle = 'Capri — ${q(title)}'`,
    `Write-Host 'Capri: ${q(title)}' -ForegroundColor Magenta`,
    '$global:CapriCode = 0',
    `& {\n${script}\n} *>&1 | Tee-Object -FilePath '${q(out)}'`,
    "Write-Host ''",
    "if ($global:CapriCode -eq 0) { Write-Host 'Готово.' -ForegroundColor Green } else { Write-Host \"Не вышло (код $global:CapriCode).\" -ForegroundColor Red }",
    // the window stays a moment so the result can be read (longer when it failed); she answers only once it closes
    'if ($global:CapriCode -eq 0) { Start-Sleep -Milliseconds 1200 } else { Start-Sleep -Seconds 6 }',
    'exit $global:CapriCode',
  ].join('\r\n');
  fs.writeFileSync(file, `﻿${body}`, 'utf8');
  const verb = asAdmin ? '-Verb RunAs ' : '';
  // waited for itself only (WaitForExit), not with -Wait: that one also waits for whatever the job started and left
  // running (Edge's setup leaves its updater behind), and she would think forever
  const launcher = `try { $p = Start-Process powershell.exe ${verb}-PassThru -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-File','"${q(file)}"'); $null = $p.Handle; $p.WaitForExit(); "EXIT:$($p.ExitCode)" } catch { "DECLINED" }`;
  try {
    const res = await ps(launcher, timeout);
    if (/DECLINED/.test(res.output)) return { ok: false, declined: true, output: 'the user said no to administrator rights (Windows prompt)' };
    let text = '';
    try { text = fs.readFileSync(out, 'utf8').replace(/^﻿/, '').replace(/\u0000/g, '').trim(); } catch { /* nothing printed */ }
    const code = Number(/EXIT:(-?\d+)/.exec(res.output)?.[1] ?? 1);
    // winget draws its progress bars with lots of lines: only the end of what it printed matters
    const tail = text.split(/\r?\n/).filter((l) => l.trim() && !/^[\s█▒░|\\/-]+$|^\s*[\d.]+\s*[KMG]?B\s*\/|^\s*\d+%/.test(l)).slice(-25).join('\n');
    return { ok: res.ok && code === 0, exitCode: code, output: tail || '(no output)', full: text };
  } finally {
    fs.rmSync(file, { force: true });
    fs.rmSync(out, { force: true });
  }
}

// --- what's installed ----------------------------------------------------------------------------------

const PROGRAMS = `$k = 'HKLM:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKLM:\\Software\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*','HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\*'
$a = @(Get-ItemProperty $k -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -and $_.SystemComponent -ne 1 -and -not $_.ParentKeyName } | ForEach-Object { [pscustomobject]@{ id = [string]$_.PSPath; bytes = [double]$_.EstimatedSize * 1024; publisher = [string]$_.Publisher; version = [string]$_.DisplayVersion; name = [string]$_.DisplayName; uninstall = [string]$_.UninstallString; quiet = [string]$_.QuietUninstallString; kind = 'program'; folder = [string]$_.InstallLocation; icon = [string]$_.DisplayIcon } })
$b = @(Get-AppxPackage -ErrorAction SilentlyContinue | Where-Object { -not $_.IsFramework -and $_.SignatureKind -ne 'System' } | ForEach-Object { [pscustomobject]@{ id = [string]$_.PackageFullName; bytes = 0; publisher = [string]$_.Publisher; version = [string]$_.Version; name = [string]$_.Name; uninstall = [string]$_.PackageFullName; quiet = ''; kind = 'store'; folder = [string]$_.InstallLocation; icon = '' } })
@($a + $b) | ConvertTo-Json -Compress`;

async function programs(strict = false) {
  const res = await ps(PROGRAMS, 60000, { raw: true });
  if (strict && !res.ok) throw new Error(res.output || 'Не удалось прочитать список Windows');
  try {
    const list = JSON.parse(res.output);
    return (Array.isArray(list) ? list : [list]).filter((p) => p && p.name);
  } catch (error) {
    if (strict) throw error;
    return [];
  }
}

/** The installed program you mean, by name (any of its words, or how it sounds): the best one, or null. */
function pick(list, text) {
  const k = known(text);
  const said = cleanName(text);
  const wants = [...new Set([said, k?.name?.toLowerCase(), k?.id?.split('.').pop()?.toLowerCase()].filter(Boolean))];
  const score = (p) => {
    const n = p.name.toLowerCase();
    let best = 0;
    for (const w of wants) {
      if (n === w) best = Math.max(best, 100);
      else if (n.startsWith(w)) best = Math.max(best, 80);
      else if (new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'iu').test(n)) best = Math.max(best, 60);
      else if (w.length >= 4 && sound(w).length >= 3 && sound(n.replace(/[^\p{L}\s]/gu, '')).includes(sound(w))) best = Math.max(best, 40);
    }
    // the program itself before its updater, helper or language pack
    if (best && /update|updater|helper|runtime|webview|language|pack|redistributable|service/i.test(n)) best -= 30;
    if (best && p.kind === 'store') best -= 5;
    return best - n.length / 100;
  };
  const ranked = list.map((p) => ({ p, s: score(p) })).filter((x) => x.s > 10).sort((a, b) => b.s - a.s);
  return ranked[0]?.p || null;
}

/** Safe inventory matches: aliases are expanded, but only exact names/IDs or substrings match. */
function matchingPrograms(list, query) {
  const said = cleanName(query).toLocaleLowerCase();
  if (!said) return list;
  const alias = known(query);
  const terms = [...new Set([said, alias?.name.toLocaleLowerCase(), alias?.id.toLocaleLowerCase()].filter(Boolean))];
  return list.filter(p => {
    const values = [String(p.name || '').toLocaleLowerCase(), String(p.id || '').toLocaleLowerCase()];
    return terms.some(term => values.some(value => value === term || value.includes(term)));
  });
}

// --- installing ------------------------------------------------------------------------------------------

/** winget's search, read: [{ name, id }] (its table, whatever the language of its headers). */
async function search(text) {
  const q = cleanName(text).replace(/'/g, "''");
  const res = await ps(`winget search '${q}' --accept-source-agreements --disable-interactivity 2>&1 | Out-String -Width 400`, 90000);
  const lines = res.output.split(/\r?\n/);
  const start = lines.findIndex((l) => /^-{10,}/.test(l.trim()));
  if (start < 0) return [];
  const found = [];
  for (const line of lines.slice(start + 1)) {
    const words = line.trim().split(/\s+/);
    // the id: the first word like Publisher.Name (a version starts with a digit), or a Store id
    const at = words.findIndex((w, i) => i > 0 && (/^[A-Za-z][\w+-]*(?:\.[\w+-]+)+$/.test(w) || /^[0-9A-Z]{12}$/.test(w)));
    if (at > 0) found.push({ name: words.slice(0, at).join(' '), id: words[at] });
  }
  return found;
}

const hasWinget = async () => /\d/.test((await ps('winget --version', 20000)).output);

/** Installs a program by name: { ok, name, id, output } */
async function install(text) {
  if (!WIN) return { ok: false, error: 'only on Windows' };
  const noWinget = { ok: false, error: 'winget (App Installer) is not on this PC: install "App Installer" from the Microsoft Store, or download the program from its site' };
  let target = known(text);
  // a program she knows by name goes straight to its install (winget --version first cost 1-2 s for nothing)
  if (!target && !(await hasWinget())) return noWinget;
  if (!target) {
    const said = cleanName(text);
    const results = await search(said);
    if (!results.length) return { ok: false, error: `winget found nothing called "${said}"` };
    const exact = results.find((r) => r.name.toLowerCase() === said) || results.find((r) => r.name.toLowerCase().startsWith(said));
    target = exact || results[0];
    if (!exact && results.length > 1) target.others = results.slice(1, 5).map((r) => `${r.name} (${r.id})`);
  }
  const src = /^[0-9A-Z]{12}$/.test(target.id) ? ' --source msstore' : '';
  const job = await consoleJob(`установка ${target.name}`, [
    `winget install --id '${target.id}' -e${src} --accept-package-agreements --accept-source-agreements --disable-interactivity --silent`,
    '$global:CapriCode = $LASTEXITCODE',
    // already there: not an error
    'if ($global:CapriCode -eq -1978335189) { $global:CapriCode = 0; Write-Host "Уже установлено." }',
  ].join('\n'));
  // exit code 0 is the answer: the slow look through everything installed is only for a job that said it failed
  let there = job.ok;
  if (!there) {
    if (target.id && !(await hasWinget())) return noWinget;
    there = Boolean(pick(await programs(), target.name)) || /\d/.test((await ps(`winget list --id '${target.id}' -e --accept-source-agreements --disable-interactivity | Select-String '${target.id.replace(/'/g, "''")}'`, 60000)).output);
  }
  return { ok: job.ok || there, installed: there, name: target.name, id: target.id, exitCode: job.exitCode, output: job.output, ...(target.others && { others: target.others }) };
}

// --- removing ------------------------------------------------------------------------------------------

// Edge isn't meant to go (Windows keeps it): its own setup told to force it, as administrator, with what lets it
// (Microsoft's own switch for it, and the file its uninstaller looks for). WebView2, which apps use, stays.
const EDGE = `Get-Process msedge -ErrorAction SilentlyContinue | Stop-Process -Force
reg add 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdateDev' /v AllowUninstall /t REG_DWORD /d 1 /f | Out-Null
$sys = Join-Path $env:SystemRoot 'SystemApps\\Microsoft.MicrosoftEdge_8wekyb3d8bbwe'
$fake = Join-Path $sys 'MicrosoftEdge.exe'
$made = $false
if (-not (Test-Path $fake)) { New-Item -ItemType Directory -Force $sys | Out-Null; New-Item -ItemType File -Force $fake | Out-Null; $made = $true }
$setup = Get-ChildItem "\${env:ProgramFiles(x86)}\\Microsoft\\Edge\\Application\\*\\Installer\\setup.exe","$env:ProgramFiles\\Microsoft\\Edge\\Application\\*\\Installer\\setup.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
if ($setup) {
  Write-Host "Удаляю Edge: $($setup.FullName)"
  $p = Start-Process $setup.FullName -ArgumentList '--uninstall','--system-level','--verbose-logging','--force-uninstall' -PassThru
  # done when its setup is done, or as soon as msedge.exe is gone (10 minutes at most)
  for ($i = 0; $i -lt 300; $i++) {
    Start-Sleep -Seconds 2
    $there = Test-Path "\${env:ProgramFiles(x86)}\\Microsoft\\Edge\\Application\\msedge.exe"
    if ($p.HasExited -or -not $there) { break }
  }
} else { Write-Host 'Установщик Edge не найден.' }
if ($made) { Remove-Item $fake -Force -ErrorAction SilentlyContinue }
$left = Get-ChildItem "\${env:ProgramFiles(x86)}\\Microsoft\\Edge\\Application\\msedge.exe","$env:ProgramFiles\\Microsoft\\Edge\\Application\\msedge.exe" -ErrorAction SilentlyContinue
if ($left) { Write-Host 'Edge всё ещё на месте.'; $global:CapriCode = 1 } else { Write-Host 'Edge удалён.' }`;

// Windows' own list of installed apps (Settings › Apps › Installed apps), where any of them can be removed by hand
const openAppsPage = () => ps("Start-Process 'ms-settings:appsfeatures'", 15000);

/**
 * Removes an installed program by name: { ok, removed, name, output }. Whenever it can't (not found, protected,
 * its uninstaller failed), Windows' list of installed apps is opened, so you can finish it there yourself.
 */
async function uninstall(text) {
  if (!WIN) return { ok: false, error: 'only on Windows' };
  const res = await uninstallNow(text).catch((err) => ({ ok: false, error: err.message }));
  if (!res.removed) {
    await openAppsPage();
    res.opened = 'Settings › Apps › Installed apps (the user can remove it there)';
  }
  return res;
}

// --- the program's folder, and what runs from it -----------------------------------------------------------

// folders that are never "a program's folder", whatever its uninstaller says (nothing in them is closed or deleted)
function never() {
  const env = process.env;
  const home = env.USERPROFILE || require('node:os').homedir();
  return [env.SystemRoot || 'C:\\Windows', env.ProgramFiles, env['ProgramFiles(x86)'], env.ProgramW6432, env.ProgramData, env.CommonProgramFiles,
    env['CommonProgramFiles(x86)'], home, env.APPDATA, env.LOCALAPPDATA, env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, 'Programs'), env.PUBLIC,
    home && path.join(home, 'Desktop'), home && path.join(home, 'Documents'), home && path.join(home, 'Downloads'), home && path.dirname(home),
    path.dirname(process.execPath)].filter(Boolean).map((p) => path.resolve(p).toLowerCase());
}
const isUnder = (p, dir) => p === dir || p.startsWith(`${dir}${path.sep}`);

/** Whether a folder can be treated as one program's own: not a drive, not Windows, not a shared folder, not Capri's. */
function safeDir(dir) {
  if (!dir || !path.isAbsolute(dir)) return false;
  const d = path.resolve(dir).toLowerCase().replace(/[\\/]+$/, '');
  if (/^[a-z]:$/.test(d) || d.split(/[\\/]/).length < 2) return false;
  const deny = never();
  const windows = deny[0];
  if (isUnder(d, windows)) return false;
  if (deny.includes(d)) return false;
  // Capri's own folder (and anything around her) is never touched
  if (isUnder(path.resolve(process.execPath).toLowerCase(), d)) return false;
  return true;
}

/** The folder a program is installed in: from Windows' record of it (its folder, its icon, its uninstaller), or null. */
function folderOf(app) {
  if (!app) return null;
  const exeIn = (s) => {
    const str = String(s || '').trim();
    if (!str || /msiexec|rundll32/i.test(str)) return null;
    const m = /^"([^"]+\.exe)"/i.exec(str) || /^([^"]+?\.(?:exe|ico))(?:,\s*-?\d+)?(?:\s|$)/i.exec(str);
    return m ? path.dirname(m[1]) : null;
  };
  const candidates = [app.folder && String(app.folder).replace(/^"|"$/g, ''), exeIn(app.icon), exeIn(app.quiet), exeIn(app.uninstall)].filter(Boolean);
  for (const c of candidates) {
    // an uninstaller kept in a subfolder of the program ("…\\App\\uninstall\\unins000.exe"): the program's folder
    const dir = /[\\/](?:uninstall|uninst|_uninst|installer|setup)$/i.test(c) ? path.dirname(c) : c;
    if (safeDir(dir) && fs.existsSync(dir)) return dir;
  }
  return null;
}

/** Whether a folder left behind looks like this program's (its name shares a word with the program's). */
function folderMatches(dir, name) {
  const wordsOf = (s) => String(s).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !/^(?:the|inc|ltd|llc|corp|software|program|files|x64|x86|bit)$/.test(w));
  const own = new Set(wordsOf(name));
  return path.resolve(dir).split(/[\\/]/).slice(-2).some((part) => wordsOf(part).some((w) => own.has(w)));
}

function uninstallLaunch(command) {
  const match = /^\s*(?:"([^"]+)"|(.+?\.exe))(?=\s|$)\s*([\s\S]*)$/i.exec(String(command || ''));
  if (!match) throw new Error('Не удалось прочитать команду деинсталлятора Windows.');
  const quote = value => "'" + value.replace(/'/g, "''") + "'";
  const args = match[3] ? ` -ArgumentList ${quote(match[3])}` : '';
  return `$p = Start-Process -FilePath ${quote(match[1] || match[2])}${args} -PassThru -ErrorAction Stop; $null = $p.Handle; $p.WaitForExit(); $global:CapriCode = $p.ExitCode`;
}

async function uninstallNow(text, selected = null) {
  if (!selected && !cleanName(text)) return { ok: false, removed: false, error: 'Укажите конкретную установленную программу.' };
  if (!selected && isEdge(text)) {
    const job = await consoleJob('удаление Microsoft Edge', EDGE, { asAdmin: true });
    if (job.declined) return { ok: false, error: job.output };
    const gone = !(await ps("Test-Path \"${env:ProgramFiles(x86)}\\Microsoft\\Edge\\Application\\msedge.exe\"", 20000)).output.includes('True');
    return { ok: gone, removed: gone, name: 'Microsoft Edge', output: job.output, ...(gone ? { note: 'Windows Update may bring Edge back; WebView2 (used by other apps) stays' } : { error: 'Edge is still here: Windows protects it on this PC' }) };
  }
  const list = await programs(true);
  const matches = selected ? list.filter(p => p.id === selected) : matchingPrograms(list, text);
  if (!matches.length) return { ok: false, removed: false, error: `nothing installed called "${cleanName(text)}"` };
  if (matches.length > 1) return { ok: false, removed: false, error: `More than one installed entry matches "${cleanName(text)}". Choose the exact program from Installed apps.` };
  const app = matches[0];
  const k = selected ? null : known(text);
  const name = app.name;
  const q = (s) => String(s).replace(/'/g, "''");
  const unlock = require('./unlock');
  const dir = folderOf(app);
  let remove;
  if (app?.kind === 'store') {
    remove = selected ? `Remove-AppxPackage -Package '${q(app.id)}'; $global:CapriCode = [int](-not $?)` : `Get-AppxPackage -Name '${q(app.name)}' | Remove-AppxPackage; $global:CapriCode = [int](-not $?)`;
  } else {
    // Exact selection must use that registration's own uninstaller; winget name matching may hit a sibling.
    const own = app?.quiet || (app?.uninstall && /msiexec/i.test(app.uninstall) ? `${app.uninstall.replace(/\/I(?=\s*\{)/i, '/X')} /passive /norestart` : app?.uninstall) || '';
    if (selected && !own) return { ok: false, removed: false, name, error: `${name} has no registered uninstaller; remove this exact entry from Installed apps.` };
    remove = [
      selected ? '$global:CapriCode = 1' : `$w = Get-Command winget -ErrorAction SilentlyContinue\n$global:CapriCode = 1`,
      !selected && k ? `if ($w) { winget uninstall --id '${q(k.id)}' -e --accept-source-agreements --disable-interactivity --silent; $global:CapriCode = $LASTEXITCODE }` : '',
      !selected ? `if ($global:CapriCode -ne 0 -and $w) { winget uninstall --name '${q(name)}' -e --accept-source-agreements --disable-interactivity --silent; $global:CapriCode = $LASTEXITCODE }` : '',
      own ? `if ($global:CapriCode -ne 0) { Write-Host 'Запускаю его собственный деинсталлятор…'; ${uninstallLaunch(own)} }` : '',
    ].filter(Boolean).join('\n');
  }
  // the program running (in the tray, in the background) is the usual reason an uninstaller fails: closed first, like
  // "End task"; if it fails anyway, whatever still holds its files is closed and it's tried once more
  const script = dir ? [
    unlock.prelude(),
    `function Capri-Remove {\n${remove}\n}`,
    `Write-Host 'Закрываю её процессы (${q(dir)})…'`,
    unlock.call(dir),
    'Capri-Remove',
    `if ($global:CapriCode -ne 0) { Write-Host 'Не вышло: закрываю всё, что держит её файлы, и пробую ещё раз…'; ${unlock.call(dir, { locks: true })}; Capri-Remove }`,
  ].join('\n') : remove;
  const job = await consoleJob(`удаление ${name}`, script);
  const freed = unlock.read(job.full);
  const after = await programs(true);
  const still = selected ? after.find(p => p.id === selected) : pick(after, name);
  const removed = selected ? !still : !still || still.name !== name;
  // its folder left behind with files still in use: closed and deleted, when it's clearly the program's own
  let leftover = null;
  if (!selected && removed && dir && app?.kind !== 'store' && fs.existsSync(dir) && folderMatches(dir, name)) {
    try {
      const r = await unlock.remove(dir, { forever: true });
      freed.killed.push(...r.killed);
      leftover = { removed: dir };
    } catch (err) {
      leftover = { left: dir, why: err.message };
    }
  }
  const closed = [...new Set(freed.killed)];
  return {
    ok: removed, removed, name, exitCode: job.exitCode, output: job.output,
    ...(closed.length && { closed }),
    ...(leftover && { leftover_folder: leftover }),
    ...(!removed && { error: `${name} is still installed (its uninstaller may be waiting for you in a window, or it needs administrator rights: try run_command with admin true)` }),
  };
}

module.exports = { uninstallLaunch, uninstallExact: id => uninstallNow('', id), install, uninstall, openAppsPage, known, cleanName, pick, matchingPrograms, search, programs, isEdge, folderOf, safeDir, folderMatches };
