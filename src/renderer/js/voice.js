// Companion reactions and interface controls share Capri's soft sound palette.
import { interfaceAudio } from './sound-palette.mjs';

export const CUES = ['teleport-out', 'teleport-in', 'done', 'alert', 'error', 'hello', 'blip', 'tick', 'star', 'land', 'rise', 'bolt', 'charge', 'possess', 'throw', 'crash', 'remind', 'purr'];

export class Voice {
  constructor() {
    this.muted = false;
    this.volume = .7;
    this.custom = new Map();
  }

  ensure() { return interfaceAudio.ensure(); }

  configure({ muted, volume } = {}) {
    if (typeof muted === 'boolean') this.muted = muted;
    if (Number.isFinite(volume)) this.volume = Math.max(0, Math.min(1, volume));
    interfaceAudio.configure({ muted: this.muted, volume: this.volume });
  }

  async loadCustom(list) {
    const ctx = this.ensure();
    if (!ctx) return;
    this.custom.clear();
    for (const { name, url } of list) {
      if (!CUES.includes(name)) continue;
      try {
        const response = await fetch(url);
        if (!response.ok) continue;
        this.custom.set(name, await ctx.decodeAudioData(await response.arrayBuffer()));
      } catch (error) { console.warn('[capri] could not load sound', name, error); }
    }
  }

  play(cue, opts = {}) {
    if (this.muted || this.volume <= 0) return false;
    const custom = this.custom.get(cue);
    return custom ? interfaceAudio.playBuffer(cue, custom, opts) : interfaceAudio.play(cue, opts);
  }
}
