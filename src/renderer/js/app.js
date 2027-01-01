import { glitchSelection } from './selection-glitch.mjs';
import { watchCursor } from './cursor-watch.js';
import { applyTheme as applyUiTheme } from './themes.mjs';
import { installClickEffect } from './cursor-click.js';
import { Capri } from './capri.js';
import { skeletonMeme } from './skeleton-meme.js';
import { fpsValue } from './frame-rate.mjs';
import { loadCel } from './cels.js';
import { createScreenFollower } from './screen-follow.js';
import { FxLayer } from './fx.js';
import { loadWindowProcessor } from './window-cels.mjs';
import { Chip, Mask } from './chip.js';
import { Panel } from './panel.js';
import { Voice } from './voice.js';
import { Brain } from './brain.js';
import { Guide } from './guide.js';
import { Chat, setSentenceCap } from './chat.js';
import { Setup } from './setup.js';
import { Custom } from './custom.js';
import { Bond } from './bond.js';
import { Reminders, clock } from './reminders.js';
import { Look } from './look.js';
import { Listen } from './listen.js';
import { Pc } from './pc.js';
import { linesFor } from './lines.js';
import { pickLine as pick, fmt, reducedMotion, sleep } from './util.js';

const wait = sleep;
// resolves when test() is true, or after `ms` anyway
const until = async (test, ms = 5000) => {
  const end = performance.now() + ms;
  while (!test() && performance.now() < end) await sleep(100);
};

const host = window.host;

const WATCH_MS = 2000; // how often she checks the pointer still reaches her
const FOLLOW_AFTER = 2; // checks in a row with the pointer on another screen before she follows it there
const AWAY_MS = 15 * 60 * 1000; // the pointer still this long: you were away from your PC
const SNOOZE_MS = 10 * 60 * 1000;

// what you made her, from the config (custom.js)
// (v89) her sounds (blips, lightning, steps): Settings › Look › Sounds, 0…100 %
const sounds = (cfg) => ({ ...cfg, volume: Number.isInteger(cfg.sfxVol) ? cfg.sfxVol / 100 : cfg.volume });
const CAPS = { short: 2, normal: 5, long: 0 };
const mine = (cfg) => (setSentenceCap(CAPS[cfg.replyLen || 'normal'] ?? 5), { userName: cfg.userName || '', persona: cfg.persona || '', myLines: cfg.myLines || [], memories: cfg.memories || [], replyLen: cfg.replyLen || 'normal', chatEffort: cfg.chatEffort || 'basic', chatMemory: cfg.chatMemory || 20, chatIdle: cfg.chatIdle ?? 60, role: cfg.role || '', character: cfg.character || '', dialogStyle: cfg.dialogStyle || 'capri', adultMode: cfg.adultMode === true, seeScreen: cfg.seeScreen || 'asked', allowSwearing: cfg.allowSwearing !== false, pcControl: cfg.pcControl !== false, fullAccess: Boolean(cfg.fullAccess) && cfg.pcControl !== false });

// (v55) her splash's drawings (22 of them, 3840x2880, lossless): kept compressed (≈20 MB), each one decoded only a
// few drawings ahead of being shown, straight to the size it's drawn at on your screen (its device pixels, so no
// scaling when it's drawn: sharp), and let go of right after. A whole decoded set would be ~1 GB at 4K.
const SPLASH_CELS = 21;
async function splashReel() {
  const blobs = await Promise.all(Array.from({ length: SPLASH_CELS }, (_, i) =>
    fetch(`../../assets/capri/splash/${String(i + 1).padStart(2, '0')}.webp`).then((r) => (r.ok ? r.blob() : null)).catch(() => null)));
  if (!blobs.every(Boolean)) return null;
  const cels = new Array(SPLASH_CELS).fill(null);
  const pending = new Map();
  let gen = 0, w = 0, h = 0;
  const drop = (i) => { cels[i]?.close?.(); cels[i] = null; };
  const reel = {
    length: SPLASH_CELS,
    // the size they're drawn at, in device pixels: a new size, decoded again
    fit(width, height) {
      width = Math.max(1, Math.round(width)); height = Math.max(1, Math.round(height));
      if (width === w && height === h) return;
      reel.release();
      w = width; h = height;
    },
    decode(i) {
      if (i < 0 || i >= SPLASH_CELS || !w) return Promise.resolve(null);
      if (cels[i]) return Promise.resolve(cels[i]);
      if (pending.has(i)) return pending.get(i);
      const g = gen;
      const p = createImageBitmap(blobs[i], { resizeWidth: w, resizeHeight: h, resizeQuality: 'high' })
        .then((b) => {
          pending.delete(i);
          if (g !== gen) { b.close?.(); return null; } // let go of meanwhile
          cels[i] = b;
          return b;
        })
        .catch(() => { pending.delete(i); return null; });
      pending.set(i, p);
      return p;
    },
    // the first `n` decoded, before it starts
    ready(n) { return Promise.all(Array.from({ length: Math.min(n, SPLASH_CELS) }, (_, i) => reel.decode(i))); },
    // showing drawing f: the next few on their way, the ones before it let go of
    ahead(f, n = 5) {
      for (let i = f; i < f + n; i++) reel.decode(i);
      for (let i = 0; i < f - 2; i++) if (cels[i]) drop(i); // (v88) the one before stays: it may still be on screen
    },
    get(i) { return cels[i]; },
    release() { gen++; pending.clear(); for (let i = 0; i < SPLASH_CELS; i++) drop(i); },
    dispose() { reel.release(); blobs.length = 0; },
  };
  return reel;
}
function releaseSplash(fx) {
  fx.splashFrames?.dispose?.();
  fx.splashFrames = null;
}
// (v55) her intro waits this long after she starts: everything else starting up (her brain, her ears, the windows'
// list) had made it stutter
const INTRO_DELAY_MS = 1200; // (v56) was 3000: too long

async function boot() {
  let liveCfg;
  const [config, image, intro] = await Promise.all([
    host.getConfig().then(settings => {
      liveCfg = settings;
      installClickEffect(host, () => liveCfg.clickEffect !== false, reducedMotion);
      return settings;
    }),
    loadCel('stand'),
    // her splash: its 22 drawings (assets/capri/splash, 3840x2880 since v55), compressed; decoded as it plays
    splashReel(),
    document.fonts.load('600 16px "Chakra Petch"'),
    document.fonts.load('400 11px "JetBrains Mono"'),
  ]);
  document.documentElement.lang = config.lang;
  // her animations: like Windows, full or reduced (her menu)
  const applyMotion = (setting) => {
    reducedMotion.setting = setting || 'auto';
    document.documentElement.dataset.motion = reducedMotion.matches ? 'reduced' : 'full';
  };
  applyMotion(config.motion);
  reducedMotion.onSystemChange(() => applyMotion(reducedMotion.setting));
  // her windows: Capri (default), Night City, or future registered themes
  const applyTheme = (theme) => applyUiTheme(theme);
  applyTheme(config.theme);

  loadWindowProcessor().catch(error => console.warn('Using JS window contacts', error.message));
  const fx = new FxLayer(document.getElementById('fx'), {
    splash: intro,
  });
  fx.resize(innerWidth, innerHeight);
  // how far the top of the taskbar is from the bottom of her window: she covers it too while she
  // rests on it (the floor she stands on stays its top)
  let floorGap = config.floorGap ?? 0;
  const chip = new Chip(document.getElementById('chip'));
  chip.corner = ['bl', 'br', 'tl', 'tr'].includes(config.miniCorner) ? config.miniCorner : 'bl'; // (v59) where you put it
  chip.dvd = Boolean(config.miniDvd);
  chip.uyu = Boolean(config.miniUyu);
  chip.place(innerWidth, innerHeight - floorGap);
  const mask = new Mask(document.getElementById('mask'));

  const voice = new Voice();
  voice.configure(sounds(config));

  const panel = new Panel({
    panel: document.getElementById('panel'),
    ticker: document.getElementById('ticker'),
    labels: linesFor(config.lang),
  });
  panel.setWebSearch(config.chatWeb !== false, (on) => host.setConfig({ chatWeb: on }), config.lang === 'ru' ? 'ru' : 'en');
  window.addEventListener('offline', () => panel.setSearchAvailability(panel.searchUnavailable));
  window.addEventListener('online', () => panel.setSearchAvailability(false));
  panel.setEffort(config.chatEffort || 'basic', (value) => host.setConfig({ chatEffort: value }), config.lang === 'ru' ? 'ru' : 'en');

  const capri = new Capri({
    root: document.getElementById('capri'),
    canvas: document.getElementById('sprite'),
    image,
    fx,
    voice,
  });
  const setSkeletonMeme = skeletonMeme(document.getElementById('skeleton-meme'), capri);
  // (v56) not on screen before her entrance: no copy of her flashing in her corner while everything starts up
  capri.p.alpha = 0;
  capri.hidden = true;
  capri.root.hidden = true;
  function applyFps(cfg) {
    const ms = 1000 / fpsValue(cfg.fps);
    const smooth = cfg.smoothWindowMotion !== false;
    capri.frameMs = ms;
    capri.smoothWindowMotion = smooth;
    chip.frameMs = ms;
    chip.smoothWindowMotion = smooth;
    fx.frameMs = ms;
    fx.smoothWindowMotion = smooth;
  }
  function applyGlitter(cfg) {
    capri.glitterDensity = cfg.glitterEnabled === false ? 0 : Math.min(2, Math.max(0, (cfg.glitterAmount ?? 100) / 100));
  }
  applyGlitter(config);
  applyFps(config);
  // (v98) she keeps still while her chat is open, or for a while after a new line of hers (as long as it's up)
  capri.calm = () => !panel.el.hidden && !panel.leaving && (Boolean(panel.current?.chat) || performance.now() - (panel.shownAt || 0) < 15000 || Boolean(panel.lastTalk && performance.now() - panel.lastTalk < 4000));
  capri.onDrawn = (canvas, facing, shot, ok) => { if (ok !== false) panel.mirror(canvas, facing, shot); }; // Capri herself in her window's icon (v81: drawn sharp at its size)
  capri.wander = config.wander;
  capri.possessWindows = config.possess;
  capri.restOn = config.rest || 'auto';
  capri.setView(innerWidth, innerHeight, innerHeight - floorGap);
  capri.setScale(config.scale);

  const brain = new Brain({ capri, panel, voice, host, lang: config.lang });

  // Click-through everywhere except on her body, the panel and her biochip.
  let interactive = false;
  let mouse = null;
  const setInteractive = (on) => {
    if (on === interactive) return;
    interactive = on;
    host.setInteractive(on);
  };
  const onChip = () => Boolean(chip.visible && mouse && chip.contains(mouse.x, mouse.y, 0));
  let chipDrag = null; // (v59) her visor in the corner, being dragged to another corner
  let chipDragged = false; // that drag's click, swallowed
  let dropPoint = null;
  const refreshHit = () => {
    if (capri.pressed || capri.dragging || chipDrag) return setInteractive(true);
    if (dropPoint && mouse && Math.hypot(mouse.x-dropPoint.x,mouse.y-dropPoint.y)>14) dropPoint=null;
    if (dropPoint) return setInteractive(true);
    if (!mouse) return setInteractive(false);
    const r = panel.rect();
    const onPanel = r && mouse.x >= r.left && mouse.x <= r.right && mouse.y >= r.top && mouse.y <= r.bottom;
    document.body.style.cursor = onChip() ? 'pointer' : '';
    return setInteractive(Boolean(onPanel || panel.backpack?.contains(mouse.x, mouse.y) || capri.hit(mouse.x, mouse.y) || onChip()));
  };
  // During OLE drag Windows sends dragover instead of regular mouse movement.
  // Keep the accepted target through a mouseleave until drop or actual drag exit.
  let dropTimeout;
  function endDrop(){
    clearTimeout(dropTimeout);
    dropPoint=null;
    refreshHit();
  }
  window.addEventListener('dragover',event=>{
    if (!event.defaultPrevented) return;
    mouse={x:event.clientX,y:event.clientY};
    if (!capri.hit(mouse.x,mouse.y) && !onChip()) return;
    dropPoint=mouse;
    setInteractive(true);
    clearTimeout(dropTimeout);
    dropTimeout=setTimeout(endDrop,450);
  });
  window.addEventListener('drop',endDrop,true);
  window.addEventListener('dragend',endDrop);
  // Her biochip: her eyes on it follow the pointer over it, and she comes out when you click it
  // (only then, so the pointer passing through that corner doesn't call her back).
  // Her mask, asleep: the pointer coming over it stirs her, and a moment of that wakes her up.
  let wakeTimer = 0;
  const comeOut = () => {
    if (capri.stowed) host.setConfig({ visible: true }); // the tray and Ctrl+Alt+C follow
    capri.unstow();
  };
  const hoverChip = () => {
    chip.pointer = chip.visible && mouse && chip.contains(mouse.x, mouse.y) ? mouse : null;
    const near = mask.visible && mouse && mask.contains(mouse.x, mouse.y, 30);
    mask.pointer = near ? mouse : null;
    if (!near) {
      clearTimeout(wakeTimer);
      wakeTimer = 0;
    } else if (!wakeTimer) {
      wakeTimer = setTimeout(() => {
        wakeTimer = 0;
        if (capri.dormant) capri.wake();
      }, 400);
    }
  };
  let lastMove = performance.now();
  let onBack = null; // (away ms) => you're back at your PC after a while (the bond, below)
  window.addEventListener('mousemove', (e) => {
    const now = performance.now();
    if (now - lastMove > AWAY_MS) onBack?.(now - lastMove);
    lastMove = now;
    mouse = { x: e.clientX, y: e.clientY };
    if (chipDrag) {
      if (Math.hypot(e.clientX - chipDrag.sx, e.clientY - chipDrag.sy) > 5) chipDrag.moved = true;
      if (chipDrag.moved) chip.dragTo(e.clientX + chipDrag.ox, e.clientY + chipDrag.oy);
    }
    chip.cursor = mouse; // (v57) her visor in the corner looks after the pointer, wherever it is on her screen
    refreshHit();
    hoverChip();
  });
  document.addEventListener('mouseleave', () => {
    mouse = null;
    refreshHit();
    hoverChip();
  });
  // Sample cursor position without forwarding global Windows mouse events.
  let seen = null;
  let lastFollowCheck = -Infinity;
  let follow = null;
  // No global mouse forwarding hook: a slow renderer must never stall Windows input.
  const stopCursorWatch = watchCursor({
    read: () => host.cursor(),
    onPoint: at => {
      capri.updateSystemIdle(at.idleSeconds);
      const before = seen;
      seen = at;
      const now = performance.now();
      if (now - lastFollowCheck >= WATCH_MS) {
        lastFollowCheck = now;
        follow?.(at);
      }
      if (!at?.inside) {
        if (!capri.dragging && !chipDrag) mouse = null;
        chip.cursor = null;
        refreshHit();
        return;
      }
      const moved = !before?.inside || at.x !== before.x || at.y !== before.y;
      // A stationary sample must not count as user activity or restart hover timers.
      if (moved && !interactive) window.dispatchEvent(new MouseEvent('mousemove', { clientX: at.x, clientY: at.y }));
      else { mouse = { x: at.x, y: at.y }; refreshHit(); }
      chip.cursor = { x: at.x, y: at.y };
      capri.mouse = chip.cursor;
    },
  });
  window.addEventListener('beforeunload', stopCursorWatch, { once: true });
  let chipMenuFromPress = false;
  window.addEventListener('mousedown', e => {
    if (e.button !== 2) return;
    chipMenuFromPress = Boolean(chip.visible && chip.contains(e.clientX,e.clientY,0));
    if (chipMenuFromPress) { e.preventDefault(); host.openMenu(); }
  });
  window.addEventListener('contextmenu', e=>{
    if (chipMenuFromPress) { chipMenuFromPress = false; e.preventDefault(); return; }
    if(chip.visible && chip.contains(e.clientX,e.clientY,0)){e.preventDefault();host.openMenu();}
  });
  // (v55) her biochip in the corner: a click brings her out; Ctrl + click opens her mini chat right by it, and she
  // stays put away (Ctrl + click again: closed)
  // (v59) her visor can be dragged to any corner of the screen (it stays there: miniCorner)
  window.addEventListener('mousedown', (e) => {
    if (e.button !== 0 || chipDrag || !(chip.visible && chip.contains(e.clientX, e.clientY, 0))) return;
    chipDrag = { sx: e.clientX, sy: e.clientY, ox: chip.center().x - e.clientX, oy: chip.center().y - e.clientY, moved: false };
  });
  window.addEventListener('mouseup', async () => {
    const d = chipDrag;
    chipDrag = null;
    if (!d?.moved) return;
    chipDragged = true; // its click isn't one
    const corner = await chip.drop();
    chip.onMoved?.();
    host.setConfig({ miniCorner: corner });
    refreshHit();
  });
  window.addEventListener('click', (e) => {
    if (chipDragged) { chipDragged = false; return; }
    if (!(chip.visible && chip.contains(e.clientX, e.clientY, 0))) return;
    if (e.ctrlKey) {
      if (chat.open && chat.mini) { if (!keepChatOpen()) panel.hide(); }
      else chat.start({ mini: true });
      return;
    }
    comeOut();
  });
  // (v55) her mini chat, while she's put away: its panel by her biochip
  const chipAnchor = () => {
    const c = chip.center();
    return { x: c.x, y: c.y, top: c.y - 40, box: chip.rect() }; // (v59) beside her visor, never over it
  };

  // wiring
  capri.onMove = (head) => {
    if (capri.stowed && (chat.mini || panel.current?.mini)) return; // (v55) her mini chat stays by her biochip
    // pointing at something: the panel goes on her other side, so it doesn't cover it
    panel.setAnchor({ ...head, lean: capri.pointing ? -capri.pointing.dir : 0 }, capri.view);
    // she may have moved out from under a still pointer: never leave a dead click zone behind
    refreshHit();
  };
  capri.onTeleport = (phase) => (phase === 'start' ? panel.suspend() : panel.resume());
  capri.chipAt = () => chip.center();
  capri.readCursor = () => host.cursor().catch(() => null);
  capri.waitForChip = async () => {
    while (chip.visible && (chip.flight || chip.morphing(performance.now()))) await sleep(1000 / 24);
  };
  capri.onStow = () => {
    chip.setMode(capri.mode);
    chip.show();
    if (!reducedMotion.matches) {
      const c = chip.center();
      // A compact red landing burst makes the mini-mode arrival feel physical.
      fx.strike(c.x, c.y, { reach: 72, count: 3, cross: 0, life: 360, inward: true, width: 0.65 });
      voice.play('teleport-in');
    }
  };
  capri.onChipCollapse = () => chip.modeMorph(1);
  capri.onUnstow = () => {
    chip.hide();
    if (chat.mini) { chat.mini = false; panel.setMini(false); } // (v55) she's out: her chat full size, by her
  };
  capri.onDoze = (phase, face) => {
    if (phase === 'start') {
      mask.place(face.x, face.y, capri.scale * 1.1);
      mask.show();
    } else if (phase === 'waking') {
      mask.wake();
    } else {
      mask.hide();
    }
  };
  capri.onMode = (mode, prev) => chip.setMode(mode, prev);
  panel.onTalk = on => {
    capri.speaking = on;
    if (on && !capri.restFig) capri.perform('talk');
    if (!on && capri.act?.player.name === 'talk') capri.endAct(false);
    capri.restTalking(on);
  };
  panel.onFace = name => { capri.mood = name; };
  panel.onBusy = busy => { capri.thinking = busy; };
  capri.onMenu = () => host.openMenu();

  // Her guide (guide.js): her welcome on first launch, and "How does it work?" in her menu,
  // where she takes you to things and points at them.
  const guide = new Guide({ capri, panel, host, brain });
  // Talking to her (chat.js): "Talk to her" in her menu, or the button when you click her idle.
  const chat = new Chat({ capri, panel, voice, host, brain });
  chat.localCommands = config.localCommands;
  panel.onBackpackTake = async item => {
    if (item.kind === 'text' || item.kind === 'link') {
      if (!chat.open) await chat.start();
      if (!chat.open) return;
      panel.chatInput.value = [panel.chatInput.value, item.text].filter(Boolean).join(' ');
      panel.chatInput.focus();
    } else await panel.onFiles?.(await host.filesInfo([item.path]));
  };
  // (v57) her visor in the corner talks while she says something (her panel's line coming in, her voice), and frowns
  // while she's cross with you
  chip.talking = () => Boolean((panel.visible && performance.now() - (panel.lastTalk || 0) < 260));
  chip.cross = () => { try { return chat.emotionalMood?.preview ? chat.emotionalMood.dominant === 'angry' : chat.emotionalMood?.dominant === 'angry' || ['angry', 'sulk'].includes(bond.feeling); } catch { return false; } };
  capri.isAngry = () => chip.cross();
  chat.chipAnchor = () => { // (v55) the mini chat by her biochip: her panel shows there (put away, it's held back)
    panel.setAnchor(chipAnchor(), capri.view);
    if (panel.suspended) panel.resume();
  };
  chip.onMoved = () => { if (!chip.dragging && capri.stowed && ((chat.mini && chat.open) || panel.current?.mini)) panel.setAnchor(chipAnchor(), capri.view); }; // (v59) it goes with it
  chip.onDrag = ({ phase, from, to, impact, nx, ny, dvd }) => {
    if (reducedMotion.matches || !from || !to) return;
    if (phase === 'start') {
      fx.miniBolt(() => chip.lightningHead());
      fx.strike(from.x, from.y, { reach: 32, count: 3, cross: 0, life: 130, inward: true, width: 0.4 });
      voice.play('bolt', { soft: true });
    } else if (phase === 'move') {
      fx.miniWindowPass(capri, from, to);
    } else if (phase === 'charge') {
      voice.play('charge');
      fx.strike(from.x, from.y, { reach: 58, count: 4, life: 208, inward: true, width: .65 });
    } else if (phase === 'impact') {
      fx.miniImpact(to, nx, ny, impact);
      if (!dvd) voice.play('bolt', { soft: impact < 0.65 });
    } else if (phase === 'land' || phase === 'release') {
      fx.strike(to.x, to.y, { reach: 38, count: 3, cross: 0, life: 150, inward: true, width: 0.45 });
      if (phase === 'land') voice.play('teleport-in');
    }
  };
  brain.onTalk = () => chat.start();
  // Getting her chat going with buttons (setup.js): Ollama and a model, a key, or an address
  const setup = new Setup({ guide, panel, host, brain, capri, voice });
  guide.onTalk = () => chat.start();
  // her hearing (listen.js): the microphone in her chat, "Hey Capri", and the PC's own sound
  const vc = new Listen({ host, panel, guide, chat, brain });
  chat.vc = vc;
  const keepChatOpen = () => chat.open && (chat.turn || chat.pendingAsk);
  // Keep compact notices when Capri is folded away.
  const sayShown = panel.say.bind(panel);
  panel.say = (msg) => {
    let display = msg;
    if (capri.stowed && msg?.line && !msg.chat && !msg.aside && !msg.actions?.length && !msg.guide && msg.kind !== 'remind' && !chat.open) {
      chat.chipAnchor?.();
      display = { ...display, mini: true };
    }
    return sayShown(display);
  };
  vc.configure(config);
  // (v83) Settings › Behaviour › "When folded away (Ctrl+Alt+C)": she talks as usual, or keeps quiet
  let stowedTalk = config.stowedTalk || 'talk';
  vc.quietWhenStowed = () => capri.stowed && stowedTalk === 'quiet';
  chat.onSetup = (status) => setup.chat(status);
  chat.onBetterModel = () => setup.better();
  setup.onReady = () => chat.start();
  // What she calls you, how she is, your lines, what she remembers (custom.js)
  const custom = new Custom({ guide, host, brain, capri, voice });
  guide.custom = custom;
  brain.custom = mine(config);
  chat.configure(config);

  // How close she is to you (bond.js), the reminders she keeps.
  const bond = new Bond({ host, data: config.bond });
  brain.bond = bond;
  chat.bond = bond;
  capri.fondness = bond.stage;
  const reminders = new Reminders({ host, list: config.reminders || [] });
  chat.reminders = reminders;
  chat.shutdown = config.powerTimer;
  chat.countdown();
  chat.onMessage = () => bond.add('chat', 2);
  // looking at your screen (look.js): only when you ask
  const look = new Look({ capri, panel, brain, chat, host, fx, voice });
  look.configure(config);
  chat.look = look; // "regarde mon écran" in her chat
  // your PC as she feels it (pc.js): the processor, the battery, the network, a USB stick, a game
  const pc = new Pc({ capri, panel, brain, host, voice, chat, guide, look, chip });
  pc.enabled = config.pcReact !== false;
  capri.setDanceEnabled(config.danceEnabled === true);
  const listensForMusic = () => pc.enabled || capri.danceEnabled;
  pc.winErrors = config.winErrors !== false;
  let wantsOut = config.visible !== false; // not put away in your settings (Ctrl+Alt+C, her menu)
  pc.wantsOut = () => wantsOut;
  pc.gameChatter = () => wantsOut && (!capri.stowed || stowedTalk !== 'quiet');

  // Clicking her: what's going on, or she offers to talk. Sulking, she turns her back on you.
  capri.onClick = () => {
    if (panel.suspended && !capri.busy && !capri.stowed) {
      panel.resume();
      if (panel.visible) return;
    }
    if (panel.visible) { if (!keepChatOpen()) panel.hide(); }
    else {
      brain.status();
      bond.add('click', 1);
    }
  };
  // The dialogue can overlap Capri when the screen edge clamps it. A click on
  // her visible silhouette must still toggle the chat, even when the panel is
  // the DOM element that receives the pointer event.
  panel.el.addEventListener('click', (event) => {
    if (chat.open && !event.target.closest('button, input, textarea, select, a, [contenteditable="true"]')
        && capri.hit(event.clientX, event.clientY) && !keepChatOpen()) panel.hide();
  }, true);

  // Thrown around (capri.js throwHer): she says how it was. The first time she's shaken (or she
  // loves it, once she's attached to you); twice in a row she's dizzy and fed up; three times in
  // two minutes she protests, but the next click or grab still works.
  const throws = [];
  const reactQuietly = (message) => {
    if (chat.open || panel.visible || panel.suspended) return;
    // A direct reaction to a gesture is independent of unsolicited chatter.
    panel.say(message);
  };
  capri.onThrown = ({ how, hard = 0 }) => {
    const t = brain.t.thrown;
    if (how === 'leap') {
      if (Math.random() < 0.2) reactQuietly({ ambient: true, kind: 'info', face: 'smug', line: pick(brain.t.screens.hello), hold: 2000 });
      return;
    }
    const now = performance.now();
    throws.push(now);
    while (throws.length && now - throws[0] > 120000) throws.shift();
    // how she says it, and how she feels about it after (her chat knows: bond.js)
    let line, face = 'smug', feel = null;
    if (throws.length >= 3) {
      throws.length = 0;
      line = pick(t.angry);
      face = 'many';
      feel = 'angry';
      bond.lose(1);
      if (mouse) capri.zap(mouse.x, mouse.y);
    } else if (how === 'ledge') line = pick(t.ledge);
    else if (throws.length === 2) {
      line = pick(t.again);
      face = 'aside';
      feel = 'dizzy';
    } else if (hard > 0.75 && Math.random() < 0.5) {
      line = pick(t.screen);
      face = 'laugh';
      feel = 'thrown';
    } else if (bond.stage >= 3) {
      line = pick(t.fun);
      face = 'laugh';
      feel = 'fun';
    } else {
      line = pick(t.ow);
      face = 'wide';
      feel = 'thrown';
    }
    if (feel && bond.feeling !== 'angry') bond.feel(feel);
    reactQuietly({ kind: 'info', face, line, hold: 2000 });
  };
  capri.onHeld = (phase) => {
    const t = brain.t.thrown;
    const lines = phase === 'dizzy' ? t.upside : t.held;
    if (lines?.length) reactQuietly({ kind: 'info', face: phase === 'dizzy' ? 'wide' : 'aside', line: pick(lines), hold: 2000 });
  };

  // Petted (your pointer back and forth over her mane): she purrs, says something now and then
  // (shy before she's attached to you), and it brings you a little closer. Too long and she's had
  // enough: a zap at your pointer.
  let petTalk = 0;
  capri.onPet = (phase) => {
    const t = brain.t.pet;
    const quiet = !chat.open && (!panel.visible || ['idle', 'info'].includes(panel.current?.kind));
    if (phase === 'start') {
      bond.add('pet', 1);
      // Hovering the avatar is a visual interaction only; it must never become a conversational mood or touch claim.
      const now = performance.now();
      if (quiet && now - petTalk > 90000) {
        petTalk = now;
        const attached = bond.stage >= 2;
        const rare = attached && t.highRare && Math.random() < 0.01;
        const lines = rare ? t.highRare : (attached ? t.high : t.low);
        reactQuietly({ kind: 'info', face: attached ? 'smug' : 'wide', line: pick(lines), hold: 2000 });
      }
    } else if (phase === 'enough') {
      if (bond.feeling !== 'angry') {
        bond.lose(1);
        bond.feel('angry');
      }
      if (quiet) reactQuietly({ kind: 'info', face: 'many', line: pick(t.enough), hold: 2000 });
      if (!mouse || !capri.zap(mouse.x, mouse.y)) capri.perform('huff', capri.towardCenter());
    }
  };

  // A new stage with you: her minds come out to look at you, and she says so, the sync bar under it.
  // At a quiet moment, so it isn't missed.
  let newStage = 0;
  bond.onStage = (stage) => {
    newStage = stage;
    capri.fondness = stage;
  };
  const quiet = () => !capri.busy && !capri.act && !capri.dragging && !capri.stowed && !capri.dormant && !capri.hidden
    && capri.mode !== 'alert' && !chat.open && !guide.running && !panel.visible && ['stand', 'sit'].includes(capri.stance);
  // Show occasional idle remarks. The panel policy spaces them out and filters repeats.
  setInterval(() => {
    const available = !capri.busy && !capri.act && !capri.dragging && !capri.dormant && !capri.hidden
      && !['alert', 'work', 'sleep'].includes(capri.mode) && !chat.open && !chat.turn
      && !guide.running && !panel.visible && !brain.busySessions.length
      && (!capri.stowed || stowedTalk !== 'quiet');
    if (!available) return;
    const hour = new Date().getHours();
    const late = hour >= 23 || hour < 5;
    const rare = !capri.gameActive && Math.random() < 0.01
      ? pick(late && Math.random() < 0.5 ? brain.t.rareLate : brain.t.rare)
      : undefined;
    panel.say({ kind: 'idle', face: 'calm', line: rare || brain.idleLine({ late }), hold: rare ? 8500 : 5000, ambient: true });
  }, 60000);
  setInterval(async () => {
    if (!newStage || !quiet()) return;
    const stage = newStage;
    newStage = 0;
    const up = brain.t.bond.up[stage];
    if (!['angry', 'sulk'].includes(bond.feeling)) bond.feel('happy', { percent: bond.percent });
    voice.play('star');
    await capri.perform('split');
    capri.perform('hop');
    panel.say({
      kind: 'done', badge: `${brain.t.state.info} ${bond.percent}%`, face: stage >= 3 ? 'laugh' : 'look',
      line: fmt(up.line, { percent: bond.percent }), quote: up.quote, progress: bond.percent / 100, hold: 9000, ambient: true,
    });
  }, 3000);
  // time spent together: a little sync for every ten minutes you're at your PC with her out
  setInterval(() => {
    if (performance.now() - lastMove < 10 * 60 * 1000 && !capri.stowed) bond.add('time', 1);
  }, 10 * 60 * 1000);
  // back at your PC after a while: once she's attached to you, she's glad to see you
  onBack = () => {
    if (bond.stage < 2 || capri.stowed) return;
    capri.wake();
    setTimeout(() => {
      if (!quiet()) return;
      capri.perform('hop');
      panel.say({ kind: 'idle', face: 'look', line: pick(brain.t.bond.back), hold: 3500, ambient: true });
    }, 700);
  };

  // A reminder due: she comes and finds you (on whichever screen you're on), and holds it up until
  // you say it's done or ask for ten more minutes. One that came due while she was off, she brings
  // up when she's back. Talking with her, it comes in the chat.
  const startedAt = Date.now();
  const remind = async (r) => {
    const t = brain.t.remind;
    const time = clock(r.at, brain.lang);
    const missed = r.at < startedAt - 60000;
    const line = missed
      ? fmt(r.text ? t.missed : t.missedBare, { text: r.text, time })
      : fmt(pick(r.text ? t.now : t.nowBare), { text: r.text });
    let answered = false;
    const onAction = (id) => {
      answered = true;
      if (id === 'snooze') {
        reminders.snooze(r.id, SNOOZE_MS);
        panel.setActions([]);
        if (chat.open) chat.interject(t.snoozed, [], null);
        else panel.say({ kind: 'info', face: 'smug', line: t.snoozed, hold: 2500 });
        return;
      }
      reminders.remove(r.id);
      bond.add('remind', 2);
      panel.setActions([]);
      if (chat.open) chat.interject(pick(t.doneLine), [], null);
      else panel.say({ kind: 'info', face: 'smug', line: pick(t.doneLine), hold: 2500 });
    };
    const actions = [{ id: 'done', label: t.done, primary: true }, { id: 'snooze', label: t.snooze }];
    voice.play('remind');
    for (let i = 0; chat.open && chat.turn && i < 60; i++) await wait(500); // her answer first
    if (chat.open && chat.interject(line, actions, onAction, { speak: false })) {
      // read in the chat: closed (or talked over) without a button, it counts as seen
      while (!answered && chat.open) await wait(1000);
      if (!answered) reminders.remove(r.id);
      return;
    }
    if (capri.stowed) {
      host.setConfig({ visible: true });
      await capri.unstow();
    }
    capri.wake();
    await until(() => !capri.busy && !capri.dragging, 8000);
    await capri.toPointer(await host.cursor().catch(() => null));
    if (!reducedMotion.matches) capri.perform('alarm');
    const shownAt = performance.now();
    const shown = panel.say({
      kind: 'remind', face: 'look', line, quote: missed ? '' : fmt(t.asked, { time }), actions, onAction, hold: null,
      // closed without an answer: seen, if it was up long enough to read; else back in a couple of minutes
      onLeave: () => {
        if (answered) return;
        if (performance.now() - shownAt > 2500) reminders.remove(r.id);
        else reminders.snooze(r.id, 2 * 60 * 1000);
      },
    });
    if (!shown) reminders.snooze(r.id, 60 * 1000); // something more important on: in a minute
  };
  reminders.onDue = (r) => remind(r).catch((err) => {
    console.error('[capri] reminder', err);
    reminders.snooze(r.id, 60 * 1000);
  });
  // what's in here, for --dev scripts (debug route `eval`)
  window.dev = { capri, brain, panel, chat, guide, fx, voice, bond, reminders, look, pc, setup, vc, host, screens: () => screens };

  const launched = new Map();
  const updateWindows = (data) => {
    if (!data) return;
    capri.gameActive = data.gameActive === true;
    chip.gameActive = fx.gameActive = capri.gameActive;
    // Snapshots arrive only on change. A window closed after a long, quiet
    // foreground session may disappear in the very same update as focus moves.
    const now = performance.now();
    const previousFront = launched.get(capri.windows?.fg);
    if (previousFront) previousFront.frontAt = now;
    for (const id of data.destroyed || []) {
      const previous = launched.get(id);
      launched.delete(id);
      if (previous && !data.gameActive && !reducedMotion.matches && now - previous.frontAt < 2500)
        fx.windowClose(previous.rect);
    }
    for (const rect of data.wins) {
      const record=launched.get(rect.id);
      if (!record) continue;
      record.rect=rect;
      if (data.fg===rect.id) record.frontAt=now;
    }
    capri.setWindows(data);
    pc.onWindows(data);
  };
  host.onWindows(updateWindows);
  let radioRect;
  function refreshRadio(rect){
    radioRect=rect;
    capri.playerLedge=null;
  }
  host.onRadioLedge(refreshRadio);
  host.radioLedge().then(refreshRadio);
  host.onFilesChanged?.((ev) => pc.onFiles(ev));
  // the windows as they are now: the watcher only speaks again when something changes
  host.windowsNow().then(updateWindows);

  // her window resized, or moved to another screen (whose pixels may be another size)
  let dpr = window.devicePixelRatio;
  const applySize = ({ width, height, gap = 0 }) => {
    floorGap = gap;
    refreshRadio(radioRect);
    fx.resize(width, height);
    chip.place(width, height - gap);
    capri.setView(width, height, height - gap);
    if (window.devicePixelRatio !== dpr) {
      dpr = window.devicePixelRatio;
      capri.setScale(capri.scale); // her drawing redone at the new screen's pixels
    }
  };

  // Your screens. She goes from one to the other through their shared edge (thrown, or jumping
  // over to follow you), else in her column of light. `screens`: { current, origin (her window's
  // corner), list: [{ id, x, y, w, h }] }, all in the desktop's coordinates.
  let screens = await host.screens().catch(() => null);
  const refreshScreens = async () => {
    screens = await host.screens().catch(() => screens);
  };
  host.onResize((size) => { applySize(size); refreshScreens(); });
  // the screen right past one side of hers (-1 left, 1 right), at height y of her window, if any
  const beyond = (side, y) => {
    const here = screens?.list.find((d) => d.id === screens.current);
    if (!here) return null;
    const gy = screens.origin.y + y;
    return screens.list.find((d) => d.id !== here.id && gy >= d.y && gy < d.y + d.h
      && (side > 0 ? Math.abs(d.x - (here.x + here.w)) <= 2 : Math.abs(d.x + d.w - here.x) <= 2)) || null;
  };
  const moveTo = async (id, held = false) => {
    const canvas = fx.canvas;
    const visibility = canvas.style.visibility;
    canvas.style.visibility = 'hidden';
    try {
      fx.clear();
      // Give Chromium a paint before moving the native overlay to another display.
      // A hidden or throttled overlay may not receive animation frames.
      let frame, timeout;
      try {
        await new Promise(resolve => {
          timeout = setTimeout(resolve, 100);
          frame = requestAnimationFrame(() => { frame = requestAnimationFrame(resolve); });
        });
      } finally {
        clearTimeout(timeout);
        cancelAnimationFrame(frame);
      }
      const res = await host.moveScreen(id, held);
      if (!res) return null;
      screens = { ...screens, current: id, origin: res.origin };
      applySize(res);
      return res;
    } finally {
      fx.clear();
      canvas.style.visibility = visibility;
    }
  };
  // (v57) her window carried over to another screen with her sitting on it: her own window goes to that screen (the one
  // under that point of hers); resolves with the windows' list from there ({ data }), or false: no screen there.
  capri.onLedgeCross = async (at) => {
    if (!screens || screens.list.length < 2) await refreshScreens();
    if (!screens || screens.list.length < 2) return false;
    const gx = screens.origin.x + at.x, gy = screens.origin.y + at.y;
    const inside = (d, x, y) => x >= d.x && x < d.x + d.w && y >= d.y && y < d.y + d.h;
    let there = screens.list.find((d) => d.id !== screens.current && inside(d, gx, gy));
    // past the top or bottom of that screen (it's offset): the one beside it, at any height
    if (!there) {
      const here = screens.list.find((d) => d.id === screens.current);
      const side = here && (gx >= here.x + here.w ? 1 : gx < here.x ? -1 : 0);
      there = side ? screens.list.find((d) => d.id !== screens.current && (side > 0 ? d.x >= here.x + here.w - 2 : d.x + d.w <= here.x + 2)) : null;
    }
    if (!there) return false;
    const res = await moveTo(there.id);
    if (!res) return false;
    return { data: await host.windowsNow().catch(() => null) }; // the list as seen from there
  };
  capri.canCross = (side, y) => Boolean(beyond(side, y)) || (capri.flight?.kind === 'leap' && Boolean(screens?.list.some((d) => d.id === capri.leapTargetId)));
  capri.onCross = async (side, at, { held = false } = {}) => {
    const there = (capri.flight?.kind === 'leap' && screens?.list.find((d) => d.id === capri.leapTargetId)) || beyond(side, at.y);
    if (!there) return null;
    capri.leapTargetId = null;
    const gy = screens.origin.y + at.y;
    const res = await moveTo(there.id, held);
    return res && { y: gy - res.origin.y, cursor: res.cursor };
  };
  capri.onScreenOf = (cursor) => capri.jumpScreen(async () => {
    await moveTo(cursor.display);
    return host.cursor();
  });
  // To another screen through her original teleport effects.
  const goToScreen = async (id) => {
    if (!screens || id === screens.current) return;
    await capri.jumpScreen(async () => {
      await moveTo(id);
      return host.cursor();
    });
  };
  // The pointer on another of your screens for a few seconds: she follows you there, when she's
  // free to (not in the middle of something, not asleep, not put away).
  let followOn = config.follow !== false;
  follow = createScreenFollower({
    screens: () => screens, enabled: () => followOn, checks: FOLLOW_AFTER,
    canMove: () => !capri.busy && !capri.dragging && !capri.stowed && !capri.dormant && !capri.hidden
      && !capri.act && !capri.pointing && ['stand', 'sit'].includes(capri.stance)
      && capri.mode !== 'sleep' && capri.mode !== 'alert' && !guide.running,
    move: (id) => goToScreen(id),
    onError: (error) => console.warn('[capri] screen transition:', error),
  });
  window.addEventListener('resize', () => {
    fx.resize(innerWidth, innerHeight);
    chip.place(innerWidth, innerHeight - floorGap);
    capri.setView(innerWidth, innerHeight, innerHeight - floorGap);
  });

  const cfg0 = () => liveCfg;
  let lastDvdLine = '';
  const dvdLines = [
    'Это мне что-то напоминает…',
    'Ну всё. Теперь ждём попадания точно в угол.',
    'Заставка DVD? Нет, это мой новый маршрут.',
    'Если попаду ровно в угол — загадывай желание.',
    'Кажется, я вспомнила, чем занимались телевизоры до интернета.',
  ];
  let musicSource;
  let musicRecognition;
  let retryMusicAt = 0;
  let musicHeartbeat;
  host.onConfig((cfg) => {
    const dvdStarted = Boolean(cfg.miniDvd) && !chip.dvd;
    liveCfg = cfg;
    applyGlitter(cfg);
    chat.localCommands = cfg.localCommands;
    chip.dvd = Boolean(cfg.miniDvd);
    chip.uyu = Boolean(cfg.miniUyu);
    panel.setWebSearch(cfg.chatWeb !== false, (on) => host.setConfig({ chatWeb: on }), cfg.lang);
    panel.setEffort(cfg.chatEffort || 'basic', (value) => host.setConfig({ chatEffort: value }), cfg.lang);
    stowedTalk = cfg.stowedTalk || 'talk';
    voice.configure(sounds(cfg));
    followOn = cfg.follow !== false;
    look.configure(cfg);
    vc.configure(cfg);
    if (dvdStarted && stowedTalk !== 'quiet') {
      lastDvdLine = pick(dvdLines.filter(line => line !== lastDvdLine));
      reactQuietly({ ambient: true, kind: 'info', line: lastDvdLine, face: 'smug', hold: 4000 });
    }
    pc.enabled = cfg.pcReact !== false;
    capri.setDanceEnabled(cfg.danceEnabled === true);
    if (!listensForMusic()) {
      clearTimeout(musicHeartbeat);
      musicRecognition?.abort();
      musicSource = null;
      capri.setMusic({ playing: false });
    }
    pc.winErrors = cfg.winErrors !== false;
    wantsOut = cfg.visible !== false;
    reminders.sync(cfg.reminders); // one may have been cancelled from her menu
    chat.shutdown = cfg.powerTimer;
    chat.countdown();
    capri.wander = cfg.wander;
    capri.possessWindows = cfg.possess;
    const restMode = cfg.rest || 'auto';
    if (capri.restOn !== restMode) capri.manuallyPlaced = false;
    capri.restOn = restMode;
    applyMotion(cfg.motion);
    applyTheme(cfg.theme);
    applyFps(cfg);
    brain.custom = mine(cfg);
    chat.configure(cfg);
    panel.labels = linesFor(cfg.lang);
    if (cfg.scale !== capri.scale) capri.setScale(cfg.scale);
    if (cfg.lang !== brain.lang) {
      brain.lang = cfg.lang;
      panel.labels = linesFor(cfg.lang);
      document.documentElement.lang = cfg.lang;
    }
  });

  let lastChipReactionAt = -Infinity;
  host.onCommand(async (cmd) => {
    const t = brain.t;
    switch (cmd.name) {
      case 'searchAvailability':
        panel.setSearchAvailability(cmd.unavailable);
        break;
      case 'windowOpen':
        if (!reducedMotion.matches && !capri.gameActive) {
          const rect=capri.windows.wins.find(w=>w.id===cmd.id);
          if (!rect) break;
          if (launched.size>=40) launched.delete(launched.keys().next().value);
          launched.set(cmd.id,{rect,frontAt:performance.now()});
          fx.windowOpen(capri, cmd.id);
        }
        break;
      case 'chipChat': await panel.onBackpackTake?.(cmd.item); break;
      case 'chipReaction': {
        if (cmd.kind !== 'put' && performance.now() - lastChipReactionAt < 12000) break;
        lastChipReactionAt = performance.now();
        const put = cmd.kind === 'put';
        const ru = brain.lang === 'ru';
        const line = put ? (ru ? 'Записала на носитель.' : 'Saved it.') : cmd.kind === 'attach' ? (ru ? 'Добавила в чат.' : 'Added to chat.') : (ru ? 'Перенесла.' : 'Transferred.');
        if (!capri.hidden && !capri.stowed) {
          const at = capri.head();
          if (!reducedMotion.matches) fx.strike(at.x, at.y, { reach: 58, count: 2, life: 220, inward: put, width: .5 });
          if (!panel.visible) panel.say({ kind: 'info', line, hold: 3000 });
        }
        break;
      }
      case 'agentTaskStarted': vc.resetFollowup(); break;
      case 'lookFx': // she looks at your screen with your message (main.js, eyes): her eyes and the scanline on it
        if (!capri.hidden && !capri.stowed) look.effect();
        break;
      case 'winError': // (v82) Windows reported trouble (a crash, a hang, a blue screen): winerrors.js
        pc.onWinError(cmd);
        break;
      case 'music': {
        const playing = listensForMusic() && cmd.playing;
        // The watcher refreshes playback every 1.5 s. Don't keep an orphaned track alive.
        clearTimeout(musicHeartbeat);
        if (playing) musicHeartbeat = setTimeout(() => {
          musicSource = null;
          musicRecognition?.abort();
          capri.setMusic({ playing: false });
          pc.onMusic({ playing: false });
        }, 9000);
        const key = playing ? JSON.stringify([cmd.app, cmd.title, cmd.artist, cmd.kind]) : null;
        const sameSource = key === musicSource;
        if (sameSource && (cmd.kind !== 'unknown' || performance.now() < retryMusicAt)) break;
        musicSource = key;
        musicRecognition?.abort();
        const known = playing && cmd.kind === 'music';
        const state = { ...cmd, playing: known };
        if (!sameSource) {
          capri.setMusic(state);
          pc.onMusic(state);
        }
        if (playing && cmd.kind === 'unknown') {
          retryMusicAt = performance.now() + 30000;
          const request = musicRecognition = new AbortController();
          import('./music-recognition.js').then(({ hasMusicalPulse }) => hasMusicalPulse(request.signal))
            .then(recognized => {
              if (request.signal.aborted || !listensForMusic()) return;
              // A long video may continue with speech or silence under the same title.
              retryMusicAt = performance.now() + (recognized ? 20000 : 30000);
              if (capri.music === recognized) return;
              const verified = { ...cmd, playing: recognized };
              capri.setMusic(verified);
              pc.onMusic(verified);
            }).catch(() => {});
        }
        break;
      }
      case 'skeletonMeme':
        setSkeletonMeme(cmd.on).catch(error => console.warn('Skeleton meme media failed to load', error));
        break;
      case 'teleport':
        capri.teleport(capri.spot('random'));
        break;
      case 'stop': chat.stop(); vc.dictate(null); break;
      case 'pinSound':
        voice.play(cmd.pinned ? 'blip' : 'tick');
        break;
      case 'dictate': // (v95) Ctrl+Alt+D: what you say is typed into the window in front (again: off)
        // (v96) …or from the Mainframe's Chat tab: { where: 'mf' } on, { where: null } off
        if ('where' in cmd) vc.dictate(cmd.where === 'mf' ? 'mf' : null);
        else if (vc.dictating) vc.dictate(null); else vc.dictate('pc');
        break;
      case 'status':
        brain.status();
        break;
      case 'customize': // "Make her yours" in her menu
        custom.open();
        break;
      case 'setupChat': // "Set it up with her" in her menu's AI model
        setup.chat();
        break;
      case 'setupKey': // "API key or address" in her menu's AI model, or a service picked there that needs one
        setup.key();
        break;
      case 'setupFree': // --dev: Claude Code (or Codex) through Ollama
        setup.free();
        break;
      case 'setupStep': // --dev: one step of her setup on its own (pickModel, pull, pickKeyed, address…)
        guide.scene(() => setup[cmd.step]?.(...(cmd.args || [])));
        break;
      case 'selectionTranslateArrival': {
        if (reducedMotion.matches) break;
        const from = { x:cmd.from.x-screenX, y:cmd.from.y-screenY };
        const to = { x:cmd.to.x-screenX, y:cmd.to.y-screenY };
        fx.strike(from.x, from.y, {reach:26,count:2,life:140,width:.7});
        fx.travel(from, to, {life:220,reach:35,sharp:true,width:1});
        setTimeout(() => fx.strike(to.x,to.y,{reach:42,count:3,life:170,width:1}),170);
        break;
      }
      case 'textEditNotice':
        panel.say({ kind: 'info', line: cmd.line, hold: 3500 });
        break;
      case 'textReplaced':
        if (!reducedMotion.matches) glitchSelection(cmd.bounds);
        break;
      case 'look': // "Look at my screen" in her menu: once, now
        look.once();
        break;
      case 'goScreen': // a screen picked in her menu: she goes there
        goToScreen(cmd.id);
        break;
      case 'screens': // a screen plugged in, unplugged or moved
        refreshScreens();
        break;
      case 'remindIn': // --dev: a reminder `ms` from now
        reminders.add(Date.now() + (cmd.ms ?? 3000), cmd.text ?? '');
        break;
      case 'bond': // --dev: sync points from a source (as if earned)
        bond.add(cmd.source || 'chat', cmd.n || 1);
        break;
      case 'cursorClick': { // the desktop click passes through the transparent overlay
        if (!chat.open || !panel.visible || keepChatOpen()) break;
        const r = panel.rect();
        const onPanel = r && cmd.x >= r.left && cmd.x <= r.right && cmd.y >= r.top && cmd.y <= r.bottom;
        if (!onPanel && !panel.backpack?.contains(cmd.x, cmd.y) && !capri.hit(cmd.x, cmd.y)) panel.hide();
        break;
      }
      case 'rearmed': // a new mouse hook (main.js): click-through until the pointer comes over her again
        mouse = null;
        refreshHit();
        break;
      case 'rearm': // --dev: as if she'd noticed the pointer no longer reaches her
        host.rearm();
        break;
      case 'loseGl': { // --dev: as if the GPU had been reset (waking from sleep): she goes, then comes back
        const lose = capri.sprite.gl.getExtension('WEBGL_lose_context');
        lose?.loseContext();
        setTimeout(() => lose?.restoreContext(), cmd.ms ?? 1500);
        break;
      }
      case 'answer': { // --dev: as if that button of her panel had been clicked (her chat's too)
        const button = document.querySelector(`.panel__action[data-id="${CSS.escape(cmd.id)}"]`);
        if (button) button.click();
        else guide.answer(cmd.id);
        break;
      }
      case 'forget': // "Forget our conversations" in her menu, maybe with her chat open
        chat.history = [];
        break;
      case 'chatThread':
        if (chat.open) chat.close();
        chat.history = await host.chatMemory().catch(() => []);
        break;
      case 'chat': // "Talk to her" in her menu
        chat.start();
        break;
      case 'chatSend': // a message from the Mainframe's Chat tab: answered in her panel too
        chat.sendFromOutside(String(cmd.text || ''), Array.isArray(cmd.files) ? cmd.files : []);
        break;
      case 'guide': // --dev: one topic of her guide (welcome, menu, icon, folder)
        if (cmd.topic === 'welcome') guide.welcome();
        else if (typeof guide[cmd.topic] === 'function') guide.scene(() => guide[cmd.topic]());
        break;
      case 'farewell': // quitting (main.js): she flies off in her lightning first, then the app closes
        panel.hide();
        // (v95) her part never holds the closing up: 3 s at most, then whatever's left of her goes and the red comes
        try {
          await Promise.race([
            capri.farewell({ redScreen: () => host.farewellRed?.({ still: reducedMotion.matches }) }),
            wait(3500).then(() => { if (capri.redOn) return; capri.root.hidden = true; capri.p.alpha = 0; voice.play('possess'); }),
          ]);
        } catch { /* the red still runs if her pose fails */ }
        try { await host.farewellRed?.({ still: reducedMotion.matches }); } catch { /* timeout in main.js still closes */ }
        host.farewellDone?.();
        break;
      case 'toggleStow':
        if (capri.stowed) capri.unstow();
        else capri.stow();
        break;
      case 'stow': // Ctrl+Alt+C: into her biochip, or back out
        if (cmd.on) capri.stow();
        else capri.unstow();
        break;
      case 'setupProgress': { // her own setup at launch (main.js autoSetup): how far along, over her head
        const ru = document.documentElement.lang === 'ru' || brain.lang === 'ru';
        if (cmd.done) {
          panel.setTicker(null);
          panel.say({ kind: 'done', line: ru ? 'Всё скачано: мозг и уши на месте. Можно говорить!' : 'All set: my brain and ears are here. Talk to me!', hold: 8000 });
        } else if (cmd.error) {
          panel.setTicker(null);
          panel.say({ kind: 'error', line: ru ? `Не докачалось (${cmd.error}). Продолжу при следующем запуске.` : `Download stopped (${cmd.error}). I'll go on at the next launch.`, hold: 9000 });
        } else {
          const what = cmd.phase === 'unpack' ? (ru ? 'распаковываю' : 'unpacking') : `${cmd.pct}%`;
          panel.setTicker({ verb: ru ? `Скачиваю ${cmd.step}/${cmd.steps}` : `Downloading ${cmd.step}/${cmd.steps}`, target: `${cmd.item} · ${what}`, thinking: true });
        }
        break;
      }
      // --dev helpers
      case 'intro': // her intro again, as when she starts (still: as with Windows' animations off)
        panel.hide();
        fx.splashFrames ??= await splashReel();
        await capri.intro(capri.spot('post'), cmd.still ? { still: true } : {});
        releaseSplash(fx);
        break;
      case 'pose':
        capri.debug = cmd.params || null;
        if (cmd.still) capri.nextMove = Infinity; // no wandering off mid-test
        if (cmd.hush) {
          panel.setTicker(null);
          panel.hide();
        }
        if (cmd.scale) capri.setScale(cmd.scale);
        if (cmd.stance) capri.setStance(cmd.stance, cmd);
        if (cmd.at) capri.pos = cmd.at;
        if (cmd.facing) capri.facing = cmd.facing;
        capri.drawFrame();
        break;
      case 'config': // a setting, as if changed from her menu
        host.setConfig(cmd.patch || {});
        break;
      case 'focus': // as if window `fg` had come to the front
        capri.windows = { ...capri.windows, fg: cmd.fg };
        break;
      case 'freeze':
        capri.hidden = Boolean(cmd.on);
        break;
      case 'act':
        // behaviours by method name (celebrate, hurt, shed, peek, fall, wanderStep...) or acts by name
        if (cmd.act === 'sit') {
          // pile: n-th window she could sit on from the top of the pile (0: the --dev test window
          // opened last), instead of the usual choice
          const top = cmd.pile !== undefined && capri.windows.wins.filter((w) => capri.canSit(w))[cmd.pile];
          const seat = top ? { win: top, dx: top.w * 0.4 } : capri.pickSeat();
          if (seat) capri.sitOn(seat);
        } else if (typeof capri[cmd.act] === 'function') capri[cmd.act](...(cmd.args || []));
        else capri.perform(cmd.act, cmd.dir || 0);
        break;
      default:
        break;
    }
  });

  if (config.visible !== false && !reducedMotion.matches) {
    capri.sprite.prepare('wave1');
    capri.sprite.prepare('wave2');
  }
  // entrance: her face big in the corner says hi, then she dives down to her spot
  // (put away last time: she starts in her biochip)
  // A saved hidden state stays hidden after restart.
  if (new URLSearchParams(location.search).has('resume')) {
    capri.p.alpha = 1;
    capri.drawFrame();
    capri.hidden = false;
    capri.root.hidden = false;
  } else if (config.visible === false) {
    await wait(INTRO_DELAY_MS);
    await capri.introStowed();
  } else if (intro) {
    // (v55) a moment after she starts, not during: invisible till then
    capri.busy = true; // nothing moves her meanwhile
    await wait(INTRO_DELAY_MS);
    capri.p.alpha = 0;
    capri.drawFrame(); // (v56) her canvas cleared before it's shown: never her last drawing for a frame
    capri.hidden = false;
    capri.root.hidden = false;
    await capri.intro(capri.spot('post'));
  }
  else {
    capri.p.alpha = 0;
    capri.drawFrame();
    capri.hidden = false;
    capri.root.hidden = false;
    await capri.materialize(capri.spot('post'));
  }
  document.documentElement.classList.remove('starting');
  if (!capri.stowed && !capri.hidden && !reducedMotion.matches) capri.waveUntil = performance.now() + 2000;
  releaseSplash(fx); // (v54) played (or not needed): its big drawings let go of
  // Windows has its animations off and she's following it: she barely moves. The first time, she
  // says so and asks whether to move anyway (her menu › Animations changes it later).
  if (reducedMotion.setting === 'auto' && reducedMotion.system && !config.motionAsked) {
    const m = brain.t.motion;
    await new Promise((done) => {
      const asked = panel.say({
        kind: 'info',
        face: 'aside',
        guide: true,
        line: m.line,
        quote: m.quote,
        actions: [{ id: 'full', label: m.full, primary: true }, { id: 'reduced', label: m.still }],
        onAction: (id) => {
          host.setConfig({ motion: id, motionAsked: true });
          panel.hide();
          if (id === 'full') capri.perform('hop');
        },
        onLeave: done,
        hold: null,
      });
      if (!asked) done();
    });
  }
  if (!config.welcomed) guide.welcome();
  else panel.say({ kind: 'info', line: brain.onlineLine(), hold: 4000 });
}

boot().catch((err) => {
  console.error('[capri] boot failed', err);
  // A file she needs (an image, a font) didn't load in time: fresh off a zip, antivirus can still be scanning
  // her folder for a moment. Without this she'd sit in the tray forever with nothing behind it and no sign why.
  // Tried a few times, further apart; her own window's crash handler (main.js) catches the rest.
  const tries = Number(sessionStorage.getItem('capri-boot-tries') || 0);
  if (tries < 4) {
    sessionStorage.setItem('capri-boot-tries', String(tries + 1));
    setTimeout(() => location.reload(), 1500 * 2 ** tries);
  }
});
