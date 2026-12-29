import { loadCel } from './cels.js';
import { danceDrawings, dancePose, strikeCycleMs, strikeDrawings } from './dance-preview.js';

const PHRASE_BEATS = 8;
const PREPARE_MS = 2500;

export class MusicDance {
  constructor(sprite, now, { bpm = 72, manual = false, fps = 30, dance = 1 } = {}) {
    this.dance = dance;
    this.bpm = Math.max(48, Math.min(96, Number(bpm) || 72));
    this.manual = manual;
    this.fps = fps;
    this.sprite = sprite;
    this.due = manual ? now : now + 7000 + Math.random() * 4000;
  }

  get prepareAt() {
    return this.due - PREPARE_MS;
  }

  stop(now, delay = 30000 + Math.random() * 15000) {
    this.request?.abort();
    this.request = null;
    const limit = this.active?.limit ?? this.loadingLimit;
    if (limit != null) {
      this.sprite.textureLimit = limit;
      this.sprite.trimTextures();
    }
    this.loadingLimit = null;
    this.active = null;
    this.due = now + delay;
  }

  async prepare() {
    const request = this.request = new AbortController();
    if (request.signal.aborted) return;
    this.dance = this.nextDance ?? this.dance;
    const drawings = this.dance === 2 ? strikeDrawings : danceDrawings;
    const sprite = this.sprite;
    const limit = this.loadingLimit = sprite.textureLimit;
    sprite.textureLimit += drawings.length;
    // Bound concurrent WebP decodes and give input a chance to cancel between pairs.
    for (let i = 0; i < drawings.length; i += 2) {
      const pair = drawings.slice(i, i + 2).filter(name => !sprite.textures.has(name));
      const images = await Promise.all(pair.map(loadCel));
      if (request.signal.aborted) return;
      if (images.some(image => !image) || sprite.gl.isContextLost()) return this.stop(performance.now(), 3000);
      pair.forEach((name, j) => sprite.upload(name, images[j]));
    }
    const now = performance.now();
    const period = this.dance === 2 ? strikeCycleMs / 2 * (72 / this.bpm) : 60000 / this.bpm;
    const start = Math.max(now, this.due);
    this.active = { start, period, limit };
    this.loadingLimit = null;
  }

  pose(now, eligible) {
    if (!eligible) {
      if (this.active && now >= this.active.start) {
        this.stop(now, this.manual ? 0 : 2000);
      }
      return null;
    }
    if (!this.request && now >= this.prepareAt) {
      const pending = this.prepare();
      const request = this.request;
      pending.catch(error => {
        if (request.signal.aborted) return;
        console.warn('Capri could not prepare the dance', error);
        this.stop(performance.now(), 3000);
      });
    }
    if (!this.active || now < this.active.start) return null;
    const beats = (now - this.active.start) / this.active.period;
    if (!this.manual && beats >= PHRASE_BEATS) {
      this.stop(now);
      return null;
    }
    const pose = dancePose(beats, this.fps, this.dance);
    if (!this.sprite.textures.has(pose.cel)) {
      this.stop(now, 0);
      return null;
    }
    return pose;
  }
}
