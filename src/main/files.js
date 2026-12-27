'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app, shell, desktopCapturer, screen } = require('electron');
const { powershell } = require('./apps');

const resultLimit = 8;
const approvedPaths = new Set();
const excludedParts = /(?:^|[\\/])(?:node_modules|appdata|\.git|site-packages|\$recycle\.bin)(?:[\\/]|$)/i;
const sourceExtensions = new Set(['js', 'mjs', 'cjs', 'ts', 'tsx', 'jsx', 'json', 'map', 'lock', 'yml', 'yaml', 'py', 'css', 'html', 'md', 'txt', 'xml', 'log']);

function searchWords(value) {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/\p{M}/gu, '').split(/[^\p{L}\p{N}.]+/u)
    .filter(word => word.length >= 2).slice(0, 5);
}

function collectResults(paths) {
  const results = [];
  for (const file of new Set(paths)) {
    if (excludedParts.test(file)) continue;
    try {
      const time = fs.statSync(file).mtimeMs;
      results.push({ path: file, name: path.basename(file), folder: path.basename(path.dirname(file)), time });
      approvedPaths.add(file);
    } catch {
      continue;
    }
    if (results.length === resultLimit) break;
  }
  return results;
}

function directoryMatches(words, extensions) {
  const folders = ['desktop', 'documents', 'downloads', 'pictures', 'music', 'videos'].map(name => app.getPath(name));
  if (process.env.OneDrive) folders.push(process.env.OneDrive);
  const pending = folders.map(folder => ({ folder, depth: 0 }));
  const matches = [];
  let visited = 0;
  for (let cursor = 0; cursor < pending.length && visited < 40000 && matches.length < resultLimit * 3; cursor++) {
    const { folder, depth } = pending[cursor];
    let entries;
    try {
      entries = fs.readdirSync(folder, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      visited++;
      const file = path.join(folder, entry.name);
      if (entry.name.startsWith('.') || excludedParts.test(file)) continue;
      const name = searchWords(entry.name).join(' ');
      const extension = path.extname(entry.name).slice(1).toLowerCase();
      if (words.every(word => name.includes(word)) && (!extensions.length || extensions.includes(extension))) {
        matches.push(file);
      }
      if (entry.isDirectory() && depth < 5) pending.push({ folder: file, depth: depth + 1 });
    }
  }
  return matches;
}

async function windowsMatches(words, extensions) {
  const terms = words.map(word => word.replace(/[^\p{L}\p{N}.]/gu, '')).filter(Boolean);
  const types = extensions.map(extension => String(extension).replace(/[^a-z0-9]/gi, '')).filter(Boolean);
  if (!terms.length && !types.length) return [];

  const nameConditions = terms.map(term => `System.FileName LIKE '%${term}%'`);
  if (types.length) nameConditions.push(`(${types.map(type => `System.FileExtension = '.${type}'`).join(' OR ')})`);
  const filters = [nameConditions.join(' AND ')];
  if (terms.length && !types.length) {
    const contains = terms.map(term => `"${term}"`).join(' AND ');
    const excluded = [...sourceExtensions].map(type => `System.FileExtension <> '.${type}'`).join(' AND ');
    filters.push(`CONTAINS(*, '${contains}') AND ${excluded}`);
  }
  const scope = `file:${app.getPath('home')}`.replace(/'/g, "''");
  const exclusion = "NOT System.ItemUrl LIKE '%node_modules%' AND NOT System.ItemUrl LIKE '%/AppData/%' AND NOT System.ItemUrl LIKE '%/.git/%'";
  const commands = [
    '$connection = New-Object -ComObject ADODB.Connection',
    "$connection.Open(\"Provider=Search.CollatorDSO;Extended Properties='Application=Windows';\")"
  ];
  for (const filter of filters) {
    const sql = `SELECT TOP ${resultLimit} System.ItemUrl FROM SYSTEMINDEX WHERE SCOPE='${scope}' AND ${exclusion} AND ${filter} ORDER BY System.DateModified DESC`.replace(/'/g, "''");
    commands.push(`$rows = New-Object -ComObject ADODB.Recordset; $rows.Open('${sql}', $connection); while (-not $rows.EOF) { $rows.Fields.Item('System.ItemUrl').Value; $rows.MoveNext() }; $rows.Close()`);
  }
  const output = await powershell(commands.join('; '), 10000).catch(() => null);
  if (output == null) return [];
  const paths = [];
  for (const line of output.split(/\r?\n/)) {
    const url = line.trim();
    if (!/^file:/i.test(url)) continue;
    try {
      paths.push(decodeURIComponent(url.slice(5)).replace(/\//g, '\\'));
    } catch {
      continue;
    }
  }
  return paths;
}

async function search({ query = '', exts = [] } = {}) {
  const words = searchWords(query);
  if (!words.length && !exts.length) return [];
  const indexed = require('./fileindex').search(query, { exts, limit: resultLimit });
  const local = collectResults(indexed.map(item => item.path));
  if (local.length) return local;

  const windows = collectResults(await windowsMatches(words, exts));
  if (windows.length) return windows;
  return collectResults(directoryMatches(words, exts));
}

async function open(file, { reveal = false } = {}) {
  const approved = approvedPaths.has(file) || require('./fileindex').has(file) || require('./everything').gave(file);
  if (!approved) throw new Error('not one she found');
  if (!fs.existsSync(file)) throw new Error(`it's gone: ${file}`);
  if (reveal) {
    shell.showItemInFolder(file);
    return;
  }
  const error = await shell.openPath(file);
  if (error) throw new Error(error);
}

async function screenshot(display) {
  const target = display || screen.getPrimaryDisplay();
  const scale = target.scaleFactor || 1;
  const thumbnailSize = {
    width: Math.round(target.bounds.width * scale),
    height: Math.round(target.bounds.height * scale)
  };
  const screens = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize });
  const selected = screens.find(item => item.display_id === String(target.id)) || screens[0];
  if (!selected || selected.thumbnail.isEmpty()) throw new Error('no picture of the screen');

  const directory = path.join(app.getPath('pictures'), 'Screenshots');
  fs.mkdirSync(directory, { recursive: true });
  const timestamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
  const file = path.join(directory, `Capri ${timestamp}.png`);
  fs.writeFileSync(file, selected.thumbnail.toPNG());
  approvedPaths.add(file);
  return { path: file, name: path.basename(file) };
}

module.exports = { search, open, screenshot };
