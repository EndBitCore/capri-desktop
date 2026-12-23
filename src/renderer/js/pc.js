// She lives in your PC, so she feels it: the processor maxed out, the charger, the battery, the
// network, things you plug in (a USB stick, a phone, a controller...) and the games you play.
// Her menu › React to my PC turns it off.

import { pickLine as pick, fmt, reducedMotion } from './util.js';

const HOT = 85; // % of the processor, for HOT_FOR
const HOT_FOR = 12000;
const HOT_EVERY = 30 * 60 * 1000;
const CHARGER_EVERY = 60 * 1000;
const PLUG_EVERY = 15 * 1000;
const GAME_AFTER = 6000;  // a game in front this long: you're playing
const GAME_OVER = 8000;   // and gone this long: you're done
const GAME_REFERENCE_CHANCE = 0.01;
const LONG_GAME = 60 * 60 * 1000;

const PHONE = /phone|iphone|apple|galaxy|samsung|pixel|xiaomi|redmi|poco|oneplus|huawei|honor|motorola|oppo|vivo|realme|nokia|xperia|android|mobile|t[ée]l[ée]phone|celular|телефон/i;
const PAD = /controller|gamepad|manette|mando|controle|xbox|dualsense|dualshock|joy-?con|геймпад/i;

// what was plugged in, from the name and the class Windows gives it
function kindOf({ name = '', class: cls = '' }) {
  if (PAD.test(name)) return 'controller';
  if (cls === 'DiskDrive' || cls === 'Volume') return 'drive'; // USB sticks: by their drive letter
  if (cls === 'WPD' || PHONE.test(name)) return 'phone';
  if (cls === 'AudioEndpoint' || cls === 'MEDIA') return 'audio';
  if (cls === 'Camera' || cls === 'Image') return 'camera';
  if (['Keyboard', 'Mouse', 'HIDClass'].includes(cls)) return 'input';
  return 'device';
}

export function loadReason({cpu, ram, gpu, temp}) {
  if (temp >= 90) return 'heat';
  if (ram >= 92) return 'ram';
  if (gpu >= 95) return 'gpu';
  if (cpu >= HOT) return 'cpu';
  return null;
}

export function gameLineKey(name) {
  const key = String(name ?? '').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  if (/^(?:cyberpunk|киберпанк)(?:2077)?$/.test(key)) return 'cyberpunk';
  if (/^(?:ddlc|dokidokiliteratureclub)(?:plus)?$/.test(key)) return 'ddlc';
  if (/^silenthill/.test(key)) return 'silentHill';
  if (/^(?:eldenring|darksouls)/.test(key)) return 'souls';
  if (/^(?:residentevil|biohazard)/.test(key)) return 'residentEvil';
  if (/^minecraft(?:javaedition|bedrockedition|forwindows|windows|\d.*)?$/.test(key)) return 'minecraft';
  if (/^(?:tmodloader|terraria)$/.test(key)) return 'terraria';
  if (/^(?:the)?witcher(?:3|iii)/.test(key)) return 'witcher';
  if (/^(?:cs2|valorant|counterstrike|overwatch|fortnite|pubg|r6siege|tomclancysrainbowsixsiege|callofduty)/.test(key)) return 'shooter';
  if (/^(?:grandtheftauto|gta)/.test(key)) return 'gta';
  if (key === 'deadlock') return 'deadlock';
  if (key === 'apexlegends') return 'apex';
  if (key === 'dontstarvetogether') return 'dontStarve';
  if (key === 'factorio' || key === 'satisfactory') return 'factory';
  if (key === 'teamfortress2' || key === 'tf2') return 'tf2';
  if (/^(?:the)?bindingofisaac/.test(key)) return 'isaac';
  if (key === 'garrysmod') return 'garrysMod';
  if (key === 'subnautica') return 'subnautica';
  if (key === 'titanfall2') return 'titanfall';
  if (key === 'deadbydaylight') return 'deadByDaylight';
  return null;
}

export class Pc {
  constructor({ capri, panel, brain, host, voice, chat, guide, look, chip }) {
    Object.assign(this, { capri, panel, brain, host, voice, chat, guide, look, chip });
    this.enabled = true;
    this.wantsOut = () => true; // not put away in her settings
    this.hotSince = 0;
    this.hot = false;
    this.hotAt = -Infinity;
    this.charging = null;
    this.chargerAt = -Infinity;
    this.warned = 1; // lowest battery level she warned about (1: none yet)
    this.cutOff = false;
    this.drives = null;
    this.plugs = null; // count of plug events seen (windows.ps1)
    this.plugAt = -Infinity;
    this.problem = false;
    this.game = null;
    this.windowEntries = new Map();
    this.gameChatter = () => true;
    setInterval(() => this.checkCpu(), 3000);
    setInterval(() => this.checkGame(), 1000);
    this.watchBattery();
    window.addEventListener('offline', () => this.offline());
    window.addEventListener('online', () => this.online());
    this.rtt = navigator.connection?.rtt;
    navigator.connection?.addEventListener?.('change', () => this.checkLatency(navigator.connection.rtt));
    if (!navigator.onLine) this.offline();
  }

  get t() {
    return this.brain.t.pc;
  }

  // not in the middle of something that matters more
  get quiet() {
    return this.enabled && this.capri.mode !== 'alert' && !this.chat.open && !this.guide.running;
  }

  // Background notices use fixed lines and never wake the model.
  async say(line, face = 'smug', hold = 4500, event = '', extra = {}) {
    if (this.quiet) this.panel.say({ kind: 'info', face, line, hold, ambient: true, ...extra });
  }

  onMusic(state) {
    // Music can drive Capri's movement; starting a track never injects a scripted reply.
    this.songKey = state?.playing ? `${state.title || ''}|${state.artist || ''}` : '';
  }
  // your Downloads and Desktop (watch.js in main): a download finished, a new file, files deleted
  async onFiles(ev) {
    if (!this.enabled || !ev?.files?.length) return;
    if (ev.where !== 'downloads' || ev.type !== 'new' || ev.files[0]?.kind !== 'program') return;
    const t = this.t.files || {};
    const first = ev.files[0];
    const n = ev.count || ev.files.length;
    const fill = (lines) => fmt(pick(lines || ['{name}']), { name: first.name, count: n, size: first.size || '' });
    if (ev.type === 'new') {
      const lines = ev.where === 'downloads' ? (first.kind === 'program' ? t.program : n > 1 ? t.downloadedMany : t.downloaded) : (n > 1 ? t.newMany : t.newOnDesktop);
      this.capri.wake();
      // a download: open it (a program: only shown in its folder, never run from a bubble) or see it in its folder
      const open = first.kind !== 'program' && first.kind !== 'folder';
      const L = this.t.fileButtons || { open: 'Open', show: 'In folder' };
      const actions = [...(open ? [{ id: 'open', label: L.open, primary: true }] : []), { id: 'show', label: L.show, primary: !open }];
      await this.say(fill(lines), first.kind === 'program' ? 'smug' : 'look', 9000, ev.event || '', {
        actions,
        onAction: (id) => { this.host.fileAct?.(id, first.path); this.panel.hide?.(); },
      });
      if (this.capri.free) this.capri.perform?.('hop');
    } else {
      await this.say(fill(n > 1 ? t.deletedMany : t.deleted), 'aside', 4500, ev.event || '');
    }
  }

  // waits a few seconds for her to be free to move, if she's busy
  async whenFree(ms = 6000) {
    for (let waited = 0; !this.capri.free && waited < ms; waited += 250) await new Promise((r) => setTimeout(r, 250));
    return this.capri.free;
  }

  interference(network=false) {
    if (!this.enabled || this.capri.gameActive || reducedMotion.matches) return;
    const now=performance.now();
    this.capri.interferenceUntil=now+(network ? 1150 : 680);
    this.capri.restFig?.glitchBurst?.(network ? 650 : 360,network ? 1 : .6);
    if(this.chip) this.chip.glitchAt=now;
  }

  // Chromium estimates round trip time from existing traffic. Never send test
  // requests to an external server, and do not treat an unknown RTT as a loss.
  checkLatency(rtt) {
    if(!this.enabled || this.capri.gameActive || this.cutOff || !Number.isFinite(rtt) || rtt<=0)return;
    const previous=this.rtt;
    this.rtt=rtt;
    if(rtt<350 && !(previous && rtt>=200 && rtt>=previous*3))return;
    if(Date.now()-(this.pingAt||0)<90000)return;
    this.pingAt=Date.now();
    this.interference(true);
    this.say(fmt(pick(this.t.latency||['Network lag. {ms} ms!']),{ms:rtt}),'aside',4200,'',{ambient:false});
  }

  async checkCpu() {
    if (!this.enabled || this.capri.gameActive) {
      this.hotSince=0;
      this.hot=this.capri.underLoad=false;
      return;
    }
    const result=await this.host.cpu().catch(()=>null);
    if (result==null || !this.enabled || this.capri.gameActive) return;
    const sample=typeof result==='number'?{cpu:result}:result;
    const now=Date.now();
    if(sample.at && sample.at!==this.networkSample){
      this.networkSample=sample.at;
      if(sample.internet===0) {
        this.misses=(this.misses||0)+1;
        if(this.misses>=2)this.lostConnection();
      } else if(sample.internet===1) {
        this.misses=0;
        if(this.cutOff && navigator.onLine)this.online();
      }
    }
    const reason=loadReason(sample);
    if (!reason) {
      this.hotSince=0;
      if(this.hot && sample.cpu<75 && !(sample.ram>=88 || sample.gpu>=85 || sample.temp>=84)){
        this.hot=this.capri.underLoad=false;
        if(this.announced && !this.panel.visible)this.say(pick(this.t.recovered||this.t.cool),'calm',3000);
        this.announced=false;
      }
      return;
    }
    this.hotSince ||= now;
    if(now-this.hotSince < (reason==='heat'?3000:HOT_FOR))return;
    this.hot=this.capri.underLoad=true;
    if (now-this.hotAt < HOT_EVERY || !this.quiet || this.panel.visible) return;
    this.hotAt=now;
    this.announced=true;
    this.interference();
    this.capri.wake();
    const lines={cpu:this.t.hot,heat:this.t.heat||['{temp} °C! Too hot in here.'],
      ram:this.t.ram||['RAM at {ram}%. I need some space!'],gpu:this.t.gpu||['GPU at {gpu}%. Dropping frames!']};
    this.say(fmt(pick(lines[reason]),sample),'wide',5000,'',{ambient:false});
    this.voice.play('charge');
    if (await this.whenFree() && this.enabled && this.hot) this.capri.perform('overheat');
  }

  async watchBattery() {
    const battery = await navigator.getBattery?.().catch(() => null);
    if (!battery) return;
    const changed = () => this.battery(battery);
    battery.addEventListener('levelchange', changed);
    battery.addEventListener('chargingchange', changed);
    this.charging = battery.charging; // as it is when she starts: nothing to say
  }

  async battery({ level, charging }) {
    if (!this.enabled) return;
    const now = Date.now();
    if (charging !== this.charging) {
      this.charging = charging;
      if (now - this.chargerAt > CHARGER_EVERY) {
        this.chargerAt = now;
        if (charging) {
          this.warned = 1;
          this.say(pick(this.t.charging), 'laugh', 3500, 'The charger was just plugged in, the laptop is charging.');
          this.capri.recharge();
        } else {
          this.say(pick(this.t.unplugged), 'aside', 3500, 'The charger was just unplugged, running on battery.');
        }
      }
    }
    if (charging) return;
    const at = level <= 0.05 ? 0.05 : level <= 0.15 ? 0.15 : 1;
    if (at >= this.warned) return;
    this.warned = at;
    this.capri.wake();
    this.say(fmt(pick(at === 0.05 ? this.t.critical : this.t.low), { level: Math.round(level * 100) }), 'aside', 6000, `The battery is at ${Math.round(level * 100)}% and not charging${at === 0.05 ? ', almost dead' : ''}.`, { kind: 'alert', ambient: false });
    if (await this.whenFree()) this.capri.drain();
  }

  offline() {
    clearTimeout(this.offlineTimer);
    // a blip isn't worth it
    this.offlineTimer = setTimeout(() => {
      if (!navigator.onLine) this.lostConnection();
    }, 4000);
  }

  lostConnection() {
    if(this.cutOff || !this.enabled || this.capri.gameActive)return;
    this.cutOff=true;
    this.interference(true);
    this.voice.play('error');
    this.say(pick(this.t.offline),'wide',5000,'',{ambient:false});
    if(this.capri.free)this.capri.perform('flinch');
  }

  online() {
    this.misses=0;
    clearTimeout(this.offlineTimer);
    if (!this.cutOff) return;
    this.cutOff = false;
    if (!this.enabled || this.capri.gameActive) return;
    this.voice.play('hello');
    this.say(pick(this.t.online), 'laugh', 3500, 'The internet is back.');
    if (this.capri.free) this.capri.perform('hop');
  }

  // what windows.ps1 sees: USB sticks by letter, devices plugged in or out, the game in front
  onWindows({ usb = [], plug = null, game = null, foregroundApp = null, fg = null, destroyed = [], problem = false }) {
    const g = this.game;
    const now = Date.now();
    for (const id of destroyed) {
      if (g?.id === id) g.closedAt = now;
      this.windowEntries.delete(id);
    }
    if (game) {
      if (g?.name === game && g.id === fg) {
        g.gone = 0;
      } else {
        this.game = { name: game, id: fg, key: gameLineKey(game), since: now, gone: 0, said: false, put: g?.put || false };
      }
    } else if (g && !g.gone) {
      g.gone = now;
    }

    if (!this.enabled) {
      this.drives = usb;
      this.plugs = plug?.n ?? 0;
      this.problem = Boolean(problem);
      return;
    }
    const appLines = foregroundApp && this.t.appEntry?.[foregroundApp];
    if (appLines?.length && fg && !this.windowEntries.has(fg) && this.gameChatter()
        && this.quiet && !this.chat.turn && !this.chat.vc?.speaking) {
      this.windowEntries.set(fg, now);
      this.say(pick(appLines), 'look', 5000, '', { ambient: false, windowTransition: true });
    }
    if (problem && !this.problem) this.windowsProblem();
    this.problem = Boolean(problem);
    if (this.drives) {
      const added = usb.find((d) => !this.drives.includes(d));
      const removed = this.drives.find((d) => !usb.includes(d));
      if (added) this.stick(added);
      else if (removed) this.say(pick(this.t.usbOut), 'smug', 3500, 'A USB stick was just pulled out.');
    }
    this.drives = usb;

    if (this.plugs !== null && plug && plug.n !== this.plugs) this.device(plug);
    this.plugs = plug?.n ?? 0;

  }

  // (v82) Windows' own report of trouble (main.js, winerrors.js): a program crashed or hung, or the PC came back from
  // a blue screen or a power cut. A word about it in her own voice, and a button: she looks into it with her
  // technician's tools (the error logs, what crashed and why) and tells you what to do.
  async onWinError({ kind, app = '', detail = '' } = {}) {
    if (!this.enabled || this.winErrors === false || !kind) return;
    const ru = this.brain.lang === 'ru';
    const line = {
      crash: ru ? `Ой. «${app}» только что вылетела.` : `Ouch. “${app}” just crashed.`,
      hang: ru ? `«${app}» зависла, и Windows её закрыла.` : `“${app}” hung and Windows closed it.`,
      bsod: ru ? 'Так, а до этого был синий экран. Я видела.' : 'So there was a blue screen before this. I saw it.',
      power: ru ? 'В прошлый раз ПК выключился внезапно — без нормального завершения.' : 'Last time the PC went off without shutting down properly.',
    }[kind];
    if (!line) return;
    const ask = {
      crash: ru ? `У меня только что вылетела программа ${app}${detail ? ` (${detail})` : ''}. Посмотри журнал ошибок Windows, скажи, из-за чего это, и что сделать, чтобы не повторялось.` : `The program ${app} just crashed${detail ? ` (${detail})` : ''}. Check the Windows error logs, tell me why, and what to do so it doesn't happen again.`,
      hang: ru ? `Программа ${app} зависла, и Windows её закрыла. Посмотри журнал ошибок и скажи, в чём дело и что сделать.` : `The program ${app} hung and Windows closed it. Check the error logs and tell me what's wrong and what to do.`,
      bsod: ru ? `Перед этим запуском был синий экран${detail ? ` (${detail})` : ''}. Посмотри журнал ошибок Windows и объясни причину и что сделать.` : `There was a blue screen before this start${detail ? ` (${detail})` : ''}. Check the Windows error logs and explain the cause and what to do.`,
      power: ru ? 'ПК в прошлый раз выключился внезапно. Посмотри журнал ошибок Windows: это питание, перегрев или сбой? Что сделать?' : 'The PC shut down unexpectedly last time. Check the Windows error logs: power, overheating or a crash? What should I do?',
    }[kind];
    this.capri.wake();
    this.voice.play('error');
    // (her own fixed line, not one written by her brain: which program it was must be right)
    await this.say(line, kind === 'bsod' ? 'wide' : 'aside', 11000, '', {
      badge: 'WINDOWS',
      actions: [
        { id: 'why', label: ru ? 'Разобраться' : 'Look into it', primary: true },
        { id: 'later', label: ru ? 'Не надо' : 'Never mind' },
      ],
      onAction: async (id) => {
        this.panel.setActions([]);
        if (id !== 'why') { this.panel.hide?.(); return; }
        if (!this.chat.open) await this.chat.start({ quiet: true });
        if (this.chat.open && !this.chat.turn) this.chat.send(ask);
      },
    });
    if (kind === 'crash' && this.capri.free) this.capri.hurt?.();
  }

  windowsProblem() {
    if (!this.quiet || this.winErrors === false) return;
    this.capri.wake();
    const ru = this.brain.lang === 'ru';
    this.panel.say({
      kind: 'info', badge: 'WINDOWS', face: 'aside', hold: 9000,
      line: ru ? 'Поймала окно ошибки Windows. Прочитать и объяснить?' : 'A Windows error window just appeared. Want me to read it?',
      actions: [
        { id: 'read', label: ru ? 'Прочитать ошибку' : 'Read the error', primary: true },
        { id: 'later', label: ru ? 'Потом' : 'Later' },
      ],
      onAction: (id) => {
        this.panel.setActions([]);
        if (id === 'read') this.look?.readWindowsError?.();
      },
    });
  }

  // a USB stick: she dives into it to have a look
  async stick(drive) {
    this.capri.wake();
    this.say(fmt(pick(this.t.usb), { drive }), 'look', 2500, `A USB stick just appeared as drive ${drive}; you are about to dive in and look around.`);
    if (!this.quiet || !(await this.whenFree())) return;
    const { w, h } = this.capri.view;
    if (await this.capri.visit({ x: w - 140, y: h - 6 })) this.say(pick(this.t.usbBack), 'smug', 4500, 'You dived into the USB stick, looked around and came back out.');
  }

  // anything else plugged in or out: a phone, a controller, a headset...
  device(plug) {
    const kind = kindOf(plug);
    if (kind === 'drive' || Date.now() - this.plugAt < PLUG_EVERY) return;
    this.plugAt = Date.now();
    const lines = plug.in ? this.t.plugIn : this.t.plugOut;
    this.capri.wake();
    // plugged in: a jolt of lightning down to where it came in (by the clock), before she talks
    if (plug.in && this.capri.free) {
      const { w, h } = this.capri.view;
      this.capri.zap(w - 140, h - 10);
    }
    this.say(fmt(pick(lines[kind] || lines.device), { name: plug.name }), plug.in ? 'look' : 'aside', 4000, `A device (${kind}: ${plug.name || 'unknown'}) was just plugged ${plug.in ? 'in' : 'out'}.`);
  }

  checkGame() {
    const g = this.game;
    if (!g || !this.enabled || this.controlling) return;
    const now = Date.now();
    // you're playing: a word about it, then she gets out of the way (she's always on top)
    if (!g.said && !g.gone && now - g.since >= GAME_AFTER) {
      g.said = true;
      const intro = this.t.gameEntry?.[g.key];
      const references = this.t.gameRare?.[g.key];
      const announced = this.windowEntries.has(g.id);
      g.started = this.windowEntries.get(g.id) ?? g.since;
      if (g.id) this.windowEntries.set(g.id, g.started);
      if (!announced && this.gameChatter() && !this.chat.turn && !this.chat.vc?.speaking) {
        const line = references?.length && Math.random() < GAME_REFERENCE_CHANCE ? pick(references) : pick(intro);
        if (line || !this.capri.stowed) {
          this.say(line || fmt(pick(this.t.game), { game: g.name }), 'smug', 5000, '', { ambient: false, windowTransition: true });
        }
      }
      if (this.capri.stowed || this.capri.mode === 'alert') return;
      this.capri.wake();
      setTimeout(() => {
        if (this.game !== g || g.gone || this.capri.stowed || this.capri.mode === 'alert') return;
        g.put = true;
        this.capri.stow();
      }, 2600);
    }
    // done playing: she comes back, if she's the one who left
    if (g.gone && now - g.gone >= GAME_OVER) {
      this.game = null;
      if (g.put && this.capri.stowed && this.wantsOut()) {
        this.capri.unstow().then(() => {
          if (!g.closedAt || this.game) return;
          const lines = g.closedAt - (g.started ?? g.since) >= LONG_GAME && this.t.gameBackLong
            ? this.t.gameBackLong : this.t.gameBack;
          this.say(pick(lines), 'look', 5000, '', { ambient: false, windowTransition: true });
        });
      }
    }
  }
}
