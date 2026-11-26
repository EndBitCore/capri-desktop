'use strict';

// (v82) She notices when Windows itself reports trouble: a program that crashed or hung (Windows' Application log),
// a blue screen or a power cut the PC came back from (the System log). Windows' own event log is asked every
// minute or so through her PowerShell that is already running (apps.js) — only for what's new since the last look,
// only these few kinds, and nothing of it leaves the PC. An error *window* on screen is windows.ps1's (`problem`).

const WIN = process.platform === 'win32';
const EVERY_MS = 50 * 1000;
const FIRST_LOOK_BACK_S = 10 * 60; // at her start: what happened just before (a blue screen she came back from)

// what is asked of the event log: the last `secs` seconds, a handful at most, each as one small object
const script = (secs) => `
$ErrorActionPreference = 'SilentlyContinue'
$since = (Get-Date).AddSeconds(-${Math.max(30, Math.round(secs))})
$out = @()
Get-WinEvent -FilterHashtable @{ LogName = 'Application'; ProviderName = 'Application Error', 'Application Hang'; StartTime = $since } -MaxEvents 6 | ForEach-Object {
  $out += [pscustomobject]@{ log = 'app'; id = $_.Id; rec = $_.RecordId; at = $_.TimeCreated.ToUniversalTime().ToString('o'); app = [string]$_.Properties[0].Value; module = [string]$_.Properties[3].Value; code = [string]$_.Properties[6].Value }
}
Get-WinEvent -FilterHashtable @{ LogName = 'System'; Id = 41, 1001, 6008; Level = 1, 2; StartTime = $since } -MaxEvents 4 | ForEach-Object {
  $out += [pscustomobject]@{ log = 'sys'; id = $_.Id; rec = $_.RecordId; at = $_.TimeCreated.ToUniversalTime().ToString('o'); app = [string]$_.ProviderName; module = ''; code = [string]$_.Properties[0].Value }
}
ConvertTo-Json -InputObject @($out) -Compress`;

// her own helpers and Windows' crash reporter are not news
const NOT_NEWS = /^(?:werfault|powershell|conhost|llama-server|electron|capri)(?:\.exe)?$/i;

/** One event from the log as she'd take it: { kind, app, detail, key, event } or null (not worth a word). */
function describe(e) {
  if (!e || typeof e !== 'object') return null;
  const app = String(e.app || '').trim().replace(/\.exe$/i, '').slice(0, 60);
  const key = `${e.log}:${e.rec}`;
  if (e.log === 'app') {
    if (!app || NOT_NEWS.test(app)) return null;
    if (Number(e.id) === 1002) return { kind: 'hang', app, detail: '', key, event: `The program "${app}" stopped responding (it hung) and Windows closed it.` };
    if (Number(e.id) !== 1000) return null;
    const module = String(e.module || '').trim().slice(0, 60);
    const code = String(e.code || '').trim().slice(0, 20);
    return { kind: 'crash', app, detail: [module, code].filter(Boolean).join(', '), key, event: `The program "${app}" just crashed${module ? ` (faulting module ${module}${code ? `, exception ${code}` : ''})` : ''}.` };
  }
  if (e.log === 'sys') {
    const id = Number(e.id);
    if (id === 1001 && /WER-SystemErrorReporting|BugCheck/i.test(e.app)) return { kind: 'bsod', app: 'Windows', detail: String(e.code || '').slice(0, 40), key, event: `Windows came back from a blue screen (bug check ${String(e.code || '').slice(0, 40) || 'unknown'}).` };
    if (id === 41 || id === 6008) return { kind: 'power', app: 'Windows', detail: '', key, event: 'The PC was shut down unexpectedly last time (a power cut, a hard reset or a freeze).' };
  }
  return null;
}

/**
 * Starts the watch. onError({ kind, app, detail, event }) for each new trouble; enabled() says whether to look at all.
 * `ps` is apps.powershell (a test hands in its own). Returns { stop, look } (look: one check now, for tests).
 */
function start({ ps, onError, enabled = () => true, every = EVERY_MS } = {}) {
  if (!ps || !onError) return { stop() {}, look: async () => [] };
  const seen = new Set();
  let lastLook = 0;
  let looking = false;
  let lastSaid = 0;
  const look = async () => {
    if (looking || !enabled()) return [];
    looking = true;
    try {
      const now = Date.now();
      const secs = lastLook ? (now - lastLook) / 1000 + 20 : FIRST_LOOK_BACK_S;
      const out = await ps(script(secs), 20000);
      lastLook = now;
      let list = [];
      try { list = JSON.parse(out || '[]'); } catch { list = []; }
      if (!Array.isArray(list)) list = [list];
      const fresh = [];
      for (const raw of list) {
        const e = describe(raw);
        if (!e || seen.has(e.key)) continue;
        seen.add(e.key);
        fresh.push(e);
      }
      if (seen.size > 500) { const keep = [...seen].slice(-200); seen.clear(); for (const k of keep) seen.add(k); }
      // one word at a time: a program crashing in a loop doesn't make her talk in a loop
      const worst = fresh.find((e) => e.kind === 'bsod') || fresh.find((e) => e.kind === 'crash') || fresh[0];
      if (worst && Date.now() - lastSaid > 60000) {
        lastSaid = Date.now();
        const { key, ...told } = worst;
        try { onError({ ...told, more: fresh.length - 1 }); } catch { /* her window is gone */ }
      }
      return fresh;
    } catch {
      return [];
    } finally {
      looking = false;
    }
  };
  if (!WIN && every === EVERY_MS) return { stop() {}, look };
  const first = setTimeout(look, 25000);
  const timer = setInterval(look, every);
  first.unref?.();
  timer.unref?.();
  return { stop() { clearTimeout(first); clearInterval(timer); }, look };
}

module.exports = { start, describe, script };
