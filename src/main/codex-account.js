'use strict';

const { spawn } = require('node:child_process');
const { createInterface } = require('node:readline');
const os = require('node:os');
const { codexCommand } = require('./codex-launch');

function connectedAccount(account) {
  const plan = typeof account.planType === 'string' ? account.planType.toLowerCase() : '';
  const status = {status:'connected', plan: /^[a-z][a-z0-9_-]{0,31}$/.test(plan) ? plan : null};
  const email = typeof account.email === 'string' ? account.email.trim() : '';
  const at = email.lastIndexOf('@');
  if (at <= 0 || at === email.length - 1) return status;
  const local = [...email.slice(0, at)];
  const prefix = local.slice(0, Math.min(2, Math.max(0, local.length - 1))).join('');
  return {...status, maskedEmail: prefix + '•••' + email.slice(at)};
}

async function connectedWithModels(server, account) {
  const state = connectedAccount(account);
  const usage = server.request('account/rateLimits/read', {}).then(result => {
    const bucket = result?.rateLimitsByLimitId?.codex ?? result?.rateLimits;
    return [bucket?.primary, bucket?.secondary].flatMap(window => {
      if (!Number.isFinite(window?.usedPercent) || ![300, 10080].includes(window.windowDurationMins)) return [];
      return [{minutes:window.windowDurationMins, used:Math.max(0, Math.min(100, window.usedPercent)),
        resetsAt:Number.isSafeInteger(window.resetsAt) ? window.resetsAt : null}];
    });
  }).catch(() => []);
  const models = new Map();
  let cursor;
  try {
    for (let page = 0; page < 8; page++) {
      const result = await server.request('model/list', {includeHidden:false, limit:50, ...(cursor && {cursor})});
      for (const entry of result.data || []) {
        const id = entry.model || entry.id;
        if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9._:-]{0,119}$/i.test(id) || entry.hidden) continue;
        models.set(id, {id, label: typeof entry.displayName === 'string' ? entry.displayName.slice(0, 100) : id,
          isDefault: entry.isDefault === true});
      }
      if (!result.nextCursor || result.nextCursor === cursor) break;
      cursor = result.nextCursor;
    }
    return {...state, models:[...models.values()], usage:await usage};
  } catch {
    return {...state, models:[], modelListFailed:true, usage:await usage};
  }
}

async function startServer() {
  const {file, args, options} = await codexCommand(['app-server']);
  return spawn(file, args, {
    ...options,
    cwd: os.homedir(), windowsHide: true,
    stdio: ['pipe', 'pipe', 'ignore'],
  });
}

function connection(child, notify, disconnected) {
  let nextId = 0;
  let closed = false;
  const pending = new Map();
  const lines = createInterface({input: child.stdout});
  const close = () => {
    if (closed) return;
    closed = true;
    lines.close();
    child.stdin.end();
    for (const job of pending.values()) job.reject(new Error('Codex App Server недоступен.'));
    pending.clear();
    disconnected();
  };
  child.once('error', close);
  child.once('close', close);
  child.stdin.on('error', close);
  lines.on('line', line => {
    let message;
    try { message = JSON.parse(line); } catch { return; }
    if (!message || typeof message !== 'object') return;
    if (message.method && message.id == null) {
      notify(message);
      return;
    }
    if (message.method) return;
    const job = pending.get(message.id);
    if (!job) return;
    pending.delete(message.id);
    if (message.error) job.reject(new Error('Codex отклонил запрос подключения.'));
    else job.resolve(message.result);
  });
  const send = payload => child.stdin.write(JSON.stringify(payload) + '\n');
  return {
    close,
    notify: method => { if (!closed) send({method}); },
    request(method, params) {
      if (closed) return Promise.reject(new Error('Codex App Server недоступен.'));
      return new Promise((resolve, reject) => {
        const id = ++nextId;
        const timeout = setTimeout(() => {
          pending.delete(id);
          reject(new Error('Codex не ответил вовремя.'));
        }, 12000);
        pending.set(id, {
          resolve: result => { clearTimeout(timeout); resolve(result); },
          reject: error => { clearTimeout(timeout); reject(error); },
        });
        send({method, id, params});
      });
    },
  };
}

function codexAccount({openExternal, launch = startServer}) {
  let current = null;
  let state = {status:'unknown'};
  const snapshot = () => ({...state});
  function finish(job, next) {
    if (current !== job) return;
    current = null;
    state = next;
    clearTimeout(job.timeout);
    job.server?.close();
  }
  async function complete(job, params) {
    if (current !== job || !job.loginId || params?.loginId !== job.loginId) return;
    if (!params.success) return finish(job, {status:'error', message:'OpenAI не завершил вход. Попробуйте ещё раз.'});
    try {
      const {account} = await job.server.request('account/read', {refreshToken:false});
      finish(job, account?.type === 'chatgpt' ? await connectedWithModels(job.server, account) :
        {status:'error', message:'Codex не подтвердил подключение аккаунта ChatGPT.'});
    } catch (error) { finish(job, {status:'error', message:error.message}); }
  }

  async function begin(interactive, logout = false) {
    if (current) return snapshot();
    const job = {};
    current = job;
    state = {status:'checking'};
    try {
      const child = await launch();
      job.server = connection(child, event => {
        if (event.method === 'account/login/completed') void complete(job, event.params);
      }, () => finish(job, {status:'error', message:'Не удалось запустить Codex App Server. Проверьте, что Codex установлен и доступен.'}));
      if (current !== job) {
        job.server.close();
        return snapshot();
      }
      const server = job.server;
      await server.request('initialize', {clientInfo:{name:'capri', title:'Capri Desktop', version:'1.0.0'}});
      server.notify('initialized');
      if (logout) {
        await server.request('account/logout', {});
        finish(job, {status:'signedOut'});
        return snapshot();
      }
      const {account} = await server.request('account/read', {refreshToken:false});
      if (current !== job) return snapshot();
      if (account?.type === 'chatgpt' || !interactive) {
        finish(job, account?.type === 'chatgpt' ? await connectedWithModels(server, account) : {status:'signedOut'});
        return snapshot();
      }
      const login = await server.request('account/login/start', {type:'chatgpt'});
      if (current !== job) return snapshot();
      const url = new URL(login.authUrl);
      if (login.type !== 'chatgpt' || !login.loginId || url.protocol !== 'https:' ||
          !['auth.openai.com', 'chatgpt.com'].includes(url.host) || url.username || url.password) {
        throw new Error('Codex вернул неподдерживаемый адрес входа.');
      }
      job.loginId = login.loginId;
      state = {status:'waiting'};
      job.timeout = setTimeout(() => finish(job, {status:'error', message:'Истекло время ожидания входа.'}), 5 * 60000);
      await openExternal(url.href);
    } catch (error) {
      finish(job, {status:'error', message:job.loginId ? 'Не удалось открыть страницу входа.' : error.message});
    }
    return snapshot();
  }
  return {
    snapshot,
    check: () => begin(false),
    signIn: () => begin(true),
    signOut: () => begin(false, true),
    cancel() {
      const job = current;
      if (job?.loginId) {
        void job.server.request('account/login/cancel', {loginId:job.loginId}).catch(() => {});
      }
      if (job) finish(job, {status:'signedOut'});
      return snapshot();
    },
  };
}

function confirmedModel(cfg, model = cfg.chatModel) {
  return cfg.provider === 'chatgptplan' && typeof model === 'string' &&
    /^[a-z0-9][a-z0-9._:-]{0,119}$/i.test(model) &&
    model === cfg.chatModel && model === cfg.confirmedCodexModel;
}

module.exports = { codexAccount, confirmedModel };
