const COMMAND = /^\s*(?:(?:капри|capri|пожалуйста|please)[,\s]+)*(?:запомни(?:[\s,]+(?:пожалуйста|что))?|сохрани (?:это )?в память|remember(?: that)?|souviens[- ]toi(?: que| de)?|recuerda(?: que)?|lembr[ae](?:-se)?(?: que| de)?)(?=$|[\s,.:!])/iu;
const REFERENCE = /^(?:это|это сообщение|то,? что я (?:только что )?(?:сказал[а]?|написал[а]?)|that|this|my last message)[\s.!?]*$/iu;

export function memoryCapture(value, history = []) {
  const request = String(value || '');
  const command = COMMAND.exec(request);
  if (!command) return null;
  const tail = request.slice(command[0].length).replace(/^[\s,:—–-]+/u, '').replace(/^что\s+/iu, '').trim();
  const ownMessages = history.filter(message => message.role === 'user');
  const current = ownMessages.at(-1);
  const previous = current?.content === request ? ownMessages.at(-2) : current;
  const reference = REFERENCE.test(tail) || (/сохрани это в память/iu.test(command[0]) && /^[.!?…]*$/u.test(tail));
  const source = reference ? previous : current;
  const text = reference ? String(source?.content || '').trim() : tail;
  const sourceMessageId = source?.id || (source?.t ? `${source.t}:user` : '');
  return { text: /^[.!?…]*$/u.test(text) ? '' : text, sourceMessageId };
}
