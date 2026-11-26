'use strict';

// "Scan for viruses" on a file of hers (her file cards): Windows Defender looks at it right here, on this PC (no key, no
// network, nothing uploaded). (v47: the VirusTotal check is gone.)

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');

const WIN = process.platform === 'win32';

const sha256 = (file) => new Promise((done, fail) => {
  const h = crypto.createHash('sha256');
  fs.createReadStream(file).on('data', (b) => h.update(b)).on('end', () => done(h.digest('hex'))).on('error', fail);
});

// Defender's command-line scanner: the newest platform's, else the one in Program Files
function mpCmdRun() {
  const platform = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Microsoft', 'Windows Defender', 'Platform');
  try {
    const newest = fs.readdirSync(platform).filter((d) => /^\d/.test(d)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).pop();
    if (newest && fs.existsSync(path.join(platform, newest, 'MpCmdRun.exe'))) return path.join(platform, newest, 'MpCmdRun.exe');
  } catch { /* not there */ }
  const old = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Windows Defender', 'MpCmdRun.exe');
  return fs.existsSync(old) ? old : '';
}

/** Windows Defender on this one file (it reports, it doesn't delete): { ok, clean, threats: [names] } or { ok: false, error } */
function defender(file) {
  return new Promise((done) => {
    const exe = WIN ? mpCmdRun() : '';
    if (!exe) { done({ ok: false, error: 'Windows Defender is not on this PC (another antivirus?)' }); return; }
    execFile(exe, ['-Scan', '-ScanType', '3', '-File', file, '-DisableRemediation'], { windowsHide: true, timeout: 180000 }, (err, out = '') => {
      const text = String(out);
      const threats = [...text.matchAll(/Threat\s*:\s*(.+)/gi)].map((m) => m[1].trim());
      const code = err ? err.code : 0;
      if (code === 2 || threats.length) done({ ok: true, clean: false, threats: threats.length ? threats : ['threat'] });
      else if (code === 0 || /found no threats/i.test(text)) done({ ok: true, clean: true, threats: [] });
      else done({ ok: false, error: /0x80508023|disabled|turned off/i.test(text) ? 'Windows Defender is turned off (another antivirus?)' : `Defender: ${String(text).split('\n').map((l) => l.trim()).filter(Boolean).pop() || err?.message || 'failed'}` });
    });
  });
}

module.exports = { defender, sha256 };
