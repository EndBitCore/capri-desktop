'use strict';

const { THEME_IDS } = require('./themes');

// One contract for the settings UI and its backend validation. Legacy switches that
// no longer have an effect (liveMode, voiceFast, hearPc) are intentionally rejected.
function settingRules({ LANGS = ['ru', 'en', 'fr', 'es', 'pt'], MEMORY_STEPS = [10,20,30,40,60,80,100], fishvoice = require('./fishvoice') } = {}) {
  return {
        glitterEnabled: 'bool', glitterAmount: Array.from({length: 201}, (_, i) => i),
        ambientChatter: ['off','rare'], voiceBrief: 'bool',
        scale: [0.45, 0.6, 0.8], theme: THEME_IDS, fps: ['60', '30', 'anime'], motion: ['auto', 'full', 'reduced'], rest: ['auto', 'corner', 'taskbar'],
        lang: ['auto', ...LANGS], selectionTranslateEnabled: 'bool', translateTo: ['auto','ru','en','fr','de','es','ja','zh'], follow: 'bool', clickEffect: 'bool', speakBuiltInPhrases: 'bool', closePages: 'bool', pcReact: 'bool', fileReact: 'bool', browserMiniPlayer: 'bool', playerPinned: 'bool', pinShortcut: 'bool', playerStyle: ['classic','vinyl'], miniPlayerView: ['normal','island','both'], islandPosition: ['left','center','right'], browserOnlySearch: 'bool', chatWeb: 'bool', chatEffort: ['fast','basic','heavy','extra','max'], webAlways: 'bool', speakReminders: 'bool', allowSwearing: 'bool', adultMode: 'bool',
        snipEnabled: 'bool', wakeWords: 'wakeWords',
        seeScreen: ['off', 'asked'], visionModel: 'id', stowedTalk: ['talk', 'quiet'], userName: 'text', replyLen: ['short', 'normal', 'long'], chatMemory: MEMORY_STEPS, chatIdle: [30, 60, 120, 300, 0], role: 'long', character: 'long', dialogStyle: ['capri', 'sweet', 'neutral', 'strict', 'none'],
        llmMaxTokens: [0, ...Array.from({length:128}, (_,i)=>(i+1)*256)], llmReasoning: ['auto','low','medium','high'], llmThinkingDisplay: ['hidden','collapsed','expanded'],
        llmRoleOn: 'bool', llmRole: 'long', llmTemperatureOn: 'bool', llmTemperature: Array.from({length:201}, (_,i)=>i), llmRepeatOn: 'bool', llmRepeatPenalty: Array.from({length:201}, (_,i)=>i),
        brainDevice: ['auto', 'gpu', 'hybrid', 'cpu'], brainSpeed: ['fast', 'saver'], // (v83) speed
        micGate: 'pct', bargeIn: ['off', 'clear', 'any'], micReplyDelay: Array.from({ length: 11 }, (_, i) => i),
        micBoost: Array.from({ length: 15 }, (_, i) => 50 + i * 25), micEcho: 'bool', sfxVol: 'pct', // (v89) mic boost 50…400 %, echo cancellation, her sounds' volume // (v83) her mic's threshold, and when your voice cuts her off
        answerCheck: 'bool', talkCheck: 'bool', voiceSmooth: 'bool', winErrors: 'bool', backpackDesktopDoubleClick: 'bool',

        listen: ['off', 'chat', 'wake', 'custom', 'live'], earsSens: ['low', 'normal', 'high'], earsPause: [0.5, 0.6, 0.7, 0.9, 1.3], earsClean: 'bool', micId: 'id', outputDeviceId: 'id',
        fishVoiceChoice: ['preset', 'custom'], voiceBackend: ['cloud'], voiceOn: 'bool', voiceLang: ['auto', 'ru', 'en'], voiceModel: fishvoice.MODELS, voiceRu: 'id', voiceEn: 'id',
        voiceVol: 'loud', voiceGlitch: 'pct', voiceLayer: 'pct', // (v60) her voice's volume, lags and layer, 0…100
        voicePitch: [-8, -7, -6, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8], // (v61) semitones
        voiceSpeed: Array.from({ length: 31 }, (_, i) => 50 + i * 5), // (v61) 50…200 %
      };
}
function acceptsSetting(key, value, options) {
  const rules = settingRules(options);
  if (!Object.hasOwn(rules, key)) return false;
  const allowed = rules[key];
  if (allowed === 'wakeWords') return Array.isArray(value) && value.length <= 20 && value.every(w => typeof w === 'string' && w.trim().length > 0 && w.length <= 60);
  return allowed === 'pct' ? Number.isInteger(value) && value >= 0 && value <= 100 : allowed === 'loud' ? Number.isInteger(value) && value >= 0 && value <= 150 : allowed === 'long' ? typeof value === 'string' && value.length <= 4000 : allowed === 'bool' ? typeof value === 'boolean' : allowed === 'text' ? typeof value === 'string' && value.length <= 40 : allowed === 'id' ? typeof value === 'string' && value.length <= 300 : Array.isArray(allowed) && allowed.includes(value);
}
module.exports = { settingRules, acceptsSetting };
