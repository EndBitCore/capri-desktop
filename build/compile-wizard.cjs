'use strict';
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

// The NSIS host is 32-bit even when the application is built for x64.
const locator = path.join(process.env['ProgramFiles(x86)'], 'Microsoft Visual Studio', 'Installer', 'vswhere.exe');
const root = execFileSync(locator, ['-latest', '-products', '*', '-requires',
  'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath'], { encoding: 'utf8' }).trim();
if (!root) throw Error('Install Visual Studio Build Tools with Desktop development with C++.');
const envScript = path.join(root, 'VC', 'Auxiliary', 'Build', 'vcvars32.bat');
fs.mkdirSync(path.join(__dirname, 'native'), { recursive: true });
const compile = 'cl /nologo /utf-8 /std:c++17 /O2 /MT /W4 /WX /LD /DUNICODE /D_UNICODE /Fo:native\\wizard.obj wizard.cpp ' +
  'user32.lib gdi32.lib comctl32.lib /link /OUT:native\\CapriUI.dll /IMPLIB:native\\CapriUI.lib';
execFileSync('cmd.exe', ['/d', '/s', '/c', `call "${envScript}" && ${compile}`], {
  cwd: __dirname, stdio: 'inherit', windowsVerbatimArguments: true,
});
