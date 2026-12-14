const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const local = path.join(require('node:os').homedir(), '.cargo', 'bin', 'rustc.exe');
const compiler = fs.existsSync(local) ? local : 'rustc';
for (const name of ['commands','windows']) execFileSync(compiler, [
  '--edition=2021', '--target', 'wasm32-unknown-unknown', '--crate-type', 'cdylib',
  '-C', 'opt-level=s', '-C', 'panic=abort', '-C', 'strip=symbols',
  `native/${name}.rs`, '-o', `src/main/${name}.wasm`,
], {stdio:'inherit'});
