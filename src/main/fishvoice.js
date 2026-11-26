// Her voice (v59): Fish Audio text-to-speech, with feeling. Her chat's answer comes in with how she feels
// (speech.js feelOf: joy, tease, angry…); that becomes Fish Audio's emotion cue at the start of what she says
// ([happy] … on the S2 models, (happy) … on S1), with her speed for it. One voice per language (Russian, English):
// the voice model's id from fish.audio (its page: fish.audio/m/<id>), or none for Fish Audio's default voice.
//
// The key is kept sealed in her config (setup.sealKey); the overlay never sees it, only the sound that comes back.

const net = { fetch: require('./network-fetch') };

const API = 'https://api.fish.audio/v1/tts';
const MODELS = ['s2.1-pro', 's2.1-pro-free', 's2-pro', 's1'];

// her feelings (speech.js FEELS) as Fish Audio says them: the S2 cue (free words allowed there) and the S1 tag
const CUES = {
  joy: ['happy', 'happy'],
  laugh: ['delighted, laughing', 'laughing'],
  tease: ['playful, teasing', 'sarcastic'],
  curious: ['curious', 'curious'],
  surprise: ['surprised', 'surprised'],
  excited: ['excited', 'excited'],
  calm: ['calm', 'relaxed'],
  shy: ['embarrassed, soft tone', 'embarrassed'],
  sad: ['sad', 'sad'],
  angry: ['angry', 'angry'],
};
// how fast she says it (speech.js VOICE rate), kept gentle: Fish Audio's own expression does most of it
const SPEED = { joy: 1.04, laugh: 1.06, tease: 0.98, curious: 1, surprise: 1.05, excited: 1.08, calm: 0.96, shy: 0.93, sad: 0.92, angry: 1.03 };

/** What Fish Audio is sent: her text with her feeling's cue in front. */
function withFeeling(text, feel, model) {
  const cue = CUES[feel];
  if (!cue) return text;
  return model === 's1' ? `(${cue[1]}) ${text}` : `[${cue[0]}] ${text}`;
}

/**
 * Her line said aloud: an mp3 (Buffer). Throws with a short reason (no key, bad key, no credit, network).
 * @param {{ text: string, feel?: string, lang: 'ru'|'en', key: string, model?: string, voice?: string }} o
 */
async function speak({ text, feel = '', lang = 'en', key, model = 's2.1-pro', voice = '', reference = null }) {
  const said = String(text || '').trim().slice(0, 2000);
  if (!said) throw new Error('empty');
  if (!key) throw new Error('nokey');
  const m = MODELS.includes(model) ? model : 's2.1-pro';
  const body = {
    text: withFeeling(said, feel, m),
    format: 'mp3',
    mp3_bitrate: 128,
    latency: 'low', // (v60) the fastest: she starts talking sooner
    language: ['ru','en','fr','es','pt'].includes(lang) ? lang : 'en',
    normalize: true,
    prosody: { speed: SPEED[feel] || 1 },
  };
  const request = encodeRequest(body, voice, reference);
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 30000);
  let res;
  try {
    res = await net.fetch(API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': request.contentType, model: m },
      body: request.body,
      signal: ctl.signal,
    });
  } catch (err) {
    clearTimeout(timer);
    throw new Error(err.name === 'AbortError' ? 'timeout' : 'network');
  }
  if (!res.ok) {
    clearTimeout(timer);
    let why = '';
    try { const j = await res.json(); why = j.message || j.reason || ''; } catch { /* not json */ }
    const code = res.status === 401 ? 'badkey' : res.status === 402 ? 'credit' : `http ${res.status}`;
    throw new Error(why ? `${code}: ${why}` : code);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  clearTimeout(timer);
  return buf;
}

/**
 * (v61) The same, streamed: raw 16-bit mono PCM at 24 kHz, handed over piece by piece as Fish Audio makes it
 * (onChunk(Uint8Array), always a whole number of samples), so she starts talking after its first fraction of a
 * second instead of after the whole line. Resolves when it's all in; throws like speak().
 */
async function stream({ text, feel = '', lang = 'en', key, model = 's2.1-pro', voice = '', reference = null, speed = 1, signal }, onChunk) {
  const said = String(text || '').trim().slice(0, 2000);
  if (!said) throw new Error('empty');
  if (!key) throw new Error('nokey');
  const m = MODELS.includes(model) ? model : 's2.1-pro';
  const body = {
    text: withFeeling(said, feel, m),
    format: 'pcm',
    sample_rate: RATE,
    latency: 'low',
    language: ['ru','en','fr','es','pt'].includes(lang) ? lang : 'en',
    normalize: true,
    chunk_length: 100, // the smallest pieces: the first one comes soonest
    prosody: { speed: Math.min(2, Math.max(0.5, (SPEED[feel] || 1) * speed)) }, // her feeling's pace × how fast you set
  };
  const request = encodeRequest(body, voice, reference);
  const requestSignal = signal ? AbortSignal.any([signal, AbortSignal.timeout(45000)]) : AbortSignal.timeout(45000);
  let res;
  try {
    res = await net.fetch(API, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': request.contentType, model: m },
      body: request.body,
      signal: requestSignal,
    });
  } catch (err) {
    throw new Error(signal?.aborted ? 'cancelled' : requestSignal.aborted ? 'timeout' : 'network');
  }
  if (!res.ok) {
    let why = '';
    try { const j = await res.json(); why = j.message || j.reason || ''; } catch { /* not json */ }
    const code = res.status === 401 ? 'badkey' : res.status === 402 ? 'credit' : `http ${res.status}`;
    throw new Error(why ? `${code}: ${why}` : code);
  }
  const reader = res.body.getReader();
  let samples = 0;
  let odd = null; // a byte left over: samples are two bytes
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    let bytes = value;
    if (odd) { const b = new Uint8Array(bytes.length + 1); b[0] = odd[0]; b.set(bytes, 1); bytes = b; odd = null; }
    if (bytes.length % 2) { odd = bytes.slice(-1); bytes = bytes.slice(0, -1); }
    if (bytes.length) { samples += bytes.length / 2; onChunk(bytes); }
  }
  if (!samples) throw new Error('Голосовой сервис вернул пустой звук. Проверьте модель голоса и баланс.');
}
const RATE = 24000;
function encodeRequest(body, voice, reference) {
  if (reference) {
    if (!reference.audio?.length || !reference.text?.trim()) throw Error('Нужны запись и текст образца голоса.');
    return { contentType: 'application/msgpack', body: require('./msgpack').encode({ ...body, references: [reference] }) };
  }
  return { contentType: 'application/json', body: JSON.stringify({ ...body, ...(voice && { reference_id: String(voice).trim() }) }) };
}

module.exports = { speak, stream, withFeeling, encodeRequest, MODELS, RATE };
