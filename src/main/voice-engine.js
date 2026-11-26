'use strict';
const fish = require('./fishvoice');
const samples = require('./voice-sample');
function params({ cfg, key, ...options }) {
  return { ...options, key, model: cfg.voiceModel, voice: options.lang === 'ru' ? cfg.voiceRu : cfg.voiceEn,
    reference: cfg.voiceSample ? samples.reference(cfg.voiceSample) : null };
}
function speak(options) {
  return fish.speak(params(options));
}
function stream(options, onChunk) {
  return fish.stream(params(options), onChunk);
}
module.exports = { speak, stream };
