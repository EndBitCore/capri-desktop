'use strict';

// A request of several things ("открой блокнот, напечатай привет и сохрани", or a numbered list) is done as a
// sequence: each step on its own, in order, checked, and the next one only after. A small brain given the whole list at
// once does the first thing or none ("твои пункты будут сделаны"), so each step is a little job of its own.

const MAX_STEPS = 12;
const NOTE = '\n\n(Note for you';

// a command's first word (Russian and English): a piece of a message that starts like this is a thing to do
const VERB = new RegExp(`^(?:(?:а\\s+)?(?:ещё|еще|также|потом|затем|и|please|пожалуйста|then|and|also)\\s+)*(?:${[
  'открой', 'открыть', 'закрой', 'закрыть', 'запусти', 'запустить', 'найди', 'найти', 'поищи', 'удали', 'удалить', 'создай', 'создать', 'напиши',
  'напечатай', 'набери', 'включи', 'выключи', 'скачай', 'поставь', 'установи', 'нажми', 'сделай', 'перейди', 'перемести', 'скопируй', 'вставь',
  'переименуй', 'сверни', 'разверни', 'сохрани', 'проверь', 'исправь', 'почини', 'очисти', 'почисти', 'отправь', 'прочитай', 'покажи', 'сделай',
  'добавь', 'убери', 'измени', 'замени', 'переведи', 'запиши', 'загрузи', 'обнови', 'перезагрузи', 'отключи', 'подключи', 'измерь', 'посмотри',
  'open', 'close', 'launch', 'start', 'find', 'search', 'delete', 'remove', 'create', 'make', 'write', 'type', 'turn', 'press', 'click', 'install',
  'download', 'play', 'save', 'check', 'fix', 'clean', 'send', 'read', 'show', 'add', 'change', 'replace', 'translate', 'restart', 'copy', 'paste', 'move', 'rename',
].join('|')})(?![\\p{L}\\p{N}])`, 'iu');

const ITEM = /^\s*(?:\d{1,2}\s*[.)]|[-*•–—]|шаг\s*\d+\s*[:.)-])\s+(.+)/i;
const THEN = /\s*(?:[,;.]\s*)?(?:а\s+)?(?:потом|затем|после этого|после чего|следом|then|and then|after that|afterwards)\s*[,:]?\s+/iu;

const clip = (s) => s.replace(/\s+/g, ' ').trim().slice(0, 600);

/** The text of the user's message without the note about her PC that comes with it. */
const said = (text) => String(text || '').split(NOTE)[0].replace(/^SYSTEM:[\s\S]*/, '').trim();

/** The steps of a request (a list of strings), or null when it is one thing. */
function split(text) {
  const t = said(text);
  if (t.length < 12) return null;
  // 1) a list: numbered or bulleted lines, a line without a mark continues the one before it
  const lines = t.split('\n');
  const items = [];
  let listed = 0;
  for (const line of lines) {
    const m = ITEM.exec(line);
    if (m) { items.push(m[1]); listed++; } else if (items.length && line.trim()) items[items.length - 1] += ` ${line.trim()}`;
  }
  if (listed >= 2) return items.map(clip).filter(Boolean).slice(0, MAX_STEPS);
  // 2) "сначала …, потом …, затем …"
  const flat = t.replace(/^(?:сначала|для начала|first(?:ly)?)[,:]?\s+/i, '');
  const byThen = flat.split(THEN).map(clip).filter(Boolean);
  if (byThen.length >= 2) return byThen.slice(0, MAX_STEPS);
  // 3) commands strung together: every piece starts with a verb ("открой блокнот, напечатай привет и сохрани")
  const pieces = flat.split(/\s*(?:,|;|\s+и\s+|\s+and\s+)\s*/iu).map(clip).filter(Boolean);
  if (pieces.length >= 2 && pieces.every((s) => VERB.test(s))) return pieces.map((s) => s.replace(/^(?:(?:а\s+)?(?:ещё|еще|также|потом|затем|и|then|and|also)\s+)+/i, '')).slice(0, MAX_STEPS);
  return null;
}

// (v46) Not every list is several jobs. "открой блокнот, напечатай привет и сохрани" is ONE job in one program: cut into
// three rounds, the second one ("напечатай привет") ran on its own, without the window the first one opened, and she
// was stuck following the order instead of just doing it. Steps that only go on inside the program the one before
// opened (type, press, save, find in it…) are kept together as one job; separate things still go one after another.
const OPENS = /^(?:открой|открыть|запусти|запустить|перейди|зайди|включи|разверни|open|launch|start|go to|switch to)(?![\p{L}\p{N}])/iu;
const INSIDE = /^(?:(?:и|потом|затем|then|and)\s+)?(?:напечатай|набери|впиши|введи|напиши|нарисуй|рисуй|заполни|нажми|кликни|щ[её]лкни|сохрани|вставь|скопируй|выдели|прокрути|отправь|найди|поищи|ищи|выбери|поставь|перейди на|закрой (?:его|её|ее|окно|вкладку)|type|write|draw|fill|enter|press|click|save|paste|copy|select|scroll|send|find|search|pick|choose)(?![\p{L}\p{N}])/iu;

/** Steps that belong together (a program opened, then what's done in it) joined into one job: "a → b → c". */
function group(steps) {
  if (!Array.isArray(steps)) return steps;
  const out = [];
  let inApp = false; // the last job opened a program (or works in one): what's done next in it joins it
  for (const step of steps) {
    if (out.length && inApp && INSIDE.test(step) && !OPENS.test(step)) {
      out[out.length - 1] += ` → ${step}`;
      continue;
    }
    out.push(step);
    inApp = OPENS.test(step) || INSIDE.test(step);
  }
  return out;
}

/** The note for a request that turned out to be one job (several steps in one program): do all of it at once. */
const ONE_JOB = 'This is ONE job in one program, in this order but done as you see fit: do ALL of it now with your tools, check it is done, then answer in one short line.';

/** The user message for one step: the job on its own, what's done, and the end of the whole request. */
function stepMessage({ whole, step, index, total, done, note = '' }) {
  return [
    `Your user asked for several things, one after another: "${clip(whole).slice(0, 500)}".`,
    done.length ? `Already done:\n${done.map((d, i) => `${i + 1}. ${d}`).join('\n')}` : '',
    `Do ONLY step ${index + 1} of ${total} now: "${step}".`,
    / → /.test(step) ? 'This step is a few things in one program: do them all, in order.' : '',
    'Do it the quickest way you see (another order inside the step, a shortcut, a different tool are all fine); if an earlier step already did it, just say so.',
    'Use your tools for it (as many calls as it needs) and look at what they returned. Talking about it does nothing on the PC: call the tool. Then answer in ONE short line, in your own voice and in the user\'s language: what you did, or why it did not work.',
    note,
  ].filter(Boolean).join('\n\n');
}

/**
 * Runs the steps one after another through `run(messages, hooks)` (one agent round for one step).
 * -> the whole answer: one line per step. A step in which no tool was called is asked once more, and then reported
 * as not done instead of being passed over.
 */
async function runAll({ messages, steps, run, onDelta, signal, pause = 500, wait = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  const at = messages.length - 1;
  const rawLast = typeof messages[at].content === 'string' ? messages[at].content : '';
  const whole = said(rawLast) || steps.join('; ');
  const note = rawLast.includes(NOTE) ? NOTE + rawLast.split(NOTE).slice(1).join(NOTE) : '';
  const done = [];
  let out = '';
  const emit = (text) => { out += text; onDelta(text); };
  for (let i = 0; i < steps.length; i++) {
    if (signal?.aborted) throw new Error('stopped');
    const head = `${i ? '\n' : ''}${i + 1}/${steps.length} · `;
    emit(head);
    let line = '', calls = 0, failed = 0;
    for (let attempt = 0; attempt < 2 && !calls; attempt++) {
      if (attempt) emit(' ↻ ');
      const retry = attempt ? 'You called no tool last time, so nothing happened. Call the tool now.' : '';
      const user = { role: 'user', content: stepMessage({ whole, step: steps[i], index: i, total: steps.length, done, note: retry || note }) };
      calls = 0; failed = 0;
      line = await run([...messages.slice(0, at), user], { signal, onPiece: emit, onCall: () => { calls++; }, onResult: (r) => { if (r?.ok === false) failed++; } });
    }
    line = String(line || '').replace(/\s+/g, ' ').trim();
    const status = !calls ? 'не сделано: инструмент не вызван' : failed === calls ? 'не вышло' : '';
    if (status) emit(line ? ` (${status})` : status);
    else if (!line) emit('✓');
    done.push(`${steps[i]} → ${status || line.slice(0, 120) || 'ok'}`);
    if (i < steps.length - 1) await wait(pause);
  }
  return out;
}

module.exports = { split, group, said, stepMessage, runAll, MAX_STEPS, ONE_JOB };
