const {execFileSync} = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const local = path.join(require('node:os').homedir(), '.cargo', 'bin', 'rustc.exe');
const compiler = fs.existsSync(local) ? local : 'rustc';
execFileSync(compiler, [
  '--target', 'wasm32-unknown-unknown', '--crate-type', 'cdylib',
  '-C', 'opt-level=s', '-C', 'panic=abort', '-C', 'strip=symbols',
  'native/scratch.rs', '-o', 'src/renderer/js/scratch.wasm',
], {stdio:'inherit'});
