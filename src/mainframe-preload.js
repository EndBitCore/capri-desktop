'use strict';
// Her Mainframe (mainframe.js): its state, and what its buttons do.
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('mf', {
  openBackpack: () => ipcRenderer.invoke('backpack:openWindow'),
  backpackState: () => ipcRenderer.invoke('backpack:state'),
  backpackAction: (action, input) => ipcRenderer.invoke('backpack:action', action, input),
  backpackMediaPreview: id => ipcRenderer.invoke('backpack:mediaPreview', id),
  backpackDrag: id => ipcRenderer.send('backpack:drag', id),
  backpackFinishDrag: result => ipcRenderer.send('backpack:dragFinish', result),
  onBackpackDragDone: fn => ipcRenderer.on('backpack:dragDone', (_event, effect) => fn(effect)),
  onBackpackChanged: fn => ipcRenderer.on('backpack:changed', () => fn()),
  onBackpackError: fn => ipcRenderer.on('backpack:error', (_event, message) => fn(message)),
  explorerOpen: () => ipcRenderer.invoke('explorer:open'),
  browserOpen: () => ipcRenderer.invoke('browser:open'),
  state: () => ipcRenderer.invoke('mf:state'),
  browser: (action, input) => ipcRenderer.invoke('browser:action', action, input),
  vpn: (action, input) => ipcRenderer.invoke('vpn:action', action, input),
  agentState: () => ipcRenderer.invoke('local-agent:state'),
  agentStart: request => ipcRenderer.invoke('local-agent:start', request),
  agentStop: () => ipcRenderer.invoke('local-agent:stop'),
  extensions: () => ipcRenderer.invoke('extensions:list'),
  extensionToggle: (kind,id,enabled) => ipcRenderer.invoke('extensions:toggle',{kind,id,enabled}),
  extensionCreate: (kind,name,description) => ipcRenderer.invoke('extensions:create',{kind,name,description}),
  extensionImport: (kind,folder=false) => ipcRenderer.invoke('extensions:import',{kind,folder}),
  extensionRead: id => ipcRenderer.invoke('extensions:read',id),
  extensionOpen: (kind = 'skill') => ipcRenderer.invoke('extensions:open', kind),
  extensionExamples: () => ipcRenderer.invoke('extensions:examples'),
  extensionCommand: (id, tool, args) => ipcRenderer.invoke('extensions:command', { id, tool, args }),
  pluginOpenView: id => ipcRenderer.invoke('plugin:open-view', id),
  codeOpen: () => ipcRenderer.invoke('code:open'),
  codeOpenPath: filePath => ipcRenderer.invoke('code:open-path', filePath),
  codeSave: (content, filePath) => ipcRenderer.invoke('code:save', content, filePath),
  codeCloseConfirm: name => ipcRenderer.invoke('code:close-confirm', name),
  codeGenerate: request => ipcRenderer.invoke('code:generate', request),
  choose: (id,choice) => ipcRenderer.send('agent:answer',{id,choice:typeof choice==='string'?choice:'',yes:false}),
  mood: () => ipcRenderer.invoke('mf:mood'),
  testMood: (kind, blend = false) => ipcRenderer.invoke('mf:mood-test', kind, blend),
  act: (name, arg) => ipcRenderer.invoke('mf:act', name, arg),
  voiceSay: (text, lang) => ipcRenderer.invoke('voice:say', { text, feel: 'joy', lang }),
  voiceStream: (sid,text,feel,lang,speed=1) => ipcRenderer.send('voice:stream',{sid,text,feel,lang,speed}),
  voiceCancel: sid => ipcRenderer.send('voice:cancel',sid),
  onVoiceChunk: fn => ipcRenderer.on('voice:chunk',(_event,data)=>fn(data)),
  onVoiceEnd: fn => ipcRenderer.on('voice:end',(_event,data)=>fn(data)),
  prepareClose: () => ipcRenderer.invoke('mf:prepare-close'),
  close: () => ipcRenderer.send('mf:close'),
  resize: (size) => ipcRenderer.send('mf:resize', size),
  onChanged: (fn) => ipcRenderer.on('mf:changed', () => fn()),
  onOpened: (fn) => ipcRenderer.on('mf:opened', () => fn()),
  ready: () => ipcRenderer.send('mf:ready'), // (v102) drawn and folded away: it can be shown now
  onVisible: (fn) => ipcRenderer.on('mf:visible', () => fn()), // …and it's on screen: its opening plays
  onShut: (fn) => ipcRenderer.on('mf:shut', () => fn()), // closed from elsewhere: its closing plays first
  onGoto: (fn) => ipcRenderer.on('mf:goto', (_e, page) => fn(page)), // opened for a page (her downloads)
  onDl: (fn) => ipcRenderer.on('mf:dl', (_e, p) => fn(p)), // a download's bar, live
  // the Chat tab: your conversation with her, a message to her, her answer as it comes
  chatHistory: () => ipcRenderer.invoke('mf:chatHistory'),
  historySearch: (query) => ipcRenderer.invoke('mf:historySearch', query),
  threads: () => ipcRenderer.invoke('mf:threads'),
  threadNew: () => ipcRenderer.invoke('mf:threadNew'),
  threadSwitch: (id) => ipcRenderer.invoke('mf:threadSwitch', id),
  threadRename: (id, title) => ipcRenderer.invoke('mf:threadRename', id, title),
  threadMemory: (id) => ipcRenderer.invoke('mf:threadMemory', id),
  threadForget: (id) => ipcRenderer.invoke('mf:threadForget', id),
  chatSend: (text, files) => ipcRenderer.invoke('mf:chatSend', text, files),
  chatRewind: (index, thread) => ipcRenderer.invoke('mf:chatRewind', index, thread),
  openUrl: (url) => ipcRenderer.invoke('mf:openUrl', url), // a source link in her answer: the default browser, never this window
  // files dropped in or picked: their paths, what they are, and what to do with them
  pathForFile: (file) => { try { return webUtils.getPathForFile(file); } catch { return ''; } },
  fileInfo: (paths) => ipcRenderer.invoke('mf:fileInfo', paths),
  fileThumbnail: (file) => ipcRenderer.invoke('mf:fileThumbnail', file),
  pickFiles: () => ipcRenderer.invoke('mf:pickFiles'),
  fileAct: (action, path) => ipcRenderer.invoke('mf:fileAct', { action, path }),
  programsScan: (folder, refresh=false) => ipcRenderer.invoke('programs:scan', folder, refresh),
  programsDetails: id => ipcRenderer.invoke('programs:details', id),
  programsOpenStorage: folder => ipcRenderer.invoke('programs:openStorage', folder),
  programsDrives: () => ipcRenderer.invoke('programs:drives'),
  programsList: () => ipcRenderer.invoke('programs:list'),
  programsFolder: id => ipcRenderer.invoke('programs:folder', id),
  programsRemove: id => ipcRenderer.invoke('programs:remove', id),
  indexSearch: (query, under, refresh = false, options = {}) => ipcRenderer.invoke('files:indexSearch', query, under, refresh, options),
  indexOpen: (file, reveal, find) => ipcRenderer.invoke('files:indexOpen', { file, reveal, find }),
  fileIcon: (file) => ipcRenderer.invoke('files:icon', file),
  onChat: (fn) => ipcRenderer.on('mf:chat', (_e, data) => fn(data)),
  answer: (id, yes) => ipcRenderer.send('agent:answer', { id, yes: Boolean(yes) }), // her "can I?", from the Chat tab
  // the Hearing tab
  heardLog: () => ipcRenderer.invoke('mf:heardLog'),
  heardOpen: () => ipcRenderer.invoke('mf:heardOpen'),
  heardFolder: () => ipcRenderer.invoke('mf:heardFolder'),
  heardClear: () => ipcRenderer.invoke('mf:heardClear'),
  onHeard: (fn) => ipcRenderer.on('mf:heard', (_e, line) => fn(line)),
  // the Log tab: what she thinks and does
  thoughts: () => ipcRenderer.invoke('mf:thoughts'),
  thoughtsFolder: () => ipcRenderer.invoke('mf:thoughtsFolder'),
  thoughtsClear: () => ipcRenderer.invoke('mf:thoughtsClear'),
  thinking: () => ipcRenderer.invoke('mf:thinking'),
  onLive: (fn) => ipcRenderer.on('mf:live', (_e, now) => fn(now)),
  onThought: (fn) => ipcRenderer.on('mf:thought', (_e, entry) => fn(entry)),
  pin: (on) => ipcRenderer.send('mf:pin', Boolean(on)),
  // (v96) dictation in the Chat tab: her ears (the overlay) write what you say into its line
  dictate: (on) => ipcRenderer.send('mf:dictate', Boolean(on)),
  onDictated: (fn) => ipcRenderer.on('mf:dictated', (_e, d) => fn(d)), // the Chat tab stays open when you click elsewhere
});

