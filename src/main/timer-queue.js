'use strict';
const os = require('node:os');

function activePower(cfg, now = Date.now()) {
  const timer = cfg.powerTimer;
  // A Windows shutdown countdown never survives a reboot.
  return timer && timer.at > now && timer.made >= now - os.uptime() * 1000 - 2000 ? timer : null;
}

function list(cfg, now = Date.now()) {
  const power = activePower(cfg, now);
  const items = (cfg.reminders || []).filter(r => r?.id && Number.isFinite(r.at) && r.at > now)
    .map(({id, at, text, timer}) => ({id, at, text, kind:timer ? 'timer' : 'reminder'}));
  if (power) items.push({id:power.id, at:power.at, kind:power.what});
  return items.sort((a,b) => a.at - b.at);
}

async function remove(cfg, id, save, cancelPower) {
  const item = list(cfg).find(r => r.id === id);
  if (!item) return {ok:false, expired:true};
  if (item.kind === 'shutdown' || item.kind === 'restart') {
    if (await cancelPower() !== true) throw Error('Windows не подтвердила отмену. Таймер оставлен в очереди.');
  } else {
    save({reminders: cfg.reminders.filter(r => r.id !== id)});
  }
  return {ok:true};
}

module.exports = {activePower, list, remove};
