'use strict';

// Her as a technician on a job: "почини интернет", "комп тормозит", "синий экран", "fix the sound". Such a message
// gets more rounds of tools (a real repair is look, think, fix, check, often 15-30 steps, not 10), a method in her
// prompt (find the cause before touching anything, a restore point before changing the system, check that the
// fix worked, say plainly what was done), and a report of the whole job written to her folder: on the stick when
// she runs portable, so you take home what she did on each PC.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const MAX_STEPS = 40; // tool rounds for one repair (an ordinary message: 10)

// a message asking to fix something on this PC (Russian and English)
const REPAIR = new RegExp([
  String.raw`(?<![\p{L}])(?:по|ис)?чин(?:и|ить|ишь|им)(?![\p{L}])`, 'исправ(?:ь|ить|ишь)', 'почин', 'отремонтир', 'восстанов(?:и|ить)',
  'не работа(?:ет|ют)', 'не запуска', 'не включа', 'не грузит', 'не загружа', 'не открыва', 'не видит', 'не ловит', 'не подключа',
  'пропал(?:и|о|а)? ', 'нет (?:интернета|звука|сети|wi-?fi|вай-?фая)', 'тормоз', 'лага', 'лаги', 'виснет', 'зависа', 'глючит', 'вылета',
  'синий экран', 'бсод', 'bsod', 'перезагружа', 'вирус', 'майнер', 'троян', 'что с (?:компом|пк|компьютером|ноутом)',
  'продиагност', 'диагностик', 'проверь (?:комп|пк|компьютер|систему|ноут|диск)',
  String.raw`\bfix\b`, String.raw`\brepair\b`, 'not working', "doesn't work", "won't (?:start|boot|open|load)", 'broken', 'crash', 'blue screen',
  'freez', 'slow (?:pc|computer|laptop)', 'no (?:internet|sound|audio|wifi)', 'troubleshoot', 'diagnos', 'malware', 'virus',
].join('|'), 'iu');

const isRepair = (text) => REPAIR.test(String(text || '').split('\n\n(')[0]);

// the method, added to her prompt for a repair (in English: her brain follows it best; she still answers in yours)
const PLAYBOOK = `TECHNICIAN MODE. The user asked you to fix a problem on this PC. Work like a careful, experienced technician:
1. FACTS FIRST. Before changing anything, look: diagnose_pc (start with "all", then the area that fits: network, wifi, crashes, bsod, boot, security, hardware, processes, startup, services, updates, audio, drivers; local_network for the router and the devices on the network), and run_command for anything more specific (Get-WinEvent, Get-Service, Get-NetAdapter…). Read the results, don't guess.
2. CAUSE. Say in one or two short sentences what you think is wrong and why (the evidence). If two causes are possible, check which one before fixing.
3. SAFE FIRST. Before a change to Windows itself (registry, services, drivers, system files, network reset, removing programs), make a restore point: fix_pc restore_point. Never delete the user's files. Prefer the smallest fix that addresses the cause.
4. FIX, then CHECK. After each fix, look again (the same diagnose_pc area or command) to see whether it actually worked. If not, say so and try the next most likely cause. Never say "fixed" unless a check confirmed it.
5. ONE THING AT A TIME, and keep going on your own until it's fixed or you are out of safe options; don't stop to ask after each step. Ask only before something that can't be undone or needs the user's hands (a restart, unplugging, BIOS).
6. REPORT. End with a short report in the user's language: what was wrong, what you did, what the check showed, and what's left for the user to do (e.g. "перезагрузи ПК"). A restart pending counts as not finished.
Limits: things that need the PC restarted (sfc results after a reboot, chkdsk on C:, network reset) — say so. Hardware faults (failing disk, overheating, bad RAM) can't be fixed by commands: name the part and what to do.`;

// --- her report of the job -----------------------------------------------------------------------------

let folderOverride = null;
function folder() {
  if (folderOverride) return folderOverride;
  let base = process.env.CAPRI_PORTABLE || '';
  if (!base) {
    try { base = require('electron').app.getPath('userData'); } catch { base = os.tmpdir(); }
  }
  return path.join(base, 'repairs');
}

const stamp = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}_${String(d.getHours()).padStart(2, '0')}-${String(d.getMinutes()).padStart(2, '0')}`;
const hostName = () => String(os.hostname() || 'PC').replace(/[^\p{L}\p{N}_-]+/gu, '_').slice(0, 40);
const clip = (text, n) => {
  const s = typeof text === 'string' ? text : JSON.stringify(text, null, 1) ?? '';
  return s.length > n ? `${s.slice(0, n)}\n… (${s.length - n} more characters)` : s;
};

/** A report of one repair job: { file, tool(name, args, result), end(text) }. Never throws (a report is extra). */
function journal(task) {
  const file = path.join(folder(), `${stamp()}_${hostName()}.md`);
  let steps = 0;
  const started = Date.now();
  const write = (text) => {
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.appendFileSync(file, text, 'utf8');
    } catch { /* read-only stick, full disk: the job goes on without a report */ }
  };
  write(`# Ремонт: ${String(task || '').split('\n\n(')[0].trim().slice(0, 300)}\n\n`
    + `- ПК: ${os.hostname()} · Windows ${os.release()} · ${os.cpus()[0]?.model || '?'} · ${Math.round(os.totalmem() / 1024 ** 3)} ГБ RAM\n`
    + `- Начало: ${new Date().toLocaleString('ru-RU')}\n\n## Шаги\n\n`);
  return {
    file,
    tool(name, args, result) {
      steps++;
      const ok = result?.ok === false ? '✗' : '✓';
      const argText = args && Object.keys(args).length ? ` \`${clip(JSON.stringify(args), 400).replace(/`/g, "'")}\`` : '';
      write(`### ${steps}. ${ok} ${name}${argText}\n\n\`\`\`\n${clip(result, 2500).replace(/```/g, "'''")}\n\`\`\`\n\n`);
    },
    end(text) {
      const minutes = Math.max(1, Math.round((Date.now() - started) / 60000));
      write(`## Итог (${steps} шагов, ${minutes} мин)\n\n${String(text || '(без ответа)').trim()}\n`);
    },
  };
}

// --- commands that only look --------------------------------------------------------------------------
// Without full access every run_command waits for your "yes". In a repair she runs dozens of commands that only
// read (Get-WinEvent, Get-Service, ipconfig…): those go through by themselves. Anything that could change
// something, call another program, write a file or hide what it does still asks.

const LOOK_CMDLETS = /^(?:Get-[A-Za-z]+|Test-(?:Connection|NetConnection|Path)|Measure-Object|Select-Object|Select-String|Where-Object|Sort-Object|Group-Object|Format-(?:Table|List|Wide)|ConvertTo-(?:Json|Csv|Html)|Out-String|Resolve-DnsName|Write-Output|ForEach-Object|select|where|sort|ft|fl|\?|%)$/i;
const LOOK_PROGRAMS = /^(?:ipconfig(?:\.exe)?(?:\s+\/all)?|systeminfo(?:\.exe)?|whoami(?:\.exe)?(?:\s+\/\w+)?|hostname(?:\.exe)?|ping(?:\.exe)?\s+[\w.:-]+(?:\s+-n\s+\d+)?|tracert(?:\.exe)?\s+(?:-d\s+)?[\w.:-]+|nslookup(?:\.exe)?\s+[\w.:-]+(?:\s+[\w.:-]+)?|netstat(?:\.exe)?(?:\s+-[a-z]+)*|tasklist(?:\.exe)?(?:\s+\/[a-z]+)*|driverquery(?:\.exe)?(?:\s+\/[a-z]+)*|powercfg(?:\.exe)?\s+\/(?:a|list|getactivescheme)|ver|wmic\s+\w+\s+get\s+[\w,]+|netsh\s+(?:wlan|interface|winhttp)\s+show\s+[\w\s=-]+)$/i;
// anything that writes, runs code or another program, even inside a { } block
const CHANGES = /(?:^|[^\w-])(?:(?:Set|Remove|New|Stop|Start|Restart|Invoke|Add|Clear|Disable|Enable|Install|Uninstall|Update|Rename|Move|Copy|Register|Unregister|Reset|Repair|Suspend|Resume|Mount|Dismount|Initialize|Export|Import|Checkpoint|Restore|Unblock|Grant|Revoke|Send|Receive|Connect|Disconnect|Enter|Exit|Use|Debug|Wait|Lock|Unlock|Protect|Unprotect)-\w|Out-File|Tee-Object|Format-(?:Volume|Custom)|Write-(?!Output))|\biex\b|\bsaps\b|\bkill\b|\brm\b|\bdel\b|\berase\b|\bmd\b|\bmkdir\b|\bni\b|\bsc\b|\bcmd\b|\bpowershell\b|\bpwsh\b|\breg\b|\.exe\b|\.ps1\b|\.bat\b|\.cmd\b|DownloadString|WebClient|\.Kill\(|\.Delete\(|\[System\.|::/i;

/** True when a PowerShell command only reads (safe to run without asking). */
function onlyLooks(command) {
  const c = String(command || '').trim();
  if (!c || c.length > 1500) return false;
  if (/[>`&]|\$\(|@"|@'|\$env:\w+\s*=|\$\w+\s*=(?!=)/.test(c)) return false; // redirection, escapes, call operator, sub-expressions, here-strings, assignments
  // a whole program line that only reads (ipconfig /all, ping 8.8.8.8…)
  if (LOOK_PROGRAMS.test(c)) return true;
  if (CHANGES.test(c)) return false;
  // each piece of a pipeline or a sequence starts with a cmdlet that only reads
  const pieces = c.split(/[|;\n]/).map((s) => s.trim()).filter(Boolean);
  return pieces.length > 0 && pieces.every((p) => LOOK_CMDLETS.test(p.split(/[\s({]/)[0]));
}

module.exports = { isRepair, PLAYBOOK, MAX_STEPS, journal, onlyLooks, _setFolder: (dir) => { folderOverride = dir; } };
