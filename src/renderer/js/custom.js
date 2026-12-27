// The customization guide uses the same saved profile as chat.

import { fmt } from './util.js';

const LINES_MAX = 30;
const PROFILE_STEPS = [
  { type: 'field', key: 'userName', label: 'name', limit: 24 },
  { type: 'field', key: 'persona', label: 'persona', limit: 500, removable: true },
  { type: 'list', key: 'myLines', label: 'lines', how: 'linesHow', count: 'linesCount', placeholder: 'linePlaceholder', max: LINES_MAX },
  { type: 'list', key: 'memories', label: 'memories', how: 'memoriesHow', count: 'memoriesCount', placeholder: 'memoryPlaceholder', max: Infinity },
];

export class Custom {
  constructor({ guide, host, brain, capri, voice }) {
    this.guide = guide;
    this.host = host;
    this.brain = brain;
    this.capri = capri;
    this.voice = voice;
  }

  get t() {
    return this.brain.t.custom;
  }

  // "Make her yours" in her menu
  open() {
    return this.guide.scene(() => this.steps());
  }

  async steps() {
    const t = this.t;
    this.capri.perform('curious', this.capri.towardCenter());
    for (const step of PROFILE_STEPS) {
      if (step.type === 'field') {
        const value = this.brain.custom[step.key];
        const result = await this.field({
          line: t[step.label],
          quote: value ? fmt(t[step.label + 'Now'], { [step.label]: value }) : t[step.label + 'How'],
          placeholder: t[step.label + 'Placeholder'],
          clear: Boolean(step.removable && value),
        });
        if (!result) return;
        if (result.action === 'clear') await this.save({ [step.key]: '' });
        else if (result.text) await this.save({ [step.key]: result.text.slice(0, step.limit) });
      } else {
        const complete = await this.list(step.key, {
          line: t[step.label],
          how: t[step.how],
          count: t[step.count],
          placeholder: t[step.placeholder],
          max: step.max,
        });
        if (!complete) return;
      }
    }

    this.voice.play('hello');
    this.capri.perform('hop');
    await this.guide.ask({ kind: 'done', face: 'laugh', line: t.saved, quote: t.savedHow, actions: [{ id: 'ok', label: t.done, primary: true }] });
  }

  // One line to type in: { text } (trimmed), { action: 'skip' | 'clear' }, or null if it went away.
  async field({ line, quote, placeholder, clear = false }) {
    const t = this.t;
    const got = await this.guide.askText({
      face: 'look', line, quote, placeholder, send: t.save,
      actions: [{ id: 'skip', label: t.skip }, ...(clear ? [{ id: 'clear', label: t.clear }] : [])],
    });
    return got && (got.action ? got : { text: got.text.trim() });
  }

  // A list you add to one at a time (your lines, what she remembers), until "done". False if it went away.
  async list(key, { line, how, count, placeholder, max }) {
    const t = this.t;
    for (;;) {
      const items = this.brain.custom[key] || [];
      const got = await this.guide.askText({
        face: items.length ? 'smug' : 'look',
        line,
        quote: items.length ? fmt(count, { count: items.length, last: items.at(-1) }) : how,
        placeholder,
        send: t.add,
        actions: [{ id: 'done', label: items.length ? t.done : t.skip }, ...(items.length ? [{ id: 'clear', label: t.clear }] : [])],
      });
      if (!got) return false;
      if (got.action === 'done') return true;
      if (got.action === 'clear') {
        await this.save({ [key]: [] });
        continue;
      }
      const text = got.text.trim().slice(0, 200);
      if (text) await this.save({ [key]: [...items.filter((i) => i !== text), text].slice(-max) });
    }
  }

  // Saved, and known right away (brain.custom), before the config comes back around.
  async save(patch) {
    Object.assign(this.brain.custom, patch);
    await this.host.setConfig(patch);
  }
}
