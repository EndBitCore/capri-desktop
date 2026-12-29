'use strict';

const { execFile } = require('node:child_process');
const { stat } = require('node:fs/promises');
const path = require('node:path');

function commandOutput(file, args) {
  return new Promise(resolve => {
    execFile(file, args, {windowsHide:true, timeout:5000}, (error, stdout) => resolve(error ? '' : stdout));
  });
}

async function findWindowsCodex(env = process.env, run = commandOutput, fileExists = async file =>
  (await stat(file).catch(() => null))?.isFile()) {
  const system = path.win32.join(env.SystemRoot || 'C:\\Windows', 'System32');
  const lines = value => String(value).split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const onPath = lines(await run(path.win32.join(system, 'where.exe'), ['codex.exe', 'codex.cmd']));
  const usable = async candidates => {
    for (const file of candidates) {
      if (path.win32.isAbsolute(file) && /[\\/]codex\.(?:exe|cmd)$/i.test(file) && await fileExists(file)) return file;
    }
    return null;
  };
  const installed = await usable([...onPath, ...(env.APPDATA ? [path.win32.join(env.APPDATA, 'npm', 'codex.cmd')] : [])]);
  if (installed) return installed;
  const storePaths = await run(path.win32.join(system, 'WindowsPowerShell', 'v1.0', 'powershell.exe'), [
    '-NoProfile', '-NonInteractive', '-Command',
    "Get-AppxPackage -Name OpenAI.Codex | Sort-Object Version -Descending | ForEach-Object { Join-Path $_.InstallLocation 'app\\resources\\codex.exe' }",
  ]);
  return usable(lines(storePaths));
}

let resolving;
async function codexCommand(args) {
  if (process.platform !== 'win32') return {file:'codex', args, options:{}};
  resolving ??= findWindowsCodex();
  const file = await resolving;
  if (!file) {
    resolving = null;
    throw new Error('Codex не найден. Установите Codex Desktop или Codex CLI и повторите вход.');
  }
  if (/\.exe$/i.test(file)) return {file, args, options:{}};
  // npm installs a .cmd shim. Use its directory even when Capri was launched with an old PATH.
  const quoted = args.map(arg => /\s/.test(arg) ? `"${arg}"` : arg).join(' ');
  const env = {...process.env};
  const pathKey = Object.keys(env).find(key => key.toLowerCase() === 'path') || 'Path';
  env[pathKey] = path.win32.dirname(file) + ';' + (env[pathKey] || '');
  return {file:'cmd.exe', args:['/d', '/c', `codex.cmd ${quoted}`], options:{env}};
}

module.exports = {codexCommand, findWindowsCodex};
