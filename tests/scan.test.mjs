// "Scan for viruses": what her file card says (scanline.js) — Windows Defender only (v47: no VirusTotal)
import test from 'node:test';
import assert from 'node:assert/strict';
const { scanText } = await import('../src/renderer/js/scanline.js');

test('Defender clean: says so, nothing about VirusTotal', () => {
  const r = scanText({ ok: true, defender: { ok: true, clean: true, threats: [] } }, true);
  assert.match(r.text, /Защитник Windows: угроз нет/);
  assert.doesNotMatch(r.text, /VirusTotal/);
  assert.equal(r.danger, false);
});

test('a threat: red, with its name', () => {
  const r = scanText({ ok: true, defender: { ok: true, clean: false, threats: ['Trojan:Win32/X'] } }, true);
  assert.equal(r.danger, true);
  assert.match(r.text, /Trojan:Win32\/X/);
});
