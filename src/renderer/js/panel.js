import { interfaceAudio, typingFeedback } from './sound-palette.mjs';
import {acceptVaultDrop,storeDrop,droppedContent} from './vault-drop.mjs';
// The transmission panel next to Capri, and the one-line ticker she wears while Claude works.

import { clamp, ease, reducedMotion } from './util.js';
import { icon, applyIcons } from './icons.js';
import { interactionMenu } from './interaction.js';
import { attachmentCard, mergeAttachments, splitFiles } from './chat-attachments.mjs';
import { taskProgress } from './task-progress.mjs';
import { createVoiceInput } from './voice-input.mjs';
import { createBackpackDrawer } from './backpack-drawer.js';
import { renderInline } from './md.js';
import { ambientAllowed, rememberAmbient } from './ambient-policy.mjs';


const FACE_DIR = '../../assets/capri/poses/';
export const FACES = {
  calm: 'face-calm.webp', aside: 'face-think.webp', smug: 'face-smug.webp',
  wide: 'face-grin.webp', look: 'face-calm.webp', laugh: 'face-laugh.webp',
  many: 'face-smug.webp', grin: 'face-grin.webp',
};
const FACE_SPOT = { x: 124, y: 144, side: 104 };
const KIND_FACE = { alert: 'many', done: 'look', error: 'laugh', work: 'calm', idle: 'calm', report: 'smug', chat: 'look', remind: 'look' };
const PRIORITY = { info: 1, idle: 1, work: 2, done: 3, error: 3, report: 3, chat: 3, alert: 4, remind: 4 };
const DECODE_STEP_MS = 24;
// Small, bounded batches keep long answers readable without screenful-sized jumps.
const typingBatch = remaining => Math.max(
  remaining > 240 ? 4 : remaining > 80 ? 2 : 1,
  Math.ceil(remaining / 50),
);
const COUNT_MS = 700; // her report's numbers counting up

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
    this.portrait.addEventListener('error', () => {
      const fallback = FACE_DIR + FACES.calm;
      if (this.portrait.getAttribute('src') !== fallback) this.portrait.src = fallback;
    });
    this.face = panel.querySelector('.panel__face');
    this.live = panel.querySelector('.panel__live'); // Capri herself, as she is on screen right now (mirror())
    this.liveCtx = this.live?.getContext('2d');
    this.liveBox = null;   // where she is inside her sprite's canvas (found now and then: she moves, crouches, jumps)
    this.liveBoxAt = 0;
    this.liveAt = 0;
    this.liveProbe = document.createElement('canvas');
    this.liveFace = null;
    // (v59) by her visor in a corner: its size changing (her answer coming in) moves it, so it never covers her
    try { new ResizeObserver(() => { if (this.anchor && this.view) this.place(); }).observe(panel); } catch { /* old engine */ }  // (v54) where her face is inside her sprite's canvas, eased so the icon doesn't jitter
    // (v54) before her first drawing: her face cut out of her picture, on a see-through background (never the old
    // square portrait with its coloured background)
    if (this.liveCtx) {
      this.face.classList.add('is-live');
      const still = new Image();
      still.onload = () => {
        if (this.liveAt) return; // she's been drawn in it already
        this.paintFace(still, 160, 160, 320);
      };
      still.src = FACE_DIR + FACES.calm;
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
    this.ambientLastAt = 0;
    this.ambientHistory = [];
    this.lastUserAt = 0;
    this.hideTimer = null;
    this.decodeTimer = null;
    this.anchor = { x: 0, y: 0, side: 1 };
    this.view = { w: innerWidth, h: innerHeight };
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
    this.sentAttachments = document.createElement('div');
    this.sentAttachments.className = 'panel__attachments panel__sent-attachments chat-attachment-list';
    this.sentAttachments.hidden = true;
    this.quote.after(this.sentAttachments);
    const attach = document.createElement('button');
    attach.type = 'button';
    attach.className = 'panel__action panel__attach';
    attach.append(icon('plus'));
    attach.title = 'Прикрепить файлы';
    attach.setAttribute('aria-label', attach.title);
    this.backpack = createBackpackDrawer(this, window.host);
    attach.onclick = async () => {
      const files = await window.host.pickFiles();
      if (files.length) this.attachFiles(files);
    };
    const attachKey = document.createElement('span');
    attachKey.className = 'panel__key panel__key--attach';
    attachKey.append(attach);
    this.chatForm.append(attachKey);
    this.chatSend = panel.querySelector('.panel__send');
    this.chatClose = panel.querySelector('.panel__close');
    this.chatClose.replaceChildren(icon('close'));
    this.chatMic = panel.querySelector('.panel__mic');
    this.onMic = null;     // () => void: the microphone button of her chat (voicechat.js)
    const stopRecording = () => {
      if (this.onVoiceStop) this.onVoiceStop();
      else this.onVoiceCancel?.();
    };
    this.chatMic.addEventListener('click', () => {
      if (this.dictationActive || ['listening', 'hearing'].includes(this.chatMic.dataset.state)) stopRecording();
      else this.onMic?.();
    });
    this.dictationActive = false;
    this.voiceInput = createVoiceInput(this.chatForm, stopRecording, { stopControl: this.chatMic });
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
    this.el.addEventListener('dragover', e => { e.stopPropagation(); acceptVaultDrop(e); if (e.dataTransfer.effectAllowed !== 'link') e.dataTransfer.dropEffect='copy'; });
    this.el.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; this.el.classList.remove('is-dropping'); } });
    this.el.addEventListener('drop', async (e) => {
      e.preventDefault();
      e.stopPropagation();
      depth = 0;
      this.el.classList.remove('is-dropping');
      const {files}=droppedContent(e.dataTransfer,file=>window.host.pathForFile(file));
      if (files) this.onFiles?.(await window.host.filesInfo(files));
      else {
        try { await storeDrop(window.host,e); }
        catch(error){ this.say({kind:'info',line:error.message,hold:5000}); }
      }
    });
    document.addEventListener('dragenter',acceptVaultDrop);
    document.addEventListener('dragover',acceptVaultDrop);
    document.addEventListener('drop',async e=>{
      e.preventDefault();
      try { await storeDrop(window.host,e); }
      catch(error){ this.say({kind:'info',line:error.message,hold:5000}); }
    });
    this.chatForm.addEventListener('submit', (e) => {
      e.preventDefault();
      // while she thinks the arrow is a square: stop her
      if (this.chatSend.dataset.stop === '1') { this.current?.onStop?.(); return; }
      const text = this.chatInput.value.trim();
      if ((!text && !this.attachments.length) || this.chatInput.disabled) return;
      this.lastUserAt = performance.now();
      this.chatInput.value = '';
      if (this.attachments.length) {
        const files = this.attachments;
        this.attachments = [];
        this.renderAttachments();
        this.onAsk?.(text || 'Изучи прикреплённые файлы и опиши их содержимое.', files);
      } else this.current?.onSend?.(text);
    });
    this.chatInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.hide();
    });
    typingFeedback(this.chatInput);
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
    this.webSearchLang = lang;
    this.webSearchHint = lang === 'ru' ? `Автопоиск перед ответом ${on ? 'включён' : 'выключен'}. Поиск по явному запросу остаётся доступен.` : `Automatic search ${on ? 'on' : 'off'}. Explicit search requests remain available.`;
    this.setSearchAvailability(this.searchUnavailable);
  }

  setSearchAvailability(unavailable) {
    if (!this.chatWeb) return;
    this.searchUnavailable = Boolean(unavailable);
    const offline = navigator.onLine === false;
    this.chatWeb.classList.toggle('is-unavailable', offline || this.searchUnavailable);
    const ru = this.webSearchLang === 'ru';
    this.chatWeb.title = offline ? (ru ? 'Нет подключения к интернету' : 'No internet connection')
      : this.searchUnavailable ? (ru ? 'Сервис поиска недоступен. Проверьте сеть или VPN.' : 'Search is unavailable. Check your connection or VPN.')
      : this.webSearchHint;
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
    if (source === 'voice') interfaceAudio.setSpeaking(on);
    this.speakers ||= new Set();
    const wasSpeaking = this.speakers.size > 0;
    if (on) this.speakers.add(source); else this.speakers.delete(source);
    interfaceAudio.setDialogue(this.speakers.size > 0);
    this.el.classList.toggle('is-speaking', this.speakers.size > 0);
    if (wasSpeaking !== (this.speakers.size > 0)) this.onTalk?.(!wasSpeaking);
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
      a.addEventListener('click', e => { if (e.button === 0) { e.preventDefault(); window.host.openUrl?.(source.url); } });
      a.addEventListener('auxclick', e => { if (e.button === 1) { e.preventDefault(); window.host.openUrl?.(source.url); } });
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

  async copy(text) {
    if (!text) return;
    let copied = false;
    try { copied = Boolean(await window.host.copyText?.(text)); } catch {}
    if (!copied && navigator.clipboard?.writeText) {
      try { await navigator.clipboard.writeText(text); copied = true; } catch {}
    }
    const ru = (document.documentElement.lang || 'ru').startsWith('ru');
    const was = this.state.classList.contains('is-copied') ? this.copyBaseState : this.state.textContent;
    this.copyBaseState = was;
    clearTimeout(this.copiedTimer);
    const status = copied ? (ru ? '· скопировано' : '· copied') : (ru ? '· не скопировано' : '· copy failed');
    this.state.textContent = status;
    this.state.classList.add('is-copied');
    this.copiedTimer = setTimeout(() => {
      this.state.classList.remove('is-copied');
      if (this.state.textContent === status) this.state.textContent = was;
    }, 1300);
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
    return Boolean(this.el.matches(':hover') || this.el.contains(document.activeElement) && document.hasFocus());
  }

  say(msg) {
    if (msg?.ambient && !this.allowAmbient(msg)) return false;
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
    if (this.sentAttachments) {
      this.sentAttachments.hidden = true;
      this.sentAttachments.replaceChildren();
    }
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
    this.el.classList.toggle('is-mini', Boolean(msg.mini || msg.chat?.mini));
    this.summary.textContent = msg.summary || '';
    this.summary.hidden = !msg.summary;
    this.renderLog(msg.log || []);
    // Sources belong to this message, never to the panel's previous reply.
    this.setSources(msg.sources || []);

    if (!this.tickerAction?.countdown) this.tickerEl.hidden = true;
    this.leaving = false;
    this.el.hidden = false;
    this.el.classList.remove('is-leaving');
    this.replayEnter();
    this.place();
    if (msg.restoredLine) {
      clearInterval(this.decodeTimer);
      this.line.classList.remove('is-typing', 'is-glitching');
      this.setSpeaking('type', false);
      this.setSpeaking('stream', false);
      this.lineText = msg.line || '';
      this.line.replaceChildren(renderInline(this.lineText));
      this.scrollDown();
    } else {
      this.decode(msg.line || '', msg.kind);
    }

    return true;
  }

  allowAmbient(msg) {
    const now = performance.now();
    if (!ambientAllowed(msg, {
      mode: 'rare', now, lastAt: this.ambientLastAt, history: this.ambientHistory,
      lastUserAt: this.lastUserAt, dialogueOpen: Boolean(this.current?.chat),
    })) return false;
    this.ambientLastAt = now;
    this.ambientHistory = rememberAmbient(this.ambientHistory, msg.line, now);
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
    if (!this.liveCtx || this.el.hidden || !this.face.clientWidth) return;
    const now = performance.now();
    if (now - this.liveAt < 33) return; // 30 drawings a second is plenty for an icon
    // The full sprite rotates in a square, with 56 logical pixels above and below.
    const k = sprite.height / (420 + 56 * 2);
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
    if (!img) {
      // The desktop shader has already mirrored this fallback image.
      this.paintFace(sprite, 266 + facing * (this.liveFace.x / k - 176), this.liveFace.y / k, side, k);
      return;
    }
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
    this.onFace?.(name);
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
    this.el.classList.toggle('is-mini', Boolean(on) && (this.el.classList.contains('is-chat') || this.current?.mini));
    if (!this.el.hidden) this.place();
  }

  renderChat(chat) {
    this.stopStream();
    this.el.classList.toggle('is-chat', Boolean(chat));
    this.el.classList.toggle('is-mini', Boolean(chat?.mini));
    this.line.classList.remove('is-streaming');
    this.chatForm.hidden = !chat;
    if (!chat) this.setTaskProgress(null);
    this.note.hidden = true;
    this.note.replaceChildren();
    if (chat) this.state.textContent = '';
    this.turns = [];
    this.renderHistory();
    if (!chat) return;
    this.chatInput.type = chat.secret ? 'password' : 'text';
    this.chatInput.placeholder = chat.placeholder;
    this.chatInput.setAttribute('aria-label', chat.placeholder);
    this.chatInput.disabled = false;
    this.chatSend.disabled = false;
    // an arrow (the word as its label): room for what you type, next to the mic and the magnifier
    this.chatSend.replaceChildren(icon('sendUp'));
    this.chatSend.title = chat.send;
    this.chatSend.setAttribute('aria-label', chat.send);
    this.chatSend.dataset.stop = '0';
    this.chatSend.classList.remove('is-stop');
    this.chatBusy = false;
    this.onBusy?.(false);
    this.updateSendButton();
    this.chatMic.hidden = !chat.mic;
    if (chat.mic) {
      this.chatMic.setAttribute('aria-label', chat.mic);
      this.chatMic.title = chat.mic;
    }
    this.chatClose.setAttribute('aria-label', chat.close);
    requestAnimationFrame(() => this.chatInput.focus());
  }

  // Her thinking right now (thoughts.js through main), or null when she's done: shown under her line.
  setThinking(now, display = 'collapsed') {
    if (display === 'hidden') now = null;
    clearInterval(this.thinkingClock);
    if (!now && this.current?.chat && !this.thinkingEl.hidden) {
      this.thinkingEl.hidden = true;
      this.place();
      return;
    }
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
    text.hidden = !tail || display !== 'expanded';
    const was = this.thinkingEl.hidden;
    this.thinkingEl.hidden = false;
    if (was) this.place();
  }

  // Files as cards under her line: what each is, and buttons — what is it?, open (run), in folder, delete, and for a
  // program, remove the program it belongs to. Deleting asks "sure?" first.
  attachFiles(infos) {
    this.attachments = mergeAttachments(this.attachments, infos);
    this.renderAttachments();
    window.host.focusOverlay?.(true);
    this.chatInput.focus();
    setTimeout(() => {
      if (this.current?.chat && !this.chatInput.disabled) this.chatInput.focus();
    }, 150);
  }

  renderAttachments() {
    this.attachmentBar.replaceChildren(...this.attachments.map(file => {
      const remove = Object.assign(document.createElement('button'), {type:'button',className:'filechip-remove',textContent:'×',title:'Убрать вложение'});
      remove.setAttribute('aria-label', remove.title);
      remove.onclick = event => {event.stopPropagation();this.attachments=this.attachments.filter(f=>f.path!==file.path);this.renderAttachments();};
      const save = Object.assign(document.createElement('button'), {type:'button',className:'panel__attachment-save',title:'В рюкзак'});
      save.setAttribute('aria-label', `Сохранить ${file.name} в рюкзак`);
      save.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="square" aria-hidden="true"><path d="M12 3v13m-5-5 5 5 5-5M4 20h16"/></svg>';
      save.onclick = async event => {
        event.stopPropagation();
        save.disabled = true;
        try {
          const result = await window.host.backpackAdd({ files: [file.path] });
          if (!result.ok) throw Error(result.error);
          chip.classList.add('is-storing');
          setTimeout(() => {
            this.attachments = this.attachments.filter(entry => entry !== file);
            this.renderAttachments();
          }, 350);
        } catch (error) {
          save.textContent = '!'; save.title = error.message; save.disabled = false;
        }
      };
      const chip = this.attachmentCard(file, [save, remove]);
      chip.classList.add('panel__attachment');
      return chip;
    }));
    this.attachmentBar.hidden = !this.attachments.length;
    this.place();
  }

  attachmentCard(file, actions) {
    const ru = !document.documentElement.lang || document.documentElement.lang === 'ru';
    return attachmentCard(file, window.host, ru
      ? {open:'Открыть медиа', show:'Показать в папке', file:'Файл'}
      : {open:'Open media', show:'Show in folder', file:'File'}, actions);
  }


  // A chat turn: what you said goes up top, her answer starts coming in under it (stream), without
  // announcing the panel all over again.
  chatTurn({ quote, face }) {
    if (!this.current?.chat) return;
    this.setSources([]);
    this.setTaskProgress(null);
    clearInterval(this.decodeTimer);
    this.line.classList.remove('is-typing');
    this.stopStream();
    this.setSpeaking('type', false);
    this.setSpeaking('stream', false);
    // no log here: your new message replaces the last one, her answer replaces hers
    this.setFace(face);
    const {text, files} = splitFiles(quote);
    this.quote.textContent = text;
    this.quote.hidden = !text;
    this.sentAttachments.replaceChildren(...files.map(file => this.attachmentCard(file)));
    this.sentAttachments.hidden = !files.length;
    this.line.textContent = '';
    this.lineText = '';
    this.line.classList.add('is-streaming');
    this.place();
    this.scrollDown();
  }

  // The conversation before the turn on screen: short bubbles, yours on the right, hers on the left.
  renderHistory() {
    this.historyEl.replaceChildren(...this.turns.map(({ role, text }) => {
      const message = document.createElement('div');
      message.className = `panel__msg is-${role}`;
      const parsed = role === 'user' ? splitFiles(text) : {text, files:[]};
      if (parsed.text) message.append(renderInline(parsed.text));
      if (parsed.files.length) {
        const cards = document.createElement('div');
        cards.className = 'chat-attachment-list';
        cards.append(...parsed.files.map(file => this.attachmentCard(file)));
        message.append(cards);
      }
      return message;
    }));
    this.historyEl.hidden = !this.turns.length;
  }

  scrollDown() {
    if (this.convo) this.convo.scrollTop = this.convo.scrollHeight;
    this.line.scrollTop = this.line.scrollHeight;
  }

  // Reveal clean text like a terminal, keeping the cursor while more tokens arrive.
  stream(text, { done = false, speaking = true } = {}) {
    if (!this.current?.chat || (this.finishedStream === text && this.streamDone)) return;
    clearInterval(this.decodeTimer);
    this.line.classList.remove('is-typing');
    this.setSpeaking('type', false);
    if (!done && text && text !== this.streamed) this.lastTalk = performance.now();
    this.streamed = text;
    if (!this.current?.chat) return;
    this.lineText = text;
    this.streamTo = [...text];
    this.streamDone = done;
    this.streamFinishBy = done ? performance.now() + 1800 : null;
    this.finishedStream = null;
    this.streamSpeaking = speaking;
    // A rewritten answer resumes where the old and new text first differ.
    let same = 0;
    const max = Math.min(this.streamShown, this.streamTo.length);
    while (same < max && this.streamTo[same] === this.streamAt[same]) same++;
    this.streamShown = same;
    this.setSpeaking('stream', speaking && Boolean(text?.trim()) && text.trim() !== '…' && (!done || same < this.streamTo.length));
    if (reducedMotion.matches) {
      this.streamShown = this.streamTo.length;
      return this.streamStep();
    }
    this.line.classList.add('is-streaming');
    this.streamTimer ??= setInterval(() => this.streamStep(), DECODE_STEP_MS);
  }
  streamStep() {
    const chars = this.streamTo;
    const from = this.streamShown;
    const behind = chars.length - from;
    const ticksLeft = this.streamDone
      ? Math.max(1, Math.floor((this.streamFinishBy - performance.now()) / DECODE_STEP_MS))
      : Infinity;
    const batch = Math.max(typingBatch(behind), Math.ceil(behind / ticksLeft));
    this.streamShown += reducedMotion.matches ? behind : Math.min(behind, batch);
    const added = chars.slice(from, this.streamShown).join('');
    if (this.streamSpeaking && !reducedMotion.matches && /[\p{L}\p{N}]/u.test(added)) interfaceAudio.play('blip');
    this.streamAt = chars.slice(0, this.streamShown);
    const caughtUp = this.streamShown >= chars.length;
    if (caughtUp && this.streamDone) {
      clearInterval(this.streamTimer);
      this.streamTimer = null;
      this.finishedStream = chars.join('');
      this.line.classList.remove('is-streaming');
      this.setSpeaking('stream', false);
      this.line.replaceChildren(renderInline(chars.join('')));
    } else {
      this.line.textContent = this.streamAt.join('');
      this.line.classList.add('is-streaming');
      if (caughtUp) {
        clearInterval(this.streamTimer);
        this.streamTimer = null;
      }
    }
    this.place();
    this.scrollDown();
  }
  stopStream() {
    clearInterval(this.streamTimer);
    this.streamTimer = null;
    this.streamShown = 0;
    this.streamAt = [];
    this.finishedStream = null;
    this.line?.classList.remove('is-streaming');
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
    this.setVoiceInputActive(state === 'listening' || state === 'hearing' || this.dictationActive);
    this.el.dataset.mic = state; // (v98) the bars at the bottom of her panel show your voice while she listens
    if (!this.meter) {
      this.meter = document.createElement('span');
      this.meter.className = 'panel__meter';
      this.el.querySelector('.panel__plate')?.append(this.meter);
    }
    if (state === 'off') this.meter.style.width = '28px';
  }

  setMicLevel(level) {
    this.voiceInput.level(level);
    this.chatMic.style.setProperty('--level', level.toFixed(2));
    if (this.meter) this.meter.style.width = `${Math.round(28 + Math.min(1, level * 1.6) * 170)}px`;
  }

  // Dictation can also start from a shortcut; the recorder shares the microphone row.
  setDictate(on) {
    this.dictationActive = Boolean(on);
    this.setVoiceInputActive(on || ['listening','hearing'].includes(this.chatMic.dataset.state));
  }

  setVoiceInputActive(active) {
    if (active && !this.chatForm.classList.contains('voice-mode')) this.voiceDraftBefore = this.chatInput.value;
    this.voiceInput.setActive(active);
    const ru = (document.documentElement.lang || 'ru').startsWith('ru');
    this.chatMic.title = active ? (ru ? 'Завершить запись' : 'Stop recording')
      : this.chatMic.dataset.state === 'wake' ? (ru ? 'Ожидание «Эй, Капри»' : 'Waiting for “Hey Capri”')
      : (this.current?.chat?.mic || (ru ? 'Микрофон' : 'Microphone'));
    this.chatMic.setAttribute('aria-label', this.chatMic.title);
    this.chatMic.setAttribute('aria-pressed', String(active || this.chatMic.dataset.state === 'thinking'));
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
    el.querySelector('.panel__task-badge').textContent = state.badge;
    el.querySelector('.panel__task-label').textContent = state.caption;
    el.querySelector('.panel__task-percent').textContent = state.percent === null ? '' : `${state.percent}%`;
    el.title = state.detail;
    const track = el.querySelector('.panel__task-track');
    track.setAttribute('aria-valuetext', state.text);
    if (state.percent === null) track.removeAttribute('aria-valuenow');
    else track.setAttribute('aria-valuenow', String(state.percent));
    // Unknown plans have no measurable progress. Keep the track empty until a
    // planned step reports completion; known percentages transition in CSS.
    el.querySelector('.panel__task-fill').style.width = `${state.percent ?? 0}%`;
    this.place();
  }

  setChatBusy(busy) {
    this.chatBusy = busy;
    this.onBusy?.(Boolean(busy));
    if (!busy && this.taskProgressTask && ['running','waiting','stopping'].includes(this.taskProgressTask.status)) this.setTaskProgress({ ...this.taskProgressTask, status: 'interrupted' });
    this.chatInput.disabled = busy;
    this.updateSendButton();
    if (!busy && this.current?.chat) this.chatInput.focus();
  }

  updateSendButton() {
    const busy = Boolean(this.chatBusy);
    const stop = Boolean(busy && this.current?.onStop);
    this.chatSend.disabled = busy && !stop;
    this.chatSend.dataset.stop = stop ? '1' : '0';
    this.chatSend.classList.toggle('is-stop', stop);
    const label = stop ? (this.current?.chat?.stop || 'Остановить') : (this.current?.chat?.send || '');
    const glyph = stop ? document.createElement('span') : icon('sendUp');
    if (stop) glyph.className = 'panel__stop-square';
    this.chatSend.replaceChildren(glyph);
    this.chatSend.title = label;
    this.chatSend.setAttribute('aria-label', label);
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
    this.backpack?.close();
    clearTimeout(this.hideTimer);
    clearInterval(this.decodeTimer);
    this.line.classList.remove('is-typing');
    this.stopStream();
    this.setSpeaking('type', false);
    this.setSpeaking('stream', false);
    this.onFace?.(null);
    this.onBusy?.(false);
    this.el.classList.remove('is-beat');
    if (this.el.hidden || this.leaving) return;
    if (this.keysForCopy) { this.keysForCopy = false; if (!this.current?.chat) window.host.focusOverlay?.(false); }
    const gone = this.current;
    const closing = this.closingPanel = {};
    this.current = null;
    this.leaving = true;
    // Keep the mini layout intact until the frame and toolbar have left together.
    // onLeave closes Chat, which resets mini mode and may suspend the panel.
    const finish = () => {
      if (this.closingPanel !== closing || !this.leaving || this.current) return;
      this.closingPanel = null;
      this.el.hidden = true;
      if (gone) {
        this.onDismiss?.(gone);
        gone.onLeave?.();
      }
    };
    // what Claude said while you were talking with her, now that you're done
    const missed = gone?.chat && this.missed;
    this.missed = null;
    if (missed && performance.now() - missed.missedAt < 120000) setTimeout(() => this.say(missed), 400);
    if (reducedMotion.matches) {
      finish();
    } else {
      this.el.classList.add('is-leaving');
      setTimeout(finish, 190);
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
    this.backpack?.suspend();
    this.el.style.visibility = 'hidden';
    this.tickerEl.style.visibility = 'hidden';
  }

  resume() {
    this.suspended = false;
    this.backpack?.resume();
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
    this.line.classList.remove('is-typing', 'is-glitching');
    this.lineText = text;
    if (reducedMotion.matches || !text) {
      this.setSpeaking('type', false);
      this.line.textContent = text;
      this.scheduleLineHide();
      return;
    }
    const chars = [...text];
    let done = 0;
    this.line.textContent = '';
    this.line.classList.add('is-typing');
    this.setSpeaking('type', true);
    const step = () => {
      const from = done;
      done += Math.min(chars.length - done, typingBatch(chars.length - done));
      this.line.textContent = chars.slice(0, done).join('');
      const added = chars.slice(from, done).join('');
      if (/[\p{L}\p{N}]/u.test(added)) interfaceAudio.play('blip');
      this.lastTalk = performance.now();
      this.scrollDown();
      if (done >= chars.length) {
        clearInterval(this.decodeTimer);
        this.line.classList.remove('is-typing');
        this.setSpeaking('type', false);
        this.scheduleLineHide();
      }
    };
    this.decodeTimer = setInterval(step, DECODE_STEP_MS);
    step();
  }
  scheduleLineHide() {
    const msg = this.current;
    if (!msg?.hold || msg.chat) return;
    const text = [msg.line, msg.quote, msg.reply, msg.summary].filter(Boolean).join(' ').trim();
    const words = text.split(/\s+/u).length;
    const readingTime = Math.min(6500, Math.max(2000, words * 240));
    const lineHold = msg.ambient || msg.spoken
      ? Math.max(msg.hold, Math.min(9000, Math.max(4200, readingTime + 1700)))
      : readingTime;
    const hold = !text || msg.actions?.length || msg.report ? msg.hold : lineHold;
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => this.hide(), hold);
  }

  // Ticker: "▸ Modifie  main.js" floating over her head while Claude works.
  // Throttled so a burst of tool calls reads as a flicker of activity, not noise.
  setTicker(action) {
    this.tickerAction = action;
    clearTimeout(this.tickerTimer);
    if (!action || (this.visible && !action.countdown)) {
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
      this.tickerEl.dataset.countdown = String(Boolean(action.countdown));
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
    // In Persona the notch is part of the left rim, at (28, 187) in the
    // source asset (viewBox 0 80 1090 260). Anchor that notch, rather than a second tail.
    if (document.documentElement.dataset.theme === 'capri' && !this.el.hidden) {
      const { w, h = innerHeight } = this.view;
      const b = this.anchor.box;
      const miniBox = b && this.el.classList.contains('is-mini');
      const x = b ? b.x + b.w / 2 : this.anchor.x;
      // The speech tip belongs by Capri's face, not above the tips of her mane.
      const y = b ? b.y + b.h / 2 : (this.anchor.y ?? this.anchor.top);
      const margin = 14;
      const clearance = b ? 0 : 36;
      const leftRoom = b ? b.x - margin + 8 : 0;
      const rightRoom = b ? w - b.x - b.w - margin + 8 : 0;
      const miniLeft = miniBox && leftRoom >= rightRoom;
      const miniSideFits = miniBox && Math.max(leftRoom, rightRoom) >= 270;
      const available = miniSideFits ? Math.max(leftRoom, rightRoom)
        : Math.max(230, (Math.max(x - margin, w - x - margin) - clearance) / (1 - 28 / 1090));
      this.el.style.setProperty('--persona-available-width', `${Math.min(available, Math.max(0, w - 2 * margin))}px`);
      this.el.style.setProperty('--persona-available-height', `${Math.max(0, h - 2 * margin)}px`);
      const pw = this.el.offsetWidth, ph = this.el.offsetHeight;
      const preferLeft = this.anchor.lean ? this.anchor.lean < 0 : x > w / 2;
      const fitsLeft = x - pw * (1 - 28 / 1090) >= margin;
      const fitsRight = x + pw * (1 - 28 / 1090) <= w - margin;
      const onLeft = miniSideFits ? miniLeft : preferLeft ? fitsLeft || !fitsRight : !fitsRight && fitsLeft;
      const tipX = pw * (onLeft ? 1 - 28 / 1090 : 28 / 1090);
      const tipY = 32 + (ph - 32) * (107 / 260);
      // Keep the dialogue on the outer side of her face on either half of the screen.
      const left = miniSideFits
        ? clamp(onLeft ? b.x - tipX : b.x + b.w - tipX, margin, Math.max(margin, w - pw - margin))
        : clamp(x - tipX + (onLeft ? -clearance : clearance), margin, Math.max(margin, w - pw - margin));
      const top = miniBox && !miniSideFits
        ? clamp(b.y < h / 2 ? b.y + b.h + 8 : b.y - ph - 8, margin, Math.max(margin, h - ph - margin))
        : clamp(y - tipY, margin, Math.max(margin, h - ph - margin));
      this.el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
      this.el.style.setProperty('--persona-origin-x', `${tipX}px`);
      const actualTipY = clamp(y - top, 44, ph - 12);
      this.el.style.setProperty('--persona-tip-y', `${actualTipY}px`);
      // Keep the speaker tip aimed at Capri as the panel changes size.
      const outline = this.el.querySelector('.panel__outline');
      if (outline) {
        const frameHeight = ph - 32, tip = actualTipY - 32;
        const scale = pw / 1090;
        const notchScale = Math.max(0, Math.min(1, (tip - 4) / (28 * scale), (frameHeight - tip - 4) / (87 * scale)));
        const points = [[154,55*scale],[1048,8*scale],[1084,frameHeight-9*scale],[202,frameHeight-84*scale],
          ...[[175,274],[110,220],[86,240],[28,187],[73,204],[88,159],[140,197]]
            .map(([px,py]) => [px,tip+(py-187)*scale*notchScale])];
        const d = points.map(([px,py],i) => `${i ? 'L' : 'M'}${(px*scale).toFixed(2)} ${py.toFixed(2)}`).join(' ') + ' Z';
        if (outline.firstElementChild.getAttribute('d') !== d) {
          outline.setAttribute('viewBox', `0 0 ${pw} ${frameHeight}`);
          for (const path of outline.children) path.setAttribute('d', d);
        }
      }
      this.el.dataset.speakerSide = onLeft ? 'right' : 'left';
      this.el.dataset.below = top > y ? 'true' : 'false';
    }
    // (v59) by a box (her visor in a corner, put away): beside it, never over it, on the side away from its corner
    if (this.anchor.box && !this.el.hidden) {
      if (document.documentElement.dataset.theme === 'capri') return;
      const b = this.anchor.box;
      const { w: vw, h: vh = innerHeight } = this.view;
      const m = 12, pw = this.el.offsetWidth, ph = this.el.offsetHeight;
      const below = b.y + b.h / 2 < vh / 2; // a top corner: under it
      const left = clamp(b.x + b.w / 2 < vw / 2 ? b.x - 6 : b.x + b.w - pw + 6, m, vw - pw - m);
      const top = clamp(below ? b.y + b.h + 14 : b.y - ph - 14, m, Math.max(m, vh - ph - m));
      this.el.style.transform = `translate3d(${Math.round(left)}px, ${Math.round(top)}px, 0)`;
      this.el.style.setProperty('--tail-x', `${clamp(b.x + b.w / 2 - left, 24, pw - 24)}px`);
      this.el.dataset.speakerSide = b.x + b.w / 2 - left > pw / 2 ? 'right' : 'left';
      this.el.dataset.below = below ? 'true' : 'false';
      const tipX = parseFloat(this.el.style.getPropertyValue('--tail-x')) / pw;
      const distance = this.el.dataset.speakerSide === 'right' ? 1 - tipX : tipX;
      this.el.style.setProperty('--pointer-edge', below ? .12 * (1 - distance) : .86 + .14 * distance);
      return;
    }
    const { x, y, top: crown = y - 80, lean = 0 } = this.anchor;
    const { w } = this.view;
    const margin = 14;
    // lean: the side she wants it on (away from what she's pointing at), else toward the middle
    const towardLeft = lean ? lean < 0 : x > w / 2;

    if (!this.el.hidden && document.documentElement.dataset.theme !== 'capri') {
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
      this.el.dataset.speakerSide = x - left > pw / 2 ? 'right' : 'left';
      this.el.dataset.below = below ? 'true' : 'false';
      const tipX = parseFloat(this.el.style.getPropertyValue('--tail-x')) / pw;
      const distance = this.el.dataset.speakerSide === 'right' ? 1 - tipX : tipX;
      this.el.style.setProperty('--pointer-edge', below ? .12 * (1 - distance) : .86 + .14 * distance);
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
