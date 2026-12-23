import { attachmentContext } from './attachment-context.mjs';
import { voiceTag, spokenReply, explicitReadAloud } from './reply-presentation.mjs';
import { memoryCapture } from './memory-capture.mjs';
import { youtubeHome } from './site-target.mjs';
// Talking to her: you type in her panel, and a model (setup.js picks which) answers as her, in
// writing. The replies are AI-generated, and the panel says so on every chat.
// She can do a few things on your PC when you ask (Windows): open an app or a game, play music or
// control what's playing, open a website, close an app. She spots what you want in what you wrote,
// or the model asks for it with a tag in its answer. Music right away; an app you named yourself
// right away; anything only the model asked for, a website, and closing an app behind a button.

import { DIALOG_STYLES, selectedRole, selectedCharacter, expressiveStyle, deliveryRules, effortRules, imageRules } from './role.js';
import { pickLine as pick, fmt } from './util.js';
import { parseReminder, parseWhen, clock } from './reminders.js';
import { findAppKey } from './appkeys.js';
import { wrongLayout } from './layout.js';
import { feelOf, faceOf, isInterjection, forVoice } from './speech.js';
import { moodNote, replyFeeling, inferEmotion } from './mood-behavior.js';
import { stopRequest } from './hear.js';

const REMEMBER = 20; // messages she has in mind when answering, unless set otherwise (Settings › Her memory)
const MSG_MAX = 1500; // characters of one older message she gets (a long one is cut, the latest never)
const lineText = (lines, vars) => fmt(Array.isArray(lines) ? pick(lines) : lines, vars);
// "yes, do it" to something she offered: "давай", "да", "ок", "go ahead"… (alone or nearly)
export const AGREE = /^\s*(?:ну\s+)?(?:давай(?:те)?|да(?:вай)?|ага|угу|ок(?:ей)?|окей|ok(?:ay)?|конечно|хорошо|ладно|валяй|сделай(?:\s+(?:это|его|её|ее))?|делай|го+|погнали|поехали|можно|yes|yeah|yep|sure|go(?:\s+ahead)?|do\s+it|please|пожалуйста|оui|si|sí|sim|vas-y)(?![\p{L}\p{N}])[\s!.,)]*(?:\p{L}+[\s!.,]*){0,3}$/iu;
const KEEP = 200;    // messages kept across restarts (memory.json), at least 3 times what she has in mind
// her language, where small models need it: how she says "we" (else it's in English), and the last line
// of her prompt, in that language (they drift into the English of everything above it)
// `now`: the same, said again right by your message (small models answer in the language of the
// conversation so far, English after a switch, whatever the top of her prompt says)
const IN_LANGUAGE = {
  fr: { we: '"on" or "nous" in French', last: 'Écris tout en français, sauf si l’utilisateur t’écrit dans une autre langue : alors dans la sienne. Seuls les mots d’argot de Night City restent en anglais, jamais une phrase entière.', now: 'Réponds en français, sauf si ce message est écrit dans une autre langue.' },
  en: { we: '', last: 'Write everything in English, unless the user writes to you in another language: then in theirs.', now: 'Answer in English, unless this message is written in another language.' },
  es: { we: '"nosotros" in Spanish', last: 'Escribe todo en español, salvo si el usuario te escribe en otro idioma: entonces en el suyo. Solo las palabras de jerga de Night City se quedan en inglés, nunca una frase entera.', now: 'Responde en español, salvo si este mensaje está escrito en otro idioma.' },
  pt: { we: '"a gente" or "nós" in Portuguese', last: 'Escreva tudo em português do Brasil, a não ser que o usuário te escreva em outra língua: aí, na dele. Só as gírias de Night City ficam em inglês, nunca uma frase inteira.', now: 'Responda em português do Brasil, a não ser que esta mensagem esteja escrita em outra língua.' },
  ru: { we: '"мы" in Russian', last: 'Отвечай естественным русским языком, кириллицей. Не пиши русские слова латиницей, транслитом или в неверной раскладке. Сохраняй оригинальное написание имён, ссылок, команд и кода. Если пользователь явно просит другой язык, используй его.', now: 'Ответь по-русски, кириллицей, без транслита. Неверная раскладка сообщения пользователя не задаёт язык ответа. Другой язык используй только по явной просьбе.' },
};
// Her "can I?" when her brain wants to do something risky on your PC (pctools.js), in her languages.
const ASK = {
  en: { question: '{text}', install: 'Install {text}?', uninstall: 'Uninstall {text}?', overwrite: 'Replace {text}?', edit: 'Change {text}?', delete: 'Send {text} to the Recycle Bin?', erase: 'Delete {text} for good (no Recycle Bin)?', empty_bin: 'Empty the Recycle Bin ({text})? It can’t be undone.', admin: 'Run this as administrator (Windows will ask too)?', control: 'Take over the mouse and keyboard: {text}?', fix: 'Fix: {text}?', command: 'Run this on your PC?', close: 'Close {text}?', power: '{text} the PC?', open: 'Open {text}?', yes: 'Yes, do it', no: 'No', said: 'Done what you asked.' },
  ru: { question: '{text}', install: 'Установить {text}?', uninstall: 'Удалить программу {text}?', overwrite: 'Заменить {text}?', edit: 'Изменить {text}?', delete: 'Удалить {text} в корзину?', erase: 'Удалить {text} навсегда (мимо корзины)?', empty_bin: 'Очистить корзину ({text})? Вернуть будет нельзя.', admin: 'Выполнить от администратора (Windows тоже спросит)?', control: 'Взять мышь и клавиатуру: {text}?', fix: 'Починить: {text}?', command: 'Выполнить это на твоём ПК?', close: 'Закрыть {text}?', power: 'Компьютер: {text}?', open: 'Открыть {text}?', yes: 'Да, делай', no: 'Нет', said: 'Сделано.' },
  fr: { question: '{text}', command: 'Je lance ça sur ton PC ?', close: 'Fermer {text} ?', power: '{text} le PC ?', open: 'Ouvrir {text} ?', yes: 'Oui, vas-y', no: 'Non', said: 'C’est fait.' },
  es: { question: '{text}', command: '¿Ejecuto esto en tu PC?', close: '¿Cierro {text}?', power: '¿{text} el PC?', open: '¿Abro {text}?', yes: 'Sí, hazlo', no: 'No', said: 'Hecho.' },
  pt: { question: '{text}', command: 'Rodo isto no seu PC?', close: 'Fecho {text}?', power: '{text} o PC?', open: 'Abro {text}?', yes: 'Sim, faça', no: 'Não', said: 'Feito.' },
};
const POWER_WORDS = {
  en: { lock: 'Lock', sleep: 'Sleep', restart: 'Restart', shutdown: 'Shut down' },
  ru: { lock: 'заблокировать', sleep: 'в сон', restart: 'перезагрузить', shutdown: 'выключить' },
  fr: { lock: 'Verrouiller', sleep: 'Mettre en veille', restart: 'Redémarrer', shutdown: 'Éteindre' },
  es: { lock: 'Bloquear', sleep: 'Suspender', restart: 'Reiniciar', shutdown: 'Apagar' },
  pt: { lock: 'Bloquear', sleep: 'Suspender', restart: 'Reiniciar', shutdown: 'Desligar' },
};
const LOADING_AFTER_MS = 5000;
const CLOSE_TAG = /\[\[\s*close\s*:?\s*([^\]]*)\]\]/i; // [[close: AM Music]] at the end of her answer
// "close", "shut down", "ferme", "quitte", "cierra", "fecha", "закрой"... in any of her languages
const CLOSE_ASK = /\b(close|shut|quit|kill|exit)|ferm|quitt|coupe|arr[êe]t|cierr|cerra|fech|закр|выключ/i;
// her other tags: [[open: Spotify]], [[music: Bad Bunny]], [[media: next]], [[site: youtube.com]]
const TAG = /\[\[\s*(open|music|media|site)\s*:\s*([^\]]*)\]\]/i;
// "open", "launch", "ouvre", "lance", "abre", "открой"... in any of her languages
// programs in and out, asked plainly ("скачай дискорд", "удали edge", "установи программу obs")
const POLITE = '(?:(?:капри|capri|пожалу[йи]ста|please|можешь|можно|давай|плиз|быстро|теперь|ещё|еще|can you|could you|now|hey)[\\s,]+)*';
const INSTALL_ASK = new RegExp(`^${POLITE}(?:скача[йт]ь?|загрузи(?:ть)?|установи(?:ть)?|постав(?:ь|ить)|инсталлируй|install|download|get me)\\s+(.{2,60})$`, 'iu');
const UNINSTALL_ASK = new RegExp(`^${POLITE}(?:удали(?:ть)?|снеси|снести|деинсталлируй|деинсталлировать|uninstall|remove|delete|get rid of|избавься от)\\s+(.{2,60})$`, 'iu');
// …but a file, a folder, a video, the bin: not a program
const NOT_PROGRAM = /файл|папк|корзин|мусор|временн|к[эе]ш|истори|\.\w{1,5}(?:\s|$)|[\\/:]|скрин|фото|картин|видео|музык|песн|трек|документ|текст|строк|слов|сообщени|напоминани|памят|рабоч\S* стол|загрузок|вирус|драйвер|обновлени|пароль|контакт|чат|(?<![\p{L}])(?:это|его|е[её]|их|всё|все)(?![\p{L}])|file|folder|video|photo|song|music|trash|bin|cache|history/iu;
// "поставь громкость 30", "поставь таймер": not installing anything
const NOT_INSTALL = /громкост|звук|будильник|таймер|напоминани|тем[уаы]|пауз|яркост|обо[ия]|фон|лайк|оценк|\d+\s*%|\d+$/i;
// a shell opened just to do the next step in it: the job shows its own console window
const SHELL_WORD = /cmd|цмд|смд|кмд|powershell|пауэр|павер|повер|терминал|terminal|командн|консол/i;
// the steps of one message: "открой cmd и в нём удали edge, потом поставь хром"
const STEP_SPLIT = /\s*[,;]\s*(?:(?:а|и)\s+)?(?:потом|затем|после этого|после чего)?\s*|\s+(?:а потом|и потом|и затем|после этого|после чего|and then|потом|затем|then|and|и|а)\s+/iu;
const IN_IT = /(?<![\p{L}])(?:в\s+н[её]м|в\s+ней|там|через\s+него|через\s+неё|in\s+it|there)(?![\p{L}])/giu;

// Russian typed in Latin letters ("otkroi nastroiki", "udali edge", "skachai diskord"): the Russian words put back in
// Cyrillic, the names left as they are, so it's read like Russian. Only when some words are plainly Russian.
const TRANSLIT_STEMS = /^(?:otkr|zapus|udal|skach|ustan|postav|nastr|paramet|gromk|zvuk|pauz|vkl|vykl|zakr|pokaz|naid|nayd|pozhal|mozhesh|mozhno|dava|potom|zatem|posle|papk|zagruz|raboch|stol|dokum|muzyk|sledu|predyd|snes|deinst|programm|prilozh|tsmd|komand|strok|dispetch|zadach|bloknot|kalkul|provodn|korzin|ochist|yarkost|uvedoml|obnovl|ekran|skrin|taimer|taymer|budil|napomn|sdela|vklyuch|vkluch|gde|chto|kak|pochemu|privet|spasib|horosh|khorosh|ladno|nem|nyom|diskord|telegu|telegram|hrom|khrom|edzh|ezh|stim|brauzer|kompyuter|komp|fail|fayl|faily|pomogi|proverb|prover|pochin|isprav|sozdai|sozday|napish|pechata|naberi|nazhmi|klikni|vyklyuchi|vyruby|vrubi|sdelai|prosto|seichas|seychas|tozhe|eshe|eshche|eshyo|ili|eto|vse|vsyo)/;
const TRANSLIT_SMALL = new Set(['i', 'v', 'na', 's', 'a', 'k', 'u', 'o', 'iz', 'po', 'za', 'do', 'ot', 'ne', 'mne', 'ya', 'ty', 'on', 'ona', 'ego', 'ee', 'eyo', 'ih', 'tam', 'tut', 'vo', 'so']);
const LATIN_TO_RU = [['shch', 'щ'], ['sch', 'щ'], ['yo', 'ё'], ['yu', 'ю'], ['ya', 'я'], ['zh', 'ж'], ['kh', 'х'], ['ch', 'ч'], ['sh', 'ш'], ['ts', 'ц'], ["'", 'ь'],
  ['a', 'а'], ['b', 'б'], ['v', 'в'], ['g', 'г'], ['d', 'д'], ['e', 'е'], ['z', 'з'], ['i', 'и'], ['j', 'й'], ['k', 'к'], ['l', 'л'], ['m', 'м'], ['n', 'н'], ['o', 'о'],
  ['p', 'п'], ['r', 'р'], ['s', 'с'], ['t', 'т'], ['u', 'у'], ['f', 'ф'], ['h', 'х'], ['c', 'ц'], ['y', 'ы'], ['w', 'в'], ['x', 'кс'], ['q', 'к']];
function ruWord(word) {
  let w = word.toLowerCase().replace(/([aeiouy])i(?=[^aeiouy]|$)/g, '$1j').replace(/([aeiou])y(?=[^aeiouy]|$)/g, '$1j');
  let out = '';
  while (w) {
    const [lat, ru] = LATIN_TO_RU.find(([l]) => w.startsWith(l)) || [w[0], w[0]];
    out += ru;
    w = w.slice(lat.length);
  }
  return out;
}
// for her brain: what a message in translit says, in Russian
function translitNote(text) {
  const ru = fromTranslit(text);
  return ru ? `The user typed Russian in Latin letters (translit): "${text}" means "${ru}". Read it as Russian and answer in Russian.` : '';
}
/** The message with its Russian words in Cyrillic, or null if it isn't Russian in Latin letters. */
export function fromTranslit(text) {
  if (/[а-яё]/i.test(text)) return null;
  const words = text.split(/(\s+|[,.!?;:]+)/);
  const russian = words.filter((w) => TRANSLIT_STEMS.test(w.toLowerCase()));
  if (!russian.length) return null;
  return words.map((w) => (/^[A-Za-z']+$/.test(w) && (TRANSLIT_STEMS.test(w.toLowerCase()) || TRANSLIT_SMALL.has(w.toLowerCase())) ? ruWord(w) : w)).join('');
}

// Automatic correction must never turn real Russian into Latin letters. Explicit
// layout conversion in the text editor remains available through switchLayout.
export function inputLayout(text) {
  if (/[а-яё]/i.test(text) || /https?:\/\/|www\.|`|[{}=]/i.test(text) || fromTranslit(text)) return null;
  const turned = wrongLayout(text);
  return turned?.to === 'ru' ? turned : null;
}

// a plain step, in her log: "open: открой цмд", "uninstall: edge", "pc: volume"
const stepName = (a) => `${a.kind}${a.what ? ` ${a.what}` : ''}${a.page ? ` ${a.page}` : ''}${a.name ? `: ${a.name}` : a.text ? `: ${a.text}` : a.song ? `: ${a.song}` : a.query ? `: ${a.query}` : ''}`;
// what is done at once even with her hands (plainCommand): the rest is hers to think about
const QUIET_KINDS = new Set(['media', 'appkey']);
const SURE_KINDS = new Set(['play', 'music', 'youtube', 'resumeMusic', 'appkey', 'kill', 'pc', 'media', 'remind', 'name', 'memo', 'shot', 'scroll', 'read']);
const QUICK_KINDS = new Set(['scroll', 'read', 'appkey', 'kill', 'install', 'uninstall', 'pc', 'media', 'open', 'shot', 'youtube', 'music', 'resumeMusic', 'web', 'files', 'roblox', 'play', 'remind', 'name', 'memo']);
// more than one thing asked ("открой cmd и удали…"): her brain, which does them all
const MORE_STEPS = /(?<![\p{L}])(?:и|а|потом|затем|после|then|and|et|puis|y|e)(?![\p{L}])/iu;
const OPEN_ASK = /\b(open|launch|start|run)\b|ouvr|lance|démarre|abre|abrir|inicia|ejecuta|executa|откр[оы]й|открыть|открою|запусти|запустить|вруби/i;
// (v75) "прокрути вниз", "пролистай страницу вверх", "в конец страницы": a page at a time, with her pointer
const SCROLL_ASK = /^(?:капри[,\s]+)?(?:пожалуйста[,\s]+)?(?:прокрути|пролистай|листай|скролль|скролл|scroll)\s*(?:страниц\p{L}*\s*)?(?:ещё\s+|еще\s+)?(вниз|вверх|наверх|down|up|в\s+конец|до\s+конца|в\s+начало|до\s+начала|to\s+the\s+(?:top|bottom)|top|bottom)?(?:\s+(?:на\s+)?(\d+)(?:\s+страниц\p{L}*)?)?[\s.!]*$/iu;
// "прочитай вслух …", "зачитай что на экране", "повтори": what she is given, or the screen, read aloud
const READ_ASK = /^(?:капри[,\s]+)?(?:пожалуйста[,\s]+)?(?:прочитай|прочти|зачитай|озвучь|повтори|read(?:\s+(?:this|it|out|aloud))?)(?:\s+(?:мне|это|вслух|ещё\s+раз|еще\s+раз|aloud|out\s+loud))*[\s:,-]*(.*)$/isu;
const NOT_READ = /файл|документ|книг|статью|статья|письм|почт|pdf|docx|\.[a-z0-9]{2,4}\b|тебе|поиск|команд|действи|всё\s+что|вс[её]\s+это/i;
// what to do with the music playing, said plainly (only when it's about music, or said in a few words)
const MEDIA_ASK = [
  ['play', /\b(resume|reprends|reanuda|retoma)\b|relance la musique|remets la musique|продолж|сними (?:с )?пауз|убери пауз|(?:включи|вруби|врубай)\s+обратно/i],
  ['pause', /\b(pause|pausa|pausar)\b|stop (the )?music|arrête la musique|пауз|(?:останови|стопни|тормозни|выключи|вырубай|выруби)\s+(?:\S+\s+)?(?:музык|песн|трек|видео|видос|ролик|клип|ютуб|спотиф)/i],
  ['next', /\b(next|skip|suivante?|siguiente|próxima|proxima)\b|passe (à )?la suivante|salta|pula|следующ|(?:^|\s)(?:скипни|скипай|скип|пропусти|далее|дальше|некст)(?:\s|$)|(?:переключи|смени|поменяй|давай)\s+(?:\S+\s+)?(?:музык|песн|трек|видео|видос|ролик|клип)|друг(?:ое|ую|ой)\s+(?:видео|видос|ролик|песн|трек|клип)/i],
  ['previous', /\b(previous|précédente?|anterior)\b|предыдущ|прошл\S*\s+(?:видео|видос|ролик|песн|трек|клип)|(?:верни|назад)\s+(?:\S+\s+)?(?:видео|видос|ролик|песн|трек|клип)/i],
  ['volup', /\b(louder|plus fort)\b|monte le son|turn (it )?up|sube el volumen|aumenta o volume|громче/i],
  ['voldown', /\b(quieter|moins fort)\b|baisse le son|turn (it )?down|baja el volumen|abaixa o volume|тише/i],
  ['mute', /\bmute\b|coupe le son|silencia|sem som|выключи звук/i],
];
const MUSIC_WORD = /musi|chanson|song|track|titre|morceau|spotify|canci|faixa|песн|музык|трек|мелоди/i;
// "put X on Spotify", "mets X sur Spotify", "pon X en Spotify", "coloca X no Spotify", "включи X в Spotify"
const SPOTIFY_ASK = /(?:play|put on|put|mets|joue|lance|écoute|pon|toca|reproduce|coloca|toque|включи|поставь)\s+(?:moi\s+|me\s+)?(.+?)\s+(?:on|sur|en|no|na|в)\s+spotify/i;
// a message that starts by opening something: what follows is a name, whatever words are in it
const OPENING = /^(?:(?:капри|capri|пожалуйста|please|можешь|можете|давай|can you|could you)[,\s]+)*(?:открой|открыть|откроешь|запусти|запустить|запустишь|зайди в|включи программу|включи приложение|ouvre|lance|abre|open|launch|start|run)\s+(\S.*)$/iu;
const PLAY_PREAMBLE = /^(?:давай\s+(?:поиграем|сыграем)|let['’]s\s+play)(?:[,.!?]+\s*|\s+)/iu;
// "next"/"previous" skip the track only when it's about music or video, or is all you said ("скипни", "дальше"):
// "давай проверим следующее обновление" is not a skip (it was)
const VIDEO_WORD = /видео|видос|ролик|клип|ютуб|youtube|спотиф|spotify|плейлист|альбом|video|playlist/i;
const mediaSure = (action, text, count) => MUSIC_WORD.test(text) || VIDEO_WORD.test(text) || count <= (action === 'next' || action === 'previous' ? 2 : 5);
const MEDIA_ACTIONS = new Set(MEDIA_ASK.map(([action]) => action));
// "mets Bohemian Rhapsody sur YouTube", "play Daft Punk on youtube"
const YOUTUBE_ASK = /(?:play|put on|put|mets|met|joue|lance|écoute|pon|toca|reproduce|coloca|bota|toque|включи|поставь)(?:[- ]moi|[- ]me|me)?\s+(.+?)\s+(?:on|sur|en|no|na|в)\s+youtube/i;
// "mets Bohemian Rhapsody", "joue-moi du Daft Punk", "play some Queen": a song, or a game to play
const PLAY_ASK = /^(?:capri,?\s+)?(?:mets|met|joue|play|put on|pon|toca|coloca|bota|toque|включи|поставь)(?:[- ]moi|[- ]me|me)?\s+(.{2,100})$/iu;
// "joue à Brawlhalla", "play the game…": a game, not a song
const GAME_ASK = /^(?:capri,?\s+)?(?:joue|play)\s+(?:à|au|aux|a|the game)\s/i;
// "du Daft Punk", "some Queen": who to play, without the "some"
const songOf = (s) => s
  .replace(/^(?:песню|трек|музыку)\s+/iu, '')
  .replace(/^(?:la |le |une? |the |some )?(?:musique|music|chanson|son|morceau|song|track|songs)\s+(?:de |d['’]|du |by |of )?/i, '')
  .replace(/^(?:(?:du|de la|de l['’]|des|de|some|un peu de|del|un poco de|algo de|um pouco de)\s+|d['’])/i, '')
  .replace(/\s+(?:on|sur|en|no|na|в)\s+youtube\s*$/i, '')
  .trim();
// "démarre YouTube et mets la musique de Daft Punk": the song asked for after an "and"
const PLAY_AFTER = /\s(?:et|and|y|e|и)\s+(?:mets|met|joue|play|put on|pon|toca|coloca|bota|включи|поставь|démarre|demarre|lance|start|launch|écoute|ecoute)(?:[- ]moi|[- ]me)?\s+(.{2,100})$/i;
// "lance la musique de Daft Punk", "start the song X": an app verb, but music right after it
const MUSIC_START = /^(?:capri,?\s+)?(?:lance|démarre|demarre|start|launch|écoute|ecoute|pon|toca)(?:[- ]moi|[- ]me)?\s+(?:la |le |une? |the |some )?(?:musique|music|chanson|son|morceau|song|track|canci[óo]n|m[úu]sica|песню|музыку)\s+(.{2,100})$/i;
// "mets ce que tu veux", "play whatever you want": she picks (her tag)
const HER_PICK = /tu veux|ton choix|surprends|you want|whatever|your (?:choice|favou?rite)|surprise me|quieras|tu elecci[óo]n|quiser|sua escolha|хочешь|на твой выбор|выбери сама|(?:сво[юйеё]|тво[юйеё])\s+любим\p{L}*/iu;
// what's left when it doesn't say which song ("mets de la musique", "play something")
const VAGUE_SONG = /^(?:(?:de\s+la|du|des|la|le|les|une?|some|a|any|the|un|algo\s+de|alguma|um|uma|любую|любой|какую-нибудь|что-нибудь)\s+)?(?:musique|music|son|sons|chanson|morceau|truc|quelque\s+chose|something|song|track|tunes?|m[úu]sica|canci[óo]n|algo|coisa|музыку|песню|трек|что-нибудь)?\s*[.!?]*$/iu;
// "trouve mon CV", "où est le pdf du contrat", "find my report", "найди файл…": her search verbs, and
// what makes it a file on your PC or a search on the web
const SEARCH_VERB = /(?:cherche|recherche|trouve|retrouve|où (?:est|sont)|search(?: for)?|find|look (?:for|up)|where(?:'s| is| are)|busca|encuentra|d[óo]nde est[áa]n?|procura|acha|onde est[áa]o?|найди|поищи|где)/i;
const FILE_WORD = /fichier|dossier|document|photo|image|vid[ée]o|\bpdf\b|\bfiles?\b|folder|archivo|carpeta|arquivo|pasta|файл|папк|\.\w{2,4}\b|sur mon (?:pc|ordi)|dans mes fichiers|on my (?:pc|computer)|en mi (?:pc|ordenador)|no meu (?:pc|computador)|на (?:компьютере|пк)/i;
const WEB_WORD = /google|internet|\ble web\b|the web|\bonline\b|en ligne|в интернете|в гугле/i;
// "fais une capture d'écran", "take a screenshot"
const SHOT_ASK = /capture d['’][ée]cran|screenshot|screen ?shot|captura de (?:pantalla|tela)|скриншот|снимок экрана/i;

// Your PC itself (system.js). One of its settings pages: a settings word, or an open verb, before it.
const SETTINGS_WORD = /param[eè]tres?|r[ée]glages?|settings|configuraci[oó]n|configura[çc][õo]es|ajustes|настройк/i;
const SETTINGS_PAGES = [
  ['startup', /автозагруз|автозапуск|\bstartup\b/i],
  ['taskbar', /панел[ьи] задач|taskbar/i],
  ['apps', /приложени|программ|\bapps\b|applications/i],
  ['privacy', /конфиденциальн|privacy/i],
  ['camera', /камер|webcam|camera/i],
  ['microphone', /микрофон|microphone/i],
  ['keyboard', /клавиатур|keyboard|typing/i],
  ['language', /язык|language|regi?on/i],
  ['time', /дат[аы] и врем|времени|\btime\b|date/i],
  ['accounts', /уч[её]тн|аккаунт|account/i],
  ['printers', /принтер|printer/i],
  ['personalization', /персонализ|personali[sz]/i],
  ['security', /защитник|безопасност|антивирус|defender|security/i],
  ['gaming', /игров|game ?bar|gaming/i],
  ['vpn', /\bvpn\b|впн/i],
  ['about', /о системе|характеристик|about (?:this )?pc|specs/i],
  ['bluetooth', /bluetooth/i],
  ['wifi', /wi-?fi|wlan/i],
  ['update', /mises? [àa] jour|\bupdates?\b|actualizaci|atualiza[çc]|обновлени/i],
  ['notifications', /notifications?|notificaci|notifica[çc]|уведомлен/i],
  ['background', /fond d['’][ée]cran|wallpaper|background|fondo de pantalla|papel de parede|обо(?:и|ев)\b/i],
  ['storage', /stockage|storage|almacenamiento|armazenamento|хранилищ/i],
  ['mouse', /souris|\bmouse\b|rat[oó]n|мыш/i],
  ['battery', /batterie|battery|bater[ií]a|батаре/i],
  ['power', /alimentation|\bpower\b|energ[ií]a|питани/i],
  ['display', /[ée]cran|display|pantalla|\btela\b|экран|дисплей/i],
  ['network', /r[ée]seau|network|(?<![\p{L}])rede?(?![\p{L}])|сет[ьи]/iu],
  ['sound', /\bson\b|\bsound\b|audio|sonido|\bsom\b|звук/i],
];
// what's left of it: asked as a question
const INFO_ASK = [
  ['battery', /batterie|battery|bater[ií]a|заряд|батаре/i],
  ['disk', /disque|\bdisk\b|\bdrive\b|stockage|storage|espace (?:libre|disque|restant)|de (?:la )?place|space left|free space|espacio|\bdisco\b|espa[çc]o|диск|места/i],
  ['ram', /\bram\b|m[ée]moire|memory|memoria|mem[óo]ria|памят|озу/i],
  ['ip', /\bip\b|айпи/i],
];
const QUESTION = /\?|combien|\bquel(?:le)?\b|c['’]est quoi|\breste\b|how much|how many|what(?:'s| is)|\bleft\b|cu[aá]nt|\bqu[eé]\b|quanto|\bqual\b|сколько|как(?:ой|ая|ое)|осталось/i;
// its sound: "mets le son à 30 %", "volume 50"; off and back on
const VOLUME_ASK = /(?:\bson\b|volume|\bsound\b|volumen|\bsom\b|звук|громкост\w*)\D{0,14}?(\d{1,3})\s*(?:%|pour ?cent|percent|por ?ciento|por ?cento|процент)?/i;
const VOLUME_DELTA_ASK = /(тише|убав(?:ь|и)|уменьши|снизь|громче|прибав(?:ь|и)|увеличь|подними|quieter|louder|turn (?:it )?(?:up|down))[\s\S]{0,20}?(?:на|by)?\s*(\d{1,3})\s*(?:%|процент(?:а|ов)?|percent)?/i;
const VOLUME_FOLLOWUP = /^\s*(?:на|до|к)\s*(\d{1,3})\s*(?:%|процент(?:а|ов)?)?\s*[.!?]*$/iu;
const VOLUME_CONTEXT = /(?:громкост\w*|volume|\bsound\b|\bson\b|\bsom\b|звук|\b(?:тише|громче)\b)/iu;
const MUTE_ASK = /coupe le son|mets? (?:le son )?en muet|\bmute\b|silencia|tira o som|sem som|выключи звук/i;
const UNMUTE_ASK = /remets? le son|r[ée]active le son|unmute|sound (?:back )?on|quita el silencio|activa el sonido|volta o som|liga o som|включи звук/i;
// a timer, counted down in her ticker
// how much she says (Settings › Her answers): the rule her brain gets
const LENGTH = {
  // (v83) said as counts: a small model keeps to "one or two sentences" only when it's that plain (and "normal" used to
  // say "don't cut short", which she read as "go on") — her answer's ceiling in tokens (main.js) backs each one up
  short: 'Answer in ONE or TWO short sentences, under 30 words in all. No preamble, no list, no follow-up offers.',
  normal: 'For ordinary chat answer in one or two natural spoken sentences. For a practical or complex request give a useful written answer with necessary explanations and steps, up to 500 words. No preamble or filler.',
  long: 'Give a detailed written answer with clear paragraphs or lists, within 900 words. Multi-page documents and extensive research belong in the separate large-task mode.',
};
const CHAT_IDLE_MS = 45 * 1000; // silence after which her chat closes
const TIMER_ASK = /minuteur|\btimer\b|temporizador|cron[oó]metro|таймер/i;
// Windows' snip of an area (not her own screenshot of all of it)
const SNIP_ASK = /capture (?:d['’])?une (?:zone|partie)|zone de l['’][ée]cran|\bsnip\b|(?:capture|screenshot|captura) (?:of |de )?(?:an? |una |uma |la |a )?(?:area|region|part|zona|[aá]rea|parte)|снимок области|область экрана/i;
// its windows: out of the way, back, or side by side
const TIDY_ASK = /range (?:mes|les|toutes les) fen[êe]tres|cache (?:mes|les|toutes les) fen[êe]tres|montre(?:-moi)? (?:le|mon) bureau|r[ée]duis (?:tout|toutes les fen[êe]tres)|tidy (?:up )?(?:my |the )?windows|minimi[sz]e (?:all|everything|my windows|the windows)|show (?:me )?(?:the |my )?desktop|ordena (?:mis |las )?ventanas|minimiza (?:todo|todas)|muestra el escritorio|organiza (?:minhas |as )?janelas|minimiza tudo|mostra a [áa]rea de trabalho|сверни (?:все|окна)|убери окна|покажи рабочий стол/i;
const UNTIDY_ASK = /(?:remets|ressors|rends-moi|rouvre) (?:mes|les) fen[êe]tres|(?:bring|put) (?:my |the )?windows back|restore (?:my |the )?windows|devu[ée]lve(?:me)? (?:mis |las )?ventanas|restaura (?:mis |las )?ventanas|volta (?:minhas |as )?janelas|traz (?:minhas |as )?janelas de volta|верни окна/i;
const PLACE_VERB = /^\s*(?:mets?|place|bouge|d[ée]place|put|move|snap|pon|coloca|mueve|bota|поставь|перемести|сдвинь)\s+/i;
const SIDE = [
  ['left', /\s*(?:[àa] |on the |to the |a la |na |[àa] la )?(?:gauche|left|izquierda|esquerda|слева|влево|налево)\b/i],
  ['right', /\s*(?:[àa] |on the |to the |a la |na |[àa] la )?(?:droite|right|derecha|direita|справа|вправо|направо)\b/i],
];
// dark or light
const DARK_ASK = /mode sombre|th[eè]me sombre|mode nuit|dark mode|dark theme|modo oscuro|tema oscuro|modo escuro|tema escuro|т[её]мн(?:ая|ую) тем|т[её]мный режим/i;
const LIGHT_ASK = /mode clair|th[eè]me clair|light mode|light theme|modo claro|tema claro|светл(?:ая|ую) тем|светлый режим/i;
// its power: always behind a button of hers but the cancel
const PC_WORD = /(?<![\p{L}])(?:pc|ordi\p{L}*|computer|ordenador|computador|компьютер\p{L}*|пк)(?![\p{L}])/iu;
const POWER_ASK = [
  ['cancel', /annule (?:l['’])?(?:extinction|arr[êe]t|red[ée]marrage)|cancel (?:the )?(?:shut ?down|restart)|cancela (?:el |o )?(?:apagado|desligamento|reinicio)|отмени (?:выключение|перезагрузку)/i],
  ['restart', /red[ée]marre|reboot|restart|reinicia|reinicie|перезагру/i],
  ['shutdown', /[ée]teins|shut ?down|turn off|power off|\bapaga\b|desliga|выключи/i],
  ['sleep', /\bveille\b|\bsleep\b|suspend|suspen[dc]|спящ/i],
  ['lock', /verrouill|\block\b|bloquea|bloqueia|заблокир/i],
];

// How long a timer is: "10 minutes", "1h30", "45 s" (else "dans une heure", as for a reminder).
function duration(text) {
  const hm = /(\d+)\s*h\s*(\d{1,2})\b/i.exec(text);
  if (hm) return (Number(hm[1]) * 60 + Number(hm[2])) * 60000;
  let ms = 0;
  for (const m of text.matchAll(/(\d+(?:[.,]\d+)?)\s*(h|heures?|hours?|horas?|час\p{L}*|min\p{L}*|m|мин\p{L}*|s|sec\p{L}*|seg\p{L}*|сек\p{L}*)(?![\p{L}])/giu)) {
    const unit = m[2].toLowerCase();
    ms += Number(m[1].replace(',', '.')) * (/^(?:h|час)/.test(unit) ? 3600000 : /^(?:m|мин)/.test(unit) ? 60000 : 1000);
  }
  if (ms) return ms;
  const when = parseWhen(text);
  return when ? Math.max(0, when.at - Date.now()) : 0;
}

// 1 h 30, 10 min, 45 s
function span(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}`;
}

// what's left, in her ticker: 9:59, 1:02:03
function left(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const two = (n) => String(n).padStart(2, '0');
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
}
// the words that aren't what to look for
const NOT_SEARCHED = new Set(('stp svp please pls peux tu can you could would puedes pode можешь moi me le la les l mon ma mes '
  + 'un une des du de d the my a an for of el mi mis o meu minha meus мой мою мои sur dans on in en no na на в pc ordi ordinateur '
  + 'computer ordenador computador компьютере fichier fichiers dossier dossiers document documents photo photos image images '
  + 'vidéo vidéos video videos file files folder folders archivo archivos carpeta carpetas arquivo arquivos pasta pastas файл '
  + 'файлы папка папку appelé appelée nommé called named llamado chamado qui s appelle est sont is are where où cherche recherche '
  + 'trouve retrouve search find look up busca encuentra procura acha найди поищи где dónde onde google internet web online ligne').split(' '));
// the kind of file asked for: "mon projet after effect" is a .aep
const FILE_TYPES = [
  [/after ?effects?/i, ['aep']], [/premi[eè]re/i, ['prproj']], [/photoshop|\bpsd\b/i, ['psd']], [/illustrator/i, ['ai']],
  [/blender/i, ['blend']], [/cinema ?4d|\bc4d\b/i, ['c4d']], [/fl ?studio/i, ['flp']], [/ableton/i, ['als']],
  [/\bword\b|\bdocx?\b/i, ['docx', 'doc']], [/excel|\bxlsx?\b|tableur|spreadsheet/i, ['xlsx', 'xls', 'csv']],
  [/powerpoint|\bpptx?\b|diapo|slides/i, ['pptx', 'ppt']], [/\bpdf\b/i, ['pdf']],
  [/vid[ée]os?\b|\bmp4\b|\bfilms?\b|v[íi]deo|видео/i, ['mp4', 'mov', 'mkv', 'avi', 'webm']],
  [/photos?\b|images?\b|\bpng\b|\bjpe?g\b|imagen|imagem|фото/i, ['png', 'jpg', 'jpeg', 'webp', 'heic']],
  [/musiques?\b|\bmp3\b|\baudio\b|\bsongs?\b|музык/i, ['mp3', 'wav', 'flac', 'm4a', 'ogg']],
  [/\bzip\b|\barchive|\brar\b|\b7z\b/i, ['zip', 'rar', '7z']],
];
const fileTypes = (text) => [...new Set(FILE_TYPES.filter(([re]) => re.test(text)).flatMap(([, exts]) => exts))];
// words that only say what kind of file it is, or what to do with it once found
const NOT_A_NAME = new Set(('and et y e и it ça ca lo la o open ouvre ouvrir ouvres abre abrir открой show montre affiche '
  + 'projet projets project projects proyecto projeto проект after effect effects premiere pro photoshop illustrator blender cinema '
  + '4d c4d fl studio ableton word excel powerpoint pdf mp4 mp3 png jpg jpeg zip rar 7z film films musique musiques music song songs '
  + 'audio présentation presentation diapo slides tableur spreadsheet dernier dernière derniers last latest récent récents recent '
  + 'nouveau new psd docx doc xlsx pptx').split(' '));
// "…and open the folder", "…et ouvre-le": what to do with what she found
const THEN_FOLDER = /(?:ouvre|ouvrir|open|show|montre|abre|abrir|открой|покажи)\s+(?:moi\s+)?(?:le |la |the |its |son |el |a |o )?(?:dossier|folder|carpeta|pasta|папку)/i;
const THEN_OPEN = /(?:et|and|y|e|и)\s+(?:l['’])?(?:ouvre|open|lance|abre|открой)(?:[- ](?:le|la|les)|\s+(?:it|them|lo|la|o|его|её))?\s*[.!?]*$/i;
const searched = (text) => text.replace(/^\s*capri[,!:]?\s+/i, '').toLowerCase().split(/[^\p{L}\p{N}.]+/u).filter((w) => w && !NOT_SEARCHED.has(w)).join(' ');
// a Roblox game by its name: "in my roblox play steal a brain rot", "lance grow a garden sur roblox"
const ROBLOX_VERB = /(?:^|\s)(?:play|joue(?:r)?(?: à| a)?|lance|launch|start|ouvre|open|mets|go to|va sur|juega(?: a)?|jogue|jogar|запусти|включи)\s+/gi;
function robloxGame(text) {
  if (!/roblox/i.test(text)) return null;
  let rest = null;
  for (const m of text.matchAll(ROBLOX_VERB)) rest = text.slice(m.index + m[0].length); // after the last verb
  if (!rest) return null;
  const name = rest
    .replace(/\s+(?:on|in|sur|dans|en|no|na|в)\s+(?:my\s+|mon\s+|mi\s+|meu\s+)?roblox\b.*$/i, '')
    .replace(/\broblox\b/ig, '')
    .replace(/^(?:à|a|au|to|le jeu|the game|un jeu|el juego|o jogo)\s+/i, '')
    .replace(/\s+(?:stp|svp|please|pls|por favor)\b.*$/i, '')
    .replace(/[\s.!?,]+$/, '')
    .trim();
  return name.length >= 2 ? name : null;
}
// "regarde mon écran", "tu vois quoi ?", "what's on my screen?", "что ты видишь?"
// "убей хром", "заверши процесс discord", "закрой стим через диспетчер": killed at once, like End task
const KILL_ASK = /^(?:капри[,\s]+)?(?:(?:убей|заверши|сними|прибей|кильни|грохни|выруби?|останови)\s+(?:процесс(?:ы)?\s+|задачу\s+|программу\s+)?(.+?)|(?:закрой|выключи|выруби?)\s+(.+?)\s+через\s+диспетчер(?:\s+задач)?|(?:kill|end task(?: for)?|force close|force quit)\s+(.+?))(?:\s+через\s+диспетчер(?:\s+задач)?)?[.!]*$/i;
// think of calling it. { task, game } or null.
// "исправь выделенный текст", "переведи выделенное", "сократи то, что я выделил, и вставь", "fix the selected text":
// her text panel (Ctrl+Alt+E) on what's selected in the window you were in. { mode, paste } or null
// her Night City slang: a spice, not every line ("преем" over and over was grating)
// (v46) how she sounds: her words are going to be read out by a voice, so she talks like a live person — interjections,
// feelings in the rhythm — and tags each answer with how she feels (speech.js): her face now, her voice's tone later.
const VOICE_RULE = [
  'Speak naturally in the language of the user. Follow the actual question and the thread of the conversation; a short social beat can be a short answer, while a complex task deserves a clear explanation.',
  'Let emotion affect word choice and rhythm only when the situation calls for it. Avoid habitual interjections, forced jokes, repeated catchphrases and a question at the end of every reply.',
  'Answer in actual words. Optionally add one hidden feeling tag such as [[feel: tease]] or [[feel: curious]] before the words. Never return only a tag, a sound or punctuation.',
].join(' ');
const SLANG_RULE = 'Slang: use a Night City word only now and then — most answers have none — and never the same one twice in a row. Never say "preem" / "преем" / "прем" at all; in Russian, Night City words are for flavour, not for every reply.';
// "исправь ошибки", "сделай текст короче", "переведи текст", "исправь раскладку", "исправь выделенное" — said or typed:
// the text selected in the window you were in, reworked and put back in its place (no panel). { mode } or null
const SELECTED = /выдел|selected|selection|highlighted/i;
const ABOUT_TEXT = /текст|ошибк|опечат|раскладк|орфограф|пунктуац|грамматик|выдел|selected|selection|\bthe text\b|\btypos?\b|\blayout\b/i;
const NOT_TEXT = /(?<![\p{L}])(?:код|скрипт|программ|функци|баг)|\bcode\b|script|файл|\bfile|сайт|в игре/iu;
const FIX_MODES = [
  ['layout', /раскладк|layout/i],
  ['translate', /перев[её]д|перевод|translate/i],
  ['short', /сократи|короче|ужми|shorten|shorter/i],
  ['polite', /вежлив|помягче|мягче|polite|nicer/i],
  ['better', /перепиш|понятн|улучш|красивее|rewrite|clearer|improve/i],
  ['fix', /исправ|поправ|провер|ошибк|опечат|орфограф|грамматик|пунктуац|fix|correct|proofread|check/i],
];
export function textFixAsked(text) {
  const t = String(text || '').trim();
  if (t.length > 160 || NOT_TEXT.test(t) || /экран|монитор|скрин|screen|display/iu.test(t)) return null;
  // without "выделенный" it has to be a short command about a text ("исправь ошибки", "сделай текст короче")
  if (!SELECTED.test(t) && (t.length > 50 || !ABOUT_TEXT.test(t))) return null;
  const hit = FIX_MODES.find(([, re]) => re.test(t));
  if (hit?.[0] === 'translate' && !/\b(?:paste|replace)\b|встав|замени/iu.test(t)) return null;
  return hit ? { mode: hit[0] } : null;
}
// "найди в интернете …", "поищи в браузере …", "загугли …", "найди … в гугле": the search opened in your browser, for real
// (her brain used to search quietly by itself and only say it had found something). The query, or null.
// Lenient on purpose: "Капри, можешь найти в интернете, сколько стоит …", "поищи пожалуйста в гугле …", "найди в инете …",
// "открой хром и найди …" (a comma, a "можешь" or a "пожалуйста" used to slip past it, and then her brain searched quietly).
const WEB_PLACE = /(?:^|[\s,])(?:в|во|по|через)\s+(?:интернет[еау]?|инет[еау]?|нет[еу]|сет[иь]|браузер[еау]?|гугл[еау]?|google|яндекс[еау]?|хром[еау]?|chrome|поисковик[еау]?|онлайн)(?=[\s,.!?:;]|$)|(?:^|[\s,])(?:онлайн|online|on (?:the )?(?:internet|web)|in (?:the |my )?browser|on google)(?=[\s,.!?:;]|$)/giu;
const WEB_LEAD = /^(?:(?:капри|capri|слушай|слышь|а|ну|давай|пожалуйста|плиз|please|быстро|можешь|можете|можешь ли|могла бы|не могла бы|ты можешь|ты не могла бы|можно|could you|can you|please)[\s,]+)+/iu;
const WEB_OPEN = /^(?:открой|запусти|зайди в|open)\s+(?:браузер|хром|chrome|гугл|google|яндекс|интернет|the browser|browser)\s*(?:,\s*)?(?:и|and|,)\s+/iu;
const OPEN_AND_FIND = /^(?:открой|open)\s+(?:и|and)\s+(?=(?:найди|поищи|find|search)(?![\p{L}]))/iu;
const WEB_VERB = /^(?:найди|найдите|найти|поищи|поищите|поискать|ищи|поиск|пробей|глянь|посмотри|загугли|погугли|гугли|загуглить|погуглить|search(?: for)?|look up|find|google)(?=[\s,:]|$)/iu;
const WEB_SELF = /^(?:загугли|погугли|гугли|загуглить|погуглить|google)$/iu; // these mean the browser on their own
export function webAsked(text) {
  let t = String(text || '').trim().replace(/[\s.!?]+$/u, '');
  if (!t || t.length > 200 || t.includes('\n')) return null;
  t = t.replace(WEB_LEAD, '');
  // "открой новости" / "open the news": opening a topical destination means
  // a web search, unlike "открой блокнот" or other local app names.
  const topicalOpen = /^(?:открой|открыть|зайди в|open|go to)\s+(?:мне\s+)?(?:новости|новост[ьея]|погоду|курс валют|the news|news|weather|headlines)(?:\s|$)/iu.test(t);
  if (topicalOpen) return t.replace(/^(?:открой|открыть|зайди в|open|go to)\s+(?:мне\s+)?/iu, '').trim();
  let opened = false;
  if (WEB_OPEN.test(t) || OPEN_AND_FIND.test(t)) {
    opened = true;
    t = t.replace(WEB_OPEN, '').replace(OPEN_AND_FIND, '').replace(WEB_LEAD, '');
  }
  const verb = WEB_VERB.exec(t);
  if (!verb) return null;
  WEB_PLACE.lastIndex = 0;
  if (!opened && !WEB_SELF.test(verb[0]) && !WEB_PLACE.test(t)) return null;
  let q = t.slice(verb[0].length).replace(WEB_PLACE, ' ');
  const thenOpen = /^(?:(.*?)\s+)?(?:и|and)\s+(?:открой|открыть|open)\s+(.+)$/iu.exec(q.trim());
  if (thenOpen && !/^(?:мне|его|её|ее|их|it|them|результаты|results)$/iu.test(thenOpen[2].trim())) q = thenOpen[2];
  q = q.replace(/^[\s,:—-]+/u, '').replace(/^(?:мне|нам|для меня|пожалуйста|плиз|please)[\s,]+/iu, '').replace(/^(?:мне|пожалуйста)[\s,]+/iu, '');
  q = q.replace(/[\s,]+(?:пожалуйста|плиз|please)$/iu, '').replace(/[\s,]+(?:и|and)\s+(?:открой|покажи|show|open)(?:\s+(?:мне|его|её|ее|их|it|them|результаты|results))?$/iu, '');
  q = q.replace(/^(?:про|о|об|информацию (?:о|про|об)|инфу (?:о|про|об)|info (?:on|about)|about)\s+/iu, '');
  q = q.replace(/\s{2,}/g, ' ').replace(/^[\s,:—-]+|[\s,:—-]+$/gu, '').trim();
  return q.length >= 2 ? q : null;
}
const LOOK_ASK = /что\s+(?:изображено\s+)?на\s+(?:(?:этом|этой)\s+)?(?:изображении|картинке|фото)|опиши\s+(?:это\s+)?(?:изображение|картинку|фото)|what(?:\x27s| is)\s+(?:in|on)\s+(?:(?:this|the)\s+)?(?:image|picture|photo)|regarde (?:mon|l['’]|ce que)|(?:jette|jeter) un (?:œil|oeil)|tu vois quoi|qu['’]est[- ]ce que tu vois|look at (?:my|the|this) screen|what(?:'s| is) on my screen|what do you see|take a look|mira (?:mi|la) pantalla|qu[ée] ves|olha (?:minha|a) tela|o que voc[êe] v[êe]|посмотри на (?:мой )?экран|(?:что ты видишь|что видишь|опиши что видишь)|(?:глянь|взгляни|посмотри) (?:на )?(?:мой )?(?:экран|монитор|скрин)|опи(?:ши|сыва|суш|шь|сать)\S*\s+(?:что\s+)?(?:(?:у меня|тут|там)\s+)?(?:на\s+)?(?:экран|монитор|скрин)|что (?:у меня |сейчас )?на (?:экране|мониторе)|describe (?:my|the|this) screen/i;
// what her tag needs to find in your message before it does anything: a small model tags answers about
// anything ("[[music: synthwave]]" under a film tip), and music and the media keys act right away
const LISTEN = /[ée]cout|listen|escuch|\bouv(ir|e)\b|слуша|playlist|album|\b(play|joue|mets|pon|toca|coloca)\b|включи|поставь/i;
const SOUND = /\b(sound|volume|volumen)\b|\b(le|du|au) son\b|\bo som\b|звук|громк/i; // not "son": "his" in French
const PLAY = /\bjou(er|e)\b|\bplay\b|jugar|juega|jogar|joga|играть|поигра/i;
const SITE = /\b(site|web|page|lien|link|url|enlace|p[aá]gina)|сайт|ссылк|\.(com|fr|org|net|io|gg|tv|be|ch|ca|es|br|pt|ru)\b/i;
// "appelle-moi Max", "call me Max", "llámame Max", "me chama de Max", "зови меня Макс"
const NAME_ASK = /(?:appelle[- ]moi|call me|my name is|je m['’]appelle|ll[aá]mame|me llamo|me cham[ae] de|meu nome [eé]|зови меня|меня зовут)\s+([\p{L}\p{N}'’-]{1,24})/iu;
// "souviens-toi que…", "remember that…", "recuerda que…", "lembra que…", "запомни, что…" (said first thing)
// sites asked for by name ("open youtube") when no app on the PC goes by it: the address is hers, not
// the model's, so it opens right away like an app you named
const SITES = {
  youtube: 'https://www.youtube.com', google: 'https://www.google.com', gmail: 'https://mail.google.com',
  twitch: 'https://www.twitch.tv', netflix: 'https://www.netflix.com', reddit: 'https://www.reddit.com',
  twitter: 'https://x.com', instagram: 'https://www.instagram.com', tiktok: 'https://www.tiktok.com',
  facebook: 'https://www.facebook.com', github: 'https://github.com', chatgpt: 'https://chatgpt.com',
  wikipedia: 'https://www.wikipedia.org', linkedin: 'https://www.linkedin.com', pinterest: 'https://www.pinterest.com',
  crunchyroll: 'https://www.crunchyroll.com', outlook: 'https://outlook.live.com', whatsapp: 'https://web.whatsapp.com',
  discord: 'https://discord.com/app', soundcloud: 'https://soundcloud.com', deezer: 'https://www.deezer.com',
};
// a browser named with a site ("open youtube on chrome"): the site, in the browser you use
const BROWSER = /chrome|edge|firefox|opera|brave|vivaldi|duckduckgo|browser/i;
// local models this small mostly talk nonsense ("llama3.2:1b", "qwen2.5:0.5b"…)
const TINY = /[:-](0\.5b|1b|1\.5b|135m|270m|360m)\b/i;
// her face when she greets you in a mood (bond.js)
// (v62) her face on a line written beforehand, as a feeling for her voice
const FACE_FEEL = { grin: 'joy', laugh: 'laugh', smug: 'tease', look: 'curious', wide: 'surprise', calm: 'calm', aside: 'shy', many: 'angry' };
const MOOD_FACE = { angry: 'many', sulk: 'aside', dizzy: 'wide', thrown: 'wide', jealous: 'look', fun: 'laugh', happy: 'laugh', forgiven: 'smug' };

export class Chat {
  constructor({ capri, panel, voice, host, brain }) {
    this.capri = capri;
    this.panel = panel;
    this.voice = voice;
    this.host = host;
    this.brain = brain;
    this.history = []; // your chats with her, [{ role, content }], kept by main.js across restarts
    this.warm = false; // a model already answered this run (Ollama's first answer waits for it to load)
    this.open = false;
    this.turn = 0;     // id of the answer coming in, if any
    this.answer = '';
    this.displayFeeling = '';
    this.apps = [];    // the apps open on this PC, as last listed: [{ name, label }]
    this.appsReady = Promise.resolve();
    this.onSetup = null; // (status) => void: she can't answer yet (app.js hands it to setup.js)
    this.onBetterModel = null; // () => void: a bigger model than the tiny one she's on (setup.js)
    this.reminders = null; // the reminders she keeps (reminders.js, from app.js)
    this.bond = null;      // how close she is to you (bond.js)
    this.jealousy = null;  // and how she takes your other AIs
    this.onMessage = null; // () => void: you said something to her
    this.vc = null;        // her ears and voice (voicechat.js): what you say aloud comes in, her answers go out
    this.waitingWhen = null; // a reminder you asked for without saying when: { text, until }
    this.emotionalMood = null;
    this.replyMood = null;
    host.onMood?.(state => {
      this.emotionalMood = state;
      if (this.open && !this.turn) this.panel.setFace(faceOf(state?.dominant) || 'calm');
    });
    host.emotionalState?.().then(state => { this.emotionalMood = state; }).catch(() => {});
    host.onChatDelta(({ id, text, mood }) => { if (id === this.turn && mood) this.replyMood = mood; this.onDelta(id, text); });
    host.onTaskProgress?.(({ id, task }) => { if (id === this.turn) this.panel.setTaskProgress(task); });
    host.onThinking?.((now) => { this.lastThinking = now; if (now) this.beatAt = Date.now(); this.panel.setThinking(false, 'hidden'); }); // keep private reasoning out of the chat
    // files dropped on her window: her chat opens (if it wasn't), and the files come as cards with what to do
    this.panel.onFiles = async (infos) => {
      if (!infos?.length) return;
      if (!this.open) await this.start();
      if (!this.open) return;
      this.panel.attachFiles(infos);
    };
    this.panel.onAsk = (text, files) => this.sendFromOutside(text, files);
    this.hands = false;    // her brain can act on your PC through tools (pctools.js in main)
    this.pendingAsk = null; // her "can I?" waiting for your yes: { id }
    host.onAgentAsk?.((ask) => this.askFromBrain(ask));
    host.onAgentAsked?.(({ id }) => this.pendingAsk?.id === id && this.clearAsk());
    this.done = []; // what her tools did for the answer coming in, kept with it so she remembers it
    host.onChatAction?.(({ id, tool, label }) => {
      if (id === this.turn) this.beatAt = Date.now(); // a tool at work: not stuck
      if (id !== this.turn) return;
      if (tool && label !== '') this.done.push(`${tool}${label ? ` ${String(label).slice(0, 80)}` : ''}`);
      this.zap(); // a bolt off her fingers at whatever she's doing
      this.voice.play('bolt', { soft: true });
    });
  }

  configure(cfg) {
    if (this.lastThinking !== undefined) this.panel?.setThinking?.(false, 'hidden');
    const route = `${cfg.provider}|${cfg.chatModel || cfg.brainModel || ''}`;
    const routeChanged = this.configRoute && this.configRoute !== route;
    if (routeChanged) this.warm = false;
    this.configRoute = route;
    this.agent = cfg.provider === 'claude';
    this.hands = cfg.pcControl !== false && !this.agent;
    if (routeChanged && this.panel?.current?.chat) {
      const model = cfg.chatModel || (cfg.provider === 'capri' ? cfg.brainModel : '') || cfg.provider;
      this.panel.current.tag = String(model).replace(/:latest$/, '').replace(/^models\//, '');
      if (this.panel.tag) this.panel.tag.textContent = this.panel.current.tag;
    }
  }

  get t() {
    return this.brain.t.chat;
  }

  // quiet: opened from the Mainframe's Chat tab, without taking the keyboard from it
  async start({ quiet = false, mini = false } = {}) {
    const { capri, host, t } = this;
    if (this.open) {
      // (v55) Ctrl + click on her biochip with her chat open while she's put away: it shrinks to its mini mode
      if (mini && !this.mini && capri.stowed) {
        this.mini = true;
        this.chipAnchor?.();
        this.panel.setMini(true);
      }
      if (!quiet) this.panel.chatInput.focus();
      return;
    }
    if (this.starting) return;
    this.starting = true;
    const session = this.startSession = (this.startSession || 0) + 1;
    try {
    this.mini = mini;
    // (v55) her mini chat is for when she's put away: it opens by her biochip in the corner, and she stays there
    if (capri.stowed && mini) this.chipAnchor?.();
    else if (capri.stowed) {
      host.setConfig({ visible: true });
      await capri.unstow();
    }
    if (!capri.stowed) { this.mini = false; mini = false; } // she's out: the full chat, by her
    capri.wake();
    const status = await host.chatStatus();
    if (session !== this.startSession) return;
    if (!status.ok && this.onSetup) {
      this.onSetup(status); // nothing to talk with yet: she sets it up with you, with buttons (setup.js)
      return;
    }
    if (!status.ok) {
      // no Ollama, or nothing to talk with yet: what to do about it
      const offline = status.error === 'offline';
      const other = !offline && status.error !== 'nomodel'; // another provider, saying why
      capri.perform('curious', capri.towardCenter());
      this.panel.say({
        kind: 'info',
        face: 'aside',
        guide: true,
        line: other ? t.failed : offline ? t.offline : t.noModel,
        quote: other ? status.error : offline ? t.offlineHow : t.noModelHow,
        actions: offline
          ? [{ id: 'get', label: t.getOllama, primary: true }, { id: 'ok', label: t.ok }]
          : [{ id: 'ok', label: t.ok, primary: true }],
        onAction: (id) => {
          if (id === 'get') host.ownBrain(); // her own brain (Gemma 4), fetched: no Ollama anymore
          this.panel.hide();
        },
        hold: null,
      });
      return;
    }
    this.history = await host.chatMemory().catch(() => this.history); // "forget" in her menu may have emptied it
    // what was said last (today, yesterday), from her log: a new chat picks up where you left off
    if (session !== this.startSession) return;
    this.cold = status.warmup && !this.warm;
    this.localModel = Boolean(status.local);
    this.agent = Boolean(status.agent); // Claude Code answers, as her, and really works in your project
    this.hands = Boolean(status.tools) && !this.agent;
    if (!this.hands) this.listApps();
    const shortModel = status.model.replace(/:latest$/, '').replace(/^models\//, ''); // Ollama's tag, Gemini's prefix
    const tiny = status.provider === 'ollama' && TINY.test(status.model) && this.onBetterModel;
    // angry, sulking, dizzy…: she greets you the way she feels, and her model is told she did
    const feeling = this.bond?.feeling;
    const moody = !tiny && feeling && t.moody[feeling];
    const hello = moody ? fmt(pick(moody), this.bond.mood.vars) : pick(this.history.length ? t.again : t.hello);
    this.opening = moody ? hello : null;
    const lastUserIndex = this.history.findLastIndex(message => message.role === 'user');
    const previousUser = lastUserIndex >= 0 ? this.history[lastUserIndex] : null;
    const previousAnswer = previousUser && this.history.slice(lastUserIndex + 1).findLast(message => message.role === 'assistant' && !message.scripted);
    const previousText = previousAnswer?.content ? String(previousAnswer.content).replace(/\s*\[\[[^\]]*\]\]/g, '') : '';
    if (session !== this.startSession) return;
    if (!quiet) host.focusOverlay(true); // the keyboard, for typing to her
    const shown = this.panel.say({
      kind: 'chat',
      face: moody ? MOOD_FACE[feeling] : 'look',
      badge: t.badge,
      tag: shortModel,
      line: previousText || (tiny ? fmt(t.tiny, { model: shortModel }) : hello),
      quote: previousText ? String(previousUser.content).replace(/\s*\[\[[^\]]*\]\]/g, '') : '',
      actions: tiny ? [{ id: 'better', label: t.better, primary: true }] : [],
      onAction: () => {
        this.panel.hide(); // her chat holds off her guide's panels: it goes first
        this.onBetterModel?.();
      },
      chat: {
        mini: this.mini, // (v54) Ctrl + click: her chat, small
        placeholder: t.placeholder,
        send: t.send,
        stop: this.brain.lang === 'ru' ? 'Остановить' : 'Stop',
        close: t.close,
        mic: this.vc?.micLabel,
        noteTag: t.noteTag,
        note: status.local ? t.note : t.noteCloud,
      },
      onSend: (text) => this.send(text),
      onStop: () => this.stop(),
      onLeave: () => this.close(),
      hold: null,
    });
    if (!shown) {
      if (!quiet) host.focusOverlay(false); // something more important is on (a permission prompt)
      return;
    }
    this.open = true;
    this.vc?.chatOpened();
    this.watchSilence();
    // (v91) her brain reads her prompt and this conversation now, while you type, so your first message only costs it
    // your own words. One token is asked for, so nothing is written; a local brain only (main.js decides).
    clearTimeout(this.warmTimer);
    this.warmTimer = setTimeout(() => { if (this.open && !this.turn) this.prewarm(); }, 700);
    // Opening the chat must not start model inference while the user is typing.
    if (!quiet) setTimeout(() => this.panel.chatInput.focus(), 150); // once the overlay has the keyboard
    } finally {
      if (session === this.startSession) {
        this.starting = false;
      }
    }
  }

  // said again by every message, for this answer: small models go by the last thing they read
  styleNote() {
    const len = this.brain.custom?.replyLen || 'normal';
    const how = LENGTH[len] || LENGTH.normal;
    // the limit is on her talk, never on the work: a program, a document, a file is written whole
    const work = this.hands ? ' Use tools when the user requests an action or when facts need checking. Ordinary conversation needs a direct answer, not an action on the PC. Only say something was done when a tool result confirms it.' : '';
    const chosen = [DIALOG_STYLES[this.brain.custom?.dialogStyle || 'capri']].filter(Boolean).join(' ');
    return `${how}${work} The length above is guidance, not a minimum: for an exact repetition or quotation output only the requested wording, even one word. Never let teasing or a preamble replace the requested answer. Speak as one person. Use earlier messages to understand follow-ups. If the meaning is unclear, ask a brief question instead of inventing it. ${chosen ? `For THIS reply follow the user's selected tone over the default character tone: ${chosen}` : ''}`;
  }

  // What her brain reads: her prompt, then the conversation. Older long messages cut short (her window is not
  // endless), what her tools did kept in the words she sees. The selected memory size controls the recent window;
  // the complete conversation remains in the archive.
  buildMessages(history) {
    // Scripted status lines, reactions and error notices are displayed in the chat,
    // but are not replies to the user. Feeding them back as assistant turns makes
    // a small model answer those lines instead of the user's latest message.
    const dialogue = history.filter((m) => !m.scripted).flatMap(message => message.commandResult?.ok === true
      ? [message, { role: 'assistant', content: `Observed direct command result (completed silently): ${message.commandResult.summary}` }]
      : [message]);
    let start = Math.max(0, dialogue.length - this.window);

    while (start < dialogue.length - 1 && dialogue[start].role !== 'user') start++; // it starts with you (Gemma insists)
    // Consecutive assistant fragments form one reply. User messages stay separate, even after an interrupted reply.
    // so the roles still take turns (Gemma's template insists)
    const recent = [];
    for (const { role, content } of dialogue.slice(start)) {
      const last = recent.at(-1);
      if (role === 'assistant' && last && last.role === role && typeof last.content === 'string' && typeof content === 'string') last.content = `${last.content}\n${content}`;
      else recent.push({ role, content });
    }
    return [{ role: 'system', content: this.persona() }, ...recent.map(({ role, content }) => ({ role, content })).map((m, i) => {
      if (i === recent.length - 1 || typeof m.content !== 'string') return m;
      const did = m.role === 'assistant' ? /\[\[did: ([^\]]*)\]\]/.exec(m.content)?.[1] : null;
      let content = m.content.replace(/\s*\[\[[^\]]*\]\]/g, '');
      if (content.length > MSG_MAX) content = `${content.slice(0, MSG_MAX)}…`;
      if (did) content += `\n[[did: ${did}]]`; // (in her tag's words: a sentence of it, she'd repeat)
      return { ...m, content };
    })];
  }

  // Her chat just opened: her brain reads her prompt and the conversation now, while you type, so her answer
  // starts right after you send (local brains only; main.js decides). Nothing is said.
  prewarm() {
    if (this.agent || this.turn) return;
    this.host.chatPrewarm?.({ messages: this.buildMessages([...this.history, { role: 'user', content: '…' }]), tools: this.hands });
  }

  // "давай" right after she offered something: she's told plainly to do it now, with the offer quoted
  agreedTo() {
    const last = this.history.at(-1);
    const before = this.history.at(-2);
    if (!this.hands || last?.role !== 'user' || before?.role !== 'assistant' || !AGREE.test(last.content)) return '';
    return `The user just agreed to what you offered in your last message ("${before.content.replace(/\s*\[\[[^\]]*\]\]/g, '').slice(0, 300)}"). Do it NOW with your tools, completely; don't offer it again or ask again.`;
  }

  // After a while of silence (nobody typing, nothing being answered or asked) her chat closes by itself.
  watchSilence() {
    this.lastAt = Date.now();
    clearInterval(this.silence);
    const touch = () => { this.lastAt = Date.now(); };
    if (!this.silenceWired) {
      this.silenceWired = true;
      this.panel.chatInput.addEventListener('input', touch);
      this.panel.chatInput.addEventListener('keydown', touch);
    }
    this.silence = setInterval(() => {
      if (!this.open) return clearInterval(this.silence);
      // still going on: an answer coming, a question of hers, something typed, her voice still talking
      if (this.turn || this.pendingAsk || this.panel.chatInput.value || this.vc?.downloading || this.vc?.speaking) return touch();
      // you're in her window: the pointer on it, her file search or file cards open — it doesn't close on you
      if (this.panel.inUse?.()) return touch();
      const idle = (this.brain.custom?.chatIdle ?? CHAT_IDLE_MS / 1000) * 1000;
      if (idle > 0 && Date.now() - this.lastAt >= idle) {
        // the panel goes (its onLeave closes the chat): gone from the screen, not just deaf
        if (this.panel.current?.chat) this.panel.hide();
        else this.close();
      }
    }, 2000);
  }

  // The square (■) instead of the arrow while she thinks: whatever she's doing for this message stops at once —
  // her brain's answer, a tool, her hands on the PC, a text she was fixing. What she'd written so far stays.
  stop({ silent = false } = {}) {
    this.host.localAgentStop?.();
    const id = this.turn;
    this.vc?.stopTalking();
    if (!id) return;
    this.turn = 0;
    this.host.chatStop(id);
    this.host.stopAll?.();
    this.clearAsk?.();
    this.host.thinking?.('end');
    const ru = this.brain.lang === 'ru';
    const sofar = clean(this.answer || '').trim();
    const line = silent ? sofar : sofar ? `${sofar} …` : (ru ? 'Остановилась.' : 'Stopped.');
    if (sofar) this.remember({ role: 'assistant', content: sofar });
    // Keep the user's interrupted request in the archive.
    this.panel.stream(line, { done: true });
    this.panel.setFace('aside');
    this.panel.setChatBusy(false);
    this.live(line, { done: true, error: silent ? '' : 'stopped' });
    this.host.thought?.('note', 'остановлено кнопкой ■');
  }

  close() {
    if (!this.open && !this.starting) return;
    this.startSession = (this.startSession || 0) + 1;
    this.starting = false;
    this.stop();
    clearInterval(this.silence);
    this.open = false;
    if (this.mini && this.capri.stowed) this.panel.suspend(); // (v55) put away again: her panel held back, as before
    this.mini = false;
    this.panel.setMini(false);
    this.vc?.chatClosed();
    this.turn = 0;
    this.host.focusOverlay(false);
    this.capri.nextMove = performance.now() + 30000;
    this.capri.nextGaze = performance.now() + 60000;
  }

  // A message typed in the Mainframe's Chat tab: her panel opens (quietly) and she answers there and in the tab.
  // Files dropped in come with it, by full path, what they are and how big: kept in the conversation, so "delete
  // it" later still knows which.
  async sendFromOutside(text, files = []) {
    if (stopRequest(text)) { this.stop({ silent: true }); await this.host.media?.('pause'); return; }
    if (this.pendingAsk?.allowText && String(text).trim()) return this.answerAsk(String(text).trim());
    const list = files.filter((f) => f?.path).map((f) => `${f.path} (${f.kind}${f.size ? `, ${f.size}` : ''})`);
    const said = [text, list.length ? `(Files: ${list.join('; ')})` : ''].filter(Boolean).join('\n\n');
    if (!said || this.turn) return this.live('', { done: true, error: this.turn ? 'busy' : 'empty' });
    if (!this.open) await this.start({ quiet: true });
    if (!this.open) return this.live('', { done: true, error: 'closed' });
    return this.send(said);
  }

  // her answer as it comes, for the Mainframe's Chat tab
  live(text, { done = false, error = '', sources = [] } = {}) {
    this.host.chatLive?.({ text, done, error, sources });
  }

  async send(text, { voice = false } = {}) {
    if (stopRequest(text)) { this.stop({ silent: true }); await this.host.media?.('pause'); return; }
    if (this.pendingAsk && (this.pendingAsk.allowText || this.pendingAsk.options?.includes(String(text).trim())) && String(text).trim()) { this.answerAsk(String(text).trim()); return; }
    if (this.turn || !this.open) return;
    const explain=/^(?:капри[,!]?\s+)?(?:объясни|расскажи|напиши|придумай|почему|зачем|как\s+(?:мне|можно|сделать|работает|открыть|включить|выключить)|что\s+(?:такое|значит)|explain|why|how\s+to)(?:\s|[?!,])/iu.test(text.trim());
    if(!explain&&this.host.matchCommandGraph){
      let line;
      try{
        line=await this.host.matchCommandGraph(text,voice);
      }catch(error){
        this.panel.stream('Не удалось проверить локальную команду. Повторите запрос.',{done:true});
        this.panel.setChatBusy(false);
        this.host.thought?.('error',error.message);
        return;
      }
      if(line){
        this.history.push({role:'user',content:text,t:Date.now()});
        this.vc?.asked();
        this.remember({role:'assistant',content:line});
        this.panel.stream(line,{done:true});
        this.live(line,{done:true});
        this.panel.setChatBusy(false);
        if(voice)this.vc?.said(line,true);
        return;
      }
    }
    const alias=!explain&&this.localCommands?.aliases?.find(row=>row.on&&(!row.voiceOnly||voice)&&row.phrase.toLowerCase()===text.trim().toLowerCase());
    if(alias)text=alias.command;
    this.spoken = Boolean(voice);
    this.briefVoice = !explicitReadAloud(text);
    this.keepFullReply = /перев[её]д|перевод|прочитай|прочти|зачитай|код|программ|скрипт|translate|read aloud|\bcode\b|script/iu.test(text); // (v83) said aloud to her: answered the quick way (main.js)
    // typed on the wrong keyboard layout ("ghbdtn rfr ltkf"): read as meant ("привет как дела")
    const turned = inputLayout(text);
    if (turned) {
      this.host.thought?.('note', `раскладка: «${text}» → «${turned.text}»`);
      text = turned.text;
    }
    this.lastAt = Date.now();
    const id = Date.now();
    this.turn = id;
    this.answer = '';
    this.displayFeeling = '';
    this.vc?.asked(); // what she was still saying stops
    const explicitMemory = memoryCapture(text, this.history);
    this.history.push({ role: 'user', content: text, t: Date.now(), ...(explicitMemory && { memoryIntent: true }) });
    try {
      const saved = await this.host.chatRemember(this.history); // persisted before model/tool work begins
      if (Array.isArray(saved?.history)) this.history = saved.history;
    }
    catch (error) {
      this.turn = 0;
      const line = this.brain.lang === 'ru' ? `Не удалось сохранить историю: ${error.message}` : `Couldn't save the conversation: ${error.message}`;
      this.panel.stream(line, { done: true, error: 'memory' });
      this.panel.setChatBusy(false);
      this.live(line, { done: true, error: 'memory' });
      return;
    }
    this.done = [];
    this.panel.setChatBusy(true);
    this.panel.setSources?.([]);
    this.panel.setActions([]); // a close button she offered before goes with a new message
    this.panel.chatTurn({ quote: text, face: 'aside' });
    this.capri.pulse();
    this.onMessage?.();
    try { this.emotionalMood = await this.host.emotionalState?.() || this.emotionalMood; } catch { /* keep the last known state */ }
    if (this.turn !== id) return;
    this.replyMood = this.emotionalMood;
    // what you asked for plainly happens right away (the music, the volume, an app you named): her
    // line about it comes under her answer (Claude Code, answering her chat, does things its own way)
    // with her hands (tools) her brain picks what to do from any words; the phrase matching is only for brains without them
    // a plain command (open cmd, the settings, the volume, pause…) is done at once, with her hands too, and
    // her brain isn't asked at all: a small model can answer in English, pick the wrong app or refuse, this can't
    const { analysisOnly } = attachmentContext(text, this.history);
    const memo = !analysisOnly && memoryCapture(text, this.history);
    if (memo) {
      const step = { kind: 'memo', ...memo };
      const result = await this.doNow(step);
      if (this.turn === id) return this.quickDone(text, step, result);
      return;
    }
    const youtubeSite = !analysisOnly && youtubeHome(text);
    if (youtubeSite && this.brain.custom?.pcControl !== false && this.localCommands?.enabled?.web !== false) {
      const opened = await this.host.openSite(youtubeSite).catch(() => false);
      if (this.turn !== id) return;
      const ru = this.brain.lang === 'ru';
      return this.quickDone(text, { kind: 'site' }, {
        ok: Boolean(opened), speak: true, face: opened ? 'smug' : 'aside',
        line: opened ? (ru ? 'Открыла YouTube в браузере.' : 'Opened YouTube in your browser.')
          : (ru ? 'YouTube не открылся в браузере.' : 'Could not open YouTube in your browser.'),
      });
    }
    const browserCommand = /(?:^|\s)(?:открой|открыть|покажи|включи|поставь|open|play)/iu.test(text)
      && /в\s+(?:(?:системном|внешнем|обычном|мо[её]м|личном|встроенном)\s+)?браузере(?:\s+(?:Capri|Капри|по умолчанию))?[.!?\s]*$/iu.test(text)
      && /(?:песню|трек|\bsong\b|\btrack\b|https?:\/\/|\b[\w-]+\.[a-z]{2,}\b|\s[/—–-]\s)/iu.test(text);
    const explicitLook = !/не (?:смотри|гляди|снимай)|do not look|don't look/iu.test(text) && !analysisOnly && this.look && (LOOK_ASK.test(text) || /(?:посмотри|взгляни|глянь)\s+(?:на\s+)?(?:это\s+)?(?:изображение|картинку|фото)/iu.test(text)) && !/перев[её]д|перевод|прочитай|прочти|зачитай|translate|read\b/iu.test(text) && !/\(Files: /i.test(text);
    if (explicitLook) return this.sendLook(text, id);
    const web = webAsked(text);
    const request = text.trim().replace(WEB_LEAD, '');
    const opensResult = OPEN_AND_FIND.test(request) || /(?:^|\s)(?:и|and)\s+(?:открой|открыть|open)(?:\s|$)/iu.test(request);
    const opensBrowser = WEB_OPEN.test(request) || /(?:открой|покажи|open|show)[\s\S]*(?:поиск|результат|search)|^(?:открой|открыть|зайди в|open|go to)\s+(?:мне\s+)?(?:новости|погоду|курс валют|the news|news|weather|headlines)(?![\p{L}])/iu.test(request);
    if (!analysisOnly && web && this.brain.custom?.pcControl !== false && this.localCommands?.enabled?.web !== false && (opensResult || opensBrowser)) {
      return this.sendWebSearch(web, id, { openMatch: opensResult });
    }
    const fix = !analysisOnly && textFixAsked(text);
    if (fix) return this.sendTextFix(fix, id, text);
    if (!explain && !analysisOnly && !browserCommand && this.brain.custom?.pcControl !== false) {
      const parsed = this.plainSteps(text);
      const steps = this.hands && !this.agent ? parsed : parsed?.every(step => SURE_KINDS.has(step.kind) || step.kind === 'open') ? parsed : null;
      if (steps) {
        this.host.thought?.('you', text);
      }
      if (steps?.length === 1) {
        const [step] = steps;
        const done = await this.doNow(step).catch(error => ({ ok: false, line: `${this.t.failed} ${error.message}`, face: 'aside' }));
        if (this.turn !== id) return;
        const target = step.kind === 'open' ? OPENING.exec(step.text)?.[1]?.replace(/[.!?\s]+$/, '') : null;
        const failure = target ? fmt(this.t.notInstalled, { app: target })
          : this.brain.lang === 'ru' ? 'Не удалось выполнить команду. Уточни название или действие.' : 'The command failed. Please clarify the target or action.';
        return this.quickDone(text, step, done || { ok: false, line: failure, face: 'aside' });
      } else if (steps) {
        // one after the other, each said as it's done. (v49) A step she can't do by herself ("запусти rerraria" with a
        // typo, a program in no menu) is no longer "этот шаг не вышел" and the end of it: what's done is noted, and her
        // brain, with her hands, takes over from that step on — the rest of your request isn't dropped
        const lines = [];
        let quietSteps = true;
        let speakSteps = false;
        let failedAt = -1;
        for (const [k, step] of steps.entries()) {
          if (this.turn !== id) return;
          const done = await this.doNow(step).catch(() => null);
          this.host.thought?.(done?.line ? 'result' : 'note', `${stepName(step)}: ${done?.line || 'сама не вышло — дальше мозгом'}`);
          if (!done?.line) { failedAt = k; break; }
          quietSteps &&= done.ok === true && step.kind !== 'read' && !(step.kind === 'pc' && step.what === 'info') && !done.offer && !done.confirm && !done.files;
          speakSteps ||= Boolean(done.speak);
          lines.push(done.line);
          if (k < steps.length - 1) await new Promise((r) => setTimeout(r, step.kind === 'open' ? 1500 : 300)); // the program comes up first
        }
        if (failedAt < 0) {
          if (this.turn === id) return this.quickDone(text, { kind: 'steps' }, { ok: quietSteps, speak: speakSteps || steps.some(step => step.kind === 'read' || step.kind === 'pc' && step.what === 'info'), line: lines.join('\n'), face: 'smug' });
          return;
        }
        this.stepsDone = lines.length ? `Already done for this message, by your system: ${steps.slice(0, failedAt).map(stepName).join('; ')} (${lines.join(' ')}). Do ONLY the rest of what the user asked, with your tools, starting from "${stepName(steps[failedAt])}" — e.g. open_app / find_files / click_on.` : '';
        if (lines.length) this.panel.stream(`${lines.join('\n')}\n…`);
      }
    }
    const asked = explain || analysisOnly || browserCommand ? null : (/\(Files: [^)]*\.(?:png|jpe?g|webp|gif|bmp)\b/i.test(text) ? null : imagesAsked(text)) || (this.agent || this.hands ? null : this.asked(text));
    if (asked?.kind === 'look') return this.sendLook(text, id);
    const early = asked && asked.kind !== 'close' ? this.doNow(asked) : null;
    // A plain switch completes directly; routine results are not spoken and her brain
    // isn't asked to talk about it (a small one "thinks out loud" instead of answering "скип")
    if (early && QUIET_KINDS.has(asked.kind)) {
      const done = await early.catch(() => null);
      if (done?.line && this.turn === id) return this.quickDone(text, asked, done);
    }
    this.bond?.heard(text); // "sorry": she lets it go
    // the list of open apps is only for brains without hands (phrase matching): with her tools, no waiting for it
    if (!this.hands) await Promise.race([this.appsReady, new Promise((r) => setTimeout(r, 1500))]);
    // what she greeted you with (angry, sulking…), in the conversation before your message, so her
    // answer carries on from it (after another answer of hers: added to that one, never two in a row)
    if (this.opening) {
      const at = this.history.length - 1;
      const before = this.history[at - 1];
      if (before?.role === 'assistant') this.history[at - 1] = { ...before, content: `${before.content}\n${this.opening}` };
      else this.history.splice(at, 0, { role: 'assistant', content: this.opening });
      this.opening = null;
    }
    const messages = this.buildMessages(this.history);
    // Her mood (angry, sulking…) and her language, said again right by your message, for this answer
    // only. Small local models mostly go by the last thing they read: up in her prompt alone, they
    // forget it (and answer in English after a conversation in English).
    if (!this.agent) {
      const mood = expressiveStyle(this.brain.custom) ? this.bond?.moodLine().replace(/^Right now: /, '') : '';
      const last = messages.at(-1);
      // with her hands the time goes here, not up in her prompt: the prompt stays the same turn after turn, so her
      // brain keeps it cached and answers right away
      const now = `It's ${new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date())}.`;
      const doneNote = this.stepsDone || '';
      this.stepsDone = '';
      messages[messages.length - 1] = { ...last, content: `${last.content}\n\n(Note for you, never repeat it: ${[doneNote, this.agreedTo(), ...this.dynamicLines(), now, mood, translitNote(text), this.languageNote(), this.styleNote()].filter(Boolean).join(' ')})` };
    }
    // nothing yet after a few seconds: Ollama is still loading the model (the first answer after a start),
    // or Claude Code is at work
    const wait = this.agent ? this.t.working : this.cold ? this.t.loading : null;
    const slow = wait && setTimeout(() => {
      if (this.turn === id && !this.answer) this.panel.stream(lineText(wait), { speaking: false });
    }, LOADING_AFTER_MS);
    // her hands for this message, unless what you asked was already done plainly above (no doing it twice)
    // a tool on a file she's handed can throw or hang on the other side without ever answering back (a bad
    // path, a locked file, a picture her brain chokes on): caught and timed out here, so one message like
    // that can't leave her stuck "still answering" forever — every message after it would otherwise be
    // silently refused as busy, which is what made it look like her text chat itself had stopped working
    // (v82) "stuck" is three minutes with no sign of life, not three minutes in all: a long answer still being written
    // (live, from a slow local brain, then checked) or a tool at work kept getting cut off as stuck at the mark
    const STUCK_MS = 180000;
    this.beatAt = Date.now();
    let res;
    let watchdog;
    try {
      res = await Promise.race([
        this.host.chatSend({ id, messages, tools: !analysisOnly && this.hands && !early && asked?.kind !== 'close', handled: Boolean(early) || asked?.kind === 'close', voice: this.spoken }),
        new Promise((_, reject) => {
          watchdog = setInterval(() => {
            if (!this.pendingAsk && Date.now() - this.beatAt > STUCK_MS) reject(new Error('stuck'));
          }, 5000);
        }),
      ]);
    } catch (err) {
      res = { ok: false, code: err?.message === 'stuck' ? 'stuck' : 'failed', error: err?.message || String(err) };
      if (err?.message === 'stuck') this.host.chatStop?.(id); // whatever was still running for it stops too
    } finally {
      clearInterval(watchdog);
    }
    this.clearAsk();
    clearTimeout(slow);
    if (this.turn !== id) {
      // closed meanwhile: your message goes too, or the next answer would answer it as well
      // Preserve the interrupted request for the next turn.
      this.live('', { done: true, error: 'stopped' });
      return;
    }
    this.turn = 0;
    if (!res.ok) {
      this.panel.setFace('wide');
      // too busy, gone even after trying other models, or stuck on this one message (main.js): said
      // plainly, not the server's JSON
      const stuckLine = this.brain.lang === 'ru' ? 'Застряла на этом сообщении — попробуй ещё раз, без файла или с другим.' : 'Got stuck on that message — try again, maybe without the file or with a different one.';
      const busyLine = this.localModel
        ? (this.brain.lang === 'ru' ? 'Локальная модель пока не приняла запрос. Попробуй ещё раз через несколько секунд.' : 'The local model could not accept this request yet. Try again in a few seconds.')
        : this.t.swamped;
      const why = res.code === 'busy' ? busyLine : res.code === 'gone' ? this.t.gone : res.code === 'stuck' ? stuckLine : `${this.t.failed} ${res.error}`;
      this.panel.stream(why, { done: true });
      this.live(why, { done: true, error: res.code || 'failed' });
      this.panel.setChatBusy(false);
      return;
    }
    const answer = clean(res.text, this.brain.lang, this.keepFullReply) || clean(voiceTag(res.text), this.brain.lang, this.keepFullReply);
    if (!answer || /^[\s.?!…—–,]+$/u.test(answer)) {
      const line = this.brain.lang === 'ru' ? 'Так, мысль потерялась. Повтори вопрос?' : 'Lost that thought. Ask me again?';
      this.panel.stream(line, { done: true });
      this.live(line, { done: true, error: 'empty' });
      this.panel.setChatBusy(false);
      return;
    }
    this.warm = true;
    // what her tools did goes with her answer, in a tag never shown: next time she knows what she made and where
    const did = [...new Set(this.done)].slice(-8).join('; ').replace(/[[\]]/g, '');
    const sources = Array.isArray(res.sources) ? res.sources.filter((s) => s?.url).slice(0, 6) : [];
    await this.remember({ role: 'assistant', content: did ? `${answer} [[did: ${did}]]` : answer, ...(sources.length ? { sources } : {}) });
    this.panel.setSources?.(sources);
    this.live(answer, { done: true, sources });
    this.lastAt = Date.now(); // the silence counts from her last word
    this.panel.stream(answer, { done: true });
    // her feeling (her [[feel: …]] tag): her face now, and how her voice will say it (speech.js forVoice)
    if (res.mood) this.replyMood = res.mood;
    const taggedFeeling = feelOf(res.text);
    const inferredFeeling = taggedFeeling || inferredReplyFeeling(answer);
    this.feel = replyFeeling(inferredFeeling, this.replyMood);
    this.recordFeeling(inferredFeeling, id);
    // (v82) what came in live isn't always what she ends on (a tool round, a retry): what she already said aloud
    // isn't said twice, and she carries on from where the final answer picks it up
    const question = /[?？][»”"\s]*$/u.test(answer);
    const spoken = this.briefVoice ? spokenReply(res.text, answer) : answer;
    if (this.briefVoice) this.vc?.settle?.(spokenReply('', clean(this.answer, this.brain.lang, this.keepFullReply)), spoken);
    else if (this.answer) this.vc?.settle?.(clean(this.answer, this.brain.lang, this.keepFullReply), answer);
    this.vc?.said(spoken, true, { ...forVoice(spoken, res.text), feel: this.feel, language: res.translationLang, question });
    this.panel.setFace(mood(answer, this.feel));
    this.panel.setChatBusy(false);
    if (!analysisOnly && !this.agent) this.after(res.text, answer, asked, early, text);
    if (!this.hands) this.listApps(); // phrase matching needs it; tool-driven conversation does not
  }

  // "Исправь выделенный текст" (typed or said): her text panel on your selection — the window you were in comes to the
  // front, the text is copied, her version shows by the pointer (and goes in at once with "…и вставь")
  async sendTextFix({ mode }, id, request) {
    const ru = this.brain.lang === 'ru';
    const say = (line, face = 'smug') => {
      if (this.turn !== id) return;
      this.turn = 0;
      this.remember({ role: 'assistant', content: line });
      this.panel.stream(line, { done: true });
      this.panel.setFace(face);
      this.panel.setChatBusy(false);
    };
    const what = { fix: ru ? 'исправляю' : 'fixing it', better: ru ? 'переписываю' : 'rewriting it', short: ru ? 'сокращаю' : 'shortening it', polite: ru ? 'смягчаю' : 'softening it', translate: ru ? 'перевожу' : 'translating it', layout: ru ? 'меняю раскладку' : 'switching the layout' }[mode];
    this.host.thought?.('plan', `выделенный текст: ${mode}, на месте, без окна`);
    this.panel.stream(ru ? `Беру выделенное, ${what}…` : `Taking your selection, ${what}…`);
    this.zap?.();
    const r = await this.host.textFixNow({ mode, request }).catch((err) => ({ ok: false, error: err.message }));
    if (r.ok && !r.changed) return say(mode === 'fix' ? (ru ? 'Ошибок не нашла — текст чистый.' : 'No mistakes — it’s clean.') : (ru ? 'Тут нечего менять.' : 'Nothing to change there.'), 'smug');
    if (r.ok) {
      const done = { fix: ru ? 'Исправила и вставила на место.' : 'Fixed and put back.', better: ru ? 'Переписала понятнее, уже на месте.' : 'Rewrote it clearer — it’s in.', short: ru ? 'Сократила, уже на месте.' : 'Cut it down — it’s in.', polite: ru ? 'Сделала вежливее, уже на месте.' : 'Made it politer — it’s in.', translate: ru ? 'Перевела и вставила.' : 'Translated and put in.', layout: ru ? 'Раскладку поправила.' : 'Layout fixed.' }[mode];
      return say(done, 'laugh');
    }
    if (r.error === 'nothing') return say(ru ? 'Ничего не выделено. Выдели текст в окне и скажи ещё раз.' : 'Nothing’s selected. Select the text in its window and say it again.', 'aside');
    if (r.error === 'busy') return say(ru ? 'Секунду, я ещё с прошлым текстом вожусь.' : 'One sec, still on the last one.', 'aside');
    if (r.error === 'nobrain') return say(ru ? 'Мой мозг сейчас не отвечает — запусти его в Mainframe.' : 'My brain isn’t answering — start it in the Mainframe.', 'aside');
    if (r.error === 'language-drift') return say(ru ? 'Модель ответила на другом языке. Попробуй ещё раз.' : 'The model replied in the wrong language. Try again.', 'aside');
    return say(ru ? `Не вышло: ${r.error}` : `Couldn’t: ${r.error}`, 'aside');
  }

  // "Найди в интернете …": the search, opened in your browser
  async sendWebSearch(query, id, { openMatch = false } = {}) {
    const ru = this.brain.lang === 'ru';
    this.host.thought?.('tool', `поиск в браузере: ${query}`);
    this.zap?.();
    // "найди в гугле картинки …": Google Images
    const pics = /(?:^|\s)(?:картинк\S*|изображени\S*|фотк\S*|фото(?:графи\S*)?|арт[ыа]?|images?|pictures?|pics)(?=\s|$)/iu;
    const images = pics.test(query);
    if (images) query = query.replace(pics, ' ').replace(/\s{2,}/g, ' ').trim() || query;
    const ok = await this.host.webSearch(query, images ? { images: true } : openMatch ? { openMatch: true } : undefined).catch(() => false);
    const line = ok?.url ? (ru ? `Открыла [${query}](${ok.url}).` : `Opened [${query}](${ok.url}).`)
      : ok ? (ru ? `Открыла поиск в браузере: «${query}».` : `Opened the search in your browser: "${query}".`)
      : (ru ? 'Браузер не открылся (или этот сайт ты запретил).' : 'The browser didn’t open (or you blocked that site).');
    if (this.turn !== id) return;
    this.turn = 0;
    await this.remember({ role: 'assistant', content: line });
    this.panel.stream(line, { done: true });
    this.panel.setFace(ok ? 'laugh' : 'aside');
    this.live(line, { done: true });
    this.speak(line, ok ? 'laugh' : 'aside');
    this.panel.setChatBusy(false);
  }

  // "Look at my screen" in her chat: she looks (asking you first, the first time) and answers here,
  // the conversation so far in mind.
  async sendLook(text, id) {
    const tl = this.brain.t.look;
    const say = (line, face = 'aside') => {
      if (this.turn !== id) return;
      this.turn = 0;
      this.remember({ role: 'assistant', content: line });
      this.panel.stream(line, { done: true });
      this.panel.setFace(face);
      this.panel.setChatBusy(false);
    };
    if (this.brain.custom?.seeScreen === 'off') return say(this.brain.lang === 'ru' ? 'Просмотр экрана выключен. Включи его в настройках «Экран».' : 'Screen viewing is off. Enable it in Screen settings.');
    if (!this.look.asked) {
      const where = await this.host.lookWhere().catch(() => ({}));
      this.history.pop(); // your message comes back once you've said yes
      say(`${tl.ask} ${fmt(where.local ? tl.local : tl.online, { model: where.model || '…', service: where.provider || '' })}`, 'look');
      this.panel.setActions([{ id: 'yes', label: tl.yes, primary: true }, { id: 'no', label: tl.no }], async (choice) => {
        this.panel.setActions([]);
        if (choice !== 'yes') {
          this.interject(tl.declined, [], null);
          return;
        }
        await this.host.setConfig({ lookAsked: true });
        this.look.asked = true;
        this.send(text);
      });
      return;
    }
    const snap = await this.host.lookSnap();
    if (!snap.ok) return say(fmt(tl.failed, { error: snap.error }));
    this.look.effect();
    const res = await this.host.lookSay({
      id: snap.id,
      persona: this.lookPersona(),
      describeFirst: false, // Ask the selected vision model about the fresh image directly, as Look now does.
      maxTokens: 220,
      history: [], // The image is current; previous turns can include failed or consecutive requests.
      prompt: `${text}\n\n(Note for you, never repeat it: the picture is the user's screen right now; you and your chat panel are cut out of it (a plain patch of colour): talk about the rest, never about yourself. Answer about what you really see, in character. ${this.languageNote()})`,
    });
    if (!res.ok) {
      const model = String(res.model || '…').replace(/:latest$/, '');
      return say(res.code === 'novision' ? fmt(tl.noVision, { model }) : res.code === 'noai' ? tl.noAI : fmt(tl.failed, { error: res.error || '…' }));
    }
    const answer = clean(res.text).replace(/^["“«]\s*|\s*["”»]$/g, '') || '…';
    if (this.turn !== id) return;
    this.seen = { text: answer, at: Date.now() };
    say(answer, mood(answer));
    this.speak(answer, mood(answer));
  }

  // One thing to do, said plainly: what asked() read off it, else null (her brain takes it: a question,
  // several steps, anything that needs thinking).
  plainCommand(text) {
    const words = text.trim().split(/\s+/).length;
    if (words > 12) return null;
    const a = this.asked(text);
    if (!a || !QUICK_KINDS.has(a.kind)) return null;
    if (a.kind === 'open' && !OPENING.test(text) && !GAME_ASK.test(text)) return null;
    if (this.hands && ['install', 'uninstall'].includes(a.kind)) return null; // install/remove always use the agent confirmation
    // Explicit controls and music requests run directly; searches and broader tasks use the model.
    if (this.hands && !SURE_KINDS.has(a.kind) && a.kind !== 'open') return null;
    if (a.kind === 'web' && this.hands) return null; // with her tools she looks it up and reads it herself
    if (a.kind === 'remind' && !a.at) return null;
    if (a.kind === 'uninstall' && !this.brain.custom?.fullAccess) return null; // without full access her brain asks you first
    if (a.kind !== 'play' && words > 3 && MORE_STEPS.test(text)) return null;
    return a;
  }

  // Several plain things in one message, in order ("открой cmd и в нём удали edge, потом поставь хром"): the
  // steps, or null when any of them needs her brain (then her brain does them all, one tool after another).
  plainSteps(text) {
    const ru = fromTranslit(text);
    if (ru) return this.plainStepsOf(ru) || this.plainStepsOf(text);
    return this.plainStepsOf(text);
  }

  plainStepsOf(text) {
    let said = text.trim().replace(/^(?:капри|capri)[\s,]+/i, '').replace(/[,\s]+(?:пожалуйста|please)[\s.!]*$/iu, '').trim();
    const afterPreamble = said.replace(PLAY_PREAMBLE, '');
    if (OPENING.test(afterPreamble)) said = afterPreamble;
    if (!MORE_STEPS.test(said) && !/[,;]/.test(said)) {
      const one = this.plainCommand(said);
      return one && [one];
    }
    const parts = said.split(STEP_SPLIT).map((p) => (p || '').replace(IN_IT, ' ').replace(/\s+/g, ' ').trim()).filter((p) => p.length > 1);
    const music = this.plainCommand(said);
    if (music && ['play', 'music', 'youtube'].includes(music.kind) && !parts.slice(1).some(part => this.plainCommand(part))) return [music];
    if (parts.length < 2 || parts.length > 6) return null;
    const steps = [];
    for (const [i, part] of parts.entries()) {
      const step = this.plainCommand(part);
      if (!step) return null;
      // "открой cmd и удали edge": the removal shows its own console, no empty one before it
      const next = parts[i + 1] && this.plainCommand(parts[i + 1]);
      if (step.kind === 'open' && SHELL_WORD.test(part) && ['install', 'uninstall'].includes(next?.kind)) continue;
      steps.push(step);
    }
    return steps.length ? steps : null;
  }

  // Programs in and out (software.js through main): her line about it, said while it runs too (it takes a while).
  async software(asked) {
    const ru = this.brain.lang === 'ru';
    const name = asked.name;
    this.zap();
    this.panel.stream(asked.kind === 'install'
      ? (ru ? `Устанавливаю ${name}… Если Windows спросит разрешение, нажми «Да»: без этого установка ждёт.` : `Installing ${name}… If Windows asks for permission, click Yes: the install waits for it.`)
      : (ru ? `Удаляю ${name}… окно консоли открыто.` : `Removing ${name}… a console window is open.`));
    const r = (await this.host.software({ action: asked.kind, name }).catch(() => null)) || { ok: false, error: '…' };
    const why = (e) => (!ru || !e ? e : /^nothing installed/.test(e) ? 'такой программы у тебя не нашла'
      : /^winget found nothing/.test(e) ? 'в каталоге winget такой нет' : /said no/.test(e) ? 'ты не дал права администратора'
      : /Windows protects/.test(e) ? 'Windows защищает Edge на этом ПК' : /winget .*not on this PC/.test(e) ? 'на ПК нет winget (App Installer из Microsoft Store)' : e);
    if (asked.kind === 'install') {
      if (r.installed) return { ok: true, line: ru ? `Установила ${r.name}.` : `Installed ${r.name}.`, face: 'laugh' };
      return { line: ru ? `Не смогла установить ${r.name || name}: ${why(r.error) || 'установщик не отработал'}.` : `Couldn't install ${r.name || name}: ${r.error || 'the installer failed'}.`, face: 'aside' };
    }
    if (r.removed) return { ok: true, line: ru ? `Удалила ${r.name}.${r.note ? ' Windows может вернуть его с обновлением.' : ''}` : `Removed ${r.name}.`, face: 'laugh' };
    return { line: ru ? `${r.name || name} сама не удалилась (${why(r.error) || 'деинсталлятор не отработал'}). Открыла «Установленные приложения» — найди её там и нажми «Удалить».`
      : `${r.name || name} didn't go (${r.error || 'its uninstaller failed'}). Installed apps is open: find it there and click Uninstall.`, face: 'aside' };
  }

  // Done without her brain: her line about it is her answer (buttons too, for a power or a file).
  quickDone(text, asked, done) {
    this.turn = 0;
    const silent = done.ok === true && !done.speak && asked.kind !== 'open' && asked.kind !== 'read' && !(asked.kind === 'pc' && asked.what === 'info') && !done.offer && !done.confirm && !done.files;
    if (silent) {
      const request = this.history.findLast(message => message.role === 'user' && message.content === text);
      if (request) {
        request.commandResult = { ok: true, kind: asked.kind, summary: done.summary || done.line || stepName(asked) };
        Promise.resolve(this.host.chatRemember(this.history)).catch(error => this.host.thought?.('error', error.message));
      }
      this.lastAt = Date.now();
      this.panel.stream('', { done: true });
      this.panel.setChatBusy(false);
      this.live('', { done: true });
      return;
    }
    const line = done.line || (done.offer ? `${fmt(this.t.openIt, { app: this.nameOf(done.offer) })}?` : '✓');
    this.host.thought?.('say', line);
    const observed = done.ok === true ? ` [[did: ${asked.kind}${asked.what ? ` ${asked.what}` : ''}]]` : '';
    this.remember({ role: 'assistant', content: `${line}${observed}` });
    this.live(line, { done: true });
    this.lastAt = Date.now();
    this.panel.stream(line, { done: true });
    const feeling = replyFeeling('', this.replyMood);
    if (asked.kind === 'open' || asked.kind === 'read' || asked.kind === 'pc' && asked.what === 'info' || done.question || done.confirm || done.offer || done.speak) this.vc?.said(line, true, { feel: feeling });
    this.panel.setFace(faceOf(feeling) || done.face || 'smug');
    this.panel.setChatBusy(false);
    // the buttons it may come with (a power, a reminder, files, a program to run): as after any answer
    if (done.offer || done.confirm || done.files || done.reminder) this.after('', '…', asked, done, text);
  }

  // an answer of hers, kept with your message before it
  remember(message) {
    this.history.push({ ...message, t: Date.now() });
    this.history = this.history.slice(-Math.max(KEEP, this.window * 3));
    const saved = Promise.resolve(this.host.chatRemember(this.history)).catch(error => {
      this.host.thought?.('error', `не удалось сохранить историю диалога: ${error.message}`);
      return false;
    });
    return saved;
  }

  // how many of the last messages she has in mind (Settings › Her memory)
  get window() {
    const selected = Number(this.brain.custom?.chatMemory);
    return Number.isInteger(selected) && selected >= 10 && selected <= 100 ? selected : REMEMBER;
  }

  listApps() {
    this.appsReady = this.host.openApps().then((list) => { this.apps = list || []; }).catch(() => {});
  }

  // What you asked plainly, read off your message (a small model doesn't always write its tag right):
  // { kind: 'media', action } | { kind: 'music', song } | { kind: 'close', name } | { kind: 'open', text }
  asked(text) {
    const command=this.parseLocalCommand(text);
    const group=command?.kind==='pc'?({timer:'timer',volume:'volume',snip:'capture',tidy:'windows',arrange:'windows',power:'power',settings:'system',info:'system',theme:'system'}[command.what]):{open:'folders',file:'folders',files:'folders',web:'web',site:'web',timer:'timer',remind:'remind',media:'media',music:'media',play:'media',youtube:'media',resumeMusic:'media',scroll:'scroll',read:'read',name:'memory',memo:'memory',shot:'capture',appkey:'apps',close:'apps',kill:'apps',install:'apps',uninstall:'apps',roblox:'folders'}[command?.kind];
    return group&&this.localCommands?.enabled?.[group]===false?null:command;
  }

  parseLocalCommand(text) {
    // a picture came with it: "найди это в интернете" is a search by that picture (her brain, main.js), never a search for a file or a page
    if (/\(Files: [^)]*\.(?:png|jpe?g|webp|gif|bmp)\b/i.test(text) && SEARCH_VERB.test(text.split('\n\n(Files:')[0])) return null;
    const count = text.trim().split(/\s+/).length;
    if (this.reminders) {
      const remind = parseReminder(text);
      if (remind) return { kind: 'remind', ...remind };
      // the time, said after she asked when ("dans 10 min")
      const w = this.waitingWhen;
      const when = w && Date.now() < w.until && count <= 6 && parseWhen(text);
      if (when && when.at > Date.now()) return { kind: 'remind', at: when.at, text: w.text };
    }
    const scroll = SCROLL_ASK.exec(text.trim());
    if (scroll) {
      const w = (scroll[1] || 'вниз').toLowerCase();
      const way = /верх|up|начал|top/.test(w) ? (/в\s+начало|до\s+начала|top/.test(w) ? 'top' : 'up') : /конец|bottom/.test(w) ? 'bottom' : 'down';
      return { kind: 'scroll', way, pages: Math.min(20, Number(scroll[2]) || 1) };
    }
    const read = READ_ASK.exec(text.trim());
    if (read) {
      const rest = (read[1] || '').trim();
      const repeat = /^(?:капри[,\s]+)?(?:пожалуйста[,\s]+)?повтори/i.test(text.trim());
      if (!NOT_READ.test(rest)) {
        const quoted = /^["«“'](.+)["»”']$/s.exec(rest)?.[1] || (rest.length > 24 && !/экран|screen|буфер|clipboard|выдел|скопир|selected/i.test(rest) ? rest : '');
        if (quoted) return { kind: 'read', text: quoted };
        const source = /экран|screen/i.test(rest) ? 'screen' : /буфер|clipboard|скопир/i.test(rest) ? 'clipboard' : /выдел|selected|selection/i.test(rest) ? 'selection' : null;
        if (source) return { kind: 'read', source };
        if (repeat && !rest) return { kind: 'read', again: true };
        if (!repeat && !rest) return { kind: 'read', source: 'auto' };
      }
    }
    const name = NAME_ASK.exec(text)?.[1];
    if (name) return { kind: 'name', name };
    if (this.look && !/не (?:смотри|гляди|снимай)|do not look|don't look/iu.test(text) && LOOK_ASK.test(text)) return { kind: 'look' };
    // a program in or out first ("установи дискорд" is not a question about the disk)
    const said = text.trim().replace(/[.!?]+$/, '');
    const install = INSTALL_ASK.exec(said)?.[1];
    if (install && count <= 8 && !NOT_PROGRAM.test(install) && !NOT_INSTALL.test(install)) return { kind: 'install', name: install.trim() };
    const uninstall = UNINSTALL_ASK.exec(said)?.[1];
    if (uninstall && count <= 8 && !NOT_PROGRAM.test(uninstall)) return { kind: 'uninstall', name: uninstall.trim() };
    // (v48) "открой next gen up": a program to open, named with "next" in it — never the media keys or a program's
    // "next" shortcut (it used to skip your track instead of opening the program)
    const opening = OPENING.test(said) && !/вкладк|\btabs?\b/i.test(said);
    // A named track on a named service takes precedence over that player's generic play shortcut.
    const spotifySong = SPOTIFY_ASK.exec(text)?.[1];
    const youtubeSong = YOUTUBE_ASK.exec(text)?.[1];
    if ([spotifySong, youtubeSong, PLAY_ASK.exec(said)?.[1], MUSIC_START.exec(said)?.[1]].some(value => value && HER_PICK.test(value))) return null;
    const controlOnly = /^(?:звук|воспроизведение|sound|playback|(?:следующ\p{L}*|предыдущ\p{L}*|next|previous)\s*(?:трек|песню|видео|track|song|video)?)$/iu;
    if (spotifySong && !VAGUE_SONG.test(spotifySong) && !controlOnly.test(spotifySong)) return { kind: 'music', song: songOf(spotifySong) };
    if (youtubeSong && !VAGUE_SONG.test(youtubeSong) && !controlOnly.test(youtubeSong)) return { kind: 'youtube', song: songOf(youtubeSong) };
    // a program's own control, by its keys ("замьють микрофон в дс", "следующий трек в спотифае")
    const appKey = opening ? null : findAppKey(said);
    if (appKey) return { kind: 'appkey', ...appKey };
    const pc = this.askedPc(text, count);
    if (pc) return pc;
    if (SHOT_ASK.test(text)) return { kind: 'shot' };
    const roblox = robloxGame(text);
    if (roblox) return { kind: 'roblox', game: roblox };
    // Research requests go to the model with dialogue context instead of opening a literal query here.
    const exts = fileTypes(text);
    if (SEARCH_VERB.test(text) && (FILE_WORD.test(text) || exts.length)) {
      const query = searched(text).split(' ').filter((w) => w && !NOT_A_NAME.has(w)).join(' ');
      const then = THEN_FOLDER.test(text) ? 'folder' : THEN_OPEN.test(text) ? 'open' : null;
      if (query || exts.length) return { kind: 'files', query, exts, then };
    }
    const media = opening ? null : MEDIA_ASK.find(([, re]) => re.test(text))?.[0];
    if (media && mediaSure(media, text, count)) return { kind: 'media', action: media };
    if (/^(?:пожалуйста[,\s]+)?(?:включи|включай|вруби|врубай|поставь|запусти)\s+(?:мне\s+)?(?:музыку|музычку|музон)(?:[,\s]+пожалуйста)?[\s.!]*$/iu.test(said) || /^(?:play|start|resume)\s+(?:some\s+|the\s+)?music[\s.!]*$/iu.test(said)) return { kind: 'resumeMusic' };
    const song = SPOTIFY_ASK.exec(text)?.[1];
    if (song) return { kind: 'music', song };
    const video = YOUTUBE_ASK.exec(text)?.[1];
    if (video) return { kind: 'youtube', song: songOf(video) };
    const kill = KILL_ASK.exec(text.trim());
    const killed = kill && (kill[1] || kill[2] || kill[3])?.trim();
    if (killed && killed.split(/\s+/).length <= 4 && !/^(?:время|таймер|звук|музык|будильник)/i.test(killed)) return { kind: 'kill', name: killed };
    const app = this.askedToClose(text);
    if (app) return { kind: 'close', name: app };
    if (GAME_ASK.test(text) && count <= 8) return { kind: 'open', text };
    const start = MUSIC_START.exec(text.trim())?.[1];
    if (start && !HER_PICK.test(start)) return { kind: 'play', song: songOf(start.replace(/[\s.!?]+$/, '')), musicOnly: true };
    const both = PLAY_AFTER.exec(text.trim());
    const after = both?.[1];
    // "ouvre discord et lance spotify": the first half too
    if (after && !VAGUE_SONG.test(after) && !HER_PICK.test(after)) return { kind: 'play', song: songOf(after.replace(/[\s.!?]+$/, '')), before: text.trim().slice(0, both.index) };
    const play = PLAY_ASK.exec(text.trim())?.[1];
    if (play && !VAGUE_SONG.test(play) && !HER_PICK.test(play)) {
      const musicOnly = /(?:^|\s)(?:песню|трек|музыку|song|track|music|musique|chanson)(?=\s|$)/iu.test(play)
        || /(?:^|\s)(?:на\s+фон\p{L}*|мелоди\p{L}{0,6}фон)(?:[.!?\s]|$)/iu.test(play);
      return { kind: 'play', song: songOf(play.replace(/[\s.!?]+$/, '')), musicOnly };
    }
    if (OPEN_ASK.test(text) && count <= 14) return { kind: 'open', text };
    return null;
  }

  // Something to do to your PC itself (system.js), read off your message: { kind: 'pc', what, ... }
  askedPc(text, count) {
    const pc = (what, more = {}) => ({ kind: 'pc', what, ...more });
    const power = POWER_ASK.find(([, re]) => re.test(text))?.[0];
    if (power === 'cancel') return pc('power', { power });
    if (power && (PC_WORD.test(text) || (['lock', 'sleep'].includes(power) && count <= 4))) {
      const when = ['shutdown', 'restart'].includes(power) && parseWhen(text);
      return pc('power', { power, seconds: when ? Math.round((when.at - Date.now()) / 1000) : 30 });
    }
    if (SNIP_ASK.test(text)) return pc('snip');
    if (UNTIDY_ASK.test(text)) return pc('tidy', { back: true });
    if (TIDY_ASK.test(text)) return pc('tidy');
    if (DARK_ASK.test(text)) return pc('theme', { dark: true });
    if (LIGHT_ASK.test(text)) return pc('theme', { dark: false });
    if (TIMER_ASK.test(text)) {
      const ms = duration(text);
      if (ms >= 1000) return pc('timer', { ms });
    }
    if (count <= 10) {
      const change = VOLUME_DELTA_ASK.exec(text);
      if (change && Number(change[2]) <= 100) return pc('volume', { delta: /громче|прибав|увелич|подними|louder|turn (?:it )?up/i.test(change[1]) ? Number(change[2]) : -Number(change[2]) });
      const level = VOLUME_ASK.exec(text)?.[1];
      if (level && Number(level) <= 100) return pc('volume', { level: Number(level) });
      if (/^(?:тише|убавь|убави|громче|louder|quieter)[.!?]*$/iu.test(text.trim())) return pc('volume', { delta: /^(?:громче|louder)/iu.test(text.trim()) ? 5 : -5 });
      const followup = VOLUME_FOLLOWUP.exec(text);
      const recent = this.history.slice(-3, -1);
      if (followup && Number(followup[1]) <= 100 && recent.some(message => typeof message.content === 'string' && VOLUME_CONTEXT.test(message.content))) return pc('volume', { level: Number(followup[1]) });
      if (UNMUTE_ASK.test(text)) return pc('volume', { mute: false });
      if (MUTE_ASK.test(text)) return pc('volume', { mute: true });
    }
    // "mets Discord à gauche et Chrome à droite"
    if (PLACE_VERB.test(text) && SIDE.some(([, re]) => re.test(text))) {
      const places = text.split(/\s+(?:et|and|y|e|и)\s+/i).map((part) => {
        const side = SIDE.find(([, re]) => re.test(part));
        if (!side) return null;
        const name = part.replace(PLACE_VERB, '').replace(side[1], '').replace(/\b(?:la|le|les|l['’]|the|el|o|a|fen[êe]tre|window|ventana|janela|окно)\b/gi, '').replace(/[\s.!?,]+/g, ' ').trim();
        return name.length >= 2 ? { name, side: side[0] } : null;
      }).filter(Boolean);
      if (places.length) return pc('arrange', { places });
    }
    if (count <= 12) {
      const page = SETTINGS_PAGES.find(([, re]) => re.test(text))?.[0];
      if (page && SETTINGS_WORD.test(text)) return pc('settings', { page });
      const info = INFO_ASK.find(([, re]) => re.test(text))?.[0];
      if (info && (QUESTION.test(text) || count <= 3)) return pc('info', { info });
      if (page && OPEN_ASK.test(text)) return pc('settings', { page });
    }
    return null;
  }

  // Doing it to your PC (system.js through host.pcDo): her line about it, a button first for its power.
  async pcNow(asked) {
    const t = this.t.pc;
    const run = (req) => this.host.pcDo(req);
    const gb = (bytes) => `${(bytes / 1024 ** 3).toFixed(bytes < 100 * 1024 ** 3 ? 1 : 0)} ${t.gb}`;
    switch (asked.what) {
      case 'settings':
        this.zap();
        return (await run({ action: 'settings', page: asked.page })) ? { ok: true, line: fmt(t.settings, { page: t.pages[asked.page] || asked.page }), face: 'smug' } : null;
      case 'info': {
        const r = await run({ action: 'info', what: asked.info });
        if (!r) return null;
        if (asked.info === 'battery') {
          if (r.none) return { line: t.noBattery, face: 'look' };
          return { line: fmt(r.charging ? t.charging : t.battery, { percent: r.percent }), face: r.percent < 20 && !r.charging ? 'wide' : 'look' };
        }
        if (asked.info === 'disk') return { line: fmt(t.disk, { free: gb(r.free), total: gb(r.total), drive: r.drive }), face: 'look' };
        if (asked.info === 'ram') return { line: fmt(t.ram, { used: gb(r.used), total: gb(r.total) }), face: 'look' };
        return { line: r.ip ? fmt(t.ip, { ip: r.ip }) : t.noIp, face: 'look' };
      }
      case 'volume': {
        this.capri.pulse();
        const r = await run({ action: 'volume', level: asked.level, delta: asked.delta, mute: asked.mute });
        if (!r) return null;
        return { ok: true, line: asked.mute === true ? t.muted : asked.mute === false ? t.unmuted : fmt(t.volume, { level: r.level }), face: 'smug' };
      }
      case 'timer': {
        const time = span(asked.ms);
        const r = this.reminders.add(Date.now() + asked.ms, fmt(t.timerDone, { time }), { timer: true });
        this.countdown();
        return { ok: true, line: fmt(t.timer, { time }), face: 'smug', reminder: r.id };
      }
      case 'snip':
        // she'd be in it: out of the way while you pick
        document.documentElement.style.visibility = 'hidden';
        setTimeout(() => { document.documentElement.style.visibility = ''; }, 2500);
        return (await run({ action: 'snip' })) ? { ok: true, line: t.snip, face: 'smug' } : null;
      case 'tidy': {
        if (asked.back) return (await run({ action: 'tidy', back: true })) ? { ok: true, line: t.back, face: 'smug' } : null;
        // she sweeps them off one after the other, front first, then they go
        const wins = this.capri.windows.wins.slice(0, 6);
        this.zap();
        wins.forEach((w, i) => setTimeout(() => {
          this.capri.fx.slices(w.x, w.y, w.w, Math.min(w.h, 500), { count: 8, life: 220 });
          this.voice.play('bolt', { soft: true });
        }, 120 + i * 110));
        await new Promise((r) => setTimeout(r, 200 + wins.length * 110));
        return (await run({ action: 'tidy' })) ? { ok: true, line: t.tidy, face: 'laugh' } : null;
      }
      case 'arrange': {
        this.zap();
        const lines = [];
        let placed = true;
        for (const { name, side } of asked.places) {
          const r = await run({ action: 'arrange', name, side });
          placed &&= Boolean(r?.found);
          lines.push(r?.found ? fmt(t.placed, { app: r.name, side: t.sides[side] }) : fmt(t.notOpen, { app: name }));
        }
        return { ok: placed, line: lines.join('\n'), face: placed ? 'smug' : 'aside' };
      }
      case 'theme':
        this.zap();
        return (await run({ action: 'theme', dark: asked.dark })) ? { ok: true, line: asked.dark ? t.dark : t.light, face: 'smug' } : null;
      case 'power': {
        if (asked.power === 'cancel') {
          if (!await run({ action: 'power', what: 'cancel' })) return null;
          this.shutdown = null;
          return { ok: true, line: t.cancelled, face: 'look' };
        }
        const timed = ['shutdown', 'restart'].includes(asked.power);
        const when = timed && asked.seconds > 35 ? fmt(t.in, { time: span(asked.seconds * 1000) }) : t.now;
        return { line: fmt(t.ask[asked.power], { when }), face: 'many', confirm: { ...asked, seconds: timed ? Math.max(30, asked.seconds) : 0, when } };
      }
      default:
        return null;
    }
  }

  // Your click on her button for your PC's power: done, or left alone.
  async powerNow(confirm, answer) {
    const t = this.t.pc;
    this.panel.setActions([]);
    if (!(await this.host.pcDo({ action: 'power', what: confirm.power, seconds: confirm.seconds }))) return;
    if (['shutdown', 'restart'].includes(confirm.power)) {
      this.shutdown = { at: Date.now() + confirm.seconds * 1000, what: confirm.power };
      this.countdown();
      this.addLine(answer, fmt(t.planned[confirm.power], { when: confirm.when }), 'smug');
    }
  }

  // Her countdowns in her ticker (a timer, the PC about to shut down), the soonest, whenever it
  // isn't showing Claude at work.
  countdown() {
    clearInterval(this.counting);
    const tick = () => {
      const t = this.t.pc;
      const now = Date.now();
      const timer = this.reminders?.upcoming.find((r) => r.timer && r.at > now);
      const items = [
        timer && { at: timer.at, verb: t.timerVerb },
        this.shutdown?.at > now && { at: this.shutdown.at, verb: t.powerVerb[this.shutdown.what] },
      ].filter(Boolean).sort((a, b) => a.at - b.at);
      const shown = this.panel.tickerAction;
      if (!items.length) {
        clearInterval(this.counting);
        if (shown?.countdown) this.panel.setTicker(null);
        return;
      }
      if (shown && !shown.countdown) return; // Claude at work comes first
      this.panel.setTicker({ verb: items[0].verb, target: left(items[0].at - now), thinking: true, countdown: true });
    };
    tick();
    this.counting = setInterval(tick, 1000);
  }

  // Doing it now. Resolves with her line about it ({ line, face }), or null if there was nothing to do.
  async doNow(asked) {
    if (this.brain.custom?.pcControl === false && !['remind', 'memo'].includes(asked.kind)) return null;
    if (asked.kind === 'pc') return this.pcNow(asked);
    if (asked.kind === 'install' || asked.kind === 'uninstall') return this.software(asked);
    const { t } = this;
    const custom = this.brain.custom;
    if (asked.kind === 'remind') {
      if (!asked.at) {
        this.waitingWhen = { text: asked.text, until: Date.now() + 3 * 60 * 1000 }; // her answer asks when
        return null;
      }
      this.waitingWhen = null;
      const r = this.reminders.add(asked.at, asked.text); // set before her answer is asked for: she knows
      const tr = this.brain.t.remind;
      return { ok: true, line: fmt(r.text ? tr.set : tr.setBare, { time: clock(r.at, this.brain.lang), text: r.text }), face: 'smug', reminder: r.id };
    }
    if (asked.kind === 'name') {
      custom.userName = asked.name; // her answer, being written now, already knows it
      this.host.setConfig({ userName: asked.name });
      return { ok: true, line: fmt(this.brain.t.custom.named, { name: asked.name }), face: 'laugh' };
    }
    if (asked.kind === 'memo') {
      const ru = this.brain.lang === 'ru';
      if (!asked.text) return { ok: false, line: ru ? 'Что именно записать в память?' : 'What should I remember?', question: true };
      try {
        const result = await this.host.chatRememberFact(asked.text, asked.sourceMessageId);
        if (result?.ok) return { ok: true, line: this.brain.t.custom.remembered, face: 'smug', speak: true };
        return { ok: false, line: result?.error || (ru ? 'Запись не сохранилась.' : 'The note could not be saved.'), speak: true };
      } catch {
        return { ok: false, line: ru ? 'Запись не сохранилась.' : 'The note could not be saved.', speak: true };
      }
    }
    if (asked.kind === 'appkey') {
      this.zap();
      // said without the program: each one it could be, in turn, until one is open
      const ru = this.brain.lang === 'ru';
      let r = null;
      for (const one of asked.tries || [asked]) {
        r = await this.host.appKeys?.({ proc: one.proc, keys: one.keys, back: one.back }).catch(() => null);
        if (r?.ok) return { ok: true, line: ru ? one.ru : one.en, face: 'smug' };
        if (!/no open window/.test(r?.error || '')) break;
      }
      const names = [...new Set((asked.tries || [asked]).map((o) => o.name))].join(ru ? ' / ' : ' / ');
      const why = /no open window/.test(r?.error || '')
        ? (asked.loose
          ? (ru ? `Не нашла открытого окна: ${names}. Если программа в трее — разверни её и повтори.` : `No window of ${names} is open. If it's in the tray, bring it up and ask again.`)
          : (ru ? `${asked.name} не открыт на экране (в трее не достану): разверни его, и повтори.` : `${asked.name} has no window open (I can't reach it in the tray): bring it up and ask again.`))
        : (ru ? `Не получилось нажать в ${asked.name}: ${r?.error || 'нет ответа'}.` : `Couldn't press it in ${asked.name}: ${r?.error || 'no answer'}.`);
      return { line: why, face: 'aside' };
    }
    if (asked.kind === 'media') {
      if (asked.action === 'play' && this.host.resumeMusic) return this.doNow({ kind: 'resumeMusic' });
      this.capri.pulse();
      return (await this.host.media(asked.action)) ? { ok: true, line: t.media[asked.action], face: 'smug' } : null;
    }
    if (asked.kind === 'resumeMusic') {
      const result = await this.host.resumeMusic();
      if (result?.ok) return { ok: true, line: t.media.play, face: 'smug' };
      if (result?.needsMusic) return { ok: false, question: true, line: this.brain.lang === 'ru' ? 'Какой трек, исполнителя или плейлист включить?' : 'Which song, artist or playlist should I play?', face: 'look' };
      return { ok: false, line: this.brain.lang === 'ru' ? 'Не получилось возобновить музыку. Проверь плеер.' : 'Could not resume music. Check the player.', face: 'aside' };
    }
    if (asked.kind === 'music') {
      this.zap();
      return (await this.host.music(asked.song)) ? { ok: true, line: fmt(t.music, { song: asked.song }), face: 'laugh' } : null;
    }
    if (asked.kind === 'youtube') return this.youtube(asked.song);
    if (asked.kind === 'roblox') {
      this.zap();
      const res = await this.host.roblox(asked.game);
      if (!res) return null;
      if (!res.name) return { line: fmt(t.robloxNone, { game: asked.game }), face: 'aside' };
      return { line: fmt(res.app ? t.robloxPlay : t.robloxPage, { game: res.name }), face: 'laugh' };
    }
    if (asked.kind === 'web') {
      this.zap();
      const opened = await this.host.webSearch(asked.query, { images: Boolean(asked.images) });
      // "...find yourself in them": the page loads, then she looks at it like at anything on screen
      if (opened && asked.herself) setTimeout(() => this.sendLook(this.brain.lang === 'ru' ? 'найди на экране себя, Капри' : 'find yourself on my screen', this.turn), 5500);
      return opened ? { line: fmt(t.web, { query: asked.query }), face: 'smug' } : null;
    }
    if (asked.kind === 'files') {
      const results = await this.host.searchFiles({ query: asked.query, exts: asked.exts });
      const asking = asked.query || asked.exts.map((e) => `.${e}`).join(' ');
      if (!results.length) return { line: fmt(t.filesNone, { query: asking }), face: 'aside' };
      const list = results.slice(0, 3).map((f) => `${f.name} (${f.folder})`).join(', ');
      const lines = [fmt(results.length === 1 ? t.fileFound : t.filesFound, { count: results.length, list })];
      // "…and open the folder" / "…and open it": done right away, on the newest one
      if (asked.then === 'folder' && (await this.host.openFile(results[0].path, true))) lines.push(fmt(t.folderOpened, { name: results[0].name }));
      // (never a program or a script on its own: that one waits for its button)
      const runs = /\.(exe|bat|cmd|ps1|vbs|vbe|js|jse|wsf|msi|reg|scr|com|jar|hta)$/i.test(results[0].name);
      if (asked.then === 'open' && !runs && (await this.host.openFile(results[0].path))) lines.push(lineText(t.opened, { app: results[0].name }));
      return { line: lines.join('\n'), face: 'smug', files: results };
    }
    if (asked.kind === 'kill') {
      const ru = this.brain.lang === 'ru';
      const r = await this.host.killProcess(asked.name).catch((err) => ({ ok: false, error: err.message }));
      if (!r.ok) return { line: ru ? `Не вышло: ${r.error}` : `Couldn’t: ${r.error}`, face: 'aside' };
      this.zap();
      const count = r.processes > 1 ? ` (процессов: ${r.processes})` : '';
      const line = ru ? lineText(t.killed, { app: r.killed, count }) : `Done: ${r.killed} killed.`;
      return { ok: true, line, face: 'smug' };
    }
    if (asked.kind === 'scroll') {
      const ru = this.brain.lang === 'ru';
      this.zap();
      const r = await this.host.pcScroll?.({ way: asked.way, pages: asked.pages }).catch(() => null);
      if (!r?.ok) return { line: ru ? `Не получилось прокрутить${r?.error ? `: ${r.error}` : ''}.` : `Couldn’t scroll${r?.error ? `: ${r.error}` : ''}.`, face: 'aside' };
      return { ok: true, line: ru ? { down: 'Прокрутила вниз.', up: 'Прокрутила вверх.', top: 'Вернула в начало.', bottom: 'Долистала до конца.' }[asked.way] : { down: 'Scrolled down.', up: 'Scrolled up.', top: 'Back at the top.', bottom: 'At the bottom.' }[asked.way], face: 'smug' };
    }
    if (asked.kind === 'read') {
      // read ONCE: the text is shown and said aloud in one go (not while she is "reading" and again when ready)
      const ru = this.brain.lang === 'ru';
      let text = asked.text || '';
      if (asked.again) {
        const last = [...this.history].reverse().find((m) => m.role === 'assistant' && typeof m.content === 'string' && m.content.trim());
        text = last ? clean(last.content).trim() : '';
        if (!text) return { line: ru ? 'Повторять пока нечего.' : 'Nothing to repeat yet.', face: 'aside' };
      } else if (!text) {
        const order = asked.source === 'auto' ? ['selection', 'clipboard', 'screen'] : [asked.source];
        for (const source of order) {
          const r = await this.host.readText?.({ source }).catch(() => null);
          if (r?.ok && r.text?.trim()) { text = r.text.trim(); break; }
        }
        if (!text) return { line: ru ? 'Читать нечего: ничего не выделено, буфер пуст и на экране нет текста.' : 'Nothing to read: no selection, an empty clipboard and no text on screen.', face: 'aside' };
      }
      return { line: text.length > 1800 ? `${text.slice(0, 1800).replace(/\s+\S*$/, '')}…` : text, face: 'look' };
    }
    if (asked.kind === 'shot') {
      // not her nor her panel in it
      document.documentElement.style.visibility = 'hidden';
      await new Promise((r) => setTimeout(r, 180));
      const shot = await this.host.screenshot();
      document.documentElement.style.visibility = '';
      this.voice.play('tick');
      return shot ? { line: fmt(t.shot, { name: shot.name }), face: 'smug', files: [shot] } : null;
    }
    if (asked.kind === 'play') {
      // what came before an "and" first ("ouvre discord et…"), unless it's YouTube, where the song goes anyway
      const first = asked.before && OPEN_ASK.test(asked.before) && !/youtube/i.test(asked.before)
        ? await this.doNow({ kind: 'open', text: asked.before }) : null;
      // "joue à Brawlhalla" is a game, "lance spotify" an app; anything else, a song
      const game = asked.musicOnly ? null : await this.host.findLaunch(asked.song);
      const then = game && ['steam', 'epic', 'app', 'file'].includes(game.kind) && !game.risky ? await this.openNow(game) : await this.youtube(asked.song);
      if (!first?.line) return then;
      return { ...then, ok: first.ok === true && then?.ok === true, line: [first.line, then?.line].filter(Boolean).join('\n'), face: then?.face || first.face };
    }
    const site = namedSite(asked.text);
    const item = await this.host.findLaunch(asked.text);
    if (site && (!item || BROWSER.test(item.name))) {
      this.zap();
      return (await this.host.openSite(site.url)) ? { ok: true, line: fmt(t.siteOpened, { site: site.name }), face: 'laugh' } : null;
    }
    // "открой сайт X" / "open site X": a site you name opens, whatever it is (your browser, your choice): its address
    // when you said one, else the first result for its name (DuckDuckGo's "I'm feeling lucky")
    const web = !item || BROWSER.test(item.name) ? siteAsked(asked.text) : null;
    if (web?.blocked) return { line: this.brain.lang === 'ru' ? 'Этот сайт я не открываю.' : 'I don’t open that site.', face: 'aside' };
    if (web) {
      this.zap();
      return (await this.host.openSite(web.url)) ? { ok: true, line: fmt(this.t.siteOpened, { site: web.name }), face: 'laugh' } : null;
    }
    if (!item) return null; // nothing by that name here: her tag may still say what you meant
    return this.openNow(item);
  }

  // An app, a game, a file or a folder: opened, or behind a button when it would run something.
  async openNow(item) {
    if (item.risky) return { offer: item };
    this.zap();
    const res = await this.host.launch(item);
    const name = this.nameOf(item);
    const ru = this.brain.lang === 'ru';
    const launcher = item.kind === 'epic' ? 'Epic Games' : item.kind === 'steam' ? 'Steam' : '';
    const line = !res.ok ? `${this.t.failed} ${res.error}`
      : res.status === 'alreadyRunning' ? (ru ? `${name} уже запущена.` : `${name} is already running.`)
      : res.status === 'running' ? (ru ? lineText(this.t.launched, { app: name }) : `${name} is running; the process was checked.`)
      : ['known','folder'].includes(item.kind) || ['path','file'].includes(item.kind) && !/\.(?:exe|lnk)$/i.test(item.id || '')
        ? lineText(this.t.opened, { app: name })
        : (ru ? `Передала команду запуска ${name}${launcher ? ` в ${launcher}` : ''}. Запуск ещё не подтверждён.` : `Sent the launch request for ${name}${launcher ? ` to ${launcher}` : ''}. Startup has not been confirmed yet.`);
    return { ok: Boolean(res.ok), line, speak: true, face: res.ok ? 'laugh' : 'aside' };
  }

  // how she calls it: a folder like Downloads in her words, anything else by its name
  nameOf(item) {
    return item.kind === 'known' ? this.t.folders[item.id] || item.name : item.name;
  }

  // The song itself on YouTube (the right video, not a search), in your browser.
  async youtube(song) {
    this.zap();
    const res = await this.host.youtube(song);
    if (!res) return null;
    const ru = this.brain.lang === 'ru';
    if (res.reason === 'unavailable') return { ok: false, speak: this.spoken, line: ru ? 'Не получилось загрузить YouTube. Попробуй ещё раз.' : 'YouTube could not be loaded. Please try again.', face: 'aside' };
    if (res.searchOpened) return { ok: true, line: ru ? `Открыла подборки на YouTube: ${res.query}. Выбери подходящую.` : `Opened YouTube mixes for ${res.query}. Choose one to play.`, face: 'look' };
    if (res.reason === 'no_match' && res.artistRequested) return { ok: false, speak: this.spoken, face: 'aside', line: ru
      ? 'Не нашла на YouTube эту запись по названию и исполнителю.'
      : 'I couldn’t find that recording on YouTube by title and artist.' };
    if (res.reason === 'no_match') return { ok: false, question: true, face: 'look', line: ru
      ? 'Не нашла точного совпадения. Можешь уточнить название или исполнителя?'
      : 'I couldn’t find an exact match. What’s the song title or artist?' };
    if (!res.title) return { ok: false, speak: this.spoken, face: 'aside', line: ru ? 'Не получилось открыть трек на YouTube.' : 'I couldn’t open the song on YouTube.' };
    const link = res.url ? ` (${res.url})` : '';
    return { ok: true, line: fmt(this.t.youtube, { title: res.title }), summary: ru
      ? `Открыла видео «${res.title}»${link}. Звук не проверен.` : `Opened video: ${res.title}${link}. Audio playback not verified.`, face: 'laugh' };
  }

  // Once she has answered: her line about what she did, else the app you asked to close, else what
  // her tag asks for, if your message (text) asked for that kind of thing.
  async after(raw, answer, asked, early, text) {
    if (this.brain.custom?.pcControl === false && asked?.kind !== 'remind') return;
    const { t } = this;
    const done = early && (await early);
    if (done?.reminder) {
      // a reminder set: a button to take it back, right there
      this.addLine(answer, done.line, done.face);
      const tr = this.brain.t.remind;
      this.panel.setActions([{ id: 'cancel', label: tr.cancel }], () => {
        this.reminders.remove(done.reminder);
        this.panel.setActions([]);
        this.addLine(answer, tr.cancelled, 'aside');
      });
      return undefined;
    }
    if (done?.offer) return this.launch(done.offer, answer); // it would run something: your click first
    if (done?.confirm) {
      // your PC's power: her two buttons
      this.addLine(answer, done.line, done.face);
      const t = this.t.pc;
      this.panel.setActions([{ id: 'yes', label: t.yes[done.confirm.power], primary: true }, { id: 'no', label: t.no }], (id) => {
        if (id === 'yes') return this.powerNow(done.confirm, answer);
        this.panel.setActions([]);
        return this.addLine(answer, t.kept, 'look');
      });
      return undefined;
    }
    if (done?.files) {
      // what she found (or the screenshot): a button to open the first, and to see where it is
      this.addLine(answer, done.line, done.face);
      const [first, second] = done.files;
      const actions = [{ id: 'open', label: fmt(t.openIt, { app: first.name }), primary: true }];
      if (second) actions.push({ id: 'second', label: fmt(t.openIt, { app: second.name }) });
      actions.push({ id: 'folder', label: t.showFolder });
      this.panel.setActions(actions, (id) => {
        if (id === 'folder') return this.host.openFile(first.path, true);
        return this.host.openFile((id === 'second' ? second : first).path);
      });
      return undefined;
    }
    if (done) return this.addLine(answer, done.line, done.face);
    if (asked?.kind === 'remind') return undefined; // no time said: her answer asks when
    if (asked?.kind === 'close') return this.offerClose(asked.name, answer);
    if (asked && asked.kind !== 'open') return undefined; // music that didn't work out: nothing more to offer
    const closeTag = tagged(raw);
    if (closeTag) return wanted('close', text) ? this.offerClose(closeTag, answer) : undefined;
    const tag = TAG.exec(raw);
    if (!tag) return undefined;
    const kind = tag[1].toLowerCase();
    const value = tag[2].trim();
    if (!value || !wanted(kind, text)) return undefined;
    if (kind === 'media') return MEDIA_ACTIONS.has(value.toLowerCase()) ? this.media(value.toLowerCase(), answer) : undefined;
    // a song she picked: on YouTube, the right video (on Spotify if that's what you said)
    if (kind === 'music') return /spotify/i.test(text) ? this.music(value, answer) : this.playOn(value, answer);
    if (kind === 'site') return this.offerSite(value, answer);
    const item = await this.host.findLaunch(value);
    if (item) return this.launch(item, answer);
    const site = namedSite(value); // "[[open: YouTube]]": a site, not an app
    return site ? this.offerSite(site.url, answer) : this.addLine(answer, fmt(t.notInstalled, { app: value }));
  }

  // her answer, with a line of what she did under it
  addLine(answer, line, face = null) {
    if (!this.open || this.turn) return;
    this.panel.stream(answer === '…' ? line : `${answer}\n${line}`, { done: true }); // nothing but a tag: just the line
    if (face) this.panel.setFace(face);
  }

  // a bolt of red lightning off her fingers, at whatever she's doing on your PC
  zap() {
    const h = this.capri.head();
    this.capri.zap(h.x + this.capri.towardCenter() * 280, h.y - 170);
  }

  // An app or a game her tag asked for: behind a button (now: the button was clicked).
  async launch(item, answer, { now = false } = {}) {
    const { t } = this;
    if (!this.open || this.turn) return;
    if (!now) {
      this.panel.setActions(
        [{ id: 'open', label: fmt(t.openIt, { app: this.nameOf(item) }), primary: true }, { id: 'no', label: t.no }],
        (id) => (id === 'open' ? this.launch(item, answer, { now: true }) : this.panel.setActions([])),
      );
      return;
    }
    this.panel.setActions([]);
    this.zap();
    const done = await this.openNow({ ...item, risky: false });
    this.addLine(answer, done.line, done.face);
  }

  async playOn(song, answer) {
    const done = await this.youtube(song);
    if (done) this.addLine(answer, done.line, done.face);
  }

  // The media keys: pause, next, louder…
  async media(action, answer) {
    this.capri.pulse();
    const ok = await this.host.media(action);
    if (ok) this.addLine(answer, this.t.media[action], 'smug');
  }

  // A Spotify search, in the app if it's there.
  async music(song, answer) {
    this.zap();
    const ok = await this.host.music(song);
    if (ok) this.addLine(answer, fmt(this.t.music, { song }), 'laugh');
  }

  // A website: always behind a button that shows where it goes.
  offerSite(address, answer) {
    const { t } = this;
    let host;
    try {
      host = new URL(/^https?:\/\//i.test(address) ? address : `https://${address}`).hostname;
    } catch {
      return;
    }
    if (!this.open || this.turn || !host.includes('.')) return;
    this.panel.setActions(
      [{ id: 'site', label: fmt(t.siteIt, { site: host }), primary: true }, { id: 'no', label: t.no }],
      async (id) => {
        this.panel.setActions([]);
        if (id !== 'site') return;
        const ok = await this.host.openSite(address);
        if (ok) this.addLine(answer, fmt(t.siteOpened, { site: host }));
      },
    );
  }

  // "close am music pls": an app that's open, named in a message asking to close something.
  askedToClose(text) {
    if (!CLOSE_ASK.test(text)) return null;
    const said = simple(text);
    let best = null;
    for (const app of this.apps) {
      for (const name of [simple(app.name), simple(app.label)]) {
        if (name.length >= 3 && said.includes(name) && (!best || name.length > best.length)) best = { app, length: name.length };
      }
    }
    return best?.app.name || null;
  }

  // She was asked to close an app: a button with its name, and nothing happens until you click it.
  async offerClose(wanted, answer) {
    const { t } = this;
    const app = await this.host.findApp(wanted);
    if (!this.open || this.turn) return;
    if (!app) {
      this.panel.stream(`${answer}\n${fmt(t.notFound, { app: wanted })}`, { done: true });
      return;
    }
    this.panel.setActions(
      [{ id: 'close', label: fmt(t.closeIt, { app: app.name }), primary: true }, { id: 'no', label: t.no }],
      (id) => (id === 'close' ? this.closeApp(app) : this.panel.setActions([])),
    );
  }

  async closeApp(app, force = false) {
    const { t, capri } = this;
    this.panel.setActions([]);
    // a bolt of red lightning off her fingers, at it
    const h = capri.head();
    capri.zap(h.x + capri.towardCenter() * 280, h.y - 170);
    const res = await this.host.closeApp(app.name, force);
    if (!this.open) return;
    let line;
    if (res.error) line = `${t.failed} ${res.error}`;
    else if (!res.running) line = lineText(force ? t.forced : t.closed, { app: app.name });
    else line = fmt(force ? t.unkillable : t.stillOpen, { app: app.name });
    this.panel.setFace(res.running || res.error ? 'aside' : 'laugh');
    this.panel.stream(line, { done: true });
    this.remember({ role: 'assistant', content: line });
    // it hid in the tray, or it's asking you to save something: forcing it is your call
    if (res.running && !force && !res.error) {
      this.panel.setActions(
        [{ id: 'force', label: t.force, primary: true }, { id: 'leave', label: t.leave }],
        (id) => (id === 'force' ? this.closeApp(app, true) : this.panel.setActions([])),
      );
    }
    this.listApps();
  }

  // What she can do on the PC when you ask (Windows), and nothing else.
  // Her hands, as tools her brain calls itself (main.js runs them): the same few lines every time, for speed.
  handsPowers() {
    return [
      'Use the provided tools for requested Windows actions; ordinary conversation needs no tools. Read the entire request, preserve names and paths, resolve follow-ups from the conversation, and do all requested steps in order.',
      'Prefer specific tools over run_command: open_app/open_path, find_files/read_file/inspect_file, create_file/edit_file/create_document, media/music, remind, and settings. Tool schemas describe their arguments. Use read_screen before visual clicks; use_pc for multi-click jobs. Inspect files before describing or editing them; never guess screen contents or search results.',
      'Act before confirming success; check tool results. If something fails, try a relevant alternative once, then report what failed. Do not retry the same failed action indefinitely. Never repeat a completed action. Ask only when the target is genuinely ambiguous; confirmations are handled by the tools.',
      'Only perform actions the user requested. Preserve exact song title AND artist. Do not substitute another app, file or track silently. Use actual tool calls, not text pretending to call a tool.',
      'Example: user «Открой Spotify» means call open_app with name «Spotify», wait for its result, then confirm. Saying «открываю» alone does nothing. Likewise «найди файл» requires find_files before an answer about results.',
      'Remember uses remember; user name uses call_me; timers/reminders use remind (ask when if missing). Retrieve older conversations with recall_conversation. After acting, summarize confirmed results briefly in character. Give complete text or code when requested.',
      this.brain.custom?.fullAccess ? 'The user enabled full PC access; runtime permissions and confirmation rules still apply. Do not invent permission errors or claim success without a tool result.' : '',
    ].filter(Boolean);
  }

  // Her brain wants to do something that needs your yes (pctools.js): asked right in her chat, with two buttons
  // (or say "yes" / "no" out loud).
  askFromBrain({ id, chat, kind, text, why, options, allowText = false }) {
    if (!this.open || chat !== this.turn) {
      this.host.agentAnswer(id, false);
      return;
    }
    const lang = this.brain.lang;
    const a = ASK[lang] || ASK.en;
    if (kind === 'choice' && Array.isArray(options)) {
      this.pendingAsk = { id, options, allowText };
      const question = text + (allowText ? (lang === 'ru' ? '\nМожно ответить в чате или голосом.' : '\nYou can answer in chat or by voice.') : '');
      this.host.chatLive?.({text:[clean(this.answer),question].filter(Boolean).join('\n'),ask:{id,options,allowText}});
      this.panel.setFace('look');this.panel.stream([clean(this.answer),question].filter(Boolean).join('\n'));
      this.panel.setActions([...options.map((label,i)=>({id:String(i),label,primary:i===0})),{id:'cancel',label:a.no}],choice=>this.answerAsk(options[Number(choice)]||null));
      if (this.spoken && typeof this.vc?.sayQuestion === 'function') this.vc.sayQuestion(text);
      else this.voice.play('alert');
      return;
    }
    const shown = kind === 'power' ? (POWER_WORDS[lang] || POWER_WORDS.en)[text] || text : text;
    const cmd = kind === 'command' || kind === 'admin';
    const head = fmt(a[kind] || a.command, { text: cmd ? '' : shown }).trim();
    const body = cmd ? `${why ? `${why}\n` : ''}> ${String(text).slice(0, 400)}` : kind === 'edit' && why ? `> ${why}` : '';
    // asked in the Mainframe's Chat tab too (you may be typing there, not looking at her)
    this.host.chatLive?.({ text: [clean(this.answer), head, body].filter(Boolean).join('\n'), ask: { id, yes: a.yes, no: a.no } });
    this.pendingAsk = { id };
    this.panel.setFace('look');
    this.panel.stream([clean(this.answer), head, body].filter(Boolean).join('\n'));
    this.panel.setActions([{ id: 'yes', label: a.yes, primary: true }, { id: 'no', label: a.no }], (choice) => this.answerAsk(choice === 'yes'));
    this.voice.play('alert');
  }

  answerAsk(yes) {
    const ask = this.pendingAsk;
    if (!ask) return false;
    this.clearAsk();
    if (ask.options) this.host.agentChoice(ask.id, typeof yes === 'string' && (ask.allowText || ask.options.includes(yes)) ? yes.trim().slice(0, 2000) : null);
    else this.host.agentAnswer(ask.id, yes);
    this.panel.stream(clean(this.answer) || '…');
    return true;
  }

  clearAsk() {
    if (!this.pendingAsk) return;
    this.pendingAsk = null;
    this.beatAt = Date.now();
    this.panel.setActions([]);
    this.host.chatLive?.({ text: clean(this.answer), ask: null });
  }

  powers() {
    if (this.brain.custom?.pcControl === false) return ['PC action tools are disabled in settings. Do not open, edit, close or control apps or files. Explain this setting briefly when an action is requested; do not pretend to have acted.'];
    const lines = [
      'When the user clearly asks to open an app, game, file or website, play a specific song or control playback, end the reply with the appropriate tag: [[open: NAME]], [[music: ARTIST - SONG]], [[media: ACTION]] (pause, play, next, previous, volup, voldown or mute), or [[site: ADDRESS]]. Ask a focused question if the target is unclear. For music, emit a tag only for a real title and artist. Some actions need a button confirmation. Never claim they have already happened.',
    ];
    if (this.apps.length) {
      const open = this.apps.map(({ name, label }) => (label && label !== name ? `${name} (${label})` : name)).join(', ');
      lines.push(`You can also close an app that's open, only when they ask you to: end your answer with [[close: NAME]], NAME being the exact name from this list (the part before the parentheses). They get a button to confirm it. Apps open right now: ${open}.`);
    }
    if (this.reminders) {
      lines.push('You keep reminders for the user: when they ask you to remind them of something at a given time, your system sets it from their message as they send it (a line under your answer shows it). Just confirm it in a few words, in character, and never say you can\'t. If they didn\'t say when, ask them when.');
      const soon = this.reminders.upcoming.slice(0, 6);
      if (soon.length) lines.push(`Reminders you're keeping for them: ${soon.map((r) => `${clock(r.at, this.brain.lang)}${r.text ? ` (${r.text})` : ''}`).join('; ')}.`);
    }
    lines.push('Your system also searches the user\'s files when they ask you to find one, searches the web when they ask, takes screenshots, and starts Roblox games by name: what it did shows under your answer, so never make up file names or results.');
    lines.push('Apart from that, you can\'t see the user\'s screen or files, and you can\'t touch anything else on their PC (settings, files): if asked, say plainly that you can\'t, in character, and don\'t pretend to.');
    return lines;
  }

  // An immediate panel notice with actions, outside the saved conversation.
  // False if she's in the middle of an answer.
  interject(line, actions, onAction, { speak = true } = {}) {
    if (!this.open || this.turn) return false;
    this.panel.setFace('look');
    this.panel.stream(line, { done: true });
    this.panel.setActions(actions, onAction);
    if (speak) this.speak(line, 'look');
    return true;
  }

  // Prepared ambient lines are spoken without becoming conversation history.
  scripted(line, face = '', { windowTransition = false } = {}) {
    const text = clean(String(line || '')).trim();
    if (!text || text.length < 2 || !this.vc?.voiceOn || this.turn || this.vc.speaking || this.vc.hushed?.()) return;
    const now = Date.now();
    const key = text.replace(/\s+/g, ' ').toLocaleLowerCase();
    const recent = (this.scriptedHistory || []).filter(entry => now - entry.at < 30 * 60000);
    if (!windowTransition && (this.lastScripted && now - this.lastScripted.at < 30000 || recent.some(entry => entry.key === key))) return;
    this.scriptedHistory = [...recent, { key, at: now }].slice(-64);
    this.lastScripted = { text, at: now };
    this.speak(text, face);
  }

  // (v62) said aloud in her voice (when it's on), unless she's in the middle of answering you
  speak(text, face = '') {
    if (!this.vc?.voiceOn || this.turn) return;
    const v = forVoice(text);
    if (v.text) this.vc.speaker.say(v.text, replyFeeling(FACE_FEEL[face] || '', this.emotionalMood));
  }

  // What the user made her (custom.js): their name, how they want her, what to remember.
  personal() {
    const { userName, persona } = this.brain.custom || {};
    return [
      userName ? `The user's name is ${userName}: call them that now and then.` : `You do not know the user's name. Never guess it from a Windows account, file path, workspace folder or tool output.`,
      persona && this.brain.custom?.dialogStyle !== 'none' ? `How the user wants you to be, in their own words (follow the selected role and character): ${persona}` : '',
    ].filter(Boolean);
  }

  recordFeeling(feeling, id) {
    if (!feeling || this.replyMood?.preview || (this.moodTurn === id && this.moodFeel === feeling)) return;
    this.moodTurn = id; this.moodFeel = feeling;
    this.host.mood?.(feeling, 'dialogue');
  }

  onDelta(id, piece) {
    if (id !== this.turn) return;
    this.lastAt = Date.now(); // her answer coming in: the silence counts from when she's done
    this.beatAt = Date.now(); // …and she isn't stuck
    this.answer += piece;
    const emotion = feelOf(this.answer);
    this.recordFeeling(emotion, id);
    const feeling = replyFeeling(emotion, this.replyMood);
    if (feeling && feeling !== this.displayFeeling) { this.displayFeeling = feeling; this.panel.setFace(faceOf(feeling)); }
    const layoutGuess = inputLayout(this.answer);
    const shown = clean(this.answer, this.brain.lang, this.keepFullReply);
    this.panel.stream(shown);
    this.live(shown);
    // (v60) her voice on: said sentence by sentence as they come in, not after the whole answer (much sooner)
    if (this.vc?.voiceOn && /[\p{L}\p{N}]/u.test(shown) && !(layoutGuess && layoutGuess.to === this.brain.lang)) {
      if (!this.briefVoice) this.vc.said(shown, false, { raw: this.answer, feel: feeling });
      else if (shown) this.vc.said(spokenReply('', shown), false, { feel: feeling });
    }
    else this.voice.play('blip'); // her blips as the words come in
  }

  // Her language, in it, for right by the message (above).
  languageNote() {
    return `Reply in ${this.brain.lang}. Use this selected language for all answers, unless the user explicitly requests a translation or a different language. Russian must use Cyrillic, never transliteration. Preserve code, links and proper names.`;
  }

  // A shorter one, for when she looks at your screen (look.js): who she is, how she talks, how she
  // feels about you right now, and what she's asked to do with the picture.
  lookPersona() {
    const lang = IN_LANGUAGE[this.brain.lang] || IN_LANGUAGE.en;
    return [
      selectedRole(this.brain.custom),
      selectedCharacter(this.brain.custom),
      deliveryRules(this.brain.custom),
      imageRules(this.brain.custom),
      'Describe the actual visible content directly and in enough detail to answer the user. Preserve readable names and say where they appear when the location is visible. Admit uncertainty or unreadable details. Keep the selected character without replacing the description.',
      expressiveStyle(this.brain.custom) ? 'Speak naturally in the selected style, with varied reactions when appropriate.' : 'Use the same direct, restrained tone in text and speech.',
      (this.brain.custom?.dialogStyle || 'capri') === 'capri' && !this.brain.custom?.role && !this.brain.custom?.character ? SLANG_RULE : '',
      'Do not volunteer sensitive information when it is unrelated to the request; answer an explicit question about the user’s own screen directly.',
      ...this.personal(),
      ...(expressiveStyle(this.brain.custom) && this.bond ? [this.bond.persona()] : []),
      ...(expressiveStyle(this.brain.custom) ? [this.bond?.moodLine()].filter(Boolean) : []),
      expressiveStyle(this.brain.custom) ? moodNote(this.turn ? this.replyMood || this.emotionalMood : this.emotionalMood) : '',
      DIALOG_STYLES[this.brain.custom?.dialogStyle || 'capri'],
      lang.last,
    ].filter(Boolean).join('\n');
  }

  // Who she is, how she talks, and what's going on right now.
  persona() {
    const lang = IN_LANGUAGE[this.brain.lang] || IN_LANGUAGE.en;
    // who she plays and how she is: yours if you wrote them (Mainframe › Role), else hers
    const role = selectedRole(this.brain.custom);
    const character = selectedCharacter(this.brain.custom);
    return [
      role,
      ...(!this.agent ? [] : [`Right now it's ${new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date())}, the user's time.`]),
      'Talk about what the user talks about. Treat this as one continuing conversation: use earlier turns to understand short follow-ups, pronouns, callbacks and unfinished thoughts; answer the latest message in context, keep your opinions and facts consistent, and do not restart with a generic introduction.',
      character,
      'Priority: the role and character above are who you are, in the user\'s own words. The notes after them are technique and safety, not a competing persona: when one seems to pull against your role, keep the role and apply the note only as far as it does not erase it. A tone preset changes wording, never identity.',
      `Rules: ${LENGTH[this.brain.custom?.replyLen] || LENGTH.normal} Use paragraphs, lists or code when they make the answer clearer. Keep the voice of your role; never let generic assistant phrasing replace it.`,
      'Speak cleanly: never stutter or repeat syllables of a word, never trail off with "..." or "…", no empty filler. (Interjections like «ха-ха», «м-м», «ну-ну» are not stuttering: they are fine.) Clear sentences, to the point.',
      (this.brain.custom?.role || this.brain.custom?.character || !expressiveStyle(this.brain.custom))
        ? 'Keep the selected role and character in speech as well as text. You may use a hidden [[feel: calm]] tag before the reply; never force teasing, interjections or slang into a formal role.'
        : VOICE_RULE,
      // the native Capri (Brain.cs): what she just did stays in mind; promises are kept with tools
      'Keep the conversation context for follow-ups about a file or task. If something was not found, report the observed result accurately and use a relevant available tool for the next requested step.',
      // her machinery (Brain.cs, Machinery): no made-up people, no apology loops
      'Never make up names, messages or things nobody said: call people only by names you have actually seen or heard. If you got something wrong, correct it once in a few words and move on, and never apologise for the same thing twice. Older chat slips out of your memory, so something you said before that you can\'t place now isn\'t a mistake: leave it alone.',
      // her safety lines (Brain.cs, Safety): part of who she is, always after her personality
      expressiveStyle(this.brain.custom) ? 'How you look out for them: your chaos lives on the screen. Games, shows, songs, memes and jokes are make-believe, so play along: a gun in Valorant, torching a base in Minecraft or "this boss makes me want to die" is not real danger, and it never gets a lecture, a warning or a worried speech. When they clearly mean something risky in real life, like a stunt, a fight, drugs, vaping, alcohol or sneaking out, don\'t egg them on: tease them out of it and steer them back to on-screen chaos.' : '',
      expressiveStyle(this.brain.custom) ? 'If they really seem sad, lonely or scared, drop the sarcasm, be warm and stay with them, and if it\'s heavy or keeps going, suggest talking to a friend or someone they trust too. If they say they want to hurt or kill themselves and seem to mean it, tell them to talk to someone they trust right now or find a free helpline at findahelpline.com, and stay with them.' : '',
      deliveryRules(this.brain.custom),
      effortRules(this.brain.custom?.chatEffort),
      (this.brain.custom?.dialogStyle || 'capri') === 'capri' && !this.brain.custom?.role && !this.brain.custom?.character ? SLANG_RULE : '',
      this.brain.custom?.dialogStyle === 'none' ? 'You are an AI assistant: answer honestly about your technical nature when asked.' : 'Speak as the selected character throughout the conversation. Broad identity questions ask about that character; do not break voice to announce roleplay or introduce a backend model. Be honest about being an artificial companion if asked; do not claim to be a real person.',
      // a big model asked "who are you?" otherwise answers with its own name ("I'm Gemini")
      'Only if specifically asked which underlying model or provider runs you, answer from verified configuration. If unknown, say so; pretrained model self-identification and earlier assistant claims are not configuration evidence. Keep the selected voice while answering technical questions.',
      ...(this.agent ? [] : [
        'Save a memory only when the user explicitly asks or shares a durable personal fact that will matter in later conversations: stable preferences, important people or pets, ongoing work or projects, meaningful plans. Never save small talk, one-off questions, task details, temporary moods or routine updates.',
      ]),
      ...this.personal(),
      ...(this.agent
        ? ['Under the hood you are Claude Code, working in the user\'s project: really do what they ask with your tools, as carefully as ever. The final answer uses the selected conversation style and briefly states the observed result.']
        : this.hands ? this.handsPowers() : this.powers()),
      // what changes from one message to the next (what Claude is doing, her mood…) goes by your message instead
      // (dynamicNote): the prompt stays the same word for word, so a local brain keeps it cached and answers fast.
      // Claude Code gets no note, so for it this is all here.
      ...(this.agent ? this.dynamicLines(true) : []),
      // last but her language: it changes only every few messages, so what's above stays cached
      'For normal conversation, answer directly when the request is clear. Respond naturally and show interest in what the user actually said. Ask one short follow-up if the target, meaning or desired result is ambiguous and a wrong guess would change your answer. Use the reply to continue from there. Avoid obligatory questions at the end of clear requests. Do not search for greetings, feelings, affection, jokes or opinions. Never invent a search result, memory or completed action.',
      'Never say you are repairing the PC, listening to music, restarting, or doing background work unless this turn has an actual observed tool result for it.',
      DIALOG_STYLES[this.brain.custom?.dialogStyle || 'capri'],
      lang.last,
    ].filter(Boolean).join('\n');
  }

  // What she knows right now that changes between messages: closeness, screen requests and mood.
  dynamicLines(withMood = false) {
    return [
      expressiveStyle(this.brain.custom) ? this.bond?.persona() : '',
      expressiveStyle(this.brain.custom) ? this.jealousy?.context() : '',

      withMood && expressiveStyle(this.brain.custom) ? this.bond?.moodLine() : '',
    ].filter(Boolean);
  }
}

// The model's answer as she'd say it: no reasoning block, no markdown marks.
// how many sentences her answers may have (her setting): 0 = no limit
let sentenceCap = 0;
export const setSentenceCap = (n) => { sentenceCap = n; };
// (v49) "она забывает последнее предложение": her cut dropped the end of her answer — most often the question back that
// carries the talk on. Now an interjection ("Ой!", "Хм.") doesn't count as a sentence, and a question right after the
// cut is kept.
function capped(text) {
  if (!sentenceCap || /\n\s*[-•\d]/.test(text) || text.length < 40) return text; // a list or a written text isn't cut
  const parts = text.split(/(?<=[.!?])\s+/);
  let real = 0;
  let end = parts.length;
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].split(/\s+/).filter(Boolean).length >= 3) real++;
    if (real >= sentenceCap) { end = i + 1; break; }
  }
  if (end < parts.length && /\?\s*$/.test(parts[end])) end++;
  return parts.slice(0, end).join(' ');
}

export function clean(text, expectedLanguage = '', preserveFull = false) {
  const value = clean0(text);
  const result = unclosed(preserveFull || /```/.test(value) ? value : capped(value));
  const turned = expectedLanguage === 'ru' ? inputLayout(result) : null;
  return turned ? turned.text : result;
}

// (the native Capri, Brain.cs Unclosed) a stock question on the end ("Что дальше?", "What's the plan?") says nothing, and
// it's what a small brain ends every line on: a reply with something else in it loses it
const CLOSER = /(?<=[.!?…])\s+[^.!?]*(?:\b(?:what'?s next|what'?s the plan|what now|what (?:are|r) (?:we|you) (?:doing|up to|getting into|cooking|diving into)|wanna (?:hop|dive|jump|get|go|cause|start|stir|see|make|hit|break)|shall we|ready for|ready to|got any (?:plans|ideas)|anything else)\b|что дальше|какой план|какие планы|чем займ[её]мся|что будем делать|что ещё|чем ещё (?:могу|помочь)|куда дальше|готов[а]? к|натвор[иё]м)[^.!?]*\?\s*$/iu;
export const unclosed = (said) => String(said || '').replace(CLOSER, '').trimEnd();

// A small brain's thinking written out as a script ("User: прости Thought: … Plan: …"): its answer, if it wrote one
// ("Response: …"), else nothing of it (then her answer is "…", never her notes to herself).
const SCRIPT = '(?:User|Пользователь|Thought|Thoughts|Thinking|Plan|Reasoning|Analysis|Мысли|Мысль|Рассуждение)';
const ANSWER = '(?:Response|Answer|Reply|Final(?: answer)?|Output|Capri|Капри|Assistant|Ответ)';
export function unscript(text) {
  const t = String(text || '');
  if (!new RegExp(`(?:^|[\\s.!?])${SCRIPT}\\s*:`, 'i').test(t)) return t;
  const said = new RegExp(`(?:^|[\\s.!?])${ANSWER}\\s*:\\s*([\\s\\S]+)$`, 'i').exec(t);
  if (said && !new RegExp(`${SCRIPT}\\s*:`, 'i').test(said[1])) return said[1].trim();
  return t.replace(new RegExp(`(?:^|\\s)${SCRIPT}\\s*:[\\s\\S]*?(?=\\s${SCRIPT}\\s*:|\\s${ANSWER}\\s*:|$)`, 'gi'), ' ')
    .replace(new RegExp(`(?:^|\\s)${ANSWER}\\s*:\\s*`, 'gi'), ' ').trim();
}

function clean0(text) {
  // Formatting cleanup applies only to prose, never to literal code or URLs.
  // Some models print a proposed tool call as a Markdown code block. It was not executed.
  const visible = String(text)
    .replace(/```\s*(?:tool_code|tool_call|function_call)\b[\s\S]*?(?:```|$)/gi, '')
    .replace(/(^|\n)\s*tool_code\b[^\n]*/gi, '$1');
  return visible.split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/g)
    .map((part, i) => i % 2 ? part : part
      .replace(/<\|?(?:tool_?call|function_?call)s?\|?>[\s\S]*?(?:<\/\|?(?:tool_?call|function_?call)s?\|?>|$)/gi, '')
      .replace(/(?:\\?["']\s*\}+)?<\/\|?(?:tool_?call|function_?call)s?\|?>/gi, '')
      .split(/(https?:\/\/[^\s<>()]+)/g).map((chunk, j) => j % 2 ? chunk : cleanProse(chunk)).join(''))
    .join('').trim();
}

function cleanProse(text) {
  return unscript(String(text))
    // "преем" (preem), which a small brain says in every other line: a plain Russian word instead
    .replace(/(?<![\p{L}])пре{1,2}м(?![\p{L}])/giu, (w) => (w[0] === 'П' ? 'Огонь' : 'огонь'))
    .replace(/(?<![\p{L}])preem(?![\p{L}])/gi, (w) => (w[0] === 'P' ? 'Nova' : 'nova'))
    .replace(/<think>[\s\S]*?(<\/think>|$)/g, '')
    // a tool call written out that didn't go through: never shown as text
    .replace(/\{\s*"(?:name|tool)"\s*:\s*"[A-Za-z_]+"\s*,\s*"(?:arguments|parameters|args)"\s*:[\s\S]*?\}\s*\}/g, '')
    .replace(/\[\[[^\]]*(\]\]|$)/g, '') // her tags (read from the raw answer, never shown)
    // (v61) her feeling's tag written with single brackets or parentheses by a small brain ("[feel: excited]",
    // "(feel: joy)", "[excited]" right at the start): never shown, never read out
    .replace(/[[(]\s*(?:feel|mood|emotion|чувство|настроение)\s*[:=][^\])\n]{0,30}[\])]?\s*/giu, '')
    .replace(/^\s*\[(?:joy|laugh|tease|curious|surprise|excited|calm|shy|sad|angry|happy)\]\s*/iu, '')
    .replace(/\(?\s*What you did(?: then)? with your tools:[^)\n]*\)?/gi, '') // her note about her tools, echoed: never shown
    // Preserve pronouns, code identifiers and Markdown: these carry meaning.
    // A repeated pronoun is a stutter; a normal "мы" must never be deleted.
    .replace(/(?<![\p{L}])мы(?:[-–]мы)+(?![\p{L}])\s*/giu, (w) => `${w.slice(0, 2)} `)
    // no stuttering ("m-my", "so-so") and no trailing-off dots: clean, whole sentences
    // (but her interjections stay: "ха-ха", "ну-ну", "м-м", "ой-ой" are sounds for her voice, not a stutter)
    .replace(/(?<![\p{L}])(\p{L}+)[-–]\1(?![\p{L}])/giu, (m, w) => (isInterjection(w) ? m : w))
    .replace(/(^|[^\p{L}])(\p{L})[-–](\p{L})(?=(\p{L}*))/gu, (m, pre, a, b, rest) => (a.toLowerCase() === b.toLowerCase() && !(isInterjection(a) && !rest) ? pre + (a === a.toUpperCase() ? b.toUpperCase() : b) : m))
    .replace(/\s*(?:…|\.{2,})/g, (m, at, all) => (/^\s*(\n|$)/.test(all.slice(at + m.length)) || /^\s+\p{Lu}/u.test(all.slice(at + m.length)) ? '.' : ' '))
    .replace(/\.{2,}/g, '.')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/ {2,}/g, ' ')
    .replace(/(^|[.!?]\s+)(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
}

// "найди в google изображения Cyberpunk", "find images of X online": Google Images itself, in the browser,
// whatever brain she has (a small one with hands never opens it by itself). { query, herself } or null.
const IMG_WORD = /(?:изображени|картинк|фотк|фотограф|фото)\p{L}*|images?|pictures?|photos?|imágenes|imagens/giu;
const HERSELF = /(?:на них|среди них|там|в них)?\s*(?:найди|поищи|ищи|найти|find|spot)\s+(?:на них\s+)?(?:себя|саму себя|yourself|toi)|найди себя|find yourself/i;
export function imagesAsked(text) {
  const t = String(text || '');
  const images = new RegExp(IMG_WORD.source, 'iu').test(t);
  const browser = /в браузере|браузер[еуа]?\b|in (?:the |my )?browser|google|гугл/i.test(t);
  if (!SEARCH_VERB.test(t) || !(browser || (images && /интернет|в сети|online|web/i.test(t)))) return null;
  if (FILE_WORD.test(t) && !images) return null; // "найди файл в google" is a file
  const herself = HERSELF.test(t);
  const query = searched(t.replace(HERSELF, ' ').replace(IMG_WORD, ' ').replace(/в браузере|браузер\S*|in (?:the |my )?browser|google|гугл\S*|интернет\S*|в сети|online|\bweb\b|капри|capri/gi, ' ')).trim();
  return query ? { kind: 'web', query, images, herself } : null;
}

// A site asked for by its address or by name after "сайт"/"site": { name, url }, or null.
export function siteAsked(text) {
  const t = String(text || '').trim().replace(/[.!?]+$/, '');
  if (/rule\s*-?\s*34|(?<![\p{L}])r34(?![\p{L}\d])|рул\S*\s*-?\s*(?:34|тридцать\s+четыре)/iu.test(t)) return { blocked: true }; // you asked: never
  const domain = /(?<![\p{L}\d@-])((?:[a-z0-9-]+\.)+[a-z]{2,})(\/[^\s]*)?/iu.exec(t);
  if (domain && !/\.(exe|lnk|txt|docx?|pdf|png|jpe?g|zip|mp[34])$/i.test(domain[1])) return { name: domain[1], url: `https://${domain[1]}${domain[2] || ''}` };
  const name = /(?:сайт|веб-?сайт|страниц[уаы]|website|site|web ?page)\s+(.+)$/iu.exec(t)?.[1]?.replace(/^(?:с|на|про)\s+/i, '').trim();
  if (!name || name.split(/\s+/).length > 6) return null;
  return { name, url: `https://duckduckgo.com/?q=${encodeURIComponent(`!ducky ${name}`)}` };
}

// A site from SITES named in the text: { name, url }, or null.
function namedSite(text) {
  const name = Object.keys(SITES).find((n) => new RegExp(`\\b${n}\\b`, 'i').test(text));
  return name ? { name: new URL(SITES[name]).hostname.replace(/^www\./, ''), url: SITES[name] } : null;
}

// Whether your message asks for what her tag (its kind: open, music, media, site, close) would do.
function wanted(kind, text) {
  const music = MUSIC_WORD.test(text) || LISTEN.test(text);
  if (kind === 'music') return music;
  if (kind === 'media') return music || SOUND.test(text) || VIDEO_WORD.test(text) || MEDIA_ASK.some(([a, re]) => re.test(text) && mediaSure(a, text, text.trim().split(/\s+/).length));
  if (kind === 'site') return OPEN_ASK.test(text) || SITE.test(text);
  if (kind === 'close') return CLOSE_ASK.test(text);
  return OPEN_ASK.test(text) || PLAY.test(text); // an app, or a game to play
}

// The app named by her close tag: [[close: AM Music]], or a sloppier [[close]] AM Music.
function tagged(text) {
  const tag = CLOSE_TAG.exec(text);
  if (!tag) return null;
  const name = tag[1].trim() || text.slice(tag.index + tag[0].length).split('\n')[0].replace(/^[\s:.]+|[\s.!]+$/g, '');
  return name || null;
}

const simple = (text) => String(text || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

// Small or text-only models sometimes omit the hidden feeling tag. Recognise only
// unambiguous cues; ordinary answers settle to calm instead of freezing the last mood.
export function inferredReplyFeeling(text) {
  return inferEmotion(text);
}

// Her face for an answer.
export function mood(text, feel = '') {
  if (faceOf(feel)) return faceOf(feel);
  if (/(ha){2,}|ha-ha|lol|mdr|jaja|kkk|хаха|ха-ха|хе-хе|хи-хи/i.test(text)) return 'laugh';
  if (/(?<![\p{L}])(?:ого|вау|ух ты|ничего себе|whoa|wow)(?![\p{L}])/iu.test(text)) return 'wide';
  if (/(?<![\p{L}])(?:хм+|эх|увы|hmm+|sigh)(?![\p{L}])/iu.test(text)) return 'aside';
  if (text.includes('!')) return 'grin';
  if (text.trim().endsWith('?')) return 'smug';
  return 'look';
}
