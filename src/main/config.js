'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');
const { DEFAULT_THEME, resolveTheme } = require('./themes');

const DEFAULTS = {
  moodIntensity: 50, moodSmoothness: 40, moodMemory: 10, moodContext: 80, moodCooldown: 60, moodRecovery: 3,
  llmMaxTokens: 0, // 0 keeps the automatic response budget
  llmReasoning: 'low',
  llmThinkingDisplay: 'collapsed',
  chatEffort: 'fast', // fast | basic | heavy | extra | max; keeps the selected model
  scale: 0.8,
  muted: false,
  volume: 0.7,
  lang: 'ru',      // 'auto' follows the system language, or 'fr' / 'en'
  translateTo: 'ru', // use the source and Capri's current language to choose a target
  snipEnabled: true,
  automaticLayout: false,
  displayId: null,   // null = primary display
  clickEffect: true,
  danceEnabled: false,
  glitterEnabled: true,
  glitterAmount: 100,
  wander: true,      // random teleports when idle
  possess: true,     // now and then she dives into the window she sits on and takes it over
  visible: true,
  screenHidden: false,
  welcomed: false,   // she has introduced herself (her welcome panel)
  chatModel: null,   // the model she talks with (null: the provider's first one)
  confirmedCodexModel: null, // set only after confirming the account dialog
  provider: 'capri', // her local model and built-in agent
  browserOnlySearch: true,
  browserAdblock: true,
  musicVolume: 0.7,
  skin: 'mono',
  convertWheel: true,
  backpackAlwaysOnTop: true,
  ambientChatter: 'rare',
  glowEnabled: false,
  quietDialogueV1: true,
  gameQuietV1: true,
  browserZoom: 80,
  sfxVol: 60, subtitles: false,
  miniCorner: 'tr', miniUyu: false, miniDvd: false,
  nrIntensity: 'high', nrGlitch: 'frequent', nrNeon: 50, nrScan: 30, nrSaver: false, nrBackground: true,
  mainframeSize: { width: 1094, height: 787 },
  explorerSize: { width: 1193, height: 886 },
  backpackSize: { width: 794, height: 454 },
  shortcuts: {},      // custom global shortcuts, by action
  backpackRoot: null,
  backpackDesktopDoubleClick: true,
  apiKeys: {},       // { openai: 'sk-...' }, else the provider's env variable
  customUrl: '',     // the 'custom' provider: any OpenAI-compatible base URL (http://host:port/v1)
  claudeCwd: null,   // the folder Claude Code works in (null: your home folder)
  userName: '',      // what she calls you
  persona: '',       // how you want her, in your words (her chat)
  dialogStyle: 'capri', // conversational style selected on the Role page
  myLines: [],       // lines of yours she says now and then, with hers
  memories: [],      // things you asked her to remember (her chat)
  claudeMode: 'default', // Claude Code's permission mode in her chat: 'default' only reads, 'acceptEdits' edits without asking
  rest: 'auto',    // where she rests when nothing's going on: 'corner', or 'taskbar' (sitting on it)
  theme: DEFAULT_THEME, // 'capri' (default) or 'nightcity'
  uiThemeV1: true,
  fps: '60',
  smoothWindowMotion: true,
  motion: 'full',    // her animations: 'auto' (like Windows' animation effects), 'full' or 'reduced'
  motionAsked: false, // she asked once, Windows' animations being off, whether to move anyway
  render: 'auto',   // how her window is drawn: 'auto', 'gl' (OpenGL) or 'software' (no graphics card), for PCs that show it black
  follow: true,      // with several screens, she follows the pointer to the one you're on
  reminders: [],     // the reminders she keeps: [{ id, at, text, made }] (reminders.js)
  bond: null,        // how close she is to you: { xp, first, last, days, streak, caps } (bond.js)
  pcReact: true,     // she reacts to your PC: the processor at full tilt, the battery, the network, a USB stick, a game (pc.js)
  browserMiniPlayer: false, playerStyle: 'vinyl', playerPinned: true, miniPlayerView: 'normal', islandPosition: 'center',
  fileReact: false, // file notifications are opt-in
  webAlways: false,  // search on request or for current facts; ordinary conversation stays in the chat
  seeScreen: 'asked', // screen captures are only made for explicit requests ('off' or 'asked')
  visionModel: '',  // empty: automatic; otherwise the exact local model selected for images
  listen: 'wake',     // off | chat | wake | custom
  wakeWords: [], // custom wake names/phrases, used when listen === 'custom'
  winErrors: true,   // (v82) she reacts to Windows' own reports of trouble: a crash, a hang, a blue screen (winerrors.js)
  micId: '',         // the microphone (empty: Windows' default)
  earsSens: 'normal', // how quiet a voice she still catches: 'low', 'normal', 'high'
  earsPause: 0.7,    // seconds of quiet that end a sentence (v83: 0.7, was 0.9 — she answers sooner)
  micGate: 0,        // (v83) her mic's threshold, 0…100 on the level meter's scale; 0: she learns the room by herself
  stowedTalk: 'talk', // (v83) folded into her biochip (Ctrl+Alt+C): 'talk' as usual, or 'quiet' (no voice, no remarks)
  brainSpeed: 'saver', // low-priority batches and no active CPU polling by default
  earsClean: true,   // Windows' echo cancelling, noise suppression and auto gain on the mic
  hearPc: false,     // she also listens to the PC's own sound (videos, calls) and remembers what was said   // …every this many seconds (5, 10, 20, 30, 60 or 120)
  replyLen: 'short', // how much she says: short | normal | long (Mainframe › Settings)
  pcControl: true,   // her brain may use her hands on your PC (pctools.js); risky steps always ask first
  fullAccess: true, // skip routine edit/overwrite/close confirmations; risky actions still ask
  brainModel: null,  // the model of her own brain (null: the biggest in her sibling's folder)
  brainContext: 8192, // local model context window; saver mode caps it at 8192
  chatIdle: 60,
  chatMemory: 40,     // how many of the last messages she has in mind (Mainframe › Settings › Her memory)
  adultMode: true,    // adult topics, controlled separately from swearing
  allowSwearing: true, // conversational profanity when it fits
  brainAdopted: false, // she switched to her sibling's brain once, at the first launch that found it
  setupSeen: false,  // she showed her setup window and you said later
  brainDevice: 'auto', // where her own brain thinks: 'auto' (graphics card, the processor if it doesn't fit), 'gpu', 'hybrid', 'cpu'
  capriData: null,   // where her sibling keeps her brain, ears and voice (null: %LOCALAPPDATA%\\Capri)
};

let cache = null;

const DIALOG_STYLES = {
  capri: 'capri', sweet: 'sweet', neutral: 'neutral', strict: 'strict', sarcastic: 'sarcastic', none: 'sarcastic',
  calm: 'neutral', business: 'strict', caring: 'sweet', romantic: 'sweet', yandere: 'sweet',
  witty: 'capri', lively: 'capri', tsundere: 'capri', hypocrisy: 'capri',
};
const LEGACY_PERSONALITIES = { capri: 'capri', calm: 'neutral', caring: 'sweet', witty: 'capri', custom: 'capri' };
const dialogStyle = raw => Object.hasOwn(raw, 'dialogStyle') ? (DIALOG_STYLES[raw.dialogStyle] || 'capri') : (LEGACY_PERSONALITIES[raw.personality] || 'capri');

function file() {
  return path.join(app.getPath('userData'), 'config.json');
}
function bindingsFile(settings) {
  const local = process.env.LOCALAPPDATA || (process.env.USERPROFILE && path.join(process.env.USERPROFILE, 'AppData', 'Local')) || '';
  const root = settings.capriData || process.env.CAPRI_PORTABLE || (local ? path.join(local, 'Capri') : path.join(path.dirname(file()), 'models'));
  return path.join(root, 'bindings.json');
}
function readBindings(settings) {
  try {
    const saved = JSON.parse(fs.readFileSync(bindingsFile(settings), 'utf8'));
    return { shortcuts: saved.shortcuts && typeof saved.shortcuts === 'object' ? saved.shortcuts : {}, quickBinds: Array.isArray(saved.quickBinds) ? saved.quickBinds : [] };
  } catch { return null; }
}
function legacyBindings(settings) {
  const own = { shortcuts: settings.shortcuts || {}, quickBinds: settings.quickBinds || [] };
  if (Object.keys(own.shortcuts).length || own.quickBinds.length) return own;
  if (!process.env.CAPRI_PORTABLE || !process.env.APPDATA) return own;
  try {
    const previous = JSON.parse(fs.readFileSync(path.join(process.env.APPDATA, 'capri-desktop', 'config.json'), 'utf8'));
    return { shortcuts: previous.shortcuts || {}, quickBinds: previous.quickBinds || [] };
  } catch { return own; }
}
function writeBindings(settings) {
  const target = bindingsFile(settings);
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const temporary = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify({ shortcuts: settings.shortcuts || {}, quickBinds: settings.quickBinds || [] }, null, 2));
  fs.renameSync(temporary, target);
}
function ensureBindings() {
  const settings = load();
  if (readBindings(settings)) return bindingsFile(settings);
  writeBindings(settings);
  return bindingsFile(settings);
}

// Remove retired speech-output settings from old profiles on the next load.
function stripSpeechSettings(settings) {
  const keys = ['voiceOn', 'voiceBackend', 'voiceLang', 'voiceModel', 'voiceRu', 'voiceEn',
    'voiceVol', 'voiceGlitch', 'voiceLayer', 'voicePitch', 'voiceSpeed', 'voiceSmooth',
    'voiceFast', 'voiceKeys', 'voiceSample', 'voiceBrief', 'voiceModesV2',
    'localVoiceChoice', 'localVoiceSample', 'fishVoiceChoice', 'speakBuiltInPhrases',
    'speakReminders', 'micReplyDelay', 'bargeIn', 'outputDeviceId'];
  let changed = false;
  for (const key of keys) {
    if (Object.hasOwn(settings, key)) {
      delete settings[key];
      changed = true;
    }
  }
  return changed;
}

function stripJealousySettings(settings) {
  const removed = Object.hasOwn(settings, 'jealous') || Object.hasOwn(settings, 'closePages');
  delete settings.jealous;
  delete settings.closePages;
  return removed;
}

function load(fresh = false) {
  if (cache && !fresh) return cache;
  let removedSpeechSettings = false;
  let removedJealousySettings = false;
  try {
    const raw = JSON.parse(fs.readFileSync(file(), 'utf8'));
    removedSpeechSettings = stripSpeechSettings(raw);
    removedJealousySettings = stripJealousySettings(raw);
    cache = { ...DEFAULTS, ...raw };
    if (cache.seeScreen !== 'off') cache.seeScreen = 'asked';
    for (const key of ['assistant','claude','linked','commentary','commentEvery', 'voiceBrief', 'talkCheck', 'answerCheck']) delete cache[key];
    cache.dialogStyle = dialogStyle(raw);
    if (cache.listen === 'live') cache.listen = 'chat';
    delete cache.personality;
    delete cache.searchProvider; delete cache.searchFallback; delete cache.searxngUrl;
    delete cache.deepMode; delete cache.deepProvider; delete cache.deepModel; delete cache.taskRoute;
    if (cache.ambientChatter === 'normal') cache.ambientChatter = 'rare';
    if (!raw.quietDialogueV1) {
      Object.assign(cache, { ambientChatter: raw.ambientChatter === 'off' ? 'off' : 'rare', replyLen: 'normal', brainSpeed: 'saver', fps: raw.fps || '60', quietDialogueV1: true });
    }
    if (!raw.gameQuietV1) {
      Object.assign(cache, { ambientChatter: raw.ambientChatter === 'rare' ? 'rare' : 'off', commentary: 'off', brainSpeed: 'saver', gameQuietV1: true });
    }
    if (cache.fps === 'anime') cache.fps = '20';
    delete cache.localVoiceChoice; delete cache.localVoiceSample; delete cache.voiceModesV2;
    if(!cache.autoRestMigrated){cache.rest='auto';cache.autoRestMigrated=true;}
    const bindings = readBindings(cache);
    const old = legacyBindings(cache);
    if (bindings) {
      const empty = !Object.keys(bindings.shortcuts).length && !bindings.quickBinds.length;
      Object.assign(cache, empty ? old : bindings);
      if (empty && (Object.keys(old.shortcuts).length || old.quickBinds.length)) writeBindings(cache);
    } else if (Object.keys(old.shortcuts).length || old.quickBinds.length) {
      Object.assign(cache, old);
      try { writeBindings(cache); } catch (err) { console.error('[capri] could not migrate bindings:', err.message); }
    }
    if (cache.shortcuts?.backpack === 'Control+Alt+Shift+B') {
      cache.shortcuts = { ...cache.shortcuts, backpack: 'Control+Alt+B' };
      try { writeBindings(cache); } catch (err) { console.error('[capri] could not update the Data Chip shortcut:', err.message); }
    }
    if (cache.provider === 'openclaw') cache = { ...cache, provider: 'capri', chatModel: cache.chatModel === 'openclaw' ? null : cache.chatModel };
    // Defaults fill missing keys; preserve explicitly saved content preferences.
    if (!cache.ui6) cache = { ...cache, ui6: true };
    if (!raw.uiThemeV1) cache = { ...cache, theme: DEFAULT_THEME, uiThemeV1: true };
    cache = { ...cache, theme: resolveTheme(cache.theme) };
    // v0.6.3: 8k was too small with her tools (she forgot the start of a conversation): 16k, once
    // v0.6.5: DeepSeek and Mistral left her list (slower, no eyes): back to her own brain
    if (cache.provider === 'mistral') cache = { ...cache, provider: 'capri', chatModel: null };
    // Preserve saved false as well as true; migration must not change permissions.
    if (!cache.ctx16) cache = { ...cache, brainContext: cache.brainSpeed === 'saver' ? Math.min(Number(cache.brainContext) || 8192, 8192) : Math.max(16384, Number(cache.brainContext) || 0), ctx16: true };
  } catch {
    cache = { ...DEFAULTS };
  }
  if (removedSpeechSettings || removedJealousySettings) {
    try { save({}); } catch (error) { console.error('[capri] could not remove old speech settings:', error.message); }
  }
  return cache;
}

function save(patch) {
  const previous = load();
  cache = { ...previous, ...patch };
  stripSpeechSettings(cache);
  stripJealousySettings(cache);
  cache.dialogStyle = dialogStyle(cache);
  delete cache.personality;
  try {
    let separated = Boolean(readBindings(cache));
    if ('shortcuts' in patch || 'quickBinds' in patch || 'capriData' in patch) { writeBindings(cache); separated = true; }
    fs.mkdirSync(path.dirname(file()), { recursive: true });
    const { shortcuts, quickBinds, ...general } = cache;
    const temporary = `${file()}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(separated ? general : cache, null, 2));
    for (let attempt = 0; ; attempt++) {
      try { fs.renameSync(temporary, file()); break; }
      catch (error) {
        // Windows scanners can briefly hold the destination after an atomic save.
        if (process.platform !== 'win32' || !['EPERM','EBUSY'].includes(error.code) || attempt >= 5) throw error;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * (attempt + 1));
      }
    }
  } catch (err) {
    console.error('[capri] could not save config:', err.message);
    cache = previous;
    throw new Error(`Could not save settings: ${err.message}`, { cause: err });
  }
  return cache;
}

module.exports = { load, save, file, bindingsFile, ensureBindings, DEFAULTS };
