'use strict';

// Music on the PC. What's playing comes from Windows itself (the media controls every player reports to: Spotify,
// YouTube or Yandex Music in a browser, the Media Player, VLC…): playing or not, title and artist. She looks every
// few seconds (one cheap call in her PowerShell that stays open) and shows green notes over her head while it plays.

const apps = require('./apps');

const WIN = process.platform === 'win32';
const EVERY_MS = 15000;

const NOW = `Add-Type -AssemblyName System.Runtime.WindowsRuntime
if (-not $global:CapriAsTask) { $global:CapriAsTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0] }
function CapriAwait($op, $type) { $t = $global:CapriAsTask.MakeGenericMethod($type).Invoke($null, @($op)); [void]$t.Wait(4000); $t.Result }
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$mgr = CapriAwait ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
$out = @()
foreach ($s in $mgr.GetSessions()) {
  try {
    $p = CapriAwait ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $out += [ordered]@{ app = $s.SourceAppUserModelId; playing = ($s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing'); title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle }
  } catch {}
}
ConvertTo-Json -InputObject @($out) -Compress`;

/** The players Windows knows of: [{ app, playing, title, artist, album }] (the playing ones first). */
function parse(raw) {
  try {
    const s = String(raw || '');
    const list = JSON.parse(s.slice(s.indexOf('[')));
    return [].concat(list || []).filter((m) => m && typeof m === 'object')
      .map((m) => ({ app: String(m.app || ''), playing: Boolean(m.playing), title: String(m.title || '').trim(), artist: String(m.artist || '').trim(), album: String(m.album || '').trim() }))
      .sort((a, b) => Number(b.playing) - Number(a.playing));
  } catch {
    return [];
  }
}

/** What plays right now: { app, playing, title, artist } or null. */
async function now() {
  if (!WIN) return null;
  try {
    return parse(await apps.powershell(NOW, 9000))[0] || null;
  } catch {
    return null;
  }
}

let timer = null;
let firstTimer = null;
let last = '';
/** Calls onChange({ playing, title, artist, app }) whenever that changes. */
function watch(onChange, enabled = () => true) {
  if (!WIN || timer) return;
  let busy = false;
  const look = async () => {
    if (busy || !enabled()) return;
    busy = true;
    try {
      const m = await now();
      if (!enabled()) return;
      const state = { playing: Boolean(m?.playing), title: m?.title || '', artist: m?.artist || '', app: m?.app || '' };
      const key = JSON.stringify(state);
      if (key !== last) {
        last = key;
        onChange(state);
      }
    } finally {
      busy = false;
    }
  };
  timer = setInterval(look, EVERY_MS);
  timer.unref?.();
  firstTimer = setTimeout(look, 8000);
  firstTimer.unref?.();
}

module.exports = { now, watch, parse, stop: () => { clearInterval(timer); clearTimeout(firstTimer); timer = null; firstTimer = null; } };
