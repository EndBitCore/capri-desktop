'use strict';

const { contextBridge, ipcRenderer, webUtils, webFrame } = require('electron');

const on = (channel) => (fn) => {
  const listener = (_e, payload) => fn(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
};

contextBridge.exposeInMainWorld('host', {
  backpackAdd: input => ipcRenderer.invoke('backpack:add', input),
  openBackpack: () => ipcRenderer.invoke('backpack:openWindow'),
  toggleBackpack: () => ipcRenderer.invoke('backpack:toggle'),
  backpackState: () => ipcRenderer.invoke('backpack:state'),
  backpackAction: (action, input) => ipcRenderer.invoke('backpack:action', action, input),
  backpackMediaPreview: id => ipcRenderer.invoke('backpack:mediaPreview', id),
  backpackDrag: id => ipcRenderer.send('backpack:drag', id),
  backpackFinishDrag: result => ipcRenderer.send('backpack:dragFinish', result),
  onBackpackDragDone: on('backpack:dragDone'),
  onBackpackChanged: on('backpack:changed'),
  onBackpackError: on('backpack:error'),
  onEnergyPosition: on('capri:energy-position-request'),
  energyPosition: value => ipcRenderer.send('capri:energy-position', value),
  farewellDone: () => ipcRenderer.send('capri:farewell-done'), // she's flown off: Capri can close (main.js quitting)
  farewellRed: options => ipcRenderer.invoke('capri:farewell-red', options),
  // the spellchecker (Windows' own), for "fix what I selected": the words of `words` it doesn't know, each with its
  // first suggestion — [[word, suggestion]]
  spell: (words) => {
    try {
      return [].concat(words || []).filter((w) => typeof w === 'string' && webFrame.isWordMisspelled(w)).slice(0, 60)
        .map((w) => [w, (webFrame.getWordSuggestions(w) || [])[0] || '']);
    } catch { return []; }
  },
  onClaudeEvent: on('claude:event'),
  onCommand: on('capri:command'),
  onConfig: on('capri:config'),
  mood: (kind, source = 'dialogue') => ipcRenderer.send('capri:mood', { kind, source }),
  emotionalState: () => ipcRenderer.invoke('mf:mood'),
  onMood: on('capri:mood-state'),
  localAgentStart: request => ipcRenderer.invoke('local-agent:start', request),
  localAgentStop: () => ipcRenderer.invoke('local-agent:stop'),
  onResize: on('overlay:resize'),
  onWindows: on('windows:update'),
  onFilesChanged: on('files:changed'), // a download finished, a file deleted (watch.js)
  setInteractive: (on) => ipcRenderer.send('overlay:interactive', Boolean(on)),
  rearm: () => ipcRenderer.send('overlay:rearm'),
  cursor: () => ipcRenderer.invoke('overlay:cursor'),
  screens: () => ipcRenderer.invoke('screens:list'),
  moveScreen: (id) => ipcRenderer.invoke('screens:move', id),
  getConfig: () => ipcRenderer.invoke('config:get'),
  setConfig: (patch) => ipcRenderer.invoke('config:set', patch),
  hooksStatus: () => ipcRenderer.invoke('hooks:status'),
  openMenu: () => ipcRenderer.send('menu:open'),
  installHooks: () => ipcRenderer.invoke('hooks:install'),
  claudeFound: () => ipcRenderer.invoke('claude:found'),
  openClaudeHelp: () => ipcRenderer.send('claude:help'),
  windowsNow: () => ipcRenderer.invoke('windows:get'),
  voiceSay: (text, feel, lang) => ipcRenderer.invoke('voice:say', { text, feel, lang }), // (v59) her voice: Fish Audio
  // (v61) her voice streamed: a line asked for, its pieces of sound as they come, its end; or stopped
  voiceStream: (sid, text, feel, lang, speed = 1) => ipcRenderer.send('voice:stream', { sid, text, feel, lang, speed }),
  voiceCancel: (sid) => ipcRenderer.send('voice:cancel', sid),
  onVoiceChunk: on('voice:chunk'),
  onVoiceEnd: on('voice:end'),
  closePage: (id, key) => ipcRenderer.invoke('windows:closePage', { id, key }),
  copyImage: (rect) => ipcRenderer.invoke('panel:copy', rect),
  dictateType: (text) => ipcRenderer.invoke('dictate:type', String(text || '')), // (v95) a dictated phrase, typed where your cursor is
  dictating: (on) => ipcRenderer.send('dictate:state', Boolean(on)),
  dictateMf: (data) => ipcRenderer.send('dictate:mf', data), // (v96) to the Mainframe's Chat tab
  copyText: (text) => ipcRenderer.invoke('clip:text', String(text || '')), // (v95) Ctrl+C in her panel and chat
  chatStatus: () => ipcRenderer.invoke('chat:status'),
  earsWarm: () => ipcRenderer.send('ears:warm'), // (v83) her ears loaded as her mic comes on
  chatSend: (request) => ipcRenderer.invoke('chat:send', request),
  chatStop: (id) => ipcRenderer.send('chat:stop', id),
  stopAll: () => ipcRenderer.send('chat:stopAll'), // the ■ button: everything she's doing for you stops (answer, hands, text)
  chatMemory: () => ipcRenderer.invoke('chat:memory'),
  chatRemember: (history) => ipcRenderer.invoke('chat:remember', history),
  chatRememberFact: (fact, sourceMessageId) => ipcRenderer.invoke('chat:rememberFact', fact, sourceMessageId),
  chatSummary: () => ipcRenderer.invoke('chat:summary'),
  chatSummarize: (request) => ipcRenderer.invoke('chat:summarize', request),
  chatLive: (live) => ipcRenderer.send('chat:live', live),
  chatPrewarm: (request) => ipcRenderer.send('chat:prewarm', request), // her prompt read ahead, while you type // her answer as it comes, for the Mainframe's Chat tab
  onChatDelta: on('chat:delta'),
  onChatAction: on('chat:action'),
  onTaskProgress: on('chat:task-progress'),
  onAgentAsk: on('agent:ask'),
  onAgentAsked: on('agent:asked'),
  agentAnswer: (id, yes) => ipcRenderer.send('agent:answer', { id, yes: Boolean(yes) }),
  agentChoice: (id, choice) => ipcRenderer.send('agent:answer', { id, choice: typeof choice === 'string' ? choice : '', yes: false }),
  // her ears (hear.js, listen.js)
  earsStatus: () => ipcRenderer.invoke('ears:status'),
  earsInstall: () => ipcRenderer.invoke('ears:install'),
  earsCancel: () => ipcRenderer.send('ears:cancel'),
  earsHear: (pcm) => ipcRenderer.invoke('ears:hear', pcm),
  onEarsProgress: on('ears:progress'),
  pcHeard: (text) => ipcRenderer.send('pcears:heard', String(text)),
  lookSnap: () => ipcRenderer.invoke('look:snap'),
  lookSay: (request) => ipcRenderer.invoke('look:say', request),
  lookWatch: (request) => ipcRenderer.invoke('look:watch', request || {}), // (v82) the screen for her commentary, only when it changed
  lookWhere: () => ipcRenderer.invoke('look:where'),
  cpu: () => ipcRenderer.invoke('pc:cpu'),
  pcDo: (req) => ipcRenderer.invoke('pc:do', req),
  readText: (req) => ipcRenderer.invoke('pc:readText', req),
  pcScroll: (req) => ipcRenderer.invoke('pc:scroll', req),
  openOllama: () => ipcRenderer.send('chat:ollama'),
  setupInfo: () => ipcRenderer.invoke('setup:info'),
  ollamaState: () => ipcRenderer.invoke('setup:ollama'),
  installOllama: () => ipcRenderer.invoke('setup:install'),
  startOllama: () => ipcRenderer.invoke('setup:start'),
  pullModel: (name) => ipcRenderer.invoke('setup:pull', name),
  cancelSetup: () => ipcRenderer.send('setup:cancel'),
  useProvider: (choice) => ipcRenderer.invoke('setup:use', choice),
  ownBrain: () => ipcRenderer.invoke('setup:own'),
  software: (req) => ipcRenderer.invoke('apps:software', req),
  indexSearch: (query, under) => ipcRenderer.invoke('files:indexSearch', String(query || ''), String(under || '')), // the magnifier in her chat (under: a tab)
  // files dropped on her chat window, or from her magnifier: what they are, and what to do with them
  pathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } },
  filesInfo: (paths) => ipcRenderer.invoke('files:info', paths),
  fileThumbnail: file => ipcRenderer.invoke('mf:fileThumbnail', file),
  pickFiles: () => ipcRenderer.invoke('mf:pickFiles'),
  fileAct: (action, path) => ipcRenderer.invoke('files:act', { action, path }),
  startDrag: (file) => ipcRenderer.send('files:drag', String(file)),
  fileIcon: (file) => ipcRenderer.invoke('files:icon', String(file)), // a program's own icon
  indexOpen: (file, reveal, find = '') => ipcRenderer.invoke('files:indexOpen', { file, reveal: Boolean(reveal), find: String(find || '') }),
  thought: (kind, text) => ipcRenderer.send('thoughts:add', { kind, text }), // her log (Mainframe › Log)
  lastTalk: () => ipcRenderer.invoke('thoughts:lastTalk'),
  thinking: (phase) => ipcRenderer.send('thoughts:live', phase), // 'start' | 'end', for a plain command
  onThinking: (fn) => ipcRenderer.on('chat:thinking', (_e, now) => fn(now)), // her thinking right now, under her line
  keyPage: (provider) => ipcRenderer.send('setup:keyPage', provider),
  launchThroughOllama: (integration) => ipcRenderer.invoke('setup:launch', integration),
  onSetupProgress: on('setup:progress'),
  openApps: () => ipcRenderer.invoke('apps:list'),
  findApp: (wanted) => ipcRenderer.invoke('apps:find', wanted),
  closeApp: (name, force) => ipcRenderer.invoke('apps:close', { name, force: Boolean(force) }),
  findLaunch: (text) => ipcRenderer.invoke('apps:findLaunch', text),
  launch: (item) => ipcRenderer.invoke('apps:launch', item),
  media: (action) => ipcRenderer.invoke('apps:media', action),
  resumeMusic: () => ipcRenderer.invoke('apps:resumeMusic'),
  appKeys: (req) => ipcRenderer.invoke('apps:keys', req), // a program's own control (appkeys.js): its keys, pressed in it
  music: (query) => ipcRenderer.invoke('apps:music', query),
  youtube: (query) => ipcRenderer.invoke('apps:youtube', query),
  roblox: (query) => ipcRenderer.invoke('apps:roblox', query),
  searchFiles: (query) => ipcRenderer.invoke('files:search', query),
  openFile: (file, reveal) => ipcRenderer.invoke('files:open', { file, reveal }),
  screenshot: () => ipcRenderer.invoke('files:screenshot'),
  reactLine: (arg) => ipcRenderer.invoke('react:line', arg),
  openUrl: (url) => ipcRenderer.invoke('mf:openUrl', url),
  webSearch: (query, opts) => ipcRenderer.invoke('web:search', query, opts),
  openSite: (address) => ipcRenderer.invoke('apps:site', address),
  killProcess: (name) => ipcRenderer.invoke('apps:kill', name),
  textFix: (job) => ipcRenderer.invoke('textfix:ask', job), 
  textFixNow: (job) => ipcRenderer.invoke('textfix:direct', job), // …or done in place at once, no panel
 // the selected text, fixed / translated / … in her text panel
  focusOverlay: (on) => ipcRenderer.send('overlay:focus', Boolean(on)),
});
