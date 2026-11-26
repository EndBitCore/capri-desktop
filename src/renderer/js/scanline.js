// What "Scan for viruses" found (main.js fileAct 'scan', virus.js): Windows Defender's verdict, as a line for her
// file cards. { text, danger }
export function scanText(r, ru = true) {
  if (!r?.ok) return { text: r?.error || (ru ? 'Не вышло проверить.' : 'Couldn’t check it.'), danger: false };
  const d = r.defender || {};
  if (d.ok && d.clean) return { text: ru ? '✓ Защитник Windows: угроз нет.' : '✓ Windows Defender: no threats.', danger: false };
  if (d.ok) return { text: ru ? `⚠ Защитник Windows нашёл угрозу: ${d.threats.join(', ')}.` : `⚠ Windows Defender found a threat: ${d.threats.join(', ')}.`, danger: true };
  return { text: ru ? `Защитник Windows не проверил: ${d.error}.` : `Windows Defender didn’t check it: ${d.error}.`, danger: false };
}
