// (v82) Her answers in the Chat tab, shown the way they're written: code in a block of its own (with a button to
// copy it), `code` in a line, **bold**, *italic*, lists and headings — not their marks as plain text. Read into
// plain blocks first (parse: no page needed, so it can be tried on its own), then built as elements (render), never
// as HTML: nothing in her answer or in a web page she quotes can ever run.

/** A line's words with their marks: [{ t: 'text' | 'b' | 'i' | 'code' | 'link', v }] */
export function inline(line) {
  const s = String(line ?? '');
  const out = [];
  const re = /(`[^`\n]+`)|(\*\*[^*\n]+?\*\*)|(__[^_\n]+?__)|((?<![\p{L}\p{N}*])\*[^*\s](?:[^*\n]*?[^*\s])?\*(?![\p{L}\p{N}*]))|(?:\[[^\]\n]+\]\(https?:\/\/[^\s<>]+\))|(https?:\/\/[^\s<>()]*[^\s<>().,;:!?»"'])/gu;
  let last = 0;
  let m;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ t: 'text', v: s.slice(last, m.index) });
    const x = m[0];
    if (m[1]) out.push({ t: 'code', v: x.slice(1, -1) });
    else if (m[2] || m[3]) out.push({ t: 'b', v: x.slice(2, -2) });
    else if (m[4]) out.push({ t: 'i', v: x.slice(1, -1) });
    else {
      const markdown = /^\[([^\]]+)\]\((https?:\/\/[^\s<>]+)\)$/.exec(x);
      out.push(markdown ? { t: 'link', v: markdown[1], url: markdown[2] } : { t: 'link', v: x });
    }
    last = m.index + x.length;
  }
  if (last < s.length) out.push({ t: 'text', v: s.slice(last) });
  return out;
}

/** Her answer in blocks: { type: 'p', lines } | { type: 'code', lang, text, open } | { type: 'list', ordered, start, items } | { type: 'h', level, inline } */
export function parse(text) {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n');
  const blocks = [];
  let para = [];
  let listOpen = false; // the last block is a list and nothing came between
  const flush = () => { if (para.length) blocks.push({ type: 'p', lines: para.map(inline) }); para = []; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const fence = /^\s*```\s*([\w+#.-]*)\s*$/.exec(line);
    if (fence) {
      flush();
      const body = [];
      let closed = false;
      for (i++; i < lines.length; i++) {
        if (/^\s*```\s*$/.test(lines[i])) { closed = true; break; }
        body.push(lines[i]);
      }
      blocks.push({ type: 'code', lang: fence[1] || '', text: body.join('\n'), open: !closed }); // open: still being written
      listOpen = false;
      continue;
    }
    if (!line.trim()) { flush(); listOpen = false; continue; }
    const head = /^\s{0,3}(#{1,4})\s+(.+)$/.exec(line);
    if (head) { flush(); blocks.push({ type: 'h', level: head[1].length, inline: inline(head[2].replace(/\s*#+\s*$/, '')) }); listOpen = false; continue; }
    const item = /^\s*(?:([-*•])|(\d{1,3})[.)])\s+(\S.*)$/.exec(line);
    if (item) {
      flush();
      const ordered = Boolean(item[2]);
      const last = blocks.at(-1);
      if (listOpen && last?.type === 'list' && last.ordered === ordered) last.items.push(inline(item[3]));
      else blocks.push({ type: 'list', ordered, start: ordered ? Number(item[2]) : 1, items: [inline(item[3])] });
      listOpen = true;
      continue;
    }
    listOpen = false;
    para.push(line);
  }
  flush();
  return blocks;
}

const node = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const TAG = { b: 'strong', i: 'em', code: 'code', link: 'span', text: null };

function words(parts, into) {
  for (const p of parts) {
    if (p.t === 'text') into.append(p.v);
    else if (p.t === 'link') {
      const link = node('a', 'md-link', p.v);
      link.href = p.url || p.v;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.addEventListener('click', event => { event.preventDefault(); event.stopPropagation(); window.host?.openUrl?.(p.url || p.v); });
      into.append(link);
    } else into.append(node(TAG[p.t], p.t === 'code' ? 'md-code' : '', p.v));
  }
}

export function renderInline(text) {
  const fragment = document.createDocumentFragment();
  words(inline(text), fragment);
  return fragment;
}

/** Her answer as elements, in a fragment. copyLabel: [what the button says, what it says once copied]. */
export function render(text, { copyLabel = ['Copy', 'Copied'] } = {}) {
  const frag = document.createDocumentFragment();
  for (const b of parse(text)) {
    if (b.type === 'p') {
      const p = node('div', 'md-p');
      b.lines.forEach((l, i) => { if (i) p.append(document.createElement('br')); words(l, p); });
      frag.append(p);
    } else if (b.type === 'h') {
      const h = node('div', `md-h md-h${b.level}`);
      words(b.inline, h);
      frag.append(h);
    } else if (b.type === 'list') {
      const list = node(b.ordered ? 'ol' : 'ul', 'md-list');
      if (b.ordered && b.start !== 1) list.start = b.start;
      for (const it of b.items) { const li = node('li'); words(it, li); list.append(li); }
      frag.append(list);
    } else if (b.type === 'code') {
      const box = node('div', 'md-pre');
      const bar = node('div', 'md-pre-bar');
      const copy = node('button', 'md-copy', copyLabel[0]);
      copy.type = 'button';
      copy.onclick = async () => {
        try { await navigator.clipboard.writeText(b.text); copy.textContent = copyLabel[1]; } catch { /* the clipboard said no */ }
        setTimeout(() => { copy.textContent = copyLabel[0]; }, 1400);
      };
      bar.append(node('span', '', b.lang || 'code'), copy);
      const pre = node('pre');
      pre.append(node('code', '', b.text));
      box.append(bar, pre);
      frag.append(box);
    }
  }
  return frag;
}
