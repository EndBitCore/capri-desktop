'use strict';

// Her hands on your files: where a path the user says points to ("Desktop/notes.txt", "Документы/план.docx"),
// text and Word files made and read without Word itself, small edits, and a quick syntax check of code.
// pctools.js turns these into tools her brain can call; anything that overwrites or deletes asks first there.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const { execFile } = require('node:child_process');

let electronApp = null;
try { electronApp = require('electron').app || null; } catch { /* plain Node */ }

const READ_MAX = 12000; // characters of a file her brain gets at once

// --- where things are -----------------------------------------------------------------------------

function known() {
  const electron = electronApp;
  const get = (name, fallback) => { try { return electron?.getPath(name) || fallback; } catch { return fallback; } };
  const home = os.homedir();
  const desktop = get('desktop', path.join(home, 'Desktop'));
  const documents = get('documents', path.join(home, 'Documents'));
  const downloads = get('downloads', path.join(home, 'Downloads'));
  const pictures = get('pictures', path.join(home, 'Pictures'));
  const music = get('music', path.join(home, 'Music'));
  const videos = get('videos', path.join(home, 'Videos'));
  return {
    home, desktop, documents, downloads, pictures, music, videos,
    'рабочий стол': desktop, 'рабочийстол': desktop, 'документы': documents, 'мои документы': documents, 'загрузки': downloads,
    'изображения': pictures, 'картинки': pictures, 'музыка': music, 'видео': videos,
    'bureau': desktop, 'escritorio': desktop, 'área de trabalho': desktop, 'documentos': documents, 'téléchargements': downloads, 'descargas': downloads,
  };
}

/** A path as the user or her brain said it, made absolute: ~, %VARS%, "Desktop/…", a bare name (on the Desktop). */
function resolve(p, base = 'desktop') {
  let s = String(p || '').trim().replace(/^["']|["']$/g, '');
  if (!s) throw new Error('no path');
  s = s.replace(/%([^%]+)%/g, (m, v) => process.env[v] ?? m);
  if (s === '~' || s.startsWith('~/') || s.startsWith('~\\')) s = path.join(os.homedir(), s.slice(1));
  if (path.isAbsolute(s)) return path.normalize(s);
  const places = known();
  const [first, ...rest] = s.split(/[\\/]/);
  const place = places[first.toLowerCase()];
  if (place) return path.join(place, ...rest);
  return path.join(places[base] || places.desktop, s);
}

const exists = (p) => { try { fs.accessSync(p); return true; } catch { return false; } };

// a name not taken yet: "plan.docx", then "plan (2).docx"…
function free(file) {
  if (!exists(file)) return file;
  const { dir, name, ext } = path.parse(file);
  for (let i = 2; i < 1000; i++) {
    const next = path.join(dir, `${name} (${i})${ext}`);
    if (!exists(next)) return next;
  }
  return file;
}

// --- a tiny zip (stored, no compression), enough for a .docx ----------------------------------------

const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function zip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const [name, data] of entries) {
    const body = Buffer.isBuffer(data) ? data : Buffer.from(data, 'utf8');
    const fname = Buffer.from(name, 'utf8');
    const crc = crc32(body);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(0, 8);
    local.writeUInt32LE(0, 10); local.writeUInt32LE(crc, 14); local.writeUInt32LE(body.length, 18); local.writeUInt32LE(body.length, 22);
    local.writeUInt16LE(fname.length, 26); local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(0, 10); central.writeUInt32LE(0, 12); central.writeUInt32LE(crc, 16); central.writeUInt32LE(body.length, 20);
    central.writeUInt32LE(body.length, 24); central.writeUInt16LE(fname.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, fname, body);
    centrals.push(central, fname);
    offset += local.length + fname.length + body.length;
  }
  const cd = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, cd, end]);
}

/** The files inside a zip (stored or deflated), by name. */
function unzip(buf) {
  const out = {};
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a zip file');
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(at + 10);
    const size = buf.readUInt32LE(at + 20);
    const nameLen = buf.readUInt16LE(at + 28);
    const extra = buf.readUInt16LE(at + 30);
    const comment = buf.readUInt16LE(at + 32);
    const local = buf.readUInt32LE(at + 42);
    const name = buf.toString('utf8', at + 46, at + 46 + nameLen);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const raw = buf.subarray(start, start + size);
    out[name] = method === 8 ? zlib.inflateRawSync(raw) : raw;
    at += 46 + nameLen + extra + comment;
  }
  return out;
}

// --- Word documents --------------------------------------------------------------------------------

const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// **bold** in a line becomes bold runs
function runs(line) {
  return line.split(/(\*\*[^*]+\*\*)/).filter(Boolean).map((part) => {
    const bold = /^\*\*[^*]+\*\*$/.test(part);
    const text = bold ? part.slice(2, -2) : part;
    return `<w:r>${bold ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${xml(text)}</w:t></w:r>`;
  }).join('');
}

/** A .docx of plain text: "# " lines are headings, "- " lines are bullets, **bold** is bold. */
function docx(text, title = '') {
  const lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const paras = lines.map((line) => {
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) return `<w:p><w:pPr><w:pStyle w:val="Heading${h[1].length}"/></w:pPr>${runs(h[2])}</w:p>`;
    const li = /^\s*[-•*]\s+(.*)$/.exec(line);
    if (li) return `<w:p><w:pPr><w:ind w:left="360" w:hanging="240"/></w:pPr>${runs(`• ${li[1]}`)}</w:p>`;
    return `<w:p>${runs(line)}</w:p>`;
  }).join('');
  const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
  const heading = (n, size) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/><w:outlineLvl w:val="${n - 1}"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`;
  return zip([
    ['[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>'],
    ['_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'],
    ['docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xml(title)}</dc:title><dc:creator>Capri</dc:creator></cp:coreProperties>`],
    ['word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'],
    ['word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri" w:eastAsia="Calibri"/><w:sz w:val="22"/><w:lang w:val="ru-RU"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>${heading(1, 36)}${heading(2, 30)}${heading(3, 26)}</w:styles>`],
    ['word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${W}><w:body>${paras}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="850" w:bottom="1134" w:left="1701" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`],
  ]);
}

/** The text of a .docx, a paragraph a line. */
function docxText(buf) {
  const doc = unzip(buf)['word/document.xml'];
  if (!doc) throw new Error('not a Word document');
  return doc.toString('utf8')
    .replace(/<w:tab\/>/g, '\t').replace(/<w:br\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&')
    .replace(/\n{3,}/g, '\n\n').trim();
}

// --- reading, writing ------------------------------------------------------------------------------

const TEXTY = /\.(txt|md|markdown|csv|tsv|json|jsonc|xml|html?|css|scss|js|mjs|cjs|jsx|ts|tsx|py|ps1|psm1|bat|cmd|sh|c|h|cpp|hpp|cs|java|kt|go|rs|rb|php|lua|sql|ini|cfg|conf|toml|ya?ml|log|srt|tex)$/i;

/** A file's text (Word files too), from `from` (a character), with line numbers when asked. */
function read(file, { from = 0, numbered = false } = {}) {
  const st = fs.statSync(file);
  if (st.isDirectory()) throw new Error('that is a folder: use list_folder');
  let text;
  if (/\.docx$/i.test(file)) text = docxText(fs.readFileSync(file));
  else if (TEXTY.test(file) || st.size < 2e6) {
    const buf = fs.readFileSync(file);
    if (buf.includes(0) && !TEXTY.test(file)) throw new Error('not a text file');
    text = buf.toString('utf8').replace(/^\uFEFF/, '');
  } else throw new Error('too big or not a text file');
  const total = text.length;
  let part = text.slice(from, from + READ_MAX);
  if (numbered) {
    const before = text.slice(0, from).split('\n').length;
    part = part.split('\n').map((l, i) => `${before + i}| ${l}`).join('\n');
  }
  return { text: part, total, more: from + READ_MAX < total ? from + READ_MAX : null };
}

/** Writes text (a .docx when the name says so). */
function write(file, content, { append = false } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (/\.docx$/i.test(file)) {
    const text = append && exists(file) ? `${docxText(fs.readFileSync(file))}\n${content}` : content;
    fs.writeFileSync(file, docx(text, path.parse(file).name));
  } else if (append) fs.appendFileSync(file, content);
  else fs.writeFileSync(file, content);
  return file;
}

/** Replaces `find` with `replace` in a text file (or a .docx's text): how many times. */
function edit(file, find, replace, { all = false } = {}) {
  if (!find) throw new Error('nothing to find');
  const word = /\.docx$/i.test(file);
  const text = word ? docxText(fs.readFileSync(file)) : fs.readFileSync(file, 'utf8');
  const count = text.split(find).length - 1;
  if (!count) return 0;
  const next = all ? text.split(find).join(replace) : text.replace(find, () => replace);
  if (word) fs.writeFileSync(file, docx(next, path.parse(file).name));
  else fs.writeFileSync(file, next);
  return all ? count : 1;
}

function list(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).slice(0, 200).map((d) => {
    let size = null;
    try { if (d.isFile()) size = fs.statSync(path.join(dir, d.name)).size; } catch { /* gone */ }
    return d.isDirectory() ? `${d.name}/` : `${d.name}${size !== null ? ` (${size < 1024 ? `${size} B` : `${Math.round(size / 1024)} KB`})` : ''}`;
  });
}

// --- code checks -----------------------------------------------------------------------------------

const run = (cmd, args, opts = {}) => new Promise((done) => {
  execFile(cmd, args, { windowsHide: true, timeout: 20000, maxBuffer: 1 << 20, ...opts }, (err, out, errOut) => done({ err, out: String(out || ''), errOut: String(errOut || '') }));
});

const LANGS = { js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', json: 'json', py: 'python', ps1: 'powershell', psm1: 'powershell', ts: 'typescript', tsx: 'typescript', html: 'html', htm: 'html', css: 'css' };

/**
 * A syntax check: { language, checker, ok, errors: [{ line, message }] }. JavaScript and JSON here, Python and
 * PowerShell with their own parsers when they're installed; other languages: checker 'none' (her brain reads it).
 */
async function check({ file = null, code = null, language = null } = {}) {
  const source = code ?? fs.readFileSync(file, 'utf8');
  const ext = (file ? path.extname(file).slice(1) : '').toLowerCase();
  const lang = (language || LANGS[ext] || '').toLowerCase();
  const result = (checker, errors) => ({ language: lang || 'unknown', checker, ok: !errors.length, errors: errors.slice(0, 30) });
  if (lang === 'html') {
    const errors=[];let scripts=0;
    const opens=[...source.matchAll(/<script\b[^>]*>/gi)];
    const blocks=[...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)];
    if(opens.length!==blocks.length)errors.push({line:null,message:'Незакрытый тег script: HTML или код обрезан.'});
    for(const block of blocks){
      if(/\bsrc\s*=/i.test(block[1])||/\btype\s*=\s*['"](?:application\/ld\+json|application\/json|text\/plain)['"]/i.test(block[1]))continue;
      scripts++;const checked=await check({code:block[2],language:'javascript'});
      for(const error of checked.errors)errors.push({line:error.line?source.slice(0,block.index).split('\n').length+error.line-1:null,message:error.message});
    }
    return {...result('HTML inline JavaScript (Node --check)',errors),scripts};
  }
  if (lang === 'json') {
    try { JSON.parse(source); return result('JSON.parse', []); } catch (err) {
      const at = Number(/position (\d+)/.exec(err.message)?.[1]);
      const line = Number(/line (\d+)/.exec(err.message)?.[1]) || (Number.isFinite(at) ? source.slice(0, at).split('\n').length : null);
      return result('JSON.parse', [{ line, message: err.message }]);
    }
  }
  if (lang === 'javascript') {
    // Node's own --check (her app's runtime run as Node), on a copy: .mjs for modules, .cjs for scripts
    const module = /^\s*(import|export)\s/m.test(source) || ext === 'mjs';
    const tmp = path.join(os.tmpdir(), `capri-check-${process.pid}.${module ? 'mjs' : 'cjs'}`);
    fs.writeFileSync(tmp, source);
    const r = await run(process.execPath, ['--check', tmp], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' } });
    fs.rmSync(tmp, { force: true });
    if (!r.err) return result('Node --check', []);
    const line = Number(new RegExp(`${tmp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}:(\\d+)`).exec(r.errOut)?.[1]) || null;
    const message = (/^(\w*Error: .*)$/m.exec(r.errOut)?.[1] || r.errOut.trim().split('\n').pop() || 'syntax error').trim();
    return result('Node --check', [{ line, message }]);
  }
  if (lang === 'python') {
    const tmp = path.join(os.tmpdir(), `capri-check-${process.pid}.py`);
    fs.writeFileSync(tmp, source);
    const script = 'import ast,sys\nsrc=open(sys.argv[1],encoding="utf-8").read()\ntry:\n ast.parse(src)\nexcept SyntaxError as e:\n print(f"{e.lineno}\\t{e.msg}")';
    for (const py of process.platform === 'win32' ? ['py', 'python'] : ['python3', 'python']) {
      const r = await run(py, ['-c', script, tmp]);
      if (r.err && r.err.code === 'ENOENT') continue;
      fs.rmSync(tmp, { force: true });
      const errors = r.out.trim() ? r.out.trim().split('\n').map((l) => { const [line, ...m] = l.split('\t'); return { line: Number(line) || null, message: m.join('\t') }; }) : [];
      return result('Python ast', errors);
    }
    fs.rmSync(tmp, { force: true });
    return result('none', []);
  }
  if (lang === 'powershell' && process.platform === 'win32') {
    const tmp = path.join(os.tmpdir(), `capri-check-${process.pid}.ps1`);
    fs.writeFileSync(tmp, `\uFEFF${source}`);
    const r = await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      `$e=$null; [void][System.Management.Automation.Language.Parser]::ParseFile('${tmp.replace(/'/g, "''")}',[ref]$null,[ref]$e); $e | % { "$($_.Extent.StartLineNumber)\`t$($_.Message)" }`]);
    fs.rmSync(tmp, { force: true });
    const errors = r.out.trim() ? r.out.trim().split(/\r?\n/).map((l) => { const [line, ...m] = l.split('\t'); return { line: Number(line) || null, message: m.join('\t') }; }) : [];
    return result('PowerShell parser', errors);
  }
  return result('none', []);
}

module.exports = { resolve, free, exists, read, write, edit, list, check, docx, docxText, zip, unzip, READ_MAX };
