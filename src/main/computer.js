'use strict';
// Her hands on the PC, the way a person works at it (v71): she SEES the screen (Windows' own list of controls and its
// text recognition, plus the picture), her pink pointer REPLACES Windows' arrow while she works, glides to every
// target and clicks it where you can watch, and she goes step by step: look, do, look again, until it's done.
// The same loop plays games (Roblox, Minecraft…): keys held, the view turned, buttons held.
// Esc (F8 in a game) or just grabbing the mouse stops her at once.

const fs = require('node:fs');
const os = require('node:os');
const { randomUUID } = require('node:crypto');
const path = require('node:path');
const { screen, app, nativeImage } = require('electron');
const apps = require('./apps');
const { pointer } = require('./pointer-overlay');

const WIN = process.platform === 'win32';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- user32 through PowerShell (compiled once in the warm host) ----------------------------------------------------
const PILOT = 'if (-not (\'Capri.Pilot\' -as [type])) { Add-Type -Namespace Capri -Name Pilot -MemberDefinition \''
  + '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); '
  + '[DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr value); '
  + '[DllImport("user32.dll")] public static extern bool ClipCursor(IntPtr rect); '
  + '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); '
  + '[DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p); '
  + '[DllImport("user32.dll")] public static extern void mouse_event(uint f, int dx, int dy, int d, System.UIntPtr e); '
  + '[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr e); '
  + '[DllImport("user32.dll")] public static extern uint MapVirtualKey(uint code, uint type); '
  + '[DllImport("user32.dll")] public static extern short GetAsyncKeyState(int k); '
  + '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); '
  + '[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr LoadCursorFromFile(string f); '
  + '[DllImport("user32.dll")] public static extern bool SetSystemCursor(IntPtr h, uint id); '
  + '[DllImport("user32.dll")] public static extern bool SystemParametersInfo(uint a, uint b, IntPtr c, uint d); '
  + 'public struct POINT { public int X; public int Y; }\' }; [void][Capri.Pilot]::SetProcessDPIAware(); ';
const ps = (script, timeout = 15000) => apps.powershell(`${PILOT}try { [void][Capri.Pilot]::SetThreadDpiAwarenessContext([IntPtr](-4)) } catch {}; ${script}`, timeout);

// --- visible pointer overlay ----------------------------------------------------------------------
let worn = false;
let marker = null;
const here = () => { try { return app.getPath('userData'); } catch { return os.tmpdir(); } };

async function wear() {
  if (!WIN) return;
  worn = pointer.start();
}
async function off() {
  pointer.stop();
  worn = false;
  if (marker && fs.existsSync(marker)) {
    await ps('[void][Capri.Pilot]::SystemParametersInfo(0x57, 0, [IntPtr]::Zero, 0)').catch(() => {});
    try { fs.rmSync(marker, { force: true }); } catch {}
  }
}
// the same, at once, for the moment the app quits (the warm PowerShell is about to be killed)
function offSync() {
  pointer.stop();
  worn = false;
  if (!WIN || !(marker && fs.existsSync(marker))) return;
  try {
    require('node:child_process').spawnSync('powershell.exe', ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
      "if (-not ('Capri.Cur2' -as [type])) { Add-Type -Namespace Capri -Name Cur2 -MemberDefinition '[DllImport(\"user32.dll\")] public static extern bool SystemParametersInfo(uint a, uint b, IntPtr c, uint d);' }; [void][Capri.Cur2]::SystemParametersInfo(0x57, 0, [IntPtr]::Zero, 0)"], { windowsHide: true, timeout: 5000 });
    if (marker) fs.rmSync(marker, { force: true });
  } catch { /* the next start recovers */ }
}
// a crash in the middle of a job would leave her pointer on: the next start puts yours back
async function recover() {
  if (!WIN) return false;
  marker = path.join(here(), 'capri-pointer-on');
  if (!fs.existsSync(marker)) return false;
  await off();
  return true;
}

// --- the pointer: where it is, gliding, clicking -----------------------------------------------------------------
const BTN = { left: [0x02, 0x04], right: [0x08, 0x10], middle: [0x20, 0x40] };
const ev = (flag, data = 0) => `[Capri.Pilot]::mouse_event(${flag}, 0, 0, ${data}, [UIntPtr]::Zero)`;

// where the pointer is, and whether the stop key is down
async function state(stopKey = 0x1B) {
  const out = await ps(`$p = New-Object Capri.Pilot+POINT; [void][Capri.Pilot]::GetCursorPos([ref]$p); $k = [Capri.Pilot]::GetAsyncKeyState(${stopKey}) -band 0x8000; "$($p.X),$($p.Y),$([int][bool]$k)"`, 8000);
  const [x, y, k] = String(out).trim().split(',').map(Number);
  return { x, y, stop: k === 1 };
}

// Glides to a point (physical pixels) along a slight arc, easing in and out. 'MOVED' when you grabbed the mouse,
// 'ABORT' when you pressed the stop key.
async function glide(x, y, { stopKey = 0x1B, fast = false } = {}) {
  const tx = Math.round(x), ty = Math.round(y);
  const script = `$p = New-Object Capri.Pilot+POINT; [void][Capri.Pilot]::GetCursorPos([ref]$p); $x0 = $p.X; $y0 = $p.Y; $tx = ${tx}; $ty = ${ty};`
    + ' $dist = [math]::Sqrt(($tx-$x0)*($tx-$x0) + ($ty-$y0)*($ty-$y0));'
    + ` $n = [math]::Max(${fast ? 6 : 16}, [math]::Min(${fast ? 14 : 44}, [int]($dist / ${fast ? 60 : 24}))); $arc = $dist * 0.05 * ((Get-Random -Maximum 2) * 2 - 1);`
    + ' $lx = $x0; $ly = $y0;'
    + ' for ($i = 1; $i -le $n; $i++) {'
    + '   [void][Capri.Pilot]::GetCursorPos([ref]$p);'
    + '   if ([math]::Abs($p.X - $lx) -gt 45 -or [math]::Abs($p.Y - $ly) -gt 45) { "MOVED"; return }'
    + `   if (([Capri.Pilot]::GetAsyncKeyState(${stopKey}) -band 0x8000) -or ([Capri.Pilot]::GetAsyncKeyState(0x77) -band 0x8000)) { "ABORT"; return }`
    + '   $t = $i / $n; $e = $t * $t * (3 - 2 * $t); $bend = [math]::Sin($t * [math]::PI) * $arc;'
    + '   $len = [math]::Max(1, $dist); $nx = [int]($x0 + ($tx-$x0) * $e - ($ty-$y0) / $len * $bend); $ny = [int]($y0 + ($ty-$y0) * $e + ($tx-$x0) / $len * $bend);'
    + `   if ($i -eq $n) { $nx = $tx; $ny = $ty }; if (-not [Capri.Pilot]::SetCursorPos($nx, $ny)) { "BLOCKED"; return }; [void][Capri.Pilot]::GetCursorPos([ref]$p); $lx = $p.X; $ly = $p.Y; if ($i -eq $n -and ([math]::Abs($p.X-$tx) -gt 3 -or [math]::Abs($p.Y-$ty) -gt 3)) { "BLOCKED"; return }; Start-Sleep -Milliseconds ${fast ? 6 : 11} }; "ok"`;
  const out = String(await ps(script, 15000)).trim();
  return /MOVED/.test(out) ? 'MOVED' : /ABORT/.test(out) ? 'ABORT' : /BLOCKED/.test(out) ? 'BLOCKED' : 'ok';
}

const press = (button = 'left', clicks = 1) => {
  const [down, up] = BTN[button] || BTN.left;
  return Array.from({ length: clicks }, () => `${ev(down)}; Start-Sleep -Milliseconds 45; ${ev(up)}`).join('; Start-Sleep -Milliseconds 90; ');
};

// --- keys held (games read keys once a frame: a press has to outlast a slow one) -------------------------------------
const VK = {
  w: 0x57, a: 0x41, s: 0x53, d: 0x44, q: 0x51, e: 0x45, r: 0x52, f: 0x46, g: 0x47, c: 0x43, v: 0x56, x: 0x58, z: 0x5A, t: 0x54, y: 0x59, u: 0x55, i: 0x49, o: 0x4F, p: 0x50, h: 0x48, j: 0x4A, k: 0x4B, l: 0x4C, b: 0x42, n: 0x4E, m: 0x4D,
  space: 0x20, shift: 0x10, ctrl: 0x11, alt: 0x12, tab: 0x09, enter: 0x0D, esc: 0x1B, up: 0x26, down: 0x28, left: 0x25, right: 0x27, backspace: 0x08,
  f1: 0x70, f2: 0x71, f3: 0x72, f4: 0x73, f5: 0x74, f11: 0x7A,
};
for (let i = 0; i <= 9; i++) VK[String(i)] = 0x30 + i;
for (let i = 1; i <= 24; i++) VK[`f${i}`] = 0x6f + i;
Object.assign(VK, { win: 0x5b, delete: 0x2e, insert: 0x2d, home: 0x24, end: 0x23, pageup: 0x21, pagedown: 0x22, capslock: 0x14 });
const EXTENDED = new Set([0x26, 0x28, 0x25, 0x27, 0x5b, 0x2e, 0x2d, 0x24, 0x23, 0x21, 0x22]);
function codesOf(combo) {
  const out = [];
  for (const k of String(combo || '').toLowerCase().split(/[+\s,]+/).filter(Boolean)) {
    const name = { control: 'ctrl', controlleft: 'ctrl', controlright: 'ctrl', shiftleft: 'shift', shiftright: 'shift', altleft: 'alt', altright: 'alt', spacebar: 'space', return: 'enter', escape: 'esc', jump: 'space', sprint: 'shift', windows: 'win', meta: 'win', del: 'delete', pgup: 'pageup', pgdn: 'pagedown' }[k] || k.replace(/^key([a-z])$|^digit([0-9])$/g, '$1$2');
    if (!(name in VK)) return null;
    out.push(VK[name]);
  }
  return out.length ? out : null;
}
const keyEv = (c, up) => `[Capri.Pilot]::keybd_event(${c}, [byte][Capri.Pilot]::MapVirtualKey(${c}, 0), ${(up ? 2 : 0) | (EXTENDED.has(c) ? 1 : 0)}, [UIntPtr]::Zero)`;
// all keys down together, held `ms`, released; the stop key is watched the whole time
async function hold(combo, ms, stopKey) {
  const codes = codesOf(combo);
  if (!codes) return { ok: false, error: `unknown keys "${combo}"` };
  const t = Math.max(60, Math.min(6000, Math.round(Number(ms) || 300)));
  const key = (c, up) => `[Capri.Pilot]::keybd_event(${c}, [byte][Capri.Pilot]::MapVirtualKey(${c}, 0), ${(up ? 2 : 0) | (EXTENDED.has(c) ? 1 : 0)}, [UIntPtr]::Zero)`;
  const script = `${codes.map((c) => key(c, false)).join('; ')}; $until = (Get-Date).AddMilliseconds(${t}); $stop = 0;`
    + ` while ((Get-Date) -lt $until) { if (([Capri.Pilot]::GetAsyncKeyState(${stopKey}) -band 0x8000) -or ([Capri.Pilot]::GetAsyncKeyState(0x77) -band 0x8000)) { $stop = 1; break }; Start-Sleep -Milliseconds 25 };`
    + ` ${[...codes].reverse().map((c) => key(c, true)).join('; ')}; if ($stop) { "ABORT" } else { "ok" }`;
  const out = String(await ps(script, t + 15000)).trim();
  return /ABORT/.test(out) ? { ok: false, stopped: true } : { ok: true };
}
// the view turned (relative movement: what a game reads when it has locked the pointer)
async function look(dx, dy) {
  const steps = 14;
  const sx = Math.round(Math.max(-2000, Math.min(2000, Number(dx) || 0)) / steps), sy = Math.round(Math.max(-1200, Math.min(1200, Number(dy) || 0)) / steps);
  if (!sx && !sy) return { ok: true };
  await ps(`1..${steps} | ForEach-Object { [Capri.Pilot]::mouse_event(0x0001, ${sx}, ${sy}, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 12 }; "ok"`);
  return { ok: true };
}
// Windows' own keyboard shortcuts, by name (reference app: Shortcuts)
const SHORTCUTS = {
  show_desktop: 'win+d', task_manager: 'ctrl+shift+esc', screenshot: 'win+shift+s', game_bar: 'win+g', clipboard_history: 'win+v', emoji: 'win+.',
  quick_settings: 'win+a', notifications: 'win+n', search: 'win+s', run: 'win+r', settings: 'win+i', explorer: 'win+e', switch_app: 'alt+tab', task_view: 'win+tab',
  copy: 'ctrl+c', paste: 'ctrl+v', cut: 'ctrl+x', select_all: 'ctrl+a', undo: 'ctrl+z', redo: 'ctrl+y', save: 'ctrl+s', find: 'ctrl+f', new_tab: 'ctrl+t', close_tab: 'ctrl+w',
  reload: 'f5', address_bar: 'ctrl+l', back: 'alt+left', forward: 'alt+right', voice_typing: 'win+h', magnifier: 'win++', live_captions: 'win+ctrl+l', narrator: 'win+ctrl+enter',
};
VK['win'] = 0x5B; VK['.'] = 0xBE; VK['+'] = 0xBB;

// a window by (part of) its title or program, put in order: focus, maximize, minimize, restore, close, snap_left/right, move, resize, pin_on_top, unpin
async function windowAct({ action, name = '', left, top, width, height }) {
  const act = String(action || '').toLowerCase();
  if (!['focus', 'maximize', 'minimize', 'restore', 'close', 'snap_left', 'snap_right', 'move', 'resize', 'pin_on_top', 'unpin'].includes(act)) return { ok: false, error: 'action: focus, maximize, minimize, restore, close, snap_left, snap_right, move, resize, pin_on_top, unpin' };
  const q = String(name || '').replace(/'/g, "''");
  const num = (v) => (Number.isFinite(Number(v)) ? Math.round(Number(v)) : 'null');
  const script = "if (-not ('Capri.Win' -as [type])) { Add-Type -Namespace Capri -Name Win -MemberDefinition '"
    + '[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); '
    + '[DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l); [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f); '
    + '[DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r); public struct RECT { public int L, T, R, B; }\' }; '
    + 'Add-Type -AssemblyName System.Windows.Forms; '
    + `$q = '${q}'; $act = '${act}'; $me = $PID; `
    + '$w = if ($q) { Get-Process | ? { $_.MainWindowHandle -ne 0 -and $_.Id -ne $me -and $_.ProcessName -notmatch \'^(Capri|electron)$\' -and ($_.MainWindowTitle -like "*$q*" -or $_.ProcessName -like "*$q*") } | Select-Object -First 1 } else { $null }; '
    + 'if ($q -and -not $w) { "NOWINDOW"; return }; $h = if ($w) { $w.MainWindowHandle } else { [Capri.Pilot]::GetForegroundWindow() }; '
    + '$wa = [System.Windows.Forms.Screen]::FromHandle($h).WorkingArea; $r = New-Object Capri.Win+RECT; [void][Capri.Win]::GetWindowRect($h, [ref]$r); '
    + `$L = ${num(left)}; $T = ${num(top)}; $W = ${num(width)}; $H = ${num(height)}; `
    + 'switch ($act) { '
    + "'focus' { [void][Capri.Win]::ShowWindow($h, 9); [void][Capri.Win]::SetForegroundWindow($h) } "
    + "'maximize' { [void][Capri.Win]::ShowWindow($h, 3) } 'minimize' { [void][Capri.Win]::ShowWindow($h, 6) } 'restore' { [void][Capri.Win]::ShowWindow($h, 9) } "
    + "'close' { [void][Capri.Win]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero) } "
    + "'snap_left' { [void][Capri.Win]::ShowWindow($h, 9); [void][Capri.Win]::SetWindowPos($h, [IntPtr]::Zero, $wa.X, $wa.Y, [int]($wa.Width / 2), $wa.Height, 0x44) } "
    + "'snap_right' { [void][Capri.Win]::ShowWindow($h, 9); [void][Capri.Win]::SetWindowPos($h, [IntPtr]::Zero, $wa.X + [int]($wa.Width / 2), $wa.Y, [int]($wa.Width / 2), $wa.Height, 0x44) } "
    + "'move' { [void][Capri.Win]::SetWindowPos($h, [IntPtr]::Zero, $(if ($L -ne $null) { $L } else { $r.L }), $(if ($T -ne $null) { $T } else { $r.T }), 0, 0, 0x45) } "
    + "'resize' { [void][Capri.Win]::SetWindowPos($h, [IntPtr]::Zero, 0, 0, $(if ($W -ne $null) { $W } else { $r.R - $r.L }), $(if ($H -ne $null) { $H } else { $r.B - $r.T }), 0x46) } "
    + "'pin_on_top' { [void][Capri.Win]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x43) } 'unpin' { [void][Capri.Win]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 0x43) } } "
    + '"ok"';
  const out = String(await ps(script, 10000)).trim();
  if (/NOWINDOW/.test(out)) return { ok: false, error: `no open window called "${name}"` };
  return { ok: true };
}

async function holdButton(button, ms, stopKey) {
  const [down, up] = BTN[button] || BTN.left;
  const t = Math.max(60, Math.min(8000, Math.round(Number(ms) || 400)));
  const out = await ps(`${ev(down)}; $until = (Get-Date).AddMilliseconds(${t}); $stop = 0; while ((Get-Date) -lt $until) { if (([Capri.Pilot]::GetAsyncKeyState(${stopKey}) -band 0x8000) -or ([Capri.Pilot]::GetAsyncKeyState(0x77) -band 0x8000)) { $stop = 1; break }; Start-Sleep -Milliseconds 25 }; ${ev(up)}; if ($stop) { "ABORT" } else { "ok" }`, t + 15000);
  return /ABORT/.test(String(out)) ? { ok: false, stopped: true } : { ok: true };
}

// --- eyes: Windows' own list of controls + its text recognition (fast, no model) ------------------------------------
const WINRT = 'Add-Type -AssemblyName System.Runtime.WindowsRuntime; '
  + '$t = ([System.WindowsRuntimeSystemExtensions].GetMethods() | ? { $_.Name -eq \'AsTask\' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq \'IAsyncOperation`1\' })[0]; '
  + 'function Aw($o, $r) { $n = $t.MakeGenericMethod($r).Invoke($null, @($o)); $n.Wait(-1) | Out-Null; $n.Result }; ';

const CLICKABLE = ['Button', 'MenuItem', 'Hyperlink', 'Edit', 'ListItem', 'TabItem', 'CheckBox', 'RadioButton', 'ComboBox', 'TreeItem', 'SplitButton', 'DataItem', 'Document'];

// the controls of the window in front (and the taskbar): [{ name, type, x, y, w, h }] in real screen pixels
async function controls(max = 160) {
  if (!WIN) return [];
  const script = 'Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes; '
    + '$AE = [System.Windows.Automation.AutomationElement]; $want = @(' + CLICKABLE.map((c) => `'${c}'`).join(',') + '); $out = New-Object System.Collections.ArrayList; '
    + 'function Walk($root, $take) { if (-not $root) { return }; $c = New-Object System.Windows.Automation.PropertyCondition($AE::IsOffscreenProperty, $false);'
    + ' $all = $root.FindAll([System.Windows.Automation.TreeScope]::Descendants, $c); $k = 0;'
    + ' foreach ($e in $all) { if ($k -ge $take) { break }; try { $i = $e.Current; $ty = $i.ControlType.ProgrammaticName -replace \'^ControlType\\.\', \'\';'
    + ' if ($want -notcontains $ty) { continue }; $name = $i.Name; if (-not $name) { $name = $i.AutomationId }; if (-not $name) { continue }; $r = $i.BoundingRectangle;'
    + ' if ($r.IsEmpty -or $r.Width -lt 3 -or $r.Height -lt 3) { continue };'
    // (v83) as her native sibling lists them: what a box holds (its value), which one has the keyboard, which is a password box
    + ' $v = \'\'; if ($ty -eq \'Edit\' -or $ty -eq \'ComboBox\') { try { $vp = $null; if ($e.TryGetCurrentPattern([System.Windows.Automation.ValuePattern]::Pattern, [ref]$vp)) { $v = [string]$vp.Current.Value } } catch { } };'
    + ' [void]$out.Add([pscustomobject]@{ n = $name.Substring(0, [math]::Min(80, $name.Length)); t = $ty; x = [int]($r.X + $r.Width / 2); y = [int]($r.Y + $r.Height / 2); w = [int]$r.Width; h = [int]$r.Height;'
    + ' v = $v.Substring(0, [math]::Min(60, $v.Length)); f = [bool]$i.HasKeyboardFocus; p = [bool]$i.IsPassword }); $k++ } catch { } } };'
    + '$fg = [Capri.Pilot]::GetForegroundWindow(); $title = \'\'; $prog = \'\'; if ($fg -ne [IntPtr]::Zero) { $top = $AE::FromHandle($fg); try { $title = [string]$top.Current.Name; $prog = (Get-Process -Id $top.Current.ProcessId -ErrorAction SilentlyContinue).ProcessName } catch { }; Walk $top ' + max + ' };'
    + ' $tray = $AE::RootElement.FindFirst([System.Windows.Automation.TreeScope]::Children, (New-Object System.Windows.Automation.PropertyCondition($AE::ClassNameProperty, \'Shell_TrayWnd\'))); Walk $tray 40;'
    + ' ConvertTo-Json -Compress -Depth 3 -InputObject @{ title = $title; prog = $prog; items = @($out) }';
  try {
    const out = String(await ps(script, 9000)).trim();
    const got = JSON.parse(out || '{}');
    const list = Array.isArray(got) ? got : Array.isArray(got?.items) ? got.items : got?.items ? [got.items] : [];
    const items = list.map((e) => ({ name: e.n, type: e.t, x: e.x, y: e.y, w: e.w, h: e.h, value: e.v || '', focused: Boolean(e.f), secret: Boolean(e.p) }));
    items.window = { title: String(got?.title || ''), program: String(got?.prog || '') };
    return items;
  } catch {
    return [];
  }
}

// the text on a picture with where each line is: [{ text, x, y, w, h }] in the picture's own pixels
async function readText(image, language = null) {
  if (!WIN) return [];
  const locale = language === 'en' ? 'en-US' : language === 'ru' ? 'ru-RU' : null;
  const file = path.join(os.tmpdir(), `capri-ocr-${process.pid}-${randomUUID()}.png`);
  try {
    fs.writeFileSync(file, image.toPNG());
    const script = `${WINRT}`
      + '$null = [Windows.Storage.StorageFile, Windows.Storage, ContentType = WindowsRuntime]; $null = [Windows.Graphics.Imaging.BitmapDecoder, Windows.Graphics.Imaging, ContentType = WindowsRuntime]; $null = [Windows.Media.Ocr.OcrEngine, Windows.Foundation, ContentType = WindowsRuntime]; '
      + `$f = Aw ([Windows.Storage.StorageFile]::GetFileFromPathAsync('${file.replace(/'/g, "''")}')) ([Windows.Storage.StorageFile]); `
      + '$s = Aw ($f.OpenAsync([Windows.Storage.FileAccessMode]::Read)) ([Windows.Storage.Streams.IRandomAccessStream]); '
      + '$d = Aw ([Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($s)) ([Windows.Graphics.Imaging.BitmapDecoder]); '
      + '$b = Aw ($d.GetSoftwareBitmapAsync()) ([Windows.Graphics.Imaging.SoftwareBitmap]); '
      + (locale ? `$null = [Windows.Globalization.Language, Windows.Globalization, ContentType = WindowsRuntime]; $e = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage([Windows.Globalization.Language]::new("${locale}")); ` : '$e = $null; ')
      + 'if (-not $e) { $e = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }; if (-not $e) { "[]"; return }; '
      + '$r = Aw ($e.RecognizeAsync($b)) ([Windows.Media.Ocr.OcrResult]); '
      + '$o = foreach ($l in $r.Lines) { $x0 = 1e9; $y0 = 1e9; $x1 = 0; $y1 = 0; foreach ($w in $l.Words) { $q = $w.BoundingRect; $x0 = [math]::Min($x0, $q.X); $y0 = [math]::Min($y0, $q.Y); $x1 = [math]::Max($x1, $q.X + $q.Width); $y1 = [math]::Max($y1, $q.Y + $q.Height) }; [pscustomobject]@{ t = $l.Text; x = [int]$x0; y = [int]$y0; w = [int]($x1 - $x0); h = [int]($y1 - $y0) } }; '
      + 'ConvertTo-Json -Compress -InputObject @($o)';
    const list = JSON.parse(String(await ps(script, 12000)).trim() || '[]');
    return (Array.isArray(list) ? list : [list]).filter((l) => l && l.t).map((l) => ({ text: l.t, x: l.x, y: l.y, w: l.w, h: l.h }));
  } catch {
    return [];
  } finally {
    try { fs.rmSync(file, { force: true }); } catch { /* gone */ }
  }
}

// the display she looks at: its real-pixel origin and size
function geometry(d) {
  const display = d || screen.getPrimaryDisplay();
  let o = { x: display.bounds.x, y: display.bounds.y };
  try { if (screen.dipToScreenPoint) o = screen.dipToScreenPoint(o); } catch { /* as is */ }
  const k = display.scaleFactor || 1;
  return { x: o.x, y: o.y, w: Math.round(display.bounds.width * k), h: Math.round(display.bounds.height * k) };
}

// Everything she can click right now, numbered, in real pixels: controls first, then text found on the picture.
// { items: [{ id, kind, name, x, y }], text }
async function sight(shot) {
  const g = geometry(shot.d);
  const { width: iw, height: ih } = shot.image.getSize();
  const [ctl, words] = await Promise.all([controls(), readText(shot.image)]);
  const items = [];
  const inside = (x, y) => x >= g.x && y >= g.y && x < g.x + g.w && y < g.y + g.h;
  for (const c of ctl) if (inside(c.x, c.y)) items.push({ kind: c.type, name: c.name, x: c.x, y: c.y, value: c.value || '', focused: c.focused, secret: c.secret });
  for (const w of words) {
    const x = g.x + (w.x + w.w / 2) * g.w / iw, y = g.y + (w.y + w.h / 2) * g.h / ih;
    // a line a control already carries is not listed twice
    if (items.some((i) => Math.abs(i.x - x) < 24 && Math.abs(i.y - y) < 14 && i.name.toLowerCase().includes(w.text.toLowerCase().slice(0, 6)))) continue;
    items.push({ kind: 'text', name: w.text.slice(0, 80), x: Math.round(x), y: Math.round(y) });
  }
  items.slice(0, 220).forEach((it, i) => { it.id = i + 1; });
  const shown = items.slice(0, 220);
  // coordinates the model sees are the picture's: real -> picture
  // (v83) as her native sibling writes the screen for her: the window in front first; a box's value, the one with the
  // keyboard, a password box, each said plainly — so she types into the right box and never into a password one
  const win = ctl.window || { title: '', program: '' };
  const head = win.title ? `Window in front: "${win.title}"${win.program ? ` (${win.program})` : ''}` : (shown.length ? '' : 'No app window is open: open one first (open_app), or use the taskbar.');
  const lines = shown.map((i) => `[${i.id}] ${i.kind} "${i.name}"${i.secret ? ' (password box)' : i.value ? ` = "${i.value}"` : ''}${i.focused ? ' (focused)' : ''} at ${Math.round((i.x - g.x) * iw / g.w)},${Math.round((i.y - g.y) * ih / g.h)}`);
  const text = [head, ...lines].filter(Boolean).join('\n');
  const glance = `${win.title ? `"${win.title}": ` : ''}${words.slice(0, 40).map((w) => w.text).join(' | ')}`.slice(0, 320);
  return { items: shown, text, g, iw, ih, words: words.map((w) => w.text), glance, window: win };
}

// (v83) Her native sibling's ways out of what's in the way, given to her as hints with the screen:
// a cookie banner (the plainest "reject"/"only necessary"/"accept"), a popup to dismiss, the search box to type into.
const COOKIE = /(?<![\p{L}])cookies?(?![\p{L}])|куки|файл\p{L}* cookie/iu;
const REFUSING = /^\W*(reject|decline|deny|refuse|disagree|only (necessary|essential|required)|(use )?(necessary|essential|required) (cookies )?only|отклонить|отказаться|только необходимые|запретить)/iu;
const AGREEING = /^\W*(accept|agree|allow|i agree|i accept|ok, got it|got it|принять|принимаю|согласен|согласиться|разрешить|хорошо|понятно)(?![\p{L}])/iu;
const DISMISSING = /^\W*(no,? thanks|no thank you|not now|maybe later|close|dismiss|skip|i'?ll pass|continue without|x|×|✕|нет, спасибо|не сейчас|позже|закрыть|пропустить|продолжить без)\W*$/iu;
const PROMO = /(?<![\p{L}])(newsletter|subscribe|sign up|\d+% off|discount|coupon|turn on notifications|get the app|download (our|the) app|рассылк|подпис|скидк|уведомлени|скачай(те)? приложение)/iu;
const SEARCHY = /(?<![\p{L}])(search|find|address|url|go to|query|filter|look up|ask anything|поиск|найти|найди|искать|адрес|перейти)/iu;
function wayOut(seen, task) {
  if (!seen?.items?.length) return [];
  const hints = [];
  const names = seen.items.map((i) => i.name).join(' ');
  const words = (seen.words || []).join(' ');
  const buttons = seen.items.filter((i) => ['Button', 'Hyperlink', 'text'].includes(i.kind));
  if (COOKIE.test(`${names} ${words}`)) {
    const out = buttons.find((b) => REFUSING.test(b.name)) || buttons.find((b) => AGREEING.test(b.name));
    if (out) hints.push(`A cookie banner is open: click [${out.id}] "${out.name}" first, then carry on with the task.`);
  } else if (PROMO.test(`${names} ${words}`)) {
    const out = buttons.find((b) => DISMISSING.test(b.name));
    if (out) hints.push(`A popup is open: click [${out.id}] "${out.name}" first, then carry on with the task.`);
  }
  if (SEARCHY.test(task)) {
    const box = seen.items.find((i) => ['Edit', 'ComboBox'].includes(i.kind) && SEARCHY.test(i.name) && !i.secret);
    if (box) hints.push(`To search, type into [${box.id}] "${box.name}" with "enter":true.`);
  }
  return hints;
}
// (v83) a screen that says something went wrong: a "done" over it gets one look back before it reaches the user
const TROUBLED = /(?<![\p{L}])(can[’']t|cannot|couldn[’']t|isn[’']t right|is wrong|invalid|incorrect|failed|error|not found|try again|is required|не удалось|невозможно|неверн|ошибк|не найден|попробуйте (ещё|еще|снова)|обязательн)/iu;
const trouble = (seen, before) => (seen?.words || []).find((w) => TROUBLED.test(w) && !(before || []).includes(w)) || null;

const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const FILLER = /^(?:the|a|an|button|кнопк\p{L}*|на|по|в|во|ссылк\p{L}*|вкладк\p{L}*|поле|пол\p{L}*|иконк\p{L}*|значок|пункт|меню|menu|field|link|tab|icon|blue|green|red|синяя|зелёная|зеленая|красная)$/u;

// the one control or text on the screen that is `target` (by name), or null when there isn't ONE clear match
function match(items, target) {
  const want = norm(target).split(' ').filter((w) => w && !FILLER.test(w));
  if (!want.length) return null;
  const phrase = want.join(' ');
  let best = [];
  for (const it of items) {
    const n = norm(it.name);
    if (!n) continue;
    let score = 0;
    if (n === phrase) score = 3;
    else if (n.includes(phrase)) score = 2 - Math.min(0.9, (n.length - phrase.length) / 200);
    else if (want.length > 1 && want.every((w) => n.includes(w))) score = 1.5;
    if (score) best.push({ it, score });
  }
  if (!best.length) return null;
  best.sort((a, b) => b.score - a.score);
  // two equally good answers (two "Save" buttons): not clear, the picture decides
  if (best.length > 1 && best[0].score - best[1].score < 0.25 && Math.hypot(best[0].it.x - best[1].it.x, best[0].it.y - best[1].it.y) > 40) return null;
  return best[0].it;
}

// --- one action of her hands, with her pointer ----------------------------------------------------------------------
async function pointAndPress(x, y, { button = 'left', clicks = 1, stopKey = 0x1B, fast = false, press: doPress = true, mods = null } = {}) {
  if (activeControl?.signal.aborted) return 'ABORT';
  const r = await glide(x, y, { stopKey, fast });
  if (r !== 'ok') return r;
  await sleep(fast ? 20 : 90);
  if (activeControl?.signal.aborted) return 'ABORT';
  if (doPress && clicks) {
    const held = mods ? codesOf(mods) : null; // ctrl-click, shift-click…
    await ps(`${held ? `${held.map((c) => keyEv(c, false)).join('; ')}; Start-Sleep -Milliseconds 40; ` : ''}${press(button, clicks)}; ${held ? `Start-Sleep -Milliseconds 40; ${[...held].reverse().map((c) => keyEv(c, true)).join('; ')}; ` : ''}"ok"`);
  }
  return 'ok';
}

// a click at real screen pixels with her pointer on (used by click_on): worn just for that, handed back after
async function clickAt(x, y, opts = {}) {
  const was = worn;
  await wear();
  try {
    const r = await pointAndPress(x, y, opts);
    await sleep(350);
    return r;
  } finally {
    if (!was) await off();
  }
}

// --- the loop --------------------------------------------------------------------------------------------------------
const GAMES = [
  [/roblox|роблокс/i, 'Roblox: move with W A S D, jump with space, turn the camera by holding the RIGHT mouse button and moving ("look" with dx/dy works when the pointer is locked), click to interact, E/F often use things, 1-9 pick tools, Esc opens the menu. Read the on-screen objective, the minimap and the quest text before moving.'],
  [/minecraft|майнкрафт|майн\b/i, 'Minecraft: move with W A S D, jump with space, sprint with ctrl+w, sneak with shift, turn the view with "look" (dx right, dy down), hold the LEFT mouse button on a block to mine it ("mouse_hold"), RIGHT click places/uses, 1-9 pick the hotbar slot, E opens the inventory, Esc the menu. Look for trees (logs) first, punch them, then craft.'],
];
const GAME_GENERIC = 'Games: keys are held with "hold" (w a s d space shift e q f r 1-9), the view is turned with "look", buttons held with "mouse_hold". Menus are clicked with "click". Read what the screen says (objective, health, prompts) and act on it; short moves, look again after each.';

const PERSONA = 'You are the hands and eyes of a PC assistant named Capri, working a Windows PC for the user. You get the task, what has been done so far, and the screen (a picture and a numbered list of what is clickable on it). You answer with ONE JSON object only, no other text.';

function prompt({ task, game, hint, history, notes = [], zoomed = false, extraText = '', sight: seen, w, h, steps, earlier = '', hints = [] }) {
  const lines = [];
  lines.push(`Reply with JSON: {"say":"<one short line for the user, optional>","actions":[<up to ${game ? 5 : 1} actions>],"done":false}`);
  lines.push('Actions: {"do":"click","id":12} or {"do":"click","x":100,"y":200} (also double_click, triple_click, right_click, middle_click, move; add "modifiers":"ctrl" or "shift" for ctrl-click, shift-click) | {"do":"type","text":"hello","enter":false} types into the focused field | {"do":"key","keys":"ctrl+l"} | {"do":"shortcut","name":"show_desktop"} (show_desktop task_manager screenshot game_bar clipboard_history emoji quick_settings notifications search run settings explorer switch_app task_view copy paste cut select_all undo redo save find new_tab close_tab reload address_bar back forward) | {"do":"scroll","dir":"down|up|left|right","amount":5} | {"do":"drag","x":1,"y":2,"to_x":3,"to_y":4} | {"do":"mouse_down"} / {"do":"mouse_up"} (optionally with x,y or id) | {"do":"hold_key","keys":"shift","seconds":2} | {"do":"zoom","region":[x0,y0,x1,y1]} (look closer at a part of the screen next step) | {"do":"wait","seconds":1} | {"do":"wait_for","text":"Downloaded","seconds":10} | {"do":"open","app":"Telegram"} | {"do":"window","action":"maximize|minimize|restore|close|focus|snap_left|snap_right|move|resize|pin_on_top|unpin","name":"Telegram"} | {"do":"clipboard","text":"text to put on the clipboard"} (then key ctrl+v) or {"do":"clipboard","read":true} | {"do":"note","text":"something to remember for later"} | {"do":"cursor_position"}'
    + (game ? ' | {"do":"hold","keys":"w","ms":1500} | {"do":"look","dx":300,"dy":0} | {"do":"mouse_hold","button":"left","ms":2000} | {"do":"tap","keys":"space"}' : ''));
  lines.push('Prefer ids when the thing is in the list. Click a field before typing into it. When the task is finished (or cannot be done) reply {"done":true,"say":"what happened, one sentence"} with no actions. Never repeat an action that did nothing: try another way. Never close or delete anything the task did not ask for.');
  lines.push(`TASK: ${task}`);
  if (game) lines.push(`MODE: playing a game. ${hint}`);
  lines.push(`The picture is ${w}x${h} pixels; x,y are pixels of the picture, (0,0) top-left.`);
  if (notes.length) lines.push(`YOUR NOTES: ${notes.slice(-6).join(' | ')}`);
  if (zoomed) lines.push('This picture is a ZOOM of one part of the screen you asked for; x,y you give are pixels of THIS picture.');
  if (extraText) lines.push(`TEXT READ IN THIS PICTURE:\n${extraText}`);
  if (history.length) lines.push(`DONE SO FAR (last ${Math.min(history.length, 8)}):\n${history.slice(-8).map((x, i) => `${i + 1}. ${x}`).join('\n')}`);
  if (earlier) lines.push(`THE SCREEN BEFORE THIS ONE SHOWED: ${earlier}`);
  for (const line of hints) lines.push(line);
  if (seen?.text) lines.push(`ON THE SCREEN (id, kind, name, position):\n${seen.text}`);
  else if (!game) lines.push('The list of clickable things is empty: use the picture, with x,y.');
  if (!game) lines.push('Never type into a password box or a card-number box: reply {"done":true,"say":"…"} and ask the user to sign in / pay themselves. Never make up names, emails or numbers the task does not give.');
  lines.push(`Step ${steps + 1}.`);
  return lines.join('\n');
}

// a reply -> { say, actions, done } (the model may wrap the JSON in words or a fence)
function parseReply(text) {
  const s = String(text || '');
  // (v83) gemma sometimes writes just "click 4" (her native sibling takes that too)
  const bare = /^\W*(click|double_click|right_click)\W*(\d{1,3})\W*$/i.exec(s.trim());
  if (bare) return { say: '', actions: [{ do: bare[1].toLowerCase(), id: Number(bare[2]) }], done: false };
  const a = s.indexOf('{'), b = s.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let raw = s.slice(a, b + 1);
  for (const fix of [(x) => x, (x) => x.replace(/,\s*([}\]])/g, '$1'), (x) => x.replace(/'/g, '"')]) {
    try {
      const j = JSON.parse(fix(raw));
      const actions = (Array.isArray(j.actions) ? j.actions : j.do ? [j] : []).filter((x) => x && typeof x === 'object' && x.do);
      return { say: typeof j.say === 'string' ? j.say.slice(0, 200) : '', actions, done: j.done === true || (!actions.length && j.done !== false && Boolean(j.say)) };
    } catch { /* next fix */ }
  }
  return null;
}

// a tiny fingerprint of the screen: did anything change?
function fingerprint(image) {
  try {
    const bm = image.resize({ width: 24, height: 14 }).toBitmap();
    const out = [];
    for (let i = 0; i < bm.length; i += 4) out.push((bm[i] + bm[i + 1] + bm[i + 2]) / 3 | 0);
    return out;
  } catch { return null; }
}
const changed = (a, b) => !a || !b || a.length !== b.length || a.reduce((n, v, i) => n + Math.abs(v - b[i]), 0) / a.length > 3;

/**
 * Does `task` on the PC. ctx: { display, snap(width) -> { image, d }, ask({ image, prompt, persona, signal }) -> { ok, text, code, error },
 * did(label), say(line), confirm(ask), signal, fullAccess }
 * Returns { ok, steps, summary, stopped? }.
 */
async function drive({ task, game = null, minutes = 0, tool = null }, ctx) {
  const playing = Boolean(game);
  const stopKey = playing ? 0x77 : 0x1B; // F8 in a game (Esc is the game's own menu), Esc on the desktop
  const hint = playing ? `${(GAMES.find(([re]) => re.test(game)) || [null, ''])[1]} ${GAME_GENERIC}`.trim() : '';
  const maxSteps = playing ? 400 : 40;
  const until = playing ? Date.now() + Math.max(1, Math.min(120, Number(minutes) || 10)) * 60000 : Infinity;
  const history = [];
  const notes = [];
  const blocked = new Set(); // actions that did nothing last time
  let pending = [], idle = 0; // this step's actions; steps in a row where every action was refused as a repeat
  let view = null; // a zoom asked for: the part of the screen she looks at next, as fractions of it
  let steps = 0, same = 0, last = null, bad = 0, summary = '';
  let earlier = '', wordsBefore = [], secondLook = false; // (v83) the screen before this one; a "done" over an error looked at once more
  const at = await state(stopKey);
  let expect = { x: at.x, y: at.y };
  ctx.did?.(playing ? `${game} (F8 — стоп)` : `${task.slice(0, 60)} (Esc — стоп)`);
  await wear();
  try {
    for (; steps < maxSteps; steps++) {
      if (ctx.signal?.aborted) return { ok: false, stopped: true, steps, summary: 'stopped' };
      if (Date.now() > until) { summary = 'time is up'; break; }
      const now = await state(stopKey);
      if (now.stop) return { ok: false, stopped: true, steps, summary: 'the user pressed the stop key' };
      if (Math.hypot(now.x - expect.x, now.y - expect.y) > 60 && steps > 0) return { ok: false, stopped: true, steps, summary: 'the user took the mouse' };
      let shot = await pointer.capture(() => ctx.snap(view ? 2560 : playing ? 896 : 1024));
      const zoom = view;
      view = null;
      let seen = null, extraText = '';
      if (zoom) {
        const { width: fw, height: fh } = shot.image.getSize();
        const rect = { x: Math.round(zoom.u0 * fw), y: Math.round(zoom.v0 * fh), width: Math.max(8, Math.round((zoom.u1 - zoom.u0) * fw)), height: Math.max(8, Math.round((zoom.v1 - zoom.v0) * fh)) };
        let part = shot.image.crop(rect);
        if (part.getSize().width > 1280) part = part.resize({ width: 1280, quality: 'good' });
        else if (part.getSize().width < 640) part = part.resize({ width: 640, quality: 'good' });
        extraText = (await readText(part)).map((l) => l.text).join('\n').slice(0, 1500);
        shot = { ...shot, image: part };
      } else if (!playing) {
        const prev = seen;
        seen = await sight(shot);
        if (prev?.glance && prev.window?.title !== seen.window?.title) earlier = prev.glance; // another page: what the last one said
      }
      const jpeg = shot.image.toJPEG(playing ? 62 : 72).toString('base64');
      const { width: w, height: h } = shot.image.getSize();
      const fp = fingerprint(shot.image);
      if (steps && !changed(last, fp)) {
        same++;
        history.push('(the screen did not change after that: try something different)');
        for (const sg of pending) blocked.add(sg); // what was just done did nothing: not again until the screen changes
      } else { same = 0; blocked.clear(); }
      pending = [];
      last = fp;
      if (same >= 4) return { ok: false, steps, summary: 'stuck: the screen stopped changing' };
      const answer = await ctx.ask({ image: jpeg, prompt: prompt({ task, game, hint, history, notes, zoomed: Boolean(zoom), extraText, sight: seen, w, h, steps, earlier, hints: playing ? [] : wayOut(seen, task) }), persona: PERSONA, signal: ctx.signal, sight: seen?.text || extraText });
      if (!answer.ok) {
        if (answer.code === 'novision' && playing) return { ok: false, error: 'a game needs a brain that can see: pick one with eyes (Gemma 4) in the Mainframe' };
        return { ok: false, error: answer.error || answer.code || 'her brain did not answer', steps };
      }
      const plan = parseReply(answer.text);
      if (!plan) {
        if (++bad >= 3) return { ok: false, error: 'her brain did not answer in the right form', steps, seen: String(answer.text).slice(0, 160) };
        history.push('(your last reply was not valid JSON: answer with the JSON object only)');
        continue;
      }
      bad = 0;
      // (v83) "done" while the screen says something went wrong: one look back first (her native sibling does the same)
      const wrong = !playing && plan.done ? trouble(seen, wordsBefore) : null;
      if (wrong && !secondLook) {
        secondLook = true;
        history.push(`(you said done, but the screen says "${wrong.slice(0, 80)}": check whether the task really is done, fix it if not, then finish)`);
        wordsBefore = seen?.words || [];
        continue;
      }
      wordsBefore = seen?.words || [];
      if (plan.say) ctx.say?.(plan.say);
      if (plan.done && !plan.actions.length) { summary = plan.say || 'done'; return { ok: true, steps: steps + 1, summary }; }
      const g = geometry(shot.d);
      // a point of the picture she saw -> real pixels (a zoomed picture is a part of the screen)
      const px = (x, y) => (zoom
        ? { x: g.x + (zoom.u0 + Number(x) / w * (zoom.u1 - zoom.u0)) * g.w, y: g.y + (zoom.v0 + Number(y) / h * (zoom.v1 - zoom.v0)) * g.h }
        : { x: g.x + Number(x) * g.w / w, y: g.y + Number(y) * g.h / h });
      const seenW = w, seenH = h;
      let refused = 0;
      for (const a of plan.actions.slice(0, playing ? 5 : 1)) {
        ctx.signal?.throwIfAborted();
        const kind = String(a.do || '').toLowerCase();
        let res = 'ok';
        let label = kind;
        if (!playing && !['wait', 'wait_for', 'note', 'zoom', 'cursor_position'].includes(kind)) {
          const sig = [kind, a.id ?? '', a.x ?? '', a.y ?? '', a.text ?? '', a.keys ?? '', a.name ?? a.app ?? '', a.dir ?? '', a.action ?? ''].join('|');
          if (blocked.has(sig)) { history.push(`${kind}: NOT DONE, you already did exactly this and nothing changed. Try another element, scroll, the keyboard, or finish`); refused++; continue; }
          pending.push(sig);
        }
        const item = a.id != null ? seen?.items.find((i) => i.id === Number(a.id)) : null;
        const target = item ? { x: item.x, y: item.y } : Number.isFinite(Number(a.x)) && Number.isFinite(Number(a.y)) ? px(a.x, a.y) : null;
        if (['click', 'double_click', 'triple_click', 'right_click', 'middle_click', 'move'].includes(kind)) {
          if (!target) { history.push(`${kind}: no such id or no x,y`); continue; }
          if (target.x < g.x || target.x >= g.x + g.w || target.y < g.y || target.y >= g.y + g.h) {
            history.push(`${kind}: coordinates are outside the captured monitor; look again and use an on-screen target`); continue;
          }
          const r = await pointAndPress(target.x, target.y, { button: kind === 'right_click' ? 'right' : kind === 'middle_click' ? 'middle' : 'left', clicks: kind === 'move' ? 0 : kind === 'triple_click' ? 3 : kind === 'double_click' ? 2 : 1, stopKey, fast: playing, mods: a.modifiers || a.modifier || null });
          if (r === 'BLOCKED') return { ok: false, steps, summary: 'Windows blocked or confined the pointer; the click was not performed' };
          if (r !== 'ok') return { ok: false, stopped: true, steps, summary: r === 'MOVED' ? 'the user took the mouse' : 'the user pressed the stop key' };
          expect = target;
          label = `${kind} ${item ? `[${item.id}] "${item.name}"` : `${Math.round(Number(a.x))},${Math.round(Number(a.y))}`}`;
          ctx.did?.(label);
        } else if (kind === 'type') {
          const pc = require('./pctools');
          const text = String(a.text ?? '');
          // (v83) a password or card box is the user's to fill: she never types into one
          const box = seen?.items.find((i) => i.focused) || (item && ['Edit', 'ComboBox'].includes(item.kind) ? item : null);
          if (box && (box.secret || /card ?(number|no)|credit card|debit card|cvv|cvc|security code|expiry|expiration|номер карты|cvc|cvv|срок действия/i.test(box.name))) {
            const line = box.secret ? 'You need to sign in yourself: I don’t type passwords. Tell me when you’re in and I’ll carry on.' : 'Your card details are yours to put in: I don’t type card numbers.';
            ctx.say?.(line);
            return { ok: true, steps: steps + 1, summary: line };
          }
          if (text) res = (await pc.typeText(text, ''))?.ok === false ? 'failed' : 'ok';
          if (a.enter === true || a.enter === 'true') await pc.pressKeys('enter', '', 40);
          label = `type "${text.slice(0, 40)}"`;
          ctx.did?.(label);
        } else if (kind === 'key' || kind === 'tap') {
          const r = playing || kind === 'tap' ? await hold(a.keys, 90, stopKey) : await require('./pctools').pressKeys(String(a.keys || ''), '', 40);
          res = r.ok === false ? (r.stopped ? 'STOP' : r.error || 'failed') : 'ok';
          label = `${kind} ${a.keys}`;
          ctx.did?.(label);
        } else if (kind === 'hold' && playing) {
          const r = await hold(a.keys, a.ms, stopKey);
          res = r.ok === false ? (r.stopped ? 'STOP' : r.error || 'failed') : 'ok';
          label = `hold ${a.keys} ${a.ms || 300}ms`;
        } else if (kind === 'look' && playing) {
          await look(a.dx, a.dy);
          label = `look ${a.dx || 0},${a.dy || 0}`;
        } else if (kind === 'mouse_hold' && playing) {
          const r = await holdButton(['right', 'middle'].includes(a.button) ? a.button : 'left', a.ms, stopKey);
          res = r.ok === false ? 'STOP' : 'ok';
          label = `mouse_hold ${a.button || 'left'} ${a.ms || 400}ms`;
        } else if (kind === 'shortcut') {
          const combo = SHORTCUTS[String(a.name || '').toLowerCase()];
          if (!combo) { history.push(`shortcut: no shortcut called "${a.name}"`); continue; }
          const r = await require('./pctools').pressKeys(combo, '', 60);
          res = r.ok === false ? r.error || 'failed' : 'ok';
          label = `shortcut ${a.name}`;
          ctx.did?.(label);
        } else if (kind === 'hold_key') {
          const r = await hold(a.keys, (Number(a.seconds) || 1) * 1000, stopKey);
          res = r.ok === false ? (r.stopped ? 'STOP' : r.error || 'failed') : 'ok';
          label = `hold_key ${a.keys}`;
        } else if (kind === 'mouse_down' || kind === 'mouse_up') {
          if (target) { const r = await glide(target.x, target.y, { stopKey, fast: playing }); if (r !== 'ok') return { ok: false, stopped: true, steps, summary: 'the user took the mouse' }; expect = target; }
          await ps(`${ev(BTN[['right', 'middle'].includes(a.button) ? a.button : 'left'][kind === 'mouse_down' ? 0 : 1])}; "ok"`);
          label = kind;
        } else if (kind === 'zoom') {
          const r = Array.isArray(a.region) ? a.region.map(Number) : [];
          if (r.length !== 4 || r.some((n) => !Number.isFinite(n)) || r[2] <= r[0] || r[3] <= r[1]) { history.push('zoom: give region as [x0,y0,x1,y1] of the picture'); continue; }
          // in picture pixels of what she saw (a zoom of a zoom is of that part)
          const base = zoom || { u0: 0, v0: 0, u1: 1, v1: 1 };
          const fx = (v, size) => v / size * (base.u1 - base.u0);
          view = { u0: base.u0 + fx(r[0], seenW), u1: base.u0 + fx(r[2], seenW), v0: base.v0 + r[1] / seenH * (base.v1 - base.v0), v1: base.v0 + r[3] / seenH * (base.v1 - base.v0) };
          label = 'zoom';
        } else if (kind === 'wait_for') {
          const needle = norm(a.text);
          const limit = Date.now() + Math.max(1, Math.min(30, Number(a.seconds) || 8)) * 1000;
          let found = false;
          while (needle && Date.now() < limit && !ctx.signal?.aborted) {
            const probe = await ctx.snap(1280);
            if ((await readText(probe.image)).some((l) => norm(l.text).includes(needle))) { found = true; break; }
            await sleep(700);
          }
          res = found ? 'ok' : 'not seen in time';
          label = `wait_for "${String(a.text || '').slice(0, 30)}"`;
        } else if (kind === 'open' || kind === 'window' || kind === 'clipboard') {
          if (kind === 'window') {
            const r = await windowAct({ action: a.action, name: a.name || a.app || '', left: a.left, top: a.top, width: a.width, height: a.height });
            res = r.ok ? 'ok' : r.error;
            label = `window ${a.action} ${a.name || ''}`.trim();
          } else if (kind === 'open') {
            const r = tool ? await tool('open_app', { name: String(a.app || a.name || '') }) : { ok: false, error: 'no way to open apps here' };
            res = r?.ok === false ? r.error || 'failed' : 'ok';
            label = `open ${a.app || a.name || ''}`;
            await sleep(1200);
          } else if (a.read) {
            const r = tool ? await tool('read_clipboard', {}) : null;
            history.push(`clipboard says: ${String(r?.text ?? r?.clipboard ?? JSON.stringify(r)).slice(0, 300)}`);
            continue;
          } else {
            const r = tool ? await tool('set_clipboard', { text: String(a.text ?? '') }) : { ok: false };
            res = r?.ok === false ? 'failed' : 'ok';
            label = 'clipboard set';
          }
          ctx.did?.(label);
        } else if (kind === 'note') {
          notes.push(String(a.text || '').slice(0, 200));
          label = 'note';
        } else if (kind === 'cursor_position') {
          const m = await state(stopKey);
          const gg = geometry(shot.d);
          history.push(`the pointer is at ${Math.round((m.x - gg.x) * seenW / gg.w)},${Math.round((m.y - gg.y) * seenH / gg.h)} of the picture`);
          continue;
        } else if (kind === 'scroll') {
          const side = /left|right/i.test(String(a.dir));
          const notches = Math.max(-30, Math.min(30, Math.round(Number(a.amount) || 5))) * (/up|left/i.test(String(a.dir)) ? -1 : 1);
          if (target) { const r = await glide(target.x, target.y, { stopKey, fast: true }); if (r !== 'ok') return { ok: false, stopped: true, steps, summary: 'the user took the mouse' }; expect = target; }
          await ps(`${ev(side ? 0x1000 : 0x0800, side ? 120 * notches : -120 * notches)}; "ok"`);
          label = `scroll ${side ? (notches > 0 ? 'right' : 'left') : notches > 0 ? 'down' : 'up'} ${Math.abs(notches)}`;
          ctx.did?.(label);
        } else if (kind === 'drag') {
          const from = px(a.x, a.y), to = px(a.to_x, a.to_y);
          if (![from.x, from.y, to.x, to.y].every(Number.isFinite)) { history.push('drag: needs x,y,to_x,to_y'); continue; }
          let r = await pointAndPress(from.x, from.y, { stopKey, press: false });
          if (r === 'ok') {
            await ps(`${ev(0x02)}; Start-Sleep -Milliseconds 80; "ok"`);
            try { r = await glide(to.x, to.y, { stopKey }); }
            finally { await ps(`${ev(0x04)}; "ok"`); }
          }
          if (r !== 'ok') return { ok: false, stopped: true, steps, summary: 'the user took the mouse' };
          expect = to;
          label = 'drag';
          ctx.did?.(label);
        } else if (kind === 'wait') {
          await sleep(Math.max(0.2, Math.min(10, Number(a.seconds) || 1)) * 1000);
          label = 'wait';
        } else {
          history.push(`${kind}: not an action you can do`);
          continue;
        }
        if (res === 'STOP') return { ok: false, stopped: true, steps, summary: 'the user pressed the stop key' };
        history.push(`${label}${res === 'ok' ? '' : ` -> ${res}`}`);
        if (!playing) await sleep(120);
      }
      idle = plan.actions.length && refused >= Math.min(plan.actions.length, playing ? 5 : 1) ? idle + 1 : 0;
      if (idle >= 3) return { ok: false, steps: steps + 1, summary: 'stuck: kept repeating actions that did nothing' };
      if (!playing) await sleep(450); // the screen settles
      const mouse = await state(stopKey);
      expect = { x: mouse.x, y: mouse.y };
      if (plan.done && plan.actions.length <= (playing ? 5 : 1)) { summary = plan.say || 'done'; return { ok: true, steps: steps + 1, summary }; }
    }
    return { ok: !summary || summary === 'time is up', steps, summary: summary || `stopped after ${steps} steps`, ...(summary ? {} : { note: 'step limit reached' }) };
  } finally {
    await off();
  }
}


// The whole job: asked first, her red frame around the screen and her pointer on while she works, her words before and after
let activeControl = null;
function stop() { activeControl?.abort(); pointer.stop(); }
async function operate(job, ctx) {
  if (!WIN) return { ok: false, error: 'Windows only' };
  if (activeControl) return { ok: false, error: 'Управление ПК уже выполняется. F8 — остановить.' };
  const control = new AbortController(); activeControl = control;
  ctx = { ...ctx, signal: ctx.signal ? AbortSignal.any([ctx.signal, control.signal]) : control.signal };
  const playing = Boolean(job.game);
  let result, started = false;
  try {
    if (!(await ctx.confirm?.({ kind: 'control', text: playing ? job.game + ': ' + job.task : job.task }))) return { ok: false, error: 'the user said no' };
    ctx.signal.throwIfAborted();
    if (!playing) await ps('[void][Capri.Pilot]::ClipCursor([IntPtr]::Zero)').catch(() => {});
    started = true;
    ctx.announce?.(playing ? 'game' : 'start', job);
    ctx.frame?.(true, playing ? 'F8' : 'Esc / F8');
    result = await drive(job, ctx);
  } catch (err) {
    result = ctx.signal.aborted ? { ok: false, stopped: true, summary: 'stopped' } : { ok: false, error: err.message };
  } finally {
    if (activeControl === control) activeControl = null;
    try { if (started) ctx.frame?.(false); } finally { await off(); }
  }
  ctx.announce?.(result.stopped ? 'stopped' : result.ok ? 'done' : 'failed', job);
  return result;
}

// click_on, fast: the control or text called `target`, found without asking the model (null when not clear)
async function quickFind(target, shot) {
  if (!WIN) return null;
  const seen = await sight(shot);
  const it = match(seen.items, target);
  return it ? { x: it.x, y: it.y, name: it.name } : null;
}

// the text of the screen in reading order, to read aloud
function ocrQuality(lines) {
  const text = lines.map(l => l.text).join(' ');
  const words = text.match(/[A-Za-zА-Яа-яЁё]{2,}/g) || [];
  const symbols = (text.match(/[^\p{L}\p{N}\s.,!?;:'"—–-]/gu) || []).length;
  return words.reduce((n, w) => n + Math.min(w.length, 12), 0) - symbols * 3;
}
function enhanceOcrImage(image) {
  const size = image.getSize();
  const width = Math.min(3000, Math.max(size.width, Math.round(size.width * 1.45)));
  const scaled = image.resize({ width, quality: 'best' });
  const bitmap = scaled.toBitmap();
  for (let i = 0; i < bitmap.length; i += 4) {
    const gray = Math.max(0, Math.min(255, Math.round((bitmap[i] * .114 + bitmap[i + 1] * .587 + bitmap[i + 2] * .299 - 128) * 1.35 + 128)));
    bitmap[i] = bitmap[i + 1] = bitmap[i + 2] = gray;
  }
  return nativeImage.createFromBitmap(bitmap, scaled.getSize());
}
async function screenText(shot, language = null) {
  let lines = await readText(shot.image, language);
  if (language === 'en') {
    try {
      const enhanced = await readText(enhanceOcrImage(shot.image), language);
      if (ocrQuality(enhanced) > ocrQuality(lines) * 1.1) lines = enhanced;
    } catch { /* keep the original recognition */ }
  }
  return lines.sort((a, b) => (Math.abs(a.y - b.y) < 10 ? a.x - b.x : a.y - b.y)).map((l) => l.text).join('\n');
}

function textLocations(lines, {width,height}) {
  if (!width || !height) return [];
  return [...lines].sort((a,b)=>a.y-b.y || a.x-b.x).slice(0,80).map(line=>({
    text:String(line.text||'').slice(0,200),
    horizontal:(line.x+line.w/2)/width<1/3?'слева':(line.x+line.w/2)/width<2/3?'по центру':'справа',
    vertical:(line.y+line.h/2)/height<1/3?'вверху':(line.y+line.h/2)/height<2/3?'посередине':'внизу',
  }));
}
async function screenTextLocations(shot) {
  return textLocations(await readText(shot.image),shot.image.getSize());
}

// A page of the window under the pointer / in front, scrolled: by wheel notches, or to the very top or bottom by keys.
// way: down | up | top | bottom; pages: how many (a page is about 8 notches)
async function scrollPage({ way = 'down', pages = 1, at = null }) {
  if (!WIN) return { ok: false, error: 'Windows only' };
  const w = String(way).toLowerCase();
  if (w === 'top' || w === 'bottom') {
    const r = await require('./pctools').pressKeys(w === 'top' ? 'ctrl+home' : 'ctrl+end', '', 60);
    return r.ok === false ? r : { ok: true, scrolled: w };
  }
  if (!['down', 'up'].includes(w)) return { ok: false, error: 'way: down, up, top or bottom' };
  const notches = Math.max(1, Math.min(60, Math.round((Number(pages) || 1) * 8))) * (w === 'up' ? -1 : 1);
  const was = worn;
  await wear();
  try {
    if (at) { const r = await glide(at.x, at.y, { fast: true }); if (r !== 'ok') return { ok: false, error: 'the user took the mouse' }; }
    // in small steps, so a page moves smoothly and she can be seen scrolling
    const step = notches > 0 ? 2 : -2;
    const parts = Math.ceil(Math.abs(notches) / 2);
    await ps(`1..${parts} | ForEach-Object { ${ev(0x0800, -120 * step)}; Start-Sleep -Milliseconds 35 }; "ok"`, 8000 + parts * 60);
    return { ok: true, scrolled: w, pages: Number(pages) || 1 };
  } finally {
    if (!was) { await sleep(250); await off(); }
  }
}

// read_screen: what's on the screen as text, fast
async function readScreen(shot) {
  const seen = await sight(shot);
  return { ok: true, items: seen.items.length, text: seen.text.slice(0, 3500) };
}

module.exports = { wayOut, trouble, parseReply, stop, screenText, screenTextLocations, textLocations, scrollPage, offSync, windowAct, SHORTCUTS, operate, quickFind, readScreen, clickAt, wear, off, recover, glide, hold, look, holdButton, state, sight, match, parseReply, codesOf, geometry };
