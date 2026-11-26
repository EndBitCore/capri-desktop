'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { randomBytes } = require('node:crypto');
function parseKey(raw) {
  raw = String(raw || '').trim();
  if (raw.length > 1000000) throw Error('Слишком большой профиль');
  if (raw.startsWith('{')) {
    const p = JSON.parse(raw);
    if (!p.type || !p.server || !p.port) throw Error('Нужен JSON сервера Mihomo с type, server, port');
    return { ...p, name: 'Capri' };
  }
  if (raw.startsWith('vmess://')) {
    const v = JSON.parse(Buffer.from(raw.slice(8), 'base64').toString('utf8'));
    if (!v.add || !v.id || !Number.isInteger(Number(v.port)) || Number(v.port) < 1 || Number(v.port) > 65535) throw Error('Некорректный VMess');
    const p = { name:'Capri', type:'vmess', server:v.add, port:Number(v.port), uuid:v.id, alterId:Number(v.aid || 0), cipher:v.scy || 'auto', tls:v.tls === 'tls', servername:v.sni || v.host || v.add, network:v.net || 'tcp', udp:true };
    if (p.network === 'ws') p['ws-opts'] = { path:v.path || '/', headers:{ Host:v.host || v.add } };
    if (p.network === 'grpc') p['grpc-opts'] = { 'grpc-service-name':v.path || '' };
    return p;
  }
  const u = new URL(raw), q = u.searchParams, type = u.protocol.slice(0, -1);
  const p = { name: 'Capri', server: u.hostname.replace(/^\[|\]$/g, ''), port: Number(u.port) };
  if (!p.server || !Number.isInteger(p.port) || p.port < 1 || p.port > 65535) throw Error('Укажите адрес и порт сервера');
  const user = decodeURIComponent(u.username);
  if (type === 'vless') {
    Object.assign(p, { type, uuid: user, udp: true, tls: ['tls', 'reality'].includes(q.get('security')), network: q.get('type') || 'tcp' });
    if (q.get('flow')) p.flow = q.get('flow');
    if (q.get('pbk')) p['reality-opts'] = { 'public-key': q.get('pbk'), 'short-id': q.get('sid') || '' };
  } else if (['trojan','hysteria2','hy2'].includes(type)) {
    Object.assign(p, { type: type === 'hy2' ? 'hysteria2' : type, password: user + (u.password ? ':' + decodeURIComponent(u.password) : ''), udp: true });
    if (q.get('obfs')) { p.obfs = q.get('obfs'); p['obfs-password'] = q.get('obfs-password') || ''; }
  } else if (type === 'ss') {
    const auth = u.password ? user + ':' + decodeURIComponent(u.password) : Buffer.from(user, 'base64').toString('utf8');
    const at = auth.indexOf(':');
    if (at < 1 || q.has('plugin')) throw Error('SS с плагином импортируйте как JSON Mihomo');
    Object.assign(p, { type: 'ss', cipher: auth.slice(0, at), password: auth.slice(at + 1), udp: true });
  } else throw Error('Поддержаны vless://, trojan://, ss://, hysteria2:// и JSON сервера Mihomo');
  if (q.get('sni') || q.get('peer')) p.servername = q.get('sni') || q.get('peer');
  if (q.get('fp')) p['client-fingerprint'] = q.get('fp');
  if (p.network === 'ws') p['ws-opts'] = { path: q.get('path') || '/', headers: { Host: q.get('host') || p.server } };
  if (p.network === 'grpc') p['grpc-opts'] = { 'grpc-service-name': q.get('serviceName') || '' };
  if (q.get('allowInsecure') === '1' || q.get('insecure') === '1') throw Error('Исправьте сертификат сервера: отключение проверки TLS запрещено');
  return p;
}
function parseImport(text) {
  text = String(text || '').replace(/^﻿/, '').trim();
  if (!text || text.length > 1000000) throw Error('Пустой или слишком большой профиль (до 1 МБ)');
  if (/^[A-Za-z0-9+/_=\s-]+$/.test(text) && !text.startsWith('{')) {
    text = Buffer.from(text.replace(/\s/g, ''), 'base64').toString('utf8').trim();
  }
  let entries;
  if (text.startsWith('{') || text.startsWith('[')) {
    const data = JSON.parse(text);
    entries = Array.isArray(data) ? data : Array.isArray(data.proxies) ? data.proxies : [data];
    entries = entries.map(p => JSON.stringify(p));
  } else if (/^\s*(?:proxies|proxy-groups|mixed-port|port|mode|rules):/m.test(text)) {
    const yaml = require('./vendor-js-yaml/js-yaml');
    const data = yaml.load(text, {schema:yaml.JSON_SCHEMA, maxAliasCount:50});
    if (!Array.isArray(data?.proxies)) throw Error('В YAML нет списка proxies');
    entries = data.proxies.map(p => JSON.stringify(p));
  } else entries = text.split(/\r?\n/).map(x => x.trim()).filter(x => x && !x.startsWith('#'));
  if (!entries.length || entries.length > 500) throw Error('В подписке должно быть от 1 до 500 серверов');
  return entries.map((key, i) => {
    const proxy = parseKey(key);
    let name = proxy.server;
    try { name = key.startsWith('{') ? JSON.parse(key).name || name : decodeURIComponent(new URL(key).hash.slice(1)) || name; } catch {}
    return { name: String(name || 'Сервер ' + (i + 1)).slice(0, 120), key };
  });
}
async function loadSubscription(raw) {
  const url = new URL(String(raw).trim());
  if (url.protocol !== 'https:' || url.username || url.password) throw Error('Нужна HTTPS-ссылка подписки');
  const response = await fetch(url, { signal: AbortSignal.timeout(20000), redirect:'error', headers:{ Accept:'application/yaml, text/yaml, text/plain, application/json', 'User-Agent':'mihomo/1.19.34' } });
  if (!response.ok) throw Error('Подписка недоступна: HTTP ' + response.status);
  const reader = response.body.getReader();
  let size = 0; const chunks = [];
  try {
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.length;
      if (size > 1000000) throw Error('Подписка больше 1 МБ');
      chunks.push(Buffer.from(value));
    }
  } finally { await reader.cancel().catch(() => {}); }
  return parseImport(Buffer.concat(chunks).toString('utf8'));
}
function makeConfig(s) {
  const proxy = parseKey(s.key), rules = [];
  for (let value of String(s.domains || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean)) {
    if (value.includes('://')) value = new URL(value).hostname;
    value = value.replace(/^\*\./, '').toLowerCase();
    if (!/^(?=.{1,253}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(value)) throw Error('Некорректный домен исключения');
    rules.push('DOMAIN-SUFFIX,' + value + ',DIRECT');
  }
  for (const value of String(s.programs || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean)) {
    if (/[\r\n,]/.test(value)) throw Error('Некорректное имя программы');
    rules.push((/[\\/]/.test(value) ? 'PROCESS-PATH,' : 'PROCESS-NAME,') + value + ',DIRECT');
  }
  if (!['proxy','tun'].includes(s.mode) || !['all','direct'].includes(s.route)) throw Error('Некорректный режим');
  rules.push(s.route === 'direct' ? 'MATCH,DIRECT' : 'MATCH,Capri');
  return { 'mixed-port':17890, 'allow-lan':false, 'bind-address':'127.0.0.1', mode:'rule', 'log-level':'warning', 'find-process-mode':'strict',
    tun:{ enable:s.mode === 'tun', stack:'mixed', 'auto-route':true, 'auto-detect-interface':true, 'dns-hijack':['any:53'] },
    dns:{ enable:true, listen:'127.0.0.1:17853', 'enhanced-mode':'fake-ip', nameserver:['https://1.1.1.1/dns-query'] }, proxies:[proxy], rules };
}
function register({ ipcMain, app, dialog, safeStorage, owner }) {
  const dir = path.join(app.getPath('userData'), 'vpn'), saved = path.join(dir, 'settings.json');
  let child = null, busy = false, error = '', runtime = '';
  const bundledCore = process.platform === 'win32'
    ? [
      path.join(process.resourcesPath || '', 'mihomo', 'mihomo.exe'),
      path.join(app.getAppPath(), 'vendor', 'mihomo', 'mihomo.exe'),
    ].find(file => fs.existsSync(file)) || ''
    : '';
  let settings = { key:'', core:bundledCore, mode:'proxy', route:'all', domains:'', programs:'' };
  try {
    const data = JSON.parse(fs.readFileSync(saved,'utf8'));
    settings = { ...settings, ...data, core: data.core || bundledCore, key:data.encryptedKey ? safeStorage.decryptString(Buffer.from(data.encryptedKey,'base64')) : '' };
    delete settings.encryptedKey;
  } catch {}
  const profilesFile = path.join(dir, 'profiles.enc');
  let imported = [];
  try {
    const profiles = JSON.parse(safeStorage.decryptString(fs.readFileSync(profilesFile)));
    if (Array.isArray(profiles) && profiles.length <= 500) imported = profiles.map(p => { parseKey(p.key); return {name:String(p.name).slice(0,120),key:p.key}; });
  } catch {}
  if (!settings.core || !fs.existsSync(settings.core)) settings.core = bundledCore;
  const status = () => ({ running:!!child, busy, error, settings, imported, endpoint:'127.0.0.1:17890' });
  function stop() {
    const proc = child; child = null;
    if (proc) proc.kill();
    if (runtime) { try { fs.unlinkSync(runtime); } catch {} runtime = ''; }
  }
  app.on('before-quit', stop);
  ipcMain.handle('vpn:action', async (event, action, input) => {
    if (event.sender !== owner()?.webContents) throw Error('Откройте настройки Capri');
    if (action === 'state') return status();
    if (busy) throw Error('Дождитесь завершения операции');
    busy = true;
    try {
      error = '';
      if (action === 'import' || action === 'file') {
        if (child) throw Error('Сначала отключите VPN');
        let source = String(input?.key || '').trim();
        if (action === 'file') {
          const picked = await dialog.showOpenDialog(owner(), { title:'Импорт VPN', properties:['openFile'], filters:[{name:'Профиль VPN',extensions:['txt','json','conf','yaml','yml']}] });
          if (picked.canceled) return status();
          if (fs.statSync(picked.filePaths[0]).size > 1000000) throw Error('Файл больше 1 МБ');
          source = fs.readFileSync(picked.filePaths[0], 'utf8');
        }
        const profiles = /^https:\/\//i.test(source.trim()) ? await loadSubscription(source.trim()) : parseImport(source);
        if (!safeStorage.isEncryptionAvailable()) throw Error('Хранилище Windows недоступно: профили не сохранены');
        fs.mkdirSync(dir,{recursive:true});
        fs.writeFileSync(profilesFile, safeStorage.encryptString(JSON.stringify(profiles)), {mode:0o600});
        imported = profiles;
      } else if (action === 'core') {
        const picked = await dialog.showOpenDialog(owner(), { title:'Выберите mihomo.exe', properties:['openFile'], filters:[{ name:'Mihomo', extensions:['exe'] }] });
        if (!picked.canceled) settings.core = picked.filePaths[0];
      } else if (action === 'stop') stop();
      else if (action === 'save' || action === 'connect') {
        if (child) throw Error('Сначала отключите VPN');
        const next = { ...settings };
        for (const k of ['key','mode','route','domains','programs']) if (typeof input?.[k] === 'string') next[k] = input[k];
        const cfg = makeConfig(next);
        if (!safeStorage.isEncryptionAvailable()) throw Error('Хранилище Windows недоступно: ключ не сохранён');
        fs.mkdirSync(dir,{ recursive:true });
        fs.writeFileSync(saved,JSON.stringify({ ...next, key:undefined, encryptedKey:safeStorage.encryptString(next.key).toString('base64') }),{ mode:0o600 });
        settings = next;
        if (action === 'connect') {
          if (!settings.core || !fs.existsSync(settings.core)) throw Error('Выберите установленный mihomo.exe');
          runtime = path.join(dir,'runtime-' + randomBytes(8).toString('hex') + '.json');
          fs.writeFileSync(runtime,JSON.stringify(cfg),{ mode:0o600 });
          await promisify(execFile)(settings.core,['-t','-d',dir,'-f',runtime],{ windowsHide:true, timeout:15000 }).catch(() => { throw Error('Mihomo отклонил конфигурацию. Проверьте ключ и версию ядра'); });
          const proc = spawn(settings.core,['-d',dir,'-f',runtime],{ windowsHide:true, stdio:'ignore' });
          child = proc;
          proc.once('exit',code => { if (child === proc) { stop(); error = code ? 'Ядро завершилось. Проверьте права администратора для TUN и порт 17890' : ''; } });
          await new Promise((resolve,reject) => { proc.once('error',() => { if (child === proc) stop(); reject(Error('Не удалось запустить Mihomo')); }); proc.once('spawn',resolve); });
        }
      } else throw Error('Неизвестная операция');
    } catch(e) { error = e.message; if (!child && runtime) stop(); }
    finally { busy = false; }
    return status();
  });
}
module.exports = { parseKey, parseImport, loadSubscription, makeConfig, register };
