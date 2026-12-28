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

  stop(now) {
    this.request?.abort();
    this.request = null;
    if (this.active) {
      this.sprite.textureLimit = this.active.limit;
      this.sprite.trimTextures();
      this.active = null;
    }
    this.due = now + 30000 + Math.random() * 15000;
  }

  async prepare() {
    const request = this.request = new AbortController();
    if (request.signal.aborted) return;
    this.dance = this.nextDance ?? this.dance;
    const drawings = this.dance === 2 ? strikeDrawings : danceDrawings;
    const images = await Promise.all(drawings.map(loadCel));
    if (request.signal.aborted) return;
    const now = performance.now();
    const sprite = this.sprite;
    if (images.some(image => !image) || sprite.gl.isContextLost()) return this.stop(now);
    const period = this.dance === 2 ? strikeCycleMs / 2 * (72 / this.bpm) : 60000 / this.bpm;
    const start = Math.max(now, this.due);
    this.active = { start, period, limit: sprite.textureLimit };
    sprite.textureLimit += drawings.length;
    drawings.forEach((name, i) => {
      if (!sprite.textures.has(name)) sprite.upload(name, images[i]);
    });
  }

  pose(now, eligible) {
    if (!eligible) {
      if (this.active && now >= this.active.start) {
        this.stop(now);
        this.due = this.manual ? now : now + 2000;
      }
      return null;
    }
    if (!this.request && now >= this.prepareAt) {
      this.prepare().catch(() => this.stop(performance.now()));
    }
    if (!this.active || now < this.active.start) return null;
    const beats = (now - this.active.start) / this.active.period;
    if (!this.manual && beats >= PHRASE_BEATS) {
      this.stop(now);
      return null;
    }
    const pose = dancePose(beats, this.fps, this.dance);
    if (!this.sprite.textures.has(pose.cel)) {
      this.stop(now);
      return null;
    }
    return pose;
  }
}
