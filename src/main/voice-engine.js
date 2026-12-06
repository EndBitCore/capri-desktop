'use strict';
const fish = require('./fishvoice');
const samples = require('./voice-sample');
const DEFAULT_VOICE = 'fab81a6cebe742e3be22026465b3805e';
function params({ cfg, key, ...options }) {
  const custom = cfg.fishVoiceChoice === 'custom' && cfg.voiceSample;
  return {
    ...options, key, model: cfg.voiceModel,
    voice: (options.lang === 'ru' ? cfg.voiceRu : cfg.voiceEn) || DEFAULT_VOICE,
    reference: custom ? samples.reference(custom) : null,
  };
}
function speak(options) { return fish.speak(params(options)); }
function stream(options, onChunk) { return fish.stream(params(options), onChunk); }
module.exports = { speak, stream, DEFAULT_VOICE };
