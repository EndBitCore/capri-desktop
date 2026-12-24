const {spawn, execFileSync} = require('node:child_process');
const path = require('node:path');
let binary = require('electron');
if (process.platform === 'win32') {
  execFileSync(process.execPath, [require.resolve('./capri-runtime.cjs')], { windowsHide: true });
  binary = path.join(path.dirname(binary), 'Capri.exe');
}
const child = spawn(binary, ['.', ...process.argv.slice(2)], {stdio:'inherit', windowsHide:true});
child.on('exit', code => { process.exitCode = code ?? 1; });
