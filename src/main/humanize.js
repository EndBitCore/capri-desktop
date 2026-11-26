'use strict';

// (v91) Her second voice: every plain answer passes through it on its way out, sentence by sentence, as it is written.
// It is not a second model (that doubled her thinking time): it knows what makes a reply read like a chatbot wrote it
// and takes that out at once — the stock opener, the stock closer, the talk about being an AI, markdown in speech — and
// what's left is said the way she'd say it. A sentence is held until it's whole (her voice speaks by sentences anyway),
// so nothing she shouldn't say is ever shown or spoken first.

// whole sentences that say nothing: dropped
const FILLER = [
  /^(?:конечно|разумеется|безусловно|хорошо|отлично|понятно|ясно|окей|ок)[,!.…\s]*(?:вот|давай(?:те)?|сейчас)?[^.!?…]{0,40}(?:отвечу|расскажу|объясню|помогу|разбер[её]мся)[^.!?…]*[.!…]$/i,
  /^(?:отличный|хороший|интересный|прекрасный|замечательный) вопрос[^.!?…]*[.!…]$/i,
  /^(?:great|good|excellent|interesting) question[^.!?…]*[.!…]$/i,
  /^(?:sure|certainly|of course|absolutely)[,!.\s]*(?:here(?:'s| is)|let me|i(?:'ll| will| can))[^.!?…]*[.!…:]$/i,
  /^(?:надеюсь|я надеюсь)[,\s]+(?:это|что это|что я)[^.!?…]*(?:помо|полезн|ответил)[^.!?…]*[.!…]$/i,
  /^(?:i )?hope (?:this|that) helps[^.!?…]*[.!…]$/i,
  /^(?:если|когда) (?:у (?:тебя|вас) )?(?:будут|возникнут|появятся|есть|остались)?[^.!?…]{0,30}(?:вопрос|что-?(?:то|нибудь) ещ[её]|нужн[ао]? помощь|понадоб)[^.!?…]*(?:обращай|спрашивай|дай(?:те)? знать|пиши|скажи|я (?:тут|здесь|рядом))[^.!?…]*[.!…]$/i,
  /^(?:обращай(?:ся|тесь)|спрашивай(?:те)?|дай(?:те)? знать)[^.!?…]{0,60}[.!…]$/i,
  /^(?:if you (?:have|need)|let me know if|feel free to)[^.!?…]*[.!…]$/i,
  /^(?:чем (?:ещ[её] )?(?:я )?могу (?:тебе |вам )?помочь|могу (?:ли )?(?:я )?(?:ещ[её] )?чем-?(?:то|нибудь) помочь|что-?нибудь ещ[её])[^.!?…]*\?$/i,
  /^(?:is there anything else|how (?:else )?can i (?:help|assist)|anything else)[^.!?…]*\?$/i,
  /^я (?:всего лишь |только |просто )?(?:ии|искусственный интеллект|языковая модель|программа)[,\s][^.!?…]*(?:не (?:могу|умею|имею|испытываю|обладаю))[^.!?…]*[.!…]$/i,
  /^(?:вот|итак)[,\s]*(?:что|мой|краткий|короткий)?[^.!?…]{0,30}(?:ответ|итог|резюме|вывод)[^.!?…]{0,20}[:.]$/i,
  /^(?:в (?:итоге|заключение|целом)|подводя итог|таким образом)[,:\s]*$/i,
];
// openers stuck to the front of a real sentence: cut, the sentence stays
const OPENER = /^(?:конечно(?:\s+же)?|разумеется|безусловно|certainly|sure|of course|absolutely)[!,.]\s+(?=\S)/i;
// said alone at the very start ("Конечно!"), with more to come: dropped; as her whole answer it stays
const BARE = /^(?:конечно(?:\s+же)?|разумеется|безусловно|certainly|sure|of course|absolutely)[!.,…]*$/i;
const AS_AI = /^(?:как (?:ии|искусственный интеллект|языковая модель)|as an ai(?: language model)?)[,\s]+(?:я\s+|i\s+)?/i;

const upper = (s) => s.replace(/^([\s"«(]*)(\p{Ll})/u, (_, a, b) => a + b.toUpperCase());

/** One finished sentence the way she'd say it ('' = not said at all). `spoken`: no markdown marks (they're read aloud). */
function sentence(text, { first = false, spoken = false } = {}) {
  let s = String(text);
  const lead = s.match(/^\s*/)[0];
  let body = s.slice(lead.length);
  if (!body.trim()) return s;
  if (/```|^\s*(?:[-•*]|\d+[.)])\s|https?:\/\//.test(body)) return s; // code, a list item, a link: as written
  const plain = body.trim();
  if (FILLER.some((re) => re.test(plain)) || (first && BARE.test(plain))) return '';
  if (first) body = body.replace(OPENER, '');
  const cut = body.replace(AS_AI, '');
  if (cut !== body) body = cut.replace(/^(?:однако|но|however|but)[,\s]+/i, '');
  if (body !== s.slice(lead.length)) body = upper(body);
  if (spoken) body = body.replace(/\*\*(.+?)\*\*/g, '$1').replace(/(^|\s)#{1,4}\s+/g, '$1');
  return lead + body;
}

// where a sentence ends in running text: . ! ? … (and their runs) before a space or a line break, or a line break itself
const END = /([.!?…]+["»)]*)(\s+)|(\n+)/g;

/** A stream of pieces in, finished sentences out: `push(piece)` returns what may be shown now, `end()` the rest. */
function stream(opts = {}) {
  let held = '';
  let first = true;
  let code = false; // inside ``` … ```: passed as it comes
  let cut = '';     // what was taken out so far: given back if nothing else was said at all
  let any = false;
  const take = (chunk, last = false) => {
    let out = '';
    let from = 0;
    END.lastIndex = 0;
    for (let m; (m = END.exec(chunk));) {
      const stop = m.index + m[0].length;
      const one = chunk.slice(from, stop);
      if ((one.match(/```/g) || []).length % 2) code = !code;
      const said = code || /```/.test(one) ? one : sentence(one, { first, spoken: opts.spoken });
      if (said.trim()) { first = false; any = true; } else cut += one;
      out += said;
      from = stop;
    }
    const rest = chunk.slice(from);
    if (!last) { held = rest; return out; }
    held = '';
    const said = code ? rest : sentence(rest, { first, spoken: opts.spoken });
    if (said.trim() || out.trim()) any = true;
    else cut += rest;
    return any ? out + said : cut; // all of it was "filler": then that was her answer, said as it is
  };
  return {
    push: (piece) => take(held + String(piece || '')),
    end: () => take(held, true),
  };
}

/** A whole answer at once (the text kept in her history, a reply that didn't come live). Never returns nothing. */
function whole(text, opts = {}) {
  const src = String(text || '');
  const s = stream(opts);
  const out = (s.push(src) + s.end()).replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  return out || src.trim();
}

module.exports = { sentence, stream, whole };
