'use strict';
// Build-time snapshot of Filee's format graph. The wheel reads this JSON directly and does not
// start a console process while a file is being dragged.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const exe = path.join(root, 'vendor', 'filee', 'filee-cli.exe');
const output = path.join(root, 'vendor', 'filee', 'formats-catalog.json');
function run(args) {
  const result = spawnSync(exe, args, { encoding: 'utf8', windowsHide: true, shell: false, maxBuffer: 16 * 1024 * 1024 });
  if (result.status !== 0) throw new Error(result.stderr || `filee-cli: ${result.status}`);
  return JSON.parse(result.stdout);
}
const list = run(['formats', '--json']).formats || [];
const catalog = {};
for (const item of list) {
  const details = run(['formats', item.id, '--json']);
  catalog[item.id] = details;
}
fs.writeFileSync(output, `${JSON.stringify({ version: 1, formats: catalog })}\n`);
console.log(`Filee catalogue: ${Object.keys(catalog).length} formats`);
