'use strict';
const fetch = require('./network-fetch');

// Opening things when you ask her to (chat.js): an app from the Start menu (Store apps like Spotify
// included), a Steam or Epic game, your music (the media keys: pause, next…, so it works with
// Spotify and most players), a Spotify search, or a website. Windows only.

const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, execFile } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { app, shell } = require('electron');
const { powershell } = require('./apps');

const WIN = process.platform === 'win32';
// not things to open from a chat: uninstallers, help pages and the like
const SKIP = /uninstall|désinstaller|desinstalar|deinstall|readme|documentation|release notes|support center|website|manual/i;
const STEAM_SKIP = /redistributable|dedicated server|steamworks/i;
// words that don't tell apps apart ("Roblox Player" is "roblox", "AM Music" is "am")
const FILLER = new Set(['player', 'launcher', 'app', 'the', 'for', 'windows', 'desktop', 'client', 'x64', 'x86', 'beta', 'music', 'musique', 'media', 'audio', 'video', 'videos']);
const CACHE_MS = 10 * 60 * 1000; // installed apps hardly change

let cache = null; // { at, items }
let indexPending;

const plain = (text) => String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const words = (text) => plain(text).split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2);

// Everything she can open: [{ name, kind: 'app' | 'steam' | 'epic', id }]
async function launchables() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.items;
  if (!indexPending) indexPending = readLaunchables().finally(()=>{ indexPending = null; });
  return indexPending;
}
async function readLaunchables() {
  if (!WIN) return [];
  const items = [];
  const seen = new Set();
  const add = (item) => {
    const key = words(item.name).join(' ');
    if (!key || seen.has(key) || SKIP.test(item.name)) return;
    seen.add(key);
    items.push(item);
  };
  // games first: a game's own entry wins over a shortcut to it
  for (const game of [...steamGames(await steamRoot()), ...epicGames()]) add(game);
  // the Start menu's list is slow the first time (PowerShell starting cold): main.js asks for it early
  const out = await powershell('Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress', 45000).catch(() => null);
  try {
    for (const entry of [].concat(out ? JSON.parse(out) : [])) {
      const { Name, AppID } = entry || {};
      if (Name && AppID && !/^https?:/i.test(AppID)) add({ name: Name, kind: 'app', id: AppID });
    }
    if (out !== null) cache = { at: Date.now(), items };
  } catch {
    // Keep games available if the Start menu inventory could not be read.
  }
  return items;
}

function steamRoot() {
  return new Promise((resolve) => {
    execFile('reg.exe', ['query', 'HKCU\\Software\\Valve\\Steam', '/v', 'SteamPath'], { windowsHide: true, timeout: 5000 }, (err, out) => {
      const found = !err && /SteamPath\s+REG_SZ\s+(.+)/.exec(String(out))?.[1].trim();
      resolve(found ? path.normalize(found) : null);
    });
  });
}

// Steam's games, from the manifests in each of its libraries
function steamGames(root) {
  if (!root) return [];
  const libraries = new Set([root]);
  try {
    const vdf = fs.readFileSync(path.join(root, 'steamapps', 'libraryfolders.vdf'), 'utf8');
    for (const m of vdf.matchAll(/"path"\s+"([^"]+)"/g)) libraries.add(path.normalize(m[1].replace(/\\\\/g, '\\')));
  } catch {
    // one library, the main one
  }
  const games = [];
  for (const library of libraries) {
    let files = [];
    try {
      files = fs.readdirSync(path.join(library, 'steamapps')).filter((f) => /^appmanifest_\d+\.acf$/.test(f));
    } catch {
      continue;
    }
    for (const file of files) {
      try {
        const acf = fs.readFileSync(path.join(library, 'steamapps', file), 'utf8');
        const id = /"appid"\s+"(\d+)"/.exec(acf)?.[1];
        const name = /"name"\s+"([^"]+)"/.exec(acf)?.[1];
        const folder = /"installdir"\s+"([^"]+)"/.exec(acf)?.[1];
        if (id && name && !STEAM_SKIP.test(name)) games.push({ name, kind: 'steam', id,
          installLocation: folder ? path.join(library, 'steamapps', 'common', folder) : undefined });
      } catch {
        // a manifest being written: skip it
      }
    }
  }
  return games;
}

// Epic's games, from its launcher's manifests (not the Unreal Engine plugins it also keeps there)
function epicGames() {
  const epic = path.join(process.env.ProgramData || 'C:\\ProgramData', 'Epic');
  const dir = path.join(epic, 'EpicGamesLauncher', 'Data', 'Manifests');
  let files = [];
  try { files = fs.readdirSync(dir).filter(file => /\.item$/i.test(file)); }
  catch { /* the secondary inventory can still be present */ }
  const games = [];
  const known = new Set();
  const add = (name, namespace, catalog, artifact, installed, installLocation) => {
    if (![namespace, catalog, artifact].every(value => typeof value === 'string' && value.trim()) || namespace === 'ue') return;
    const id = `${namespace}:${catalog}:${artifact}`;
    if (known.has(id)) return;
    known.add(id);
    if (installed && typeof name === 'string' && name.trim()) games.push({ name, kind: 'epic', id, installLocation });
  };
  for (const file of files) {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8').replace(/^\uFEFF/, ''));
      add(m.DisplayName, m.CatalogNamespace, m.CatalogItemId, m.AppName, !m.bIsIncompleteInstall, m.InstallLocation);
    } catch {
      // not one of its manifests
    }
  }
  try {
    const file = path.join(epic, 'UnrealEngineLauncher', 'LauncherInstalled.dat');
    const { InstallationList } = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
    for (const entry of Array.isArray(InstallationList) ? InstallationList : []) {
      if (!entry || typeof entry.InstallLocation !== 'string' || !path.isAbsolute(entry.InstallLocation)) continue;
      if (!fs.statSync(entry.InstallLocation, { throwIfNoEntry: false })?.isDirectory()) continue;
      const { AppName, ArtifactId, NamespaceId, ItemId } = entry;
      add(AppName, NamespaceId, ItemId, ArtifactId || AppName, true, entry.InstallLocation);
    }
  } catch { /* Epic's secondary inventory is optional */ }
  return games;
}

// How a word sounds, written the same whatever the alphabet: what her ears wrote ("дискорд", "спотифай", "хром",
// "стим") meets the app's own name (Discord, Spotify, Chrome, Steam). Latin letters as said, vowels dropped,
// doubled letters once.
const RU = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e', ж: 'zh', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'k', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya' };
function sound(word) {
  const w = String(word).toLowerCase();
  const latin = /[a-z]/.test(w) && !/[а-яё]/.test(w);
  let s = [...w].map((c) => RU[c] ?? c).join('');
  if (latin) s = s.replace(/ch/g, 'k').replace(/ph/g, 'f'); // an English name: Chrome is "krome"
  s = s.replace(/ck/g, 'k').replace(/c/g, 'k').replace(/q/g, 'k').replace(/x/g, 'ks').replace(/w/g, 'v').replace(/z/g, 's').replace(/th/g, 't');
  return s.replace(/[aeiouy]/g, '').replace(/(.)\1+/g, '$1');
}

// written the way it sounds in Latin letters, nothing dropped ("обс" is obs)
const latinOf = (word) => [...String(word).toLowerCase()].map((c) => RU[c] ?? c).join('');

// what people call some apps, the way they say it
const NICKNAMES = [
  [/^(?:vs code|vscode|вскод|вс код|вижуал студио код)$/iu, 'visual studio code'],
  [/^(?:хром|гугл хром|хромчик)$/iu, 'google chrome'],
  [/^(?:файрфокс|фаерфокс|лиса)$/iu, 'mozilla firefox'],
  [/^(?:стим|стимчик)$/iu, 'steam'],
  [/^(?:обс|обска)$/iu, 'obs studio'],
  [/^(?:фотошоп|фотошопчик)$/iu, 'adobe photoshop'],
  [/(?<![\p{L}])(?:vs ?code|vs ?код|вс ?код|вскод|ви ?эс ?код|визуал студио код|vscode)(?![\p{L}])/giu, 'visual studio code'],
  [/(?<![\p{L}])(?:тг|телега|телегу)(?![\p{L}])/giu, 'telegram'], [/(?<![\p{L}])(?:дс|дискорд\S*)(?![\p{L}])/giu, 'discord'], [/(?<![\p{L}])(?:ютуб\S*|ютюб\S*)(?![\p{L}])/giu, 'youtube'],
  [/(?<![\p{L}])(?:фотошоп\S*)(?![\p{L}])/giu, 'photoshop'], [/(?<![\p{L}])(?:ворд\S*)(?![\p{L}])/giu, 'word'], [/(?<![\p{L}])(?:эксель\S*|ексель\S*)(?![\p{L}])/giu, 'excel'],
  [/(?<![\p{L}])(?:вотсап|ватсап|воцап)(?![\p{L}])/giu, 'whatsapp'], [/(?<![\p{L}])(?:майнкрафт\S*)(?![\p{L}])/giu, 'minecraft'], [/(?<![\p{L}])(?:эпик\S*)(?![\p{L}])/giu, 'epic games'],
];
const nicknamed = (text) => NICKNAMES.reduce((t, [re, to]) => t.replace(re, to), String(text));

// Letters spelled out by name, as her ears write them ("си эм ди" is cmd, "ви эс код" is vs code)
const LETTERS = { эй: 'a', би: 'b', си: 'c', ди: 'd', и: 'e', эф: 'f', джи: 'g', эйч: 'h', ай: 'i', джей: 'j', кей: 'k', эль: 'l', эл: 'l', эм: 'm', эн: 'n', оу: 'o', пи: 'p', кью: 'q', ар: 'r', эс: 's', ти: 't', ю: 'u', ви: 'v', дабл: 'w', экс: 'x', уай: 'y', зет: 'z', зи: 'z' };
function spelled(text) {
  const parts = String(text).toLowerCase().split(/[\s-]+/).filter(Boolean);
  let out = '';
  let run = '';
  for (const p of parts) {
    if (LETTERS[p] !== undefined) run += LETTERS[p];
    else { out += `${run.length >= 2 ? run : ''} ${p} `; run = ''; }
  }
  return `${out}${run.length >= 2 ? run : ''}`.replace(/\s+/g, ' ').trim();
}

// The one of `items` named in `text` (your message, or the name in her tag): all the words of its
// name in it, else at least half of them; the closest wins. null if nothing fits well enough.
// (v49) a name with a typo still found ("rerraria" → Terraria, "дискрод" → Discord): letters off by one (two in a long name)
function edits(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      low = Math.min(low, row[j]);
    }
    if (low > max) return max + 1;
    prev = row;
  }
  return prev[b.length];
}
const typo = (said, w) => w.length >= 5 && [...said].some((x) => x.length >= 5 && edits(x, w, w.length >= 8 ? 2 : 1) <= (w.length >= 8 ? 2 : 1));

function match(items, text) {
  text = nicknamed(bare(spelled(text)));
  const exact = words(text).join(' ');
  const named = items.find(item => words(item.name).join(' ') === exact);
  if (named) return named;
  const said = new Set(words(text));
  const heard = new Set(words(text).map(sound).filter((s) => s.length >= 3));
  const latin = new Set(words(text).map(latinOf));
  const joined = words(text).join('');
  let best = null;
  for (const item of items) {
    const all = words(item.name);
    const key = all.filter((w) => !FILLER.has(w));
    if (!key.length) key.push(...all); // a name made only of those ("Media Player"): all of it
    if (!key.length) continue;
    const hits = key.filter((w) => said.has(w) || (w.length >= 5 && joined.includes(w)) || (sound(w).length >= 3 && heard.has(sound(w))) || (w.length >= 3 && latin.has(w)) || typo(said, w));
    // a word of 3 letters or more, or all of a short name ("am" for AM Music)
    if (!(hits.some((w) => w.length >= 3) || hits.length === key.length) || hits.length / key.length < 0.5) continue;
    const rank = (hits.length / key.length) * 10 + hits.join('').length / 10;
    if (!best || rank > best.rank) best = { item, rank };
  }
  return best?.item || null;
}

// What's on your desktop (yours and the shared one): files, folders and shortcuts, by name.
function desktopItems() {
  // (v49) the Desktop OneDrive keeps (Windows moves it there when OneDrive backs it up) too, under either name
  const one = process.env.OneDrive || process.env.OneDriveConsumer || '';
  const dirs = [...new Set([app.getPath('desktop'), path.join(process.env.PUBLIC || 'C:\\Users\\Public', 'Desktop'),
    ...(one ? [path.join(one, 'Desktop'), path.join(one, 'Рабочий стол')] : []), path.join(os.homedir(), 'Desktop')])];
  const items = [];
  for (const dir of dirs) {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      if (e.name.startsWith('.') || /^desktop\.ini$/i.test(e.name)) continue;
      const folder = e.isDirectory();
      items.push({ name: folder ? e.name : e.name.replace(/\.[^.]+$/, ''), kind: folder ? 'folder' : 'file', id: path.join(dir, e.name) });
    }
  }
  return items;
}

// files that run something: never opened without a click, even named by you
const RUNS = /\.(exe|bat|cmd|ps1|vbs|vbe|js|jse|wsf|wsh|msi|msp|reg|scr|com|jar|hta|cpl|pif)$/i;
const risky = (item) => item?.kind === 'file' && RUNS.test(item.id);

// Folders asked for by what they are ("ouvre mes téléchargements", "open the file explorer").
const FOLDERS = [
  ['explorer', /explorateur|file explorer|\bexplorer\b|ce pc|this pc|explorador|проводник/i],
  ['recycle', /corbeille|recycle bin|\btrash\b|papelera|lixeira|корзин/i],
  ['downloads', /t[ée]l[ée]chargements?|downloads?|descargas|transfer[êe]ncias|загрузк/i],
  ['desktop', /\bbureau\b|\bdesktop\b|escritorio|[áa]rea de trabalho|рабоч\S* стол/i],
  ['documents', /\bdocuments?\b|documentos|документ/i],
  ['pictures', /\bimages\b|\bphotos\b|\bpictures\b|im[áa]genes|\bfotos\b|imagens|изображени|фото/i],
  ['music', /dossier (de )?musique|music folder|carpeta de m[úu]sica|pasta de m[úu]sica|папк\S* (с )?музык/i],
  ['videos', /\bvid[ée]os\b|v[íi]deos|видео/i],
];

function knownFolder(text) {
  const hit = FOLDERS.find(([, re]) => re.test(text));
  return hit ? { name: hit[0], kind: 'known', id: hit[0] } : null;
}

function spawnWindow(file, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true });
    child.once('error', reject);
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

async function openFilePath(file) {
  const error = await shell.openPath(file);
  if (error) throw new Error(error);
}

function openKnown(id) {
  if (id === 'explorer') return spawnWindow('explorer.exe', []);
  if (id === 'recycle') return spawnWindow('explorer.exe', ['shell:RecycleBinFolder']);
  return openFilePath(app.getPath(id));
}

// Windows' own programs, by the names people use for them (they're not in the Start menu under those, or at all):
// what to start. A console (cmd, PowerShell) gets a window of its own.
const SYSTEM = [
  [/^(cmd|cmd\.exe|цмд\S*|смд|кмд|цэмэдэ|сиэмди|си эм ди|командн\S* строк\S*|консол\S*|command prompt|invite de commandes|s[íi]mbolo del sistema|prompt de comando)$/, 'cmd.exe', 'Command Prompt'],
  [/^(powershell|power shell|п[оа]у?э?в?[еэ]р ?ш[еэ]лл?|пауэр ?ш[еэ]лл?|павер ?ш[еэ]лл?|повер ?ш[еэ]лл?)(\.exe)?$/, 'powershell.exe', 'PowerShell'],
  [/^(terminal|терминал|windows terminal|(?:виндовс|windows) терминал|wt)$/, 'wt.exe', 'Terminal', 'powershell.exe'],
  [/^(notepad|блокнот|bloc-notes|bloc de notas|bloco de notas)$/, 'notepad.exe', 'Notepad'],
  [/^(calc|calculator|калькулятор|calculatrice|calculadora)$/, 'calc.exe', 'Calculator'],
  [/^(paint|mspaint|паинт|пэйнт|пейнт)$/, 'mspaint.exe', 'Paint'],
  [/^(task ?manager|taskmgr|диспетчер задач|gestionnaire des t[âa]ches|administrador de tareas|gerenciador de tarefas)$/, 'taskmgr.exe', 'Task Manager'],
  [/^(control panel|control|панель управления|panneau de configuration|panel de control|painel de controle)$/, 'control.exe', 'Control Panel'],
  [/^(regedit|registry editor|редактор реестра|реестр)$/, 'regedit.exe', 'Registry Editor'],
  [/^(settings|параметры|параметры windows|настро[йи]ки|настро[йи]ки (?:windows|виндовс|винды|пк|компьютера|компа|системы)|paramètres|configuración|configurações)$/, 'ms-settings:', 'Settings'],
  [/^(snipping tool|ножницы|snip)$/, 'snippingtool.exe', 'Snipping Tool'],
  [/^(wordpad|write)$/, 'write.exe', 'WordPad'],
  [/^(microsoft store|store|магазин|магазин microsoft)$/, 'ms-windows-store:', 'Microsoft Store'],
  [/^(edge|microsoft edge|эдж)$/, 'msedge.exe', 'Microsoft Edge'],
  [/^(browser|браузер|navigateur|navegador)$/, 'https://www.google.com/', 'browser'],
  [/^(device manager|диспетчер устройств)$/, 'devmgmt.msc', 'Device Manager'],
  [/^(services|службы)$/, 'services.msc', 'Services'],
  [/^(resource monitor|монитор ресурсов)$/, 'resmon.exe', 'Resource Monitor'],
];
// the asking words around a name ("открой мне …", "open …"), as plain() leaves them (й comes out as и)
const ASKING = new RegExp(`^(?:(?:${['капри', 'capri', 'пожалуйста', 'please', 'можешь', 'можете', 'можно', 'могла бы', 'could you', 'can you', 'плиз', 'давай', 'быстро'].map(plain).join('|')})[\\s,]+)*(?:${['открой', 'открыть', 'откры', 'запусти', 'запустить', 'включи', 'включить', 'вруби', 'покажи', 'open', 'launch', 'start', 'run', 'ouvre', 'lance', 'abre', 'abra'].map(plain).join('|')})\\s+(?:мне\\s+|me\\s+|пожалуйста\\s+|please\\s+)?`);
const bare = (text) => plain(text).trim().replace(/^[\s,]+/, '').replace(ASKING, '').replace(/[\s,]*(?:пожалу[йи]ста|please|плиз)?[.!?,\s]*$/, '').trim();

function systemApp(text) {
  const said = bare(spelled(text));
  const hit = SYSTEM.find(([re]) => re.test(said) || re.test(said.replace(/и/g, 'й')));
  return hit ? { name: hit[2], kind: 'system', id: hit[1], fallback: hit[3] || null } : null;
}

// A program anywhere on the PATH or registered with Windows ("App Paths": chrome, code, obs64…), by its file name
async function onPath(text) {
  const said = bare(text).replace(/\.exe$/, '');
  if (!WIN || !/^[\w.+-]{2,40}$/.test(said)) return null;
  const out = await powershell(`$n = '${said.replace(/'/g, "''")}'; $c = Get-Command "$n.exe" -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1; if ($c) { $c.Source } else { foreach ($k in 'HKCU:','HKLM:') { $p = Get-ItemProperty "$k\\Software\\Microsoft\\Windows\\CurrentVersion\\App Paths\\$n.exe" -ErrorAction SilentlyContinue; if ($p) { $p.'(default)'; break } } }`, 8000).catch(() => '');
  const file = String(out || '').trim().split(/\r?\n/)[0];
  return file && fs.existsSync(file) ? { name: path.basename(file, path.extname(file)), kind: 'path', id: file } : null;
}

// Starts it the way Win+R would: a console in its own window, an .msc or ms-settings: by Windows itself.
function startSystem(target) {
  return new Promise((resolve, reject) => {
    execFile('cmd.exe', ['/d', '/c', 'start', '""', target], { windowsHide: true, timeout: 5000 }, error => {
      if (error) reject(error);
      else resolve();
    });
  });
}

// What you asked to open: an app or a game, something on your desktop, else a folder by what it is.
async function find(text) {
  // Windows' own first (instant, no waiting for the Start menu's list), then your apps and games, a folder, a program,
  // and then (v49) a file of yours anywhere on the PC by its name: "открой резюме" → Рабочий стол\Резюме Лунев.docx
  const system = systemApp(text);
  if (system) return system;
  const installed = await launchables();
  return match([...installed.filter(item => item.kind !== 'app'), ...desktopItems(), ...installed.filter(item => item.kind === 'app')], text)
    || knownFolder(text) || await onPath(text) || await fromIndex(text) || await fromFiles(text);
}

// (v49) A file by its name, anywhere her index of the PC has it (everything.js): every word you said is in its name
// (Russian endings forgiven: "резюме лунева" finds "Резюме Лунев"), your own folders first (Desktop, Documents,
// Downloads), the newest on a tie. Never a program or a script (those go behind a button or not at all).
const DOC_SKIP = /\.(?:exe|lnk|bat|cmd|ps1|vbs|js|msi|dll|sys|tmp|log|ini|dat|db|lock|part)$/i;
async function fromFiles(text) {
  const said = words(nicknamed(spelled(text))).filter((w) => !FILLER.has(w) && !COMMAND_WORDS.has(w) && !FILE_WORDS.has(w));
  if (!said.length) return null;
  const stems = said.map((w) => (w.length >= 6 ? w.slice(0, -2) : w.length >= 5 ? w.slice(0, -1) : w));
  let index;
  try { index = require('./everything'); } catch { return null; }
  // the index keeps names as they are ("й", "ё"): asked with the words as said, compared after both are made plain
  const raw = String(nicknamed(spelled(text))).toLowerCase().replace(/ё/g, 'е').split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 2 && said.includes(plain(w)));
  const query = (raw.length ? raw : said).map((w) => (w.length >= 6 ? w.slice(0, -2) : w.length >= 5 ? w.slice(0, -1) : w)).join(' ');
  const found = (await index.search(query, { limit: 80 }).catch(() => [])) || [];
  const home = plain(os.homedir());
  const mine = /\\(?:desktop|рабочий стол|documents|документы|downloads|загрузки|onedrive)\\/i;
  let best = null;
  for (const f of found) {
    if (DOC_SKIP.test(f.name) || SYSTEM_PLACE.test(f.path) || /\\appdata\\/i.test(f.path)) continue;
    const name = plain(f.name.replace(/\.[^.]+$/, ''));
    if (!stems.every((st) => name.includes(st))) continue;
    let mtime = 0;
    try { mtime = fs.statSync(f.path).mtimeMs; } catch { continue; }
    const score = (mine.test(f.path) ? 40 : 0) + (plain(f.path).startsWith(home) ? 15 : 0) + (/\\(?:desktop|рабочий стол)\\[^\\]+$/i.test(f.path) ? 20 : 0)
      - Math.max(0, name.length - stems.join(' ').length) / 4 + mtime / 1e13;
    if (!best || score > best.score) best = { score, item: { name: f.name, kind: 'path', id: f.path } };
  }
  return best?.item || null;
}
const FILE_WORDS = new Set(['файл', 'файлик', 'документ', 'док', 'file', 'document', 'мой', 'моё', 'мое', 'мою', 'свой', 'свое', 'своё', 'свою', 'тот', 'этот'].map((w) => plain(w)));

// (v48) Not in the Start menu, not on the Desktop (a portable program, a game unpacked into D:\Games, a launcher with
// no shortcut): her index of every file on the PC (everything.js, the same one as her magnifier) — a shortcut or a
// program whose name is what you said ("next gen up" → NextGenUp.exe), never an installer, an uninstaller or a helper.
const NOT_LAUNCHABLE = /unins|uninstall|setup|install|update|updater|crash|report|helper|vc_?redist|dxsetup|dotnet|redist|elevat|service|svc|daemon|bootstrap|notification|unitycrash|ue4prereq/i;
const SYSTEM_PLACE = /\\(?:windows|winsxs|\$recycle\.bin|programdata\\package cache|appdata\\local\\temp|node_modules|steamapps\\common\\steamworks)\\/i;
const COMMAND_WORDS = new Set(['открой', 'открыть', 'запусти', 'запустить', 'включи', 'зайди', 'open', 'launch', 'start', 'run', 'игру', 'игра', 'программу', 'программа', 'приложение', 'капри', 'capri', 'пожалуйста', 'please', 'мне', 'на', 'пк'].map(plain));
async function fromIndex(text) {
  const said = words(nicknamed(spelled(text))).filter((w) => !FILLER.has(w) && !COMMAND_WORDS.has(w));
  if (!said.length) return null;
  const joined = said.join('');
  let index;
  try { index = require('./everything'); } catch { return null; }
  const look = async (q) => (await index.search(q, { limit: 60, exts: ['lnk', 'exe'] }).catch(() => [])) || [];
  let found = await look(said.join(' '));
  if (!found.length && said.length > 1) found = await look(joined);
  const flat = (n) => plain(n).replace(/[^\p{L}\p{N}]+/gu, '');
  let best = null;
  for (const f of found) {
    const stem = f.name.replace(/\.(lnk|exe)$/i, '');
    if (NOT_LAUNCHABLE.test(stem) || SYSTEM_PLACE.test(f.path)) continue;
    const name = flat(stem);
    if (!name.includes(joined) && !said.every((w) => name.includes(w))) continue;
    const lnk = /\.lnk$/i.test(f.name);
    const score = (name === joined ? 50 : name.startsWith(joined) ? 25 : 0) + (lnk && /start menu|главное меню|desktop|рабочий стол/i.test(f.path) ? 30 : lnk ? 15 : 10)
      - Math.max(0, name.length - joined.length) - f.path.length / 40;
    if (!best || score > best.score) best = { score, item: { name: stem, kind: 'path', id: f.path } };
  }
  return best?.item || null;
}

// Opens one of them (only something she listed herself): a Start menu app through its AppsFolder
// entry (desktop and Store apps alike), a game through its launcher's link, a file or folder from
// your desktop, a folder by what it is.
async function dispatchLaunch({ kind, id } = {}) {
  if (kind === 'known') {
    if (!FOLDERS.some(([key]) => key === id)) throw new Error('not found');
    await openKnown(id);
    return undefined;
  }
  if (kind === 'system') {
    const known = SYSTEM.find(([, target]) => target === id);
    if (!known) throw new Error('not found');
    // Windows Terminal isn't on every PC: PowerShell then
    const wt = id === 'wt.exe' && !fs.existsSync(path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WindowsApps', 'wt.exe'));
    if (known[2] === 'browser') await require('./browser-routing').launch();
    else if (/^https?:/.test(id)) await require('./browser-routing').open(id);
    else await startSystem(wt ? known[3] : id);
    return undefined;
  }
  if (kind === 'path') {
    if (!fs.existsSync(id)) throw new Error('not found');
    return openFilePath(id);
  }
  if (kind === 'file' || kind === 'folder') {
    if (!desktopItems().some((i) => i.id === id)) throw new Error('not found');
    return openFilePath(id);
  }
  const item = (await launchables()).find((i) => i.kind === kind && i.id === id);
  if (!item) throw new Error('not found');
  if (kind === 'steam') return shell.openExternal(`steam://rungameid/${id}`);
  if (kind === 'epic') {
    await shell.openExternal(`com.epicgames.launcher://apps/${encodeURIComponent(id)}?action=launch&silent=true`);
    return { status: 'launchRequested' };
  }
  return spawnWindow('explorer.exe', [`shell:AppsFolder\\${id}`]);
}

// Match running software against a validated launch target. An accepted shell
// request alone cannot establish that the application actually started.
async function runningTarget(item) {
  const quote = value => String(value).replace(/'/g, "''");
  let condition;
  if (item.installLocation && path.isAbsolute(item.installLocation)) {
    const prefix = path.resolve(item.installLocation).replace(/[\\/]+$/, '') + path.sep;
    condition = `$_.Path -and $_.Path.StartsWith('${quote(prefix)}', [StringComparison]::OrdinalIgnoreCase)`;
  } else if (['path','file'].includes(item.kind) && /\.exe$/i.test(item.id)) {
    condition = `$_.Path -eq '${quote(path.resolve(item.id))}'`;
  } else if (item.kind === 'system' && /\.exe$/i.test(item.id)) {
    condition = `$_.ProcessName -eq '${quote(path.basename(item.id, '.exe'))}'`;
  } else if (item.kind === 'app') {
    // Exact process/description matches also cover apps whose Start menu ID is
    // a shortcut or AppUserModelID. Avoid fuzzy names of unrelated programs.
    const name = quote(item.name);
    condition = `$_.MainWindowHandle -ne 0 -and ($_.ProcessName -eq '${name}' -or $_.Description -eq '${name}')`;
  } else return null;
  try {
    const result = await powershell(`@(Get-Process | Where-Object { ${condition} }).Count`, 10000);
    const count = String(result).trim();
    return /^\d+$/.test(count) ? Number(count) > 0 : null;
  } catch { return null; }
}

let onOpening;
function observeOpening(listener) { onOpening = listener; }

async function launch(target = {}) {
  const { kind, id } = target;
  // Inventory metadata is authoritative, including paths used for observation.
  let item = target;
  if (['app','steam','epic'].includes(kind)) {
    item = (await launchables()).find(entry => entry.kind === kind && entry.id === id);
  } else if (kind === 'system') {
    const entry = SYSTEM.find(([, targetId]) => targetId === id);
    item = entry && { kind, id, name: entry[2] };
  }
  if (!item) throw new Error('not found');
  const before = await runningTarget(item);
  if (before && ['steam','epic'].includes(kind)) return { status: 'alreadyRunning' };
  const opened = onOpening?.();
  await dispatchLaunch(target);
  opened?.();
  if (before) return { status: 'alreadyRunning' };
  const after = await runningTarget(item);
  return { status: after ? 'running' : 'launchRequested' };
}

// The media keys, as if pressed on the keyboard: whatever plays music (Spotify, a browser…) reacts.
// Play and pause are the same key; the volume moves a few steps at a time. Sent as keys (their virtual
// key codes), not typed: typed, they come out as "³" or "°" on a German keyboard.
const MEDIA = { pause: [0xb3, 1], play: [0xb3, 1], next: [0xb0, 1], previous: [0xb1, 1], volup: [0xaf, 5], voldown: [0xae, 5], mute: [0xad, 1] };
const KEY_DOWN = 1; // KEYEVENTF_EXTENDEDKEY
const KEY_UP = 3;   // ...and KEYEVENTF_KEYUP

async function media(action) {
  if (['play', 'pause', 'next', 'previous'].includes(action)) {
    const browser = require('./browser');
    const session = await browser.mediaSession?.();
    if (session?.hasMedia && await browser.controlPlayback?.(action)) return true;
  }
  if (!WIN || !MEDIA[action]) return false;
  const [key, times] = MEDIA[action];
  return powershell(
    'if (-not (\'Capri.Keys\' -as [type])) { Add-Type -Namespace Capri -Name Keys -MemberDefinition \'[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);\' }; '
    + `1..${times} | ForEach-Object { [Capri.Keys]::keybd_event(${key}, 0, ${KEY_DOWN}, [UIntPtr]::Zero); [Capri.Keys]::keybd_event(${key}, 0, ${KEY_UP}, [UIntPtr]::Zero) }`,
  ).then(() => true, () => false);
}

async function resumeMusic() {
  const browser = require('./browser');
  const internal = await browser.mediaSession?.();
  if (internal?.playing) return { ok: true, alreadyPlaying: true };
  const current = await require('./music').now();
  if (current?.playing) return { ok: true, alreadyPlaying: true };
  if (internal?.canPlay && await browser.controlPlayback('play')) return { ok: true };
  if (!current) return { ok: false, needsMusic: true };
  return { ok: Boolean(await media('play')) };
}

// A Spotify search for it: in the app if it's installed, else on the web.
async function music(query) {
  const q = String(query || '').trim().slice(0, 200);
  if (!q) return false;
  await require('./browser-routing').open(`https://open.spotify.com/search/${encodeURIComponent(q)}`);
  return true;
}

// Only a matching YouTube recording gets an autoplay URL.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';

async function youtube(query, signal, options = {}) {
  const { backgroundRecording, musicSelection, selectMusicMix, songRequest, videoCandidates, selectVideo, youtubeId } = require('./song-request');
  signal?.throwIfAborted();
  const id = youtubeId(query);
  if (id) return openRecording({ id }, signal, options);
  const background = backgroundRecording(query);
  if (background) return openRecording(background, signal, options);
  const request = songRequest(query);
  const selection = musicSelection(query);
  const q = (selection?.query || request.query).slice(0, 400);
  if (!q) return null;
  const search = `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`;
  const unavailable = { matched: false, reason: 'unavailable' };
  const canOpenResults = selection || !request.artist || options.autoplay === false;
  const openResults = async () => {
    const url = await openBrowser(search, options.destination, signal);
    return url ? { searchOpened: true, query: q, url } : unavailable;
  };
  let html;
  signal?.throwIfAborted();
  try {
    if (require('./config').load().browserOnlySearch === true) {
      html = (await require('./browser-window').readPage(search, { html: true })).html;
    } else {
      const deadline = AbortSignal.timeout(8000);
      const res = await fetch(search, {
        headers: { 'user-agent': UA, 'accept-language': 'en', cookie: 'CONSENT=YES+1; SOCS=CAI' },
        signal: signal ? AbortSignal.any([signal, deadline]) : deadline,
      });
      if (res.ok === false) return canOpenResults ? openResults() : unavailable;
      html = await res.text();
    }
  } catch {
    signal?.throwIfAborted();
    return canOpenResults ? openResults() : unavailable;
  }
  signal?.throwIfAborted();
  const candidates = videoCandidates(html);
  const video = selection ? selectMusicMix(selection, candidates) : selectVideo(request, candidates);
  if (!video && canOpenResults) return openResults();
  if (!video) return { matched: false, reason: 'no_match', artistRequested: Boolean(request.artist) };
  return openRecording(video, signal, options);
}

async function openBrowser(url, destination = 'preferred', signal) {
  signal?.throwIfAborted();
  const target = siteUrl(url);
  if (!target || target.username || target.password) return '';
  try {
    if (blocked(target.href)) return '';
    return await require('./browser-routing').open(target.href, { signal });
  } catch {
    signal?.throwIfAborted();
    return '';
  }
}

async function openRecording(video, signal, { destination, autoplay = true } = {}) {
  const url = `https://www.youtube.com/watch?v=${video.id}${autoplay ? '&autoplay=1' : ''}`;
  const opened = await openBrowser(url, destination, signal);
  return require('./song-request').youtubeId(opened) === video.id
    ? { title: video.title, artist: video.artist, matched: true, url: opened }
    : { matched: false, reason: 'unavailable' };
}

// A Roblox game by its name ("steal a brain rot"): the first one Roblox's own search gives, started
// straight in the Roblox app through its roblox:// link, or its page in the browser without the app.
// { name, app } of what it started, { name: null } if Roblox found nothing.
async function roblox(query) {
  const q = String(query || '').trim().slice(0, 100);
  if (!q) return null;
  let game = null;
  try {
    const url = `https://apis.roblox.com/search-api/omni-search?searchQuery=${encodeURIComponent(q)}&pageType=all&sessionId=${randomUUID()}`;
    const res = await fetch(url, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
    const body = await res.json();
    game = (body.searchResults || []).filter((r) => r.contentGroupType === 'Game').flatMap((r) => r.contents || [])[0] || null;
  } catch {
    return null;
  }
  if (!game?.rootPlaceId) return { name: null };
  const installed = Boolean(app.getApplicationNameForProtocol('roblox://'));
  if(installed)await shell.openExternal(`roblox://experiences/start?placeId=${game.rootPlaceId}`);
  else await require('./browser-routing').open(`https://www.roblox.com/games/${game.rootPlaceId}`);
  // "[💀] Steal a Brainrot" is "Steal a Brainrot"
  const name = String(game.name).replace(/\[[^\]]*\]\s*/g, '').replace(/[\p{Extended_Pictographic}️]/gu, '').trim();
  return { name: name || game.name, app: installed };
}

// A website: http or https, with a real host name.
function siteUrl(address) {
  try {
    const url = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`);
    return ['http:', 'https:'].includes(url.protocol) && url.hostname.includes('.') ? url : null;
  } catch {
    return null;
  }
}

// sites she never opens (you asked her not to)
const BLOCKED_SITES = /rule\s*-?\s*34|r34|рул\s*-?\s*(?:34|тридцать\s+четыре)/i;
const blocked = (s) => BLOCKED_SITES.test(String(s || '')) || BLOCKED_SITES.test(decodeURIComponent(String(s || '').replace(/\+/g, ' ')));

async function site(address) {
  if (blocked(address)) return false;
  const url = siteUrl(String(address || '').trim());
  if (!url) return false;
  await require('./browser-routing').open(url.toString());
  return true;
}

module.exports = { observeOpening, blocked, sound, spelled, systemApp, launchables, match, find, fromIndex, fromFiles, launch, media, resumeMusic, music, youtube, openBrowser, roblox, site, siteUrl, risky };
