// The transmission panel next to Capri, and the one-line ticker she wears while Claude works.

import { clamp, ease, reducedMotion } from './util.js';
import { scanText } from './scanline.js';
import { icon, applyIcons } from './icons.js';
import { interactionMenu } from './interaction.js';
import { fileGlyph } from './file-icons.js';
import { taskProgress } from './task-progress.mjs';

const NOISE = '▚▞▙▟░▒#%&/\\<>01XZ';

// Her faces, frames of her from the show (tools/build-cutins.py). A message can ask for one;
// otherwise it goes with what kind of message it is.
const FACE_DIR = '../../assets/capri/';
export const FACES = {
  calm: 'face-calm.png',   // watching, mouth shut
  aside: 'face-aside.png', // turned away: a sigh, thinking
  smug: 'face-smug.png',   // the fang grin, head cocked
  wide: 'face-wide.png',   // eyes gone round: surprised
  look: 'face-calm.png',   // looking right at you (the toothy one-big-eye drawing was too scary: her calm face instead)
  laugh: 'face-laugh.png', // mouth wide open
  many: 'face-many.png',   // all her eyes on you
  grin: 'capri-face.png',
};
// (v54) her face on her cut-out (capri-full.png, 240x420): its middle, from the top of her mane, and the square round it
const FACE_SPOT = { x: 124, y: 126, side: 104 };
const KIND_FACE = { alert: 'many', done: 'look', error: 'laugh', work: 'calm', idle: 'calm', report: 'smug', chat: 'look', remind: 'look' };
const PRIORITY = { info: 1, idle: 1, work: 2, done: 3, error: 3, report: 3, chat: 3, alert: 4, remind: 4 };
const DECODE_STEP_MS = 28;
const COUNT_MS = 700; // her report's numbers counting up
// her calm windows (the "capri" theme): text as it comes, no decoding noise or glitch on her answers
const INSTANT = () => document.documentElement.dataset.theme === 'capri';

// A piece of a document's text with your words lit up: plain text nodes and <mark>s (never HTML from the file).
function lit(snippet, marks = []) {
  const p = document.createElement('q');
  p.className = 'panel__found-inside';
  p.title = snippet;
  let at = 0;
  for (const [s, e] of [...(marks || [])].sort((a, b) => a[0] - b[0])) {
    if (s < at || e <= s || e > snippet.length) continue;
    if (s > at) p.append(snippet.slice(at, s));
    p.append(Object.assign(document.createElement('mark'), { textContent: snippet.slice(s, e) }));
    at = e;
  }
  if (at < snippet.length) p.append(snippet.slice(at));
  return p;
}

// A delete button that asks first, the same way everywhere: first click "Точно?" (lit red, back by itself after 3 s),
// second click does it. While it runs: "…"; after, the button is itself again (so a failed delete can be tried again).
function askFirst(b, label, sure, run) {
  b.onclick = async (e) => {
    e.stopPropagation();
    e.stopImmediatePropagation?.();
    if (b.disabled) return;
    if (b.dataset.sure !== '1') {
      b.dataset.sure = '1';
      b.classList.add('is-sure');
      b.textContent = sure;
      clearTimeout(b.sureTimer);
      b.sureTimer = setTimeout(() => { delete b.dataset.sure; b.classList.remove('is-sure'); b.textContent = label; }, 3000);
      return;
    }
    clearTimeout(b.sureTimer);
    delete b.dataset.sure;
    b.classList.remove('is-sure');
    b.disabled = true;
    b.textContent = '…';
    try { await run(); } finally { b.disabled = false; b.textContent = label; }
  };
  return b;
}

// why a delete didn't go, in plain words
function whyNot(r, ru) {
  if (r?.code === 'DECLINED') return ru ? 'Нужны права администратора, а в окне Windows нажали «Нет». Нажми ещё раз и разреши.' : 'It needs administrator rights and the Windows prompt was declined. Try again and allow it.';
  if (r?.code === 'PROTECTED') return ru ? 'Windows защищает этот файл: даже с правами администратора он остался (системный или занят системой).' : 'Windows protects this file: it stayed even as administrator (a system file, or in use by Windows).';
  if (/gone/.test(r?.error || '')) return ru ? 'Файла уже нет.' : 'The file is already gone.';
  return r?.error || (ru ? 'Не вышло.' : 'Didn’t work.');
}
const doneLine = (r, ru, forever) => {
  const base = forever ? (ru ? 'Удалено навсегда.' : 'Deleted for good.') : (ru ? 'В корзине.' : 'In the Recycle Bin.');
  const admin = r.admin ? (ru ? ' (с правами администратора)' : ' (as administrator)') : '';
  const closed = r.closed?.length ? (ru ? ` Закрыла, что его держало: ${r.closed.join(', ')}.` : ` Closed what held it: ${r.closed.join(', ')}.`) : '';
  return `${base}${admin}${closed}`;
};

// a file's look in her magnifier: a program's own icon, else a sign of its kind
const EXT_ICON = [
  [/^(zip|rar|7z|tar|gz|tgz|bz2|xz|cab|iso)$/, 'archive'], [/^(mp4|mkv|avi|mov|webm|wmv|flv|m4v|mpg|mpeg|3gp|ts)$/, 'video'],
  [/^(mp3|wav|ogg|flac|m4a|aac|opus|wma|mid|midi)$/, 'audio'], [/^(png|jpe?g|gif|webp|bmp|ico|svg|tiff?|heic|avif|psd|kra)$/, 'image'],
  [/^(txt|md|log|ini|cfg|conf|nfo|rtf)$/, 'text'], [/^pdf$/, 'pdf'], [/^(docx?|odt)$/, 'file'], [/^(xlsx?|ods|csv|tsv)$/, 'sheet'], [/^(pptx?|odp)$/, 'slides'],
  [/^(js|mjs|cjs|ts|tsx|jsx|py|java|cs|cpp|c|h|hpp|go|rs|rb|php|html?|css|json|xml|ya?ml|toml|sh|ps1|bat|cmd|sql|lua|kt)$/, 'code'],
  [/^(exe|msi|lnk|appx|msix|url|com|scr)$/, 'program'], [/^(dll|sys|dat|bin|tmp)$/, 'program'], [/^(ttf|otf|woff2?)$/, 'font'], [/^(torrent)$/, 'magnet'],
];
const PROGRAM = /\.(exe|lnk|url|msi|ico)$/i;
function iconFor(file, dir = false) { return fileGlyph(file, dir, window.host); }

export class Panel {
  constructor({ panel, ticker, labels }) {
    this.el = panel;
    this.tickerEl = ticker;
    this.labels = labels;
    this.line = panel.querySelector('.panel__line');
    this.convo = panel.querySelector('.panel__convo');     // in a chat: the conversation, scrolling
    this.historyEl = panel.querySelector('.panel__history'); // the turns before the one on screen
    this.turns = [];
    this.stopStream(); // her chat answer, decoding in (stream)
    this.streamTo = [];
    this.portrait = panel.querySelector('.panel__face img');
    this.face = panel.querySelector('.panel__face');
    this.live = panel.querySelector('.panel__live'); // Capri herself, as she is on screen right now (mirror())
    this.liveCtx = this.live?.getContext('2d');
    this.liveBox = null;   // where she is inside her sprite's canvas (found now and then: she moves, crouches, jumps)
    this.liveBoxAt = 0;
    this.liveAt = 0;
    this.liveProbe = document.createElement('canvas');
    this.liveFace = null;
    // (v59) by her visor in a corner: its size changing (her answer coming in) moves it, so it never covers her
    try { new ResizeObserver(() => { if (this.anchor?.box) this.place(); }).observe(panel); } catch { /* old engine */ }  // (v54) where her face is inside her sprite's canvas, eased so the icon doesn't jitter
    // (v54) before her first drawing: her face cut out of her picture, on a see-through background (never the old
    // square portrait with its coloured background)
    if (this.liveCtx) {
      this.face.classList.add('is-live');
      const still = new Image();
      still.onload = () => {
        if (this.liveAt) return; // she's been drawn in it already
        this.paintFace(still, FACE_SPOT.x, FACE_SPOT.y, FACE_SPOT.side, still.naturalWidth / 240); // (v81) upscaled or not
      };
      still.src = FACE_DIR + 'capri-full.png';
    }
    this.quote = panel.querySelector('.panel__quote');
    this.progress = panel.querySelector('.panel__progress');
    this.bar = panel.querySelector('.panel__bar');
    this.reply = panel.querySelector('.panel__reply');
    this.report = panel.querySelector('.panel__report');
    this.actions = panel.querySelector('.panel__actions');
    this.onAction = null; // (id) => void, a button of the message was clicked
    this.onDismiss = null; // (message) => void, a message left: closed, timed out or replaced
    this.summary = panel.querySelector('.panel__summary');
    this.log = panel.querySelector('.panel__log');
    this.tag = panel.querySelector('.panel__tag');
    this.state = panel.querySelector('.panel__state');
    this.tickerVerb = ticker.querySelector('.ticker__verb');
    this.tickerTarget = ticker.querySelector('.ticker__target');
    this.current = null;
    this.hideTimer = null;
    this.decodeTimer = null;
    this.anchor = { x: 0, y: 0, side: 1 };
    this.view = { w: innerWidth, h: innerHeight };
    this.onChar = null;    // (mood) => void, for the voice blips
    this.onTalk = null;    // (talking: boolean) => void
    this.suspended = false;
    this.tickerAction = null;
    this.tickerShownAt = 0;
    this.tickerTimer = null;
    this.missed = null; // a Claude message that came while you were chatting with her, shown after

    // talking to her (chat.js): a line to type in, under her answer
    this.chatForm = panel.querySelector('.panel__chat');
    this.taskProgressEl = panel.querySelector('.panel__task-progress');
    applyIcons(panel);
    this.chatInput = panel.querySelector('.panel__input');
    this.attachments = [];
    this.attachmentBar = document.createElement('div');
    this.attachmentBar.className = 'panel__attachments';
    this.attachmentBar.hidden = true;
    this.chatForm.before(this.attachmentBar);
    const attach = document.createElement('button');
    attach.type = 'button';
    attach.className = 'panel__action panel__attach';
    attach.textContent = '+';
    attach.title = 'Прикрепить файлы';
    attach.onclick = async () => this.onFiles?.(await window.host.pickFiles());
    this.chatForm.append(attach);
    this.chatSend = panel.querySelector('.panel__send');
    this.chatClose = panel.querySelector('.panel__close');
    this.chatMic = panel.querySelector('.panel__mic');
    this.onMic = null;     // () => void: the microphone button of her chat (voicechat.js)
    this.chatMic.addEventListener('click', () => this.onMic?.());
    // (v95) dictation: what you say is written into the line (not sent) — Enter sends it
    this.chatDictate = panel.querySelector('.panel__dictate');
    this.onDictate = null;
    this.chatDictate?.addEventListener('click', () => this.onDictate?.());
    this.chatWeb = panel.querySelector('.panel__web');
    this.chatWeb?.addEventListener('click', () => this.onWebSearch?.(this.chatWeb.getAttribute('aria-pressed') !== 'true'));
    this.chatEffort = panel.querySelector('.panel__effort');
    this.effort = 'basic';
    const modes = ['fast', 'basic', 'heavy', 'extra', 'max'];
    const changeEffort = (step) => {
      const next = modes[(modes.indexOf(this.effort) + step + modes.length) % modes.length];
      this.setEffort(next);
      this.onEffortChange?.(next);
    };
    this.chatEffort?.querySelector('.panel__effort-prev')?.addEventListener('click', () => changeEffort(-1));
    this.chatEffort?.querySelector('.panel__effort-next')?.addEventListener('click', () => changeEffort(1));
    this.chatEffort?.querySelector('.panel__effort-value')?.addEventListener('click', () => changeEffort(1));
    this.note = panel.querySelector('.panel__note');
    this.chatForm.addEventListener('click', (e) => e.stopPropagation());
    // her thinking, while she thinks: the step she's on, and the end of what her brain is writing
    this.thinkingEl = panel.querySelector('.panel__thinking');
    // files dropped on her window: cards with what to do with them (onFiles: chat.js, which opens her chat first)
    this.onFiles = null;
    this.onAsk = null; // (text, files) => void: "what is it?", asked to her
    let depth = 0;
    this.el.addEventListener('dragenter', (e) => { e.preventDefault(); depth++; this.el.classList.add('is-dropping'); });
    this.el.addEventListener('dragover', (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
    this.el.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; this.el.classList.remove('is-dropping'); } });
    this.el.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      depth = 0;
      this.el.classList.remove('is-dropping');
      const paths = [...(e.dataTransfer?.files || [])].map((f) => window.host.pathForFile?.(f)).filter(Boolean);
      if (paths.length) this.onFiles?.(await window.host.filesInfo(paths));
    });
    // dropped on her (not on her window): the same; and never a page opening the file instead of her
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', async (e) => {
      e.preventDefault();
      const paths = [...(e.dataTransfer?.files || [])].map((f) => window.host.pathForFile?.(f)).filter(Boolean);
      if (paths.length) this.onFiles?.(await window.host.filesInfo(paths));
    });
    // the magnifier: her index of your files (names and the text inside), searched as you type
    this.chatSearch = panel.querySelector('.panel__search');
    this.found = panel.querySelector('.panel__found');
    this.searching = false;
    this.chatSearch.addEventListener('click', () => this.setSearching(!this.searching));
    this.chatInput.addEventListener('input', () => {
      if (!this.searching) return;
      clearTimeout(this.searchTimer);
      this.searchTimer = setTimeout(() => this.runSearch(), 180);
    });
    this.chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      // while she thinks the arrow is a square: stop her
      if (this.chatSend.dataset.stop === '1') { this.current?.onStop?.(); return; }
      if (this.searching) {
        // Enter: the first one found; nothing found: it was meant for her, so it goes to her chat
        const typed = this.chatInput.value.trim();
        if (this.foundList?.length && !this.foundList[0].dir) { this.openFound(0); return; }
        if (this.foundList?.length && this.foundList[0].dir) { this.goInto(this.foundList[0].path); return; }
        this.setSearching(false);
        if (typed) this.current?.onSend?.(typed);
        return;
      }
      const text = this.chatInput.value.trim();
      if ((!text && !this.attachments.length) || this.chatInput.disabled) return;
      this.chatInput.value = '';
      if (this.attachments.length) {
        const files = this.attachments;
        this.attachments = [];
        this.renderAttachments();
        this.onAsk?.(text || 'Изучи прикреплённые файлы и опиши их содержимое.', files);
      } else this.current?.onSend?.(text);
    });
    this.chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.searching) { this.setSearching(false); return; }
      if (e.key === 'Escape') this.hide();
    });
    this.chatInput.addEventListener('pointerdown', () => {
      window.host.focusOverlay?.(true);
      setTimeout(() => this.chatInput.focus(), 0);
    });
    this.chatClose.addEventListener('click', () => this.hide());

    this.el.addEventListener('click', () => {
      // (v95) text just selected with the mouse stays selected (Ctrl+C copies it): no hiding, no jump to the input
      if (this.selected()) return;
      if (this.current?.chat) this.chatInput.focus(); // a chat stays until you close it
      else this.hide();
    });
    // (v95) Ctrl+C in her panel and chat. Her window doesn't take the keyboard on its own (your window keeps it), so
    // selecting text in it with the mouse gives her window the keyboard for that Ctrl+C; a right-click on the
    // selection copies it too. Ctrl+C with nothing selected (and not in the input) copies her last line.
    this.el.addEventListener('mouseup', () => {
      if (!this.selected() || this.current?.chat) return;
      this.keysForCopy = true;
      window.host.focusOverlay?.(true);
      // her line stays up while you copy it
      if (this.hideTimer) { clearTimeout(this.hideTimer); this.hideTimer = setTimeout(() => this.hide(), 10000); }
    });
    this.el.addEventListener('contextmenu', (e) => {
      const text = this.selected();
      if (!text) return;
      e.preventDefault();
      e.stopPropagation();
      this.copy(text);
    });
    document.addEventListener('keydown', (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || (e.code !== 'KeyC' && e.code !== 'Insert')) return;
      if (this.el.hidden) return;
      const inInput = document.activeElement === this.chatInput;
      if (inInput && this.chatInput.selectionStart !== this.chatInput.selectionEnd) {
        const v = this.chatInput.value.slice(this.chatInput.selectionStart, this.chatInput.selectionEnd);
        e.preventDefault();
        this.copy(v);
        return;
      }
      const text = this.selected() || (!inInput || !this.chatInput.value ? this.lastText() : '');
      if (!text) return;
      e.preventDefault();
      this.copy(text);
    });
    this.portrait.addEventListener('animationend', (e) => {
      if (e.animationName === 'face-swap') this.portrait.classList.remove('is-swapping');
    });
  }

  setWebSearch(on, onChange, lang = 'ru') {
    if (!this.chatWeb) return;
    this.onWebSearch = onChange;
    this.chatWeb.setAttribute('aria-pressed', String(Boolean(on)));
    this.chatWeb.title = lang === 'ru' ? `Автопоиск перед ответом ${on ? 'включён' : 'выключен'}. Поиск по явному запросу остаётся доступен.` : `Automatic search ${on ? 'on' : 'off'}. Explicit search requests remain available.`;
    this.chatWeb.setAttribute('aria-label', this.chatWeb.title);
  }

  setEffort(value, onChange = this.onEffortChange, lang = this.effortLang || 'ru') {
    if (!this.chatEffort) return;
    this.effort = ['fast', 'basic', 'heavy', 'extra', 'max'].includes(value) ? value : 'basic';
    this.onEffortChange = onChange;
    this.effortLang = lang;
    const labels = lang === 'ru' ? { fast: 'Low', basic: 'Medium', heavy: 'High', extra: 'Extra', max: 'Max' } : { fast: 'Low', basic: 'Medium', heavy: 'High', extra: 'Extra', max: 'Max' };
    const button = this.chatEffort.querySelector('.panel__effort-value');
    button.textContent = labels[this.effort];
    button.setAttribute('aria-label', `${lang === 'ru' ? 'Нагрузка Капри' : 'Capri workload'}: ${labels[this.effort]}`);
    this.chatEffort.dataset.mode = this.effort;
  }

  // (v97) her panel lights up while she speaks: the frame flickers with her words and a glow rises under her line.
  // Who says she's speaking: her line typing in ('type'), her answer streaming in ('stream'), her voice ('voice').
  setSpeaking(source, on) {
    this.speakers ||= new Set();
    if (on) this.speakers.add(source); else this.speakers.delete(source);
    this.el.classList.toggle('is-speaking', this.speakers.size > 0);
  }

  setSources(sources = []) {
    const box = this.el.querySelector('.panel__sources');
    if (!box) return;
    const list = box.querySelector('.panel__sources-list');
    const toggle = box.querySelector('.panel__sources-toggle');
    if (!this.sourcesWired) {
      box.addEventListener('click', event => event.stopPropagation());
      toggle.addEventListener('click', () => {
        list.hidden = !list.hidden;
        toggle.setAttribute('aria-expanded', String(!list.hidden));
        toggle.textContent = `${list.hidden ? '▸' : '▾'} Источники (${this.sourceCount})${list.hidden ? '' : ' · свернуть'}`;
        this.place();
      });
      this.sourcesWired = true;
    }
    const links = sources.filter(s => /^https?:\/\//i.test(String(s?.url || ''))).slice(0, 6);
    this.sourceCount = links.length;
    toggle.textContent = `▸ Источники (${links.length})`;
    toggle.setAttribute('aria-expanded', 'false');
    list.hidden = true;
    list.replaceChildren(...links.map(source => {
      const a = document.createElement('a');
      a.href = source.url; a.title = source.url;
      const title = document.createElement('span');
      title.textContent = String(source.title || source.url).slice(0, 100);
      const url = document.createElement('small'); url.textContent = source.url;
      a.append(title, url);
      a.addEventListener('click', e => { e.preventDefault(); window.host.openUrl?.(source.url); });
      return a;
    }));
    box.hidden = !links.length;
    this.place();
  }

  // one word of hers: a short flash of the frame (on twos, like her)
  beat() {
    const now = performance.now();
    if (now - (this.beatAt || 0) < 110) return;
    this.beatAt = now;
    this.el.classList.remove('is-beat');
    this.el.classList.add('is-beat');
    clearTimeout(this.beatTimer);
    this.beatTimer = setTimeout(() => this.el.classList.remove('is-beat'), 200);
  }

  // (v95) the text selected inside her panel (not the input), or ''
  selected() {
    const sel = window.getSelection?.();
    if (!sel || sel.isCollapsed || !sel.rangeCount) return '';
    const node = sel.getRangeAt(0).commonAncestorContainer;
    if (!this.el.contains(node.nodeType === 1 ? node : node.parentNode)) return '';
    return sel.toString().trim();
  }

  // her last line in the panel: the answer being shown (or the reply block)
  lastText() {
    const reply = this.el.querySelector('.panel__reply');
    if (reply && !reply.hidden && reply.textContent.trim()) return reply.innerText.trim();
    return (this.line?.innerText || this.line?.textContent || '').trim();
  }

  copy(text) {
    if (!text) return;
    Promise.resolve(window.host.copyText?.(text)).catch(() => navigator.clipboard?.writeText(text).catch(() => {}));
    const ru = (document.documentElement.lang || 'ru').startsWith('ru');
    const was = this.state.textContent;
    clearTimeout(this.copiedTimer);
    this.state.textContent = ru ? '· скопировано' : '· copied';
    this.state.classList.add('is-copied');
    this.copiedTimer = setTimeout(() => { this.state.classList.remove('is-copied'); if (this.state.textContent.endsWith(ru ? 'скопировано' : 'copied')) this.state.textContent = was; }, 1300);
    // the keyboard was taken only for this copy: given back to your window
    if (this.keysForCopy && !this.current?.chat) { this.keysForCopy = false; window.host.focusOverlay?.(false); }
  }

  get visible() {
    return !this.el.hidden && !this.suspended && !this.leaving;
  }

  // Message: { kind, line, tag, quote, reply, summary, log: [{verb, target, error}], actions, guide,
  //            hold (ms | null for sticky) }
  // reply: Claude's whole answer, in a block that scrolls
  // actions: buttons, [{ id, label, primary }]; clicking one calls the message's onAction(id),
  //          or the panel's
  // guide: the quote is an explanation, shown whole
  // badge: the word in the corner, instead of the one for its kind
  // face: her expression (a key of FACES), instead of the one for its kind
  // report: her report card, { date, hero: { value, label }, stats: [{ value, label, hot }],
  //         longest: { label, project, time }, foot }
  // chat: a line to type to her, { placeholder, send, close, noteTag, note, secret }; onSend(text)
  //       gets what you typed (secret: hidden as you type, a key)
  // progress: a bar under the line, 0..1 (a download)
  // onLeave: () => void, when this message goes (closed, timed out or replaced)
  // You're in her window right now: the pointer on it, typing in it, her file search or file cards open.
  inUse() {
    if (this.el.hidden || this.leaving) return false;
    return Boolean(this.searching || (this.found && !this.found.hidden) || this.el.matches(':hover') || this.el.contains(document.activeElement) && document.hasFocus());
  }

  say(msg) {
    this.shownAt = performance.now(); // (v98) her new line: she keeps still a while so it can be read (capri.calm)
    const cur = this.current;
    // while you're in her chat window nothing else replaces it (not a reminder, not an alert): it waits until you've
    // left it — except her asking your permission for something she's doing for you (it carries buttons)
    if (cur?.chat && !cur.guide && this.inUse() && !(msg.actions?.length && msg.kind === 'alert')) {
      if (PRIORITY[msg.kind] >= 3) this.missed = { ...msg, missedAt: performance.now() }; // (a reminder, Claude done: shown after)
      return false;
    }
    // don't step on something more important that just appeared (one step of her guide follows another)
    const steps = cur?.guide && msg.guide;
    if (cur && this.visible && !steps && cur.kind !== msg.kind && PRIORITY[cur.kind] > PRIORITY[msg.kind] && performance.now() - cur.at < 2600) {
      return false;
    }
    // nor on something you may be reading: an answer, her report (progress lines don't knock it off)
    if (cur?.reply && this.visible && PRIORITY[msg.kind] < 2) return false;
    if (cur?.report && this.visible && PRIORITY[msg.kind] < 3) return false;
    // nor on a chat with her: only a permission prompt breaks in; Claude finishing waits until after
    // (even while she teleports and the panel is put aside for a moment). Her setup's panels with a
    // line to type in (a key) aren't a chat: its next step follows them.
    if (cur?.chat && !cur.guide && !this.el.hidden && !this.leaving && PRIORITY[msg.kind] < 4) {
      if (PRIORITY[msg.kind] >= 3) this.missed = { ...msg, missedAt: performance.now() };
      return false;
    }
    if (cur && this.visible) this.onDismiss?.(cur);
    cur?.onLeave?.();
    this.current = { ...msg, at: performance.now() };
    clearTimeout(this.hideTimer);

    this.el.dataset.kind = msg.kind;
    this.setFace(msg.face || KIND_FACE[msg.kind] || 'grin');
    this.tag.textContent = msg.tag || '';
    this.state.textContent = msg.badge || this.labels.state[msg.kind] || '';
    this.quote.textContent = msg.quote || '';
    this.quote.hidden = !msg.quote;
    this.setProgress(msg.progress);
    this.reply.textContent = msg.reply || '';
    this.reply.hidden = !msg.reply;
    this.reply.scrollTop = 0;
    this.el.classList.toggle('has-reply', Boolean(msg.reply));
    this.el.classList.toggle('has-report', Boolean(msg.report));
    this.el.classList.toggle('is-guide', Boolean(msg.guide));
    this.renderReport(msg.report);
    this.renderActions(msg.actions, msg.onAction);
    this.renderChat(msg.chat);
    this.summary.textContent = msg.summary || '';
    this.summary.hidden = !msg.summary;
    this.renderLog(msg.log || []);
    // Sources belong to this message, never to the panel's previous reply.
    this.setSources(msg.sources || []);

    this.tickerEl.hidden = true;
    this.leaving = false;
    this.el.hidden = false;
    this.el.classList.remove('is-leaving');
    this.replayEnter();
    this.place();
    this.decode(msg.line || '', msg.kind);

    if (msg.hold) this.hideTimer = setTimeout(() => this.hide(), msg.hold);
    return true;
  }

  // The bar under her line (a download), 0..1; nothing hides it.
  setProgress(k) {
    this.progress.hidden = typeof k !== 'number';
    if (!this.progress.hidden) this.bar.style.transform = `scaleX(${clamp(k, 0, 1).toFixed(3)})`;
  }

  // The quote under her line, changed in place (how far a download is), without a new message.
  setQuote(text) {
    if (!this.current) return;
    this.current.quote = text;
    this.quote.textContent = text || '';
    this.quote.hidden = !text;
    this.place();
  }

  // (v54) Capri's face in her window's icon, as it is on screen right now: every drawing of her copied in, cropped
  // close round her face (her visor and the mane round it), on a see-through background. Called by capri.js right
  // after each drawing (a WebGL canvas can be copied only then). The last one stays there when no drawings come.
  mirror(sprite, facing = 1, shot = null) {
    if (!this.liveCtx || this.el.hidden) return;
    const now = performance.now();
    if (now - this.liveAt < 33) return; // 30 drawings a second is plenty for an icon
    // her sprite's canvas: the cut-out (SPRITE 240x420) with a 56px margin round it, at the screen's scale
    const k = sprite.width / (240 + 56 * 2);
    // (v88) where her face is: worked out, never read back from the GPU. Reading her WebGL canvas (getImageData) eight
    // times a second stalled the whole window while her brain was busy on the same graphics card — her live talk froze
    // for seconds and her answers came out all at once. Her face sits at the same spot of her cut-out; it follows her
    // head's tilt and bob a little, smoothed.
    if (!this.liveFace || now - this.liveBoxAt > 120) {
      this.liveBoxAt = now;
      const want = { x: (56 + FACE_SPOT.x) * k, y: (56 + FACE_SPOT.y) * k };
      const f = this.liveFace;
      this.liveFace = f ? { x: f.x + (want.x - f.x) * 0.45, y: f.y + (want.y - f.y) * 0.45 } : want;
    }
    if (!this.liveFace) return;
    this.liveAt = now;
    this.face.classList.add('is-live');
    // (v81) sharp: her face drawn on its own at the icon's size (shot, capri.js faceShot), not her sprite scaled up
    const side = FACE_SPOT.side;
    const dpr = window.devicePixelRatio || 1;
    const n = Math.max(192, Math.round((this.face.clientWidth || 96) * dpr));
    if (this.live.width !== n) { this.live.width = n; this.live.height = n; }
    const img = shot?.(this.liveFace.x / k - 56 - side / 2, this.liveFace.y / k - 56 - side / 2, side, n);
    if (!img) { this.paintFace(sprite, this.liveFace.x / k, this.liveFace.y / k, side, k, facing); return; }
    const c = this.liveCtx;
    c.clearRect(0, 0, n, n);
    c.save();
    if (facing < 0) { c.translate(n, 0); c.scale(-1, 1); }
    c.drawImage(img, 0, 0, n, n);
    c.restore();
  }

  // Her face out of a picture of her (her sprite's canvas, or her cut-out at k = 1), centred on (cx, cy) in its
  // cut-out pixels, `side` of them square, on the icon's see-through canvas.
  paintFace(img, cx, cy, side, k = 1, facing = 1) {
    const c = this.liveCtx, n = this.live.width;
    const w = img.width, h = img.height;
    const s = Math.min(side * k, w, h);
    const sx = Math.max(0, Math.min(w - s, cx * k - s / 2));
    const sy = Math.max(0, Math.min(h - s, cy * k - s / 2));
    c.clearRect(0, 0, n, n);
    c.save();
    if (facing < 0) { c.translate(n, 0); c.scale(-1, 1); }
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = 'high';
    c.drawImage(img, sx, sy, s, s, 0, 0, n, n);
    c.restore();
  }

  // Her visor (the green of her face) in her sprite's canvas, just under the top of her mane: its middle, in the
  // canvas's pixels, or null (turned away, upside down, glitched).
  findVisor(sprite, box, k) {
    const W = 96, H = Math.max(8, Math.round((sprite.height / sprite.width) * W));
    const probe = this.liveProbe;
    if (probe.width !== W || probe.height !== H) { probe.width = W; probe.height = H; }
    const p = probe.getContext('2d', { willReadFrequently: true });
    p.clearRect(0, 0, W, H);
    p.drawImage(sprite, 0, 0, W, H);
    const d = p.getImageData(0, 0, W, H).data;
    const sx = W / sprite.width, sy = H / sprite.height;
    const y0 = Math.max(0, Math.floor((box.y + 100 * k) * sy)), y1 = Math.min(H - 1, Math.ceil((box.y + 146 * k) * sy));
    let n = 0, ax = 0, ay = 0;
    for (let y = y0; y <= y1; y++) {
      for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        if (d[i + 3] > 120 && d[i + 1] > 110 && d[i + 1] > d[i] * 1.8 && d[i + 1] > d[i + 2] * 1.1) { n++; ax += x; ay += y; }
      }
    }
    if (n < 2) return null;
    return { x: (ax / n + 0.5) / sx, y: (ay / n + 0.5) / sy - 4 * k };
  }

  // Where her pixels are in the sprite's canvas: { x, y, w, h } in its pixels, or null when it's empty
  findHer(sprite) {
    const W = 72, H = Math.max(8, Math.round((sprite.height / sprite.width) * W));
    const probe = this.liveProbe;
    if (probe.width !== W || probe.height !== H) { probe.width = W; probe.height = H; }
    const p = probe.getContext('2d', { willReadFrequently: true });
    p.clearRect(0, 0, W, H);
    p.drawImage(sprite, 0, 0, W, H);
    const d = p.getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (d[(y * W + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    if (x1 < 0) return null;
    const k = sprite.width / W;
    return { x: x0 * k, y: y0 * (sprite.height / H), w: (x1 - x0 + 1) * k, h: (y1 - y0 + 1) * (sprite.height / H) };
  }

  // Change her expression; the swap glitches across a couple of drawings.
  setFace(name) {
    const src = FACE_DIR + (FACES[name] || FACES.grin);
    if (this.portrait.getAttribute('src') === src) return;
    this.portrait.setAttribute('src', src);
    if (reducedMotion.matches) return;
    this.portrait.classList.remove('is-swapping');
    void this.portrait.offsetWidth; // restart the animation
    this.portrait.classList.add('is-swapping');
  }

  // Her report card: today's big number, three smaller ones, the longest mission, a footer.
  // The numbers count up on twos, like her animation.
  renderReport(report) {
    clearInterval(this.countTimer);
    this.report.hidden = !report;
    if (!report) {
      this.report.replaceChildren();
      return;
    }
    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    const number = (className, value) => {
      const node = el('b', className, '0');
      node.dataset.value = value;
      return node;
    };
    const head = el('header', 'report__head');
    head.append(el('span', 'report__title', this.labels.report.title), el('span', 'report__date', report.date));
    const hero = el('div', 'report__hero');
    hero.append(number('report__big', report.hero.value), el('span', 'report__label', report.hero.label));
    const grid = el('dl', 'report__grid');
    for (const stat of report.stats) {
      const cell = el('div', stat.hot ? 'report__cell is-hot' : 'report__cell');
      const value = el('dd');
      value.append(number('report__num', stat.value));
      cell.append(el('dt', 'report__label', stat.label), value);
      grid.append(cell);
    }
    const parts = [head, hero, grid];
    if (report.longest) {
      const longest = el('p', 'report__longest');
      longest.append(el('span', 'report__chip', report.longest.label), el('span', 'report__project', report.longest.project), el('b', 'report__time', report.longest.time));
      parts.push(longest);
    }
    const foot = el('footer', 'report__foot');
    foot.append(el('span', '', report.foot), el('span', 'report__sign', 'CAPRI // PROJECT CAPRICORN'));
    parts.push(foot);
    this.report.replaceChildren(...parts);

    const numbers = [...this.report.querySelectorAll('[data-value]')];
    const show = (node, k) => {
      node.textContent = Math.round(Number(node.dataset.value) * k).toLocaleString(document.documentElement.lang);
    };
    if (reducedMotion.matches) {
      numbers.forEach((node) => show(node, 1));
      return;
    }
    const t0 = performance.now();
    const step = () => {
      let counting = false;
      numbers.forEach((node, i) => {
        const k = clamp((performance.now() - t0 - 180 - i * 70) / COUNT_MS, 0, 1);
        show(node, ease.out(k));
        if (k < 1) counting = true;
      });
      if (!counting) clearInterval(this.countTimer);
    };
    step();
    this.countTimer = setInterval(step, 1000 / 12);
  }

  renderActions(actions = [], onAction = null) {
    this.actions.replaceChildren(...actions.map(({ id, label, primary }) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = primary ? 'panel__action is-primary' : 'panel__action';
      button.dataset.id = id;
      button.textContent = label;
      button.addEventListener('click', (e) => {
        e.stopPropagation(); // a click on the panel itself closes it
        if (onAction) onAction(id);
        else this.onAction?.(id);
      });
      return button;
    }));
    this.actions.hidden = !actions.length;
    interactionMenu(this.actions);
  }

  // New buttons on the message on screen (in a chat: the app she offers to close), or none.
  setActions(actions, onAction) {
    if (!this.current) return;
    this.current.actions = actions;
    this.renderActions(actions, onAction);
    this.place();
  }

  // (v54) Her chat's mini mode (Ctrl + left click on her): no icon, no header, no notes; her last line and the
  // line you type in, in a narrow panel.
  setMini(on) {
    this.el.classList.toggle('is-mini', Boolean(on) && this.el.classList.contains('is-chat'));
    if (!this.el.hidden) this.place();
  }

  renderChat(chat) {
    this.el.classList.toggle('is-chat', Boolean(chat));
    this.el.classList.toggle('is-mini', Boolean(chat?.mini));
    if (this.searching) { this.searching = false; this.chatSearch.dataset.on = '0'; this.found.hidden = true; this.chatSend.hidden = false; }
    this.line.classList.remove('is-streaming');
    this.chatForm.hidden = !chat;
    if (!chat) this.setTaskProgress(null);
    this.note.hidden = !chat?.note;
    this.turns = []; // only her last line here: the whole conversation is in the Mainframe's Chat tab
    this.renderHistory();
    if (!chat) return;
    this.chatInput.type = chat.secret ? 'password' : 'text';
    this.chatInput.placeholder = chat.placeholder;
    this.chatInput.setAttribute('aria-label', chat.placeholder);
    this.chatInput.disabled = false;
    this.chatSend.disabled = false;
    // an arrow (the word as its label): room for what you type, next to the mic and the magnifier
    this.chatSend.textContent = '➤';
    this.chatSend.title = chat.send;
    this.chatSend.setAttribute('aria-label', chat.send);
    this.chatSend.dataset.stop = '0';
    this.chatSend.classList.remove('is-stop');
    this.chatMic.hidden = !chat.mic;
    if (this.chatDictate) {
      this.chatDictate.hidden = !chat.mic;
      const ru = (document.documentElement.lang || 'ru').startsWith('ru');
      this.chatDictate.title = ru ? 'Диктовка: говори — я пишу в строку (Ctrl+Alt+D — в любое окно)' : 'Dictation: talk and I type it in the line (Ctrl+Alt+D: into any window)';
      this.chatDictate.setAttribute('aria-label', this.chatDictate.title);
    }
    if (chat.mic) {
      this.chatMic.setAttribute('aria-label', chat.mic);
      this.chatMic.title = chat.mic;
    }
    this.chatClose.setAttribute('aria-label', chat.close);
    if (chat.note) {
      const tag = document.createElement('b');
      tag.textContent = chat.noteTag || '';
      this.note.replaceChildren(...(chat.noteTag ? [tag, ' '] : []), chat.note);
    }
    requestAnimationFrame(() => this.chatInput.focus());
  }

  // Her thinking right now (thoughts.js through main), or null when she's done: shown under her line.
  setThinking(now) {
    clearInterval(this.thinkingClock);
    if(!now&&this.current?.chat&&!this.thinkingEl.hidden){this.thinkingEl.children[0].textContent='Раздумья и действия · завершено';return;}
    if (!now || !this.current?.chat) {
      if (!this.thinkingEl.hidden) { this.thinkingEl.hidden = true; this.place(); }
      return;
    }
    const ru = (document.documentElement.lang || navigator.language || '').startsWith('ru');
    const KIND = ru ? { plan: 'план', tool: 'делает', result: 'итог', note: 'поправка', error: 'ошибка', say: 'отвечает' } : { plan: 'plan', tool: 'doing', result: 'result', note: 'nudge', error: 'error', say: 'answering' };
    const [head, step, text] = this.thinkingEl.children;
    const tick = () => { head.textContent = `${ru ? 'Раздумья и действия' : 'Thoughts and actions'} · ${Math.round((Date.now() - now.since) / 1000)} ${ru ? 'с' : 's'}`; };
    tick();
    this.thinkingClock = setInterval(tick, 1000);
    const last = now.steps.at(-1);
    step.textContent = last ? `${KIND[last.kind] || last.kind}: ${last.text}` : '';
    step.hidden = !last;
    // (v63) her tags ([[feel: …]], [feel: …]) are never shown, not even in her thinking
    const tail = now.text.replace(/\[{1,2}\s*(?:feel|mood|emotion|чувство|настроение)\s*[:=][^\]\n]*(?:\]{1,2}|$)/giu, '').replace(/\[\[[^\]]*(?:\]\]|$)/g, '').replace(/\s+/g, ' ').trim().slice(-1500);
    text.textContent = tail ? `${ru?'Черновик модели — не итоговый ответ':'Model draft — not the final answer'}\n${tail}` : '';
    text.hidden = !tail;
    const was = this.thinkingEl.hidden;
    this.thinkingEl.hidden = false;
    if (was) this.place();
  }

  // The magnifier on or off: the line you type searches your files instead of talking to her.
  setSearching(on) {
    const ru = (document.documentElement.lang || navigator.language || '').startsWith('ru');
    this.searching = on;
    this.chatSearch.dataset.on = on ? '1' : '0';
    // while searching: room for what you type (Enter opens the first one found)
    this.chatSend.hidden = on;
    if (on) this.chatMic.hidden = true;
    else this.chatMic.hidden = !this.current?.chat?.mic;
    if (this.chatDictate) this.chatDictate.hidden = this.chatMic.hidden;
    this.chatSearch.title = on ? (ru ? 'Назад к чату' : 'Back to the chat') : (ru ? 'Поиск по файлам ПК' : 'Search the files on this PC');
    this.chatInput.placeholder = on ? (ru ? 'Поиск файлов: имя или текст внутри…' : 'Search files: a name or text inside…') : this.current?.chat?.placeholder || '';
    if (!on) {
      this.found.hidden = true;
      this.found.replaceChildren();
      this.foundList = [];
      this.scope = '';
      this.chatInput.value = '';
    } else this.runSearch();
    this.chatInput.focus();
    this.place();
  }

  async runSearch({ ifChanged = false } = {}) {
    const ru = (document.documentElement.lang || navigator.language || '').startsWith('ru');
    const query = this.chatInput.value.trim();
    const scope = this.scope || '';
    const res = await window.host.indexSearch(query, scope).catch(() => ({ hits: [], status: {} }));
    if (!this.searching || query !== this.chatInput.value.trim() || scope !== (this.scope || '')) return;
    // (a live look: drawn again only when what's there changed, and never under a waiting "Точно?")
    const sig = `${query}|${scope}|${(res.hits || []).map((h) => h.path).join('|')}`;
    if (ifChanged && (sig === this.foundSig || this.found.querySelector('.is-sure'))) {
      clearTimeout(this.liveTimer);
      this.liveTimer = setTimeout(() => { if (this.searching) this.runSearch({ ifChanged: true }); }, 3000);
      return;
    }
    const changed = ifChanged && this.foundSig;
    this.foundSig = sig;
    this.foundList = res.hits || [];
    const st = res.status || {};
    const row = (cls, text) => Object.assign(document.createElement('p'), { className: cls, textContent: text });
    const n = (x) => Number(x || 0).toLocaleString(ru ? 'ru-RU' : 'en-US');
    const allCount = st.all?.count || 0;
    const listing = !allCount && st.all?.builtAt ? (ru ? 'не удалось составить' : 'couldn’t list them') : (ru ? 'составляю список…' : 'listing…');
    const headText = row('panel__found-head-text', ru
      ? `Все файлы ПК: ${allCount ? n(allCount) : listing}${st.all?.building && allCount ? ' (обновляю)' : ''} · по тексту: ${n(st.withText)} документов${st.building ? ' (индексирую)' : ''}`
      : `All files: ${allCount ? n(allCount) : listing}${st.all?.building && allCount ? ' (refreshing)' : ''} · by text: ${n(st.withText)} documents${st.building ? ' (indexing)' : ''}`);
    // looked at again every 3 s: a file that appears (or goes) shows up by itself, the list drawn again only then
    clearTimeout(this.liveTimer);
    this.liveTimer = setTimeout(() => { if (this.searching) this.runSearch({ ifChanged: true }); }, 3000);
    const head = document.createElement('div');
    head.className = 'panel__found-head panel__found-bar';
    head.append(headText);
    const items = this.foundList.map((h, i) => {
      const item = document.createElement('div');
      item.className = 'panel__found-item';
      const name = Object.assign(document.createElement('b'), { textContent: h.name, title: h.path });
      const where = Object.assign(document.createElement('span'), { textContent: res.browsing ? '' : h.folder, title: h.path });
      // found by what's inside: the text there, your words lit up (marks: [start, end] in the snippet)
      const inside = h.snippet ? lit(h.snippet, h.marks) : null;
      // small buttons (their words on hover): the room goes to the name
      const open = Object.assign(document.createElement('button'), { type: 'button', className: 'panel__found-btn is-icon', textContent: '', title: ru ? 'Открыть' : 'Open' });
      const folder = Object.assign(document.createElement('button'), { type: 'button', className: 'panel__found-btn is-icon', textContent: '', title: ru ? 'Показать в папке' : 'Show in folder' });
      open.append(icon('open')); folder.append(icon('folder'));
      open.onclick = (e) => { e.stopPropagation(); e.stopImmediatePropagation(); this.openFound(h); };
      folder.onclick = (e) => { e.stopPropagation(); e.stopImmediatePropagation(); this.openFound(h, true); };
      open.draggable = false;
      folder.draggable = false;
      // a folder: into it, here (open shows it in Explorer); a file: opened — but never when one of her
      // own buttons was the real target: her overlay forwards mouse events to the desktop under it, and
      // that forwarding can replay a click past stopPropagation, so the row's own handler double-guards
      // by checking the target itself instead of trusting propagation alone (folder and more buttons were losing to this).
      item.onclick = (e) => {
        if (e.target.closest('button')) return;
        if (h.dir) this.goInto(h.path); else this.openFound(h);
      };
      // dragged out: a real file (to her Mainframe's chat, a folder, another app)
      item.draggable = true;
      item.ondragstart = (e) => { e.preventDefault(); window.host.startDrag?.(h.path); };
      const more = Object.assign(document.createElement('button'), { type: 'button', className: 'panel__found-btn is-icon', textContent: '⋯', title: ru ? 'Что это, удалить…' : 'What is it, delete…' });
      more.onclick = async (e) => { e.stopPropagation(); e.stopImmediatePropagation(); this.showFiles(await window.host.filesInfo([h.path]), { back: { query, scope } }); };
      more.draggable = false;
      // to the Recycle Bin right here, without leaving the search: asks "Точно?" first
      const status = Object.assign(document.createElement('span'), { className: 'panel__found-status' });
      const bin = askFirst(Object.assign(document.createElement('button'), { type: 'button', className: 'panel__found-btn is-icon is-danger', textContent: '', title: ru ? 'В корзину' : 'To Recycle Bin', draggable: false }), 'DEL', ru ? 'Точно?' : 'Sure?', async () => {
        status.textContent = ru ? 'Удаляю… (если Windows спросит разрешение — нажми «Да»)' : 'Deleting… (if Windows asks for permission, click Yes)';
        const r = await window.host.fileAct('trash', h.path).catch((err) => ({ ok: false, error: err.message }));
        if (r?.ok) {
          status.textContent = doneLine(r, ru, false);
          item.classList.add('is-gone');
          this.foundList = (this.foundList || []).filter((x) => x !== h);
          setTimeout(() => { item.remove(); this.place(); }, 900);
        } else {
          status.textContent = whyNot(r, ru);
          item.classList.add('is-failed');
        }
        this.place();
      });
      bin.append(icon('trash'));
      const text = document.createElement('div');
      text.className = 'panel__found-text';
      text.append(name, ...(inside ? [inside] : []), where, status);
      if (inside) item.classList.add('has-text');
      item.append(iconFor(h.path, h.dir), text, open, folder, bin, more);
      return item;
    });
    const none = query && !items.length ? [row('panel__found-none', ru ? 'Ничего не нашла.' : 'Nothing found.')] : [];
    // her tabs: everything, Desktop, Downloads, Documents, each drive
    const NAMES = ru ? { all: 'Все', desktop: 'Рабочий стол', downloads: 'Загрузки', documents: 'Документы' } : { all: 'All', desktop: 'Desktop', downloads: 'Downloads', documents: 'Documents' };
    const tabs = document.createElement('div');
    tabs.className = 'panel__found-tabs';
    for (const sc of res.scopes || [{ id: '', name: 'all' }]) {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: `panel__found-tab${sc.id === scope ? ' is-on' : ''}`, textContent: sc.label || NAMES[sc.name] || sc.name, title: sc.id || '' });
      b.onclick = (e) => { e.stopPropagation(); this.scope = sc.id; this.runSearch(); this.chatInput.focus(); };
      tabs.append(b);
    }
    // tabs: the one you're in (or inside), lit
    const ids = (res.scopes || []).map((sc) => sc.id).filter(Boolean);
    const root = ids.filter((id) => scope.toLowerCase().startsWith(id.toLowerCase())).sort((a, b) => b.length - a.length)[0] || '';
    for (const b of tabs.children) b.classList.toggle('is-on', (b.title || '') === root);
    // inside a folder of a tab: where you are, and up
    const where = [];
    if (scope && scope !== root) {
      const bar = document.createElement('div');
      bar.className = 'panel__found-path';
      const up = Object.assign(document.createElement('button'), { type: 'button', className: 'panel__found-btn', textContent: ru ? '↑ Вверх' : '↑ Up' });
      up.onclick = (e) => { e.stopPropagation(); this.goInto(scope.replace(/[\\/][^\\/]+[\\/]?$/, '')); };
      bar.append(up, Object.assign(document.createElement('span'), { textContent: scope, title: scope }));
      where.push(bar);
    }
    const empty = res.browsing && !items.length ? [row('panel__found-none', ru ? 'Здесь пусто.' : 'Nothing here.')] : [];
    const hint = !query && !scope ? [row('panel__found-none', ru ? 'Напиши имя файла или текст внутри — или выбери вкладку.' : 'Type a file name or text inside, or pick a tab.')] : [];
    const list = document.createElement('div');
    list.className = 'panel__found-list';
    list.append(...items, ...none, ...empty, ...hint);
    this.found.replaceChildren(tabs, head, ...where, list);
    this.found.hidden = false;
    // a file came (or went) while you looked: the list lands again with a glitch (Night City) / a short fade
    if (changed) { this.found.classList.remove('is-refreshed'); void this.found.offsetWidth; this.found.classList.add('is-refreshed'); }
    this.place();
  }

  // Files as cards under her line: what each is, and buttons — what is it?, open (run), in folder, delete, and for a
  // program, remove the program it belongs to. Deleting asks "sure?" first.
  attachFiles(infos) {
    for (const file of infos || []) if (file?.path && !this.attachments.some(f => f.path === file.path)) this.attachments.push(file);
    this.attachments = this.attachments.slice(-10);
    this.found.hidden = true;
    if (this.searching) this.setSearching(false);
    this.renderAttachments();
    window.host.focusOverlay?.(true);
    this.chatInput.focus();
    setTimeout(() => {
      if (this.current?.chat && !this.chatInput.disabled) this.chatInput.focus();
    }, 150);
  }

  renderAttachments() {
    this.attachmentBar.replaceChildren(...this.attachments.map(file => {
      const chip = document.createElement('div');
      chip.className = 'panel__attachment';
      chip.title = file.name;
      const glyph = fileGlyph(file.path, file.dir);
      const name = Object.assign(document.createElement('span'), {textContent:file.name});
      const remove = Object.assign(document.createElement('button'), {type:'button',textContent:'×',title:'Убрать вложение'});
      remove.onclick = event => {event.stopPropagation();this.attachments=this.attachments.filter(f=>f.path!==file.path);this.renderAttachments();};
      chip.append(glyph,name,remove);
      if (file.kind === 'image') window.host.fileThumbnail(file.path).then(src => {
        if (src) glyph.replaceWith(Object.assign(document.createElement('img'), {src,alt:file.name}));
      }).catch(()=>{});
      return chip;
    }));
    this.attachmentBar.hidden = !this.attachments.length;
    this.place();
  }

  showFiles(infos, { back = null } = {}) {
    const ru = (document.documentElement.lang || navigator.language || '').startsWith('ru');
    const L = ru
      ? { vt: 'Проверить на вирусы', vtWait: 'Проверяю Защитником Windows…', what: 'Что это?', open: 'Открыть', run: 'Запустить', show: 'В папке', trash: 'В корзину', erase: 'Удалить навсегда', uninstall: 'Удалить программу', sure: 'Точно?', trashed: 'Отправлено в корзину.', erased: 'Удалено навсегда, мимо корзины.', removed: 'Программа удалена.', notRemoved: 'Сама не удалилась — открыла «Установленные приложения».', ask: 'Что это за файл? Загляни внутрь, если можешь.', head: 'Файлы' }
      : { vt: 'Scan for viruses', vtWait: 'Checking with Windows Defender…', what: 'What is it?', open: 'Open', run: 'Run', show: 'In folder', trash: 'To Recycle Bin', erase: 'Delete for good', uninstall: 'Uninstall', sure: 'Sure?', trashed: 'Sent to the Recycle Bin.', erased: 'Deleted for good, no Recycle Bin.', removed: 'Program removed.', notRemoved: 'It didn’t go: Installed apps is open.', ask: 'What is this file? Look inside if you can.', head: 'Files' };
    const make = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text || '' });
    const cards = (infos || []).filter(Boolean).map((f) => {
      const card = make('div', 'panel__file');
      const meta = make('div', 'panel__found-text');
      const KINDS = ru ? { image: 'картинка', video: 'видео', audio: 'звук', pdf: 'PDF', document: 'документ', spreadsheet: 'таблица', slides: 'презентация', text: 'текст', code: 'код', archive: 'архив', program: 'программа', shortcut: 'ярлык', folder: 'папка', file: 'файл' } : {};
      const top = make('div', 'panel__file-top');
      top.append(iconFor(f.path, f.dir), make('b', '', f.name));
      meta.append(top, Object.assign(make('span', '', [KINDS[f.kind] || f.kind, f.size].filter(Boolean).join(' · ')), { title: f.path }));
      const btns = make('div', 'panel__file-btns');
      const btn = (label, fn, cls = '') => {
        const b = make('button', `panel__found-btn ${cls}`, label);
        b.type = 'button';
        b.onclick = (e) => { e.stopPropagation(); fn(b); };
        return b;
      };
      const status = make('span', 'panel__file-status');
      const program = f.kind === 'program' || f.kind === 'shortcut';
      btns.append(
        // Windows Defender, here on this PC
        ...(f.dir ? [] : [btn(L.vt, async (b) => {
          b.disabled = true;
          b.textContent = '…';
          status.textContent = L.vtWait;
          status.classList.remove('is-danger');
          this.place();
          const r = await window.host.fileAct('scan', f.path).catch((err) => ({ ok: false, error: err.message }));
          const { text, danger } = scanText(r, ru);
          status.textContent = text;
          status.classList.toggle('is-danger', danger);
          b.disabled = false;
          b.textContent = L.vt;
          this.place();
        }, 'is-hot')]),
        btn(f.kind === 'program' ? L.run : L.open, () => window.host.fileAct('open', f.path)),
        btn(L.show, () => window.host.fileAct('show', f.path)),
        // to the bin / for good / the program: each asks "Точно?" first, and is itself again after (a retry is a click away)
        askFirst(btn(L.trash, () => {}, 'is-danger'), L.trash, L.sure, async () => {
          status.textContent = ru ? 'Удаляю… (если Windows спросит разрешение — нажми «Да»)' : 'Deleting… (if Windows asks for permission, click Yes)';
          const r = await window.host.fileAct('trash', f.path).catch((err) => ({ ok: false, error: err.message }));
          status.textContent = r?.ok ? doneLine(r, ru, false) : whyNot(r, ru);
          card.classList.toggle('is-gone', Boolean(r?.ok));
          this.place();
        }),
        askFirst(btn(L.erase, () => {}, 'is-danger'), L.erase, L.sure, async () => {
          status.textContent = ru ? 'Удаляю навсегда… (если Windows спросит разрешение — нажми «Да»)' : 'Deleting for good… (if Windows asks for permission, click Yes)';
          const r = await window.host.fileAct('erase', f.path).catch((err) => ({ ok: false, error: err.message }));
          status.textContent = r?.ok ? doneLine(r, ru, true) : whyNot(r, ru);
          card.classList.toggle('is-gone', Boolean(r?.ok));
          this.place();
        }),
        ...(program ? [askFirst(btn(L.uninstall, () => {}, 'is-danger'), L.uninstall, L.sure, async () => {
          status.textContent = ru ? `Удаляю ${f.name}… окно консоли открыто.` : `Removing ${f.name}… a console window is open.`;
          const r = await window.host.fileAct('uninstall', f.path).catch(() => ({}));
          const closed = r.closed?.length ? (ru ? ` Закрыла: ${r.closed.join(', ')}.` : ` Closed: ${r.closed.join(', ')}.`) : '';
          status.textContent = r.removed ? `${L.removed} (${r.name})${closed}` : `${L.notRemoved}${closed}`;
          this.place();
        })] : []),
      );
      interactionMenu(btns);
      card.append(meta, btns, status);
      return card;
    });
    if (!cards.length) return;
    if (this.searching) this.setSearching(false);
    const close = make('button', 'panel__found-btn', '✕');
    close.type = 'button';
    close.onclick = (e) => { e.stopPropagation(); this.found.hidden = true; this.found.replaceChildren(); this.place(); };
    const head = make('div', 'panel__found-head panel__files-head');
    // opened from a search: back to it, where you were
    const toSearch = back ? Object.assign(make('button', 'panel__found-btn', ru ? '← К поиску' : '← Back to search'), { type: 'button' }) : null;
    if (toSearch) toSearch.onclick = (e) => { e.stopPropagation(); this.scope = back.scope || ''; this.chatInput.value = back.query || ''; this.setSearching(true); };
    head.append(...(toSearch ? [toSearch] : []), make('span', '', `${L.head}: ${cards.length}`), close);
    const list = make('div', 'panel__found-list');
    list.append(...cards);
    this.found.replaceChildren(head, list);
    this.found.hidden = false;
    this.place();
  }

  // into a folder, in her magnifier (what you type then searches in there)
  goInto(dir) {
    const sep = dir.includes('\\') || /^[A-Za-z]:$/.test(dir) ? '\\' : '/';
    this.scope = /[\\/]$/.test(dir) ? dir : `${dir}${sep}`;
    this.chatInput.value = '';
    this.runSearch();
    this.chatInput.focus();
  }

  openFound(i, reveal = false) {
    const hit = typeof i === 'object' ? i : this.foundList?.[i];
    // found by the text inside: the words as they are written in it, to be selected in the program that opens it
    const [m] = hit?.marks || [];
    const find = !reveal && hit?.snippet && m ? hit.snippet.slice(m[0], m[1]) : '';
    if (hit) window.host.indexOpen(hit.path, reveal, find);
    if (hit && !reveal && !hit.dir) this.setSearching(false); // opened: back to her chat
  }

  // A chat turn: what you said goes up top, her answer starts coming in under it (stream), without
  // announcing the panel all over again.
  chatTurn({ quote, face }) {
    if (!this.current?.chat) return;
    this.setSources([]);
    this.setTaskProgress(null);
    clearInterval(this.decodeTimer);
    this.stopStream();
    // no log here: your new message replaces the last one, her answer replaces hers
    this.setFace(face);
    this.quote.textContent = quote;
    this.quote.hidden = !quote;
    this.line.textContent = '';
    this.lineText = '';
    this.line.classList.add('is-streaming');
    this.place();
    this.scrollDown();
  }

  // The conversation before the turn on screen: short bubbles, yours on the right, hers on the left.
  renderHistory() {
    this.historyEl.replaceChildren(...this.turns.map(({ role, text }) => {
      const p = document.createElement('p');
      p.className = `panel__msg is-${role}`;
      p.textContent = text;
      return p;
    }));
    this.historyEl.hidden = !this.turns.length;
  }

  scrollDown() {
    if (this.convo) this.convo.scrollTop = this.convo.scrollHeight;
    this.line.scrollTop = this.line.scrollHeight;
  }

  // Her answer so far (done: all of it). It decodes in through noise like her other lines, catching
  // up faster the further behind it is (Claude Code's answer comes in one piece), and glitches once done.
  stream(text, { done = false } = {}) {
    if (!done && text && text !== this.streamed) { this.lastTalk = performance.now(); this.beat(); } // (v57) her answer coming in
    this.setSpeaking('stream', !done && Boolean(text));
    this.streamed = text;
    if (!this.current?.chat) return;
    this.lineText = text;
    this.streamTo = [...text];
    this.streamDone = done;
    // an answer rewritten rather than added to (a reasoning block cut out, an error): from where they part
    let same = 0;
    const max = Math.min(this.streamShown, this.streamTo.length);
    while (same < max && this.streamTo[same] === this.streamAt[same]) same++;
    this.streamShown = same;
    // in a chat her answer shows as it comes, no decoding noise: it reads faster
    if (reducedMotion.matches || INSTANT()) {
      this.streamShown = this.streamTo.length;
      return this.streamStep();
    }
    this.streamTimer ??= setInterval(() => this.streamStep(), DECODE_STEP_MS);
  }

  streamStep() {
    const chars = this.streamTo;
    const behind = chars.length - this.streamShown;
    this.streamShown += Math.min(behind, Math.max(2, Math.ceil(behind / 14)));
    this.streamAt = chars.slice(0, this.streamShown);
    const caughtUp = this.streamShown >= chars.length;
    if (caughtUp && this.streamDone) {
      this.stopStream();
      this.setSpeaking('stream', false);
      this.line.textContent = chars.join('');
      this.line.classList.remove('is-streaming');
      if (!INSTANT()) this.glitchLine();
    } else if (INSTANT()) {
      this.line.textContent = chars.join('');
      this.line.classList.add('is-streaming');
    } else {
      // noise where the next characters land; still waiting for more, a little static at the end
      let tail = '';
      for (let i = 0; i < (caughtUp ? 2 : Math.min(6, behind)); i++) {
        tail += chars[this.streamShown + i] === ' ' ? ' ' : NOISE[Math.floor(Math.random() * NOISE.length)];
      }
      this.line.textContent = this.streamAt.join('') + tail;
      this.line.classList.add('is-streaming');
    }
    this.place();
    this.scrollDown();
  }

  stopStream() {
    clearInterval(this.streamTimer);
    this.streamTimer = null;
    this.streamShown = 0;
    this.streamAt = [];
  }

  // a jolt through her finished answer: split colours, slices knocked sideways
  glitchLine() {
    if (reducedMotion.matches) return;
    this.line.classList.remove('is-glitching');
    void this.line.offsetWidth; // restart the CSS animation
    this.line.classList.add('is-glitching');
  }

  // The microphone button of her chat: off, listening, hearing you, or working out what you said.
  setMic(state) {
    this.chatMic.dataset.state = state;
    this.el.dataset.mic = state; // (v98) the bars at the bottom of her panel show your voice while she listens
    if (!this.meter) {
      this.meter = document.createElement('span');
      this.meter.className = 'panel__meter';
      this.el.querySelector('.panel__plate')?.append(this.meter);
    }
    if (state === 'off') this.meter.style.width = '28px';
    this.chatMic.setAttribute('aria-pressed', state === 'off' ? 'false' : 'true');
  }

  setMicLevel(level) {
    this.chatMic.style.setProperty('--level', level.toFixed(2));
    if (this.meter) this.meter.style.width = `${Math.round(28 + Math.min(1, level * 1.6) * 170)}px`;
  }

  // (v95) dictation on or off: the pen lit
  setDictate(on) {
    if (!this.chatDictate) return;
    this.chatDictate.dataset.on = on ? '1' : '0';
    this.chatDictate.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  // (v95) dictated words added to the line, after what's already typed there
  addDictated(text) {
    const t = String(text || '').trim();
    if (!t || !this.current?.chat) return false;
    const v = this.chatInput.value;
    const sep = !v || /\s$/.test(v) ? '' : ' ';
    this.chatInput.value = (v + sep + t).slice(0, 4000);
    this.chatInput.dispatchEvent(new Event('input'));
    this.chatInput.focus();
    this.chatInput.setSelectionRange(this.chatInput.value.length, this.chatInput.value.length);
    return true;
  }

  // What the line to type in says while empty (listening: "Listening…"); null puts back her own.
  setPlaceholder(text) {
    if (!this.current?.chat) return;
    this.chatInput.placeholder = text ?? this.current.chat.placeholder;
  }

  // While she answers you can't send another.
  // While she answers you can't send another — the arrow becomes a square (■) that stops her instead.
  setTaskProgress(task) {
    const el = this.taskProgressEl;
    if (!el) return;
    this.taskProgressTask = task;
    const state = taskProgress(task);
    el.hidden = !state;
    if (!state) return;
    el.dataset.state = state.status;
    el.dataset.unknown = state.percent === null ? '1' : '0';
    el.dataset.active = state.active ? '1' : '0';
    el.querySelector('.panel__task-label').textContent = state.text;
    el.title = state.detail;
    const track = el.querySelector('.panel__task-track');
    track.setAttribute('aria-valuetext', state.text);
    if (state.percent === null) track.removeAttribute('aria-valuenow');
    else track.setAttribute('aria-valuenow', String(state.percent));
    el.querySelector('.panel__task-fill').style.width = `${state.percent ?? (state.active ? 30 : 0)}%`;
    this.place();
  }

  setChatBusy(busy) {
    if (!busy && this.taskProgressTask && ['running','waiting','stopping'].includes(this.taskProgressTask.status)) this.setTaskProgress({ ...this.taskProgressTask, status: 'interrupted' });
    this.chatInput.disabled = busy;
    const stop = Boolean(busy && this.current?.onStop);
    this.chatSend.disabled = busy && !stop;
    this.chatSend.dataset.stop = stop ? '1' : '0';
    this.chatSend.classList.toggle('is-stop', stop);
    const label = stop ? (this.current?.chat?.stop || 'Остановить') : (this.current?.chat?.send || '');
    this.chatSend.textContent = stop ? '■' : '➤';
    this.chatSend.title = label;
    this.chatSend.setAttribute('aria-label', label);
    if (!busy && this.current?.chat) this.chatInput.focus();
  }

  // A button of the message on screen says something else now ("Copied").
  relabel(id, label) {
    const button = this.actions.querySelector(`[data-id="${id}"]`);
    if (button) button.textContent = label;
  }

  // A picture of the panel as it is (her report card), handed to `copy` as a rect of the overlay:
  // on a dark plate of its own, without its buttons, so it reads anywhere it's pasted.
  async snapshot(copy) {
    this.el.classList.add('is-capturing');
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    await frame();
    const r = this.el.getBoundingClientRect();
    const pad = 18;
    const rect = {
      x: Math.max(0, Math.floor(r.left - pad)),
      y: Math.max(0, Math.floor(r.top - pad)),
      width: Math.ceil(r.width + pad * 2 + 6), // + her violet shadow
      height: Math.ceil(r.height + pad * 2 + 6),
    };
    const plate = document.createElement('div');
    plate.className = 'snap-plate';
    Object.assign(plate.style, { left: `${rect.x}px`, top: `${rect.y}px`, width: `${rect.width}px`, height: `${rect.height}px` });
    document.body.append(plate);
    await frame();
    await frame();
    try {
      return await copy(rect);
    } finally {
      plate.remove();
      this.el.classList.remove('is-capturing');
    }
  }

  // Refresh the log of the message on screen without re-announcing it.
  updateLog(log) {
    if (this.current && this.visible) this.renderLog(log);
  }

  renderLog(entries) {
    this.log.replaceChildren(...entries.slice(-4).map((e) => {
      const li = document.createElement('li');
      if (e.error) li.className = 'is-error';
      const verb = document.createElement('span');
      verb.className = 'panel__verb';
      verb.textContent = e.verb;
      const target = document.createElement('span');
      target.className = 'panel__target';
      target.textContent = e.target || '';
      li.append(verb, target);
      return li;
    }));
    this.log.hidden = entries.length === 0;
  }

  hide() {
    clearTimeout(this.hideTimer);
    clearInterval(this.decodeTimer);
    this.stopStream();
    this.onTalk?.(false);
    this.speakers?.delete('type'); this.speakers?.delete('stream');
    this.el.classList.toggle('is-speaking', Boolean(this.speakers?.size)); this.el.classList.remove('is-beat');
    if (this.el.hidden || this.leaving) return;
    if (this.keysForCopy) { this.keysForCopy = false; if (!this.current?.chat) window.host.focusOverlay?.(false); }
    const gone = this.current;
    this.current = null;
    this.leaving = true;
    if (gone) {
      this.onDismiss?.(gone);
      gone.onLeave?.();
    }
    // what Claude said while you were talking with her, now that you're done
    const missed = gone?.chat && this.missed;
    this.missed = null;
    if (missed && performance.now() - missed.missedAt < 120000) setTimeout(() => this.say(missed), 400);
    if (reducedMotion.matches) {
      this.el.hidden = true;
    } else {
      this.el.classList.add('is-leaving');
      setTimeout(() => {
        if (this.leaving) this.el.hidden = true;
      }, 150);
    }
    // back to the ticker if Claude is still busy
    if (this.tickerAction) this.setTicker(this.tickerAction);
  }

  // Only drop a sticky alert (permission prompt) once it has been dealt with.
  clearKind(kind) {
    if (this.current?.kind === kind) this.hide();
  }

  suspend() {
    this.suspended = true;
    this.el.style.visibility = 'hidden';
    this.tickerEl.style.visibility = 'hidden';
  }

  resume() {
    this.suspended = false;
    this.el.style.visibility = '';
    this.tickerEl.style.visibility = '';
    this.place();
    if (!this.el.hidden) this.replayEnter();
  }

  replayEnter() {
    this.el.classList.remove('is-entering');
    void this.el.offsetWidth; // restart the CSS animation
    this.el.classList.add('is-entering');
    // (v103) the class goes once the animation is over: left on, any other animation of her frame that ended (the
    // flash on each of her words) handed the frame back to it, and it played again — her chat vanished and came back
    // over and over while she talked
    clearTimeout(this.enterTimer);
    this.enterTimer = setTimeout(() => this.el.classList.remove('is-entering'), 320);
  }

  decode(text, kind) {
    clearInterval(this.decodeTimer);
    this.lineText = text;
    if (reducedMotion.matches || !text || (kind === 'chat' && INSTANT())) {
      this.line.textContent = text;
      return;
    }
    const chars = [...text];
    let done = 0;
    this.onTalk?.(true);
    this.setSpeaking('type', true);
    const step = () => {
      done = Math.min(chars.length, done + 2);
      const head = chars.slice(0, done).join('');
      let tail = '';
      for (let i = done; i < Math.min(chars.length, done + 6); i++) {
        tail += chars[i] === ' ' ? ' ' : NOISE[Math.floor(Math.random() * NOISE.length)];
      }
      this.line.textContent = head + tail;
      if (chars[done - 1] && chars[done - 1] !== ' ') this.onChar?.(kind);
      else if (chars[done - 1] === ' ') this.beat();
      this.lastTalk = performance.now(); // (v57) she's saying something (her visor in the corner talks)
      if (done >= chars.length) {
        clearInterval(this.decodeTimer);
        this.line.textContent = text;
        this.onTalk?.(false);
        this.setSpeaking('type', false);
      }
    };
    step();
    this.decodeTimer = setInterval(step, DECODE_STEP_MS);
  }

  // Ticker: "▸ Modifie  main.js" floating over her head while Claude works.
  // Throttled so a burst of tool calls reads as a flicker of activity, not noise.
  setTicker(action) {
    this.tickerAction = action;
    clearTimeout(this.tickerTimer);
    if (!action || this.visible) {
      this.tickerEl.hidden = true;
      return;
    }
    const wait = Math.max(0, 380 - (performance.now() - this.tickerShownAt));
    this.tickerTimer = setTimeout(() => {
      // Claude thinking: the seconds counting up don't flash each time, only the first one does
      const counting = action.thinking && this.tickerEl.dataset.thinking === 'true' && !this.tickerEl.hidden;
      this.tickerShownAt = performance.now();
      this.tickerVerb.textContent = action.verb;
      this.tickerTarget.textContent = action.target || '';
      this.tickerEl.dataset.error = action.error ? 'true' : 'false';
      this.tickerEl.dataset.thinking = action.thinking ? 'true' : 'false';
      this.tickerEl.hidden = false;
      if (!counting) {
        this.tickerEl.classList.remove('is-flash');
        void this.tickerEl.offsetWidth;
        this.tickerEl.classList.add('is-flash');
      }
      this.place();
    }, wait);
  }

  setAnchor(anchor, view) {
    this.anchor = anchor;
    this.view = view;
    this.place();
  }

  // Sit on the tips of her mane, leaning toward the middle of the screen; tail points at her.
  place() {
    // (v59) by a box (her visor in a corner, put away): beside it, never over it, on the side away from its corner
    if (this.anchor.box && !this.el.hidden) {
      const b = this.anchor.box;
      const { w: vw, h: vh = innerHeight } = this.view;
      const m = 12, pw = this.el.offsetWidth, ph = this.el.offsetHeight;
      const below = b.y + b.h / 2 < vh / 2; // a top corner: under it
      const left = clamp(b.x + b.w / 2 < vw / 2 ? b.x - 6 : b.x + b.w - pw + 6, m, vw - pw - m);
      const top = clamp(below ? b.y + b.h + 14 : b.y - ph - 14, m, Math.max(m, vh - ph - m));
      this.el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
      this.el.style.setProperty('--tail-x', `${clamp(b.x + b.w / 2 - left, 24, pw - 24)}px`);
      this.el.dataset.below = below ? 'true' : 'false';
      return;
    }
    const { x, y, top: crown = y - 80, lean = 0 } = this.anchor;
    const { w } = this.view;
    const margin = 14;
    // lean: the side she wants it on (away from what she's pointing at), else toward the middle
    const towardLeft = lean ? lean < 0 : x > w / 2;

    // while her magnifier (or file cards) is open the panel stays where it is: its bottom edge pinned, the list
    // growing up from it, not following her about or flipping under her as the list changes (it "teleported")
    const browsing = !this.el.hidden && (this.searching || (this.found && !this.found.hidden));
    if (!browsing) this.pin = null;
    if (browsing && this.pin) {
      // it goes along with her (dragged, walking), at the same place by her; only its height changing doesn't move
      // its bottom edge or flip it under her
      const pw = this.el.offsetWidth;
      const ph = this.el.offsetHeight;
      const left = clamp(x + this.pin.dx, margin, w - pw - margin);
      const bottom = (this.pin.below ? y : crown) + this.pin.dy;
      const top = clamp(bottom - ph, margin, Math.max(margin, (this.view.h || bottom + ph) - ph - margin));
      this.el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
      this.el.style.setProperty('--tail-x', `${clamp(x - left, 24, pw - 24)}px`);
    } else if (!this.el.hidden) {
      const pw = this.el.offsetWidth;
      const ph = this.el.offsetHeight;
      let left = towardLeft ? x - pw + 46 : x - 46;
      left = clamp(left, margin, w - pw - margin);
      let top = crown - ph + 14;
      let below = false;
      if (top < margin) {
        top = y + 40;
        below = true;
      }
      if (this.view.h) top = clamp(top, margin, this.view.h - ph - margin); // a tall one (an answer) stays on screen
      this.el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
      this.el.style.setProperty('--tail-x', `${clamp(x - left, 24, pw - 24)}px`);
      this.el.dataset.below = below ? 'true' : 'false';
      if (browsing) this.pin = { dx: left - x, dy: top + ph - (below ? y : crown), below };
    }

    if (!this.tickerEl.hidden) {
      const tw = this.tickerEl.offsetWidth;
      const left = clamp(x - tw / 2, margin, w - tw - margin);
      const top = Math.max(margin, crown - this.tickerEl.offsetHeight - 10);
      this.tickerEl.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
    }
  }

  rect() {
    if (this.el.hidden || this.suspended) return null;
    return this.el.getBoundingClientRect();
  }
}
