'use strict';

const EXECUTION_RULES = `Keep the user's goal active across clarification replies. A fragment such as "the program" answers your previous question; it does not cancel "delete seiren". Ask only for a missing detail that changes the target, scope or result. Inspect safely first when tools can resolve it. Use ask_user for a name, path or free-text requirement; ask_choice for concrete alternatives. WAIT for the real reply, never invent it. When a spelling maps to a different or multiple installed programs, clarify which observed entry is intended. A clarification is not an approval.
Once the task is clear, call its action tool. Do not claim you lack permission before that tool has actually requested confirmation. Action tools own their confirmation; never require the user to repeat the original request as a magic phrase. After a denial or cancellation stop dependent changes, including shell/UI alternatives. A tool error is evidence about that attempt, not proof the whole capability is unavailable. Use enable_tools to discover another needed tool. Never claim universal ability: report an observed limitation accurately. Uninstalling an app does not authorize separately deleting user data, profiles or unrelated folders.`;

const ASK_USER = { type: 'function', function: {
  name: 'ask_user',
  description: 'Ask one necessary clarification and WAIT for the user’s actual reply. Accepts free text (names, paths, requirements), optionally with 2–4 suggested choices. Continue the ORIGINAL task using the reply; do not ask the user to repeat the action. Never use this for action approval: the action tool requests its own confirmation.',
  parameters: { type: 'object', properties: {
    question: { type: 'string' },
    options: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 4 },
    reason: { type: 'string' },
  }, required: ['question'] },
} };

function questionRequest(args = {}, requireOptions = false) {
  const text = typeof args.question === 'string' ? args.question.trim() : '';
  if (!text || text.length > 1500) throw Error('Задайте один конкретный вопрос, до 1500 символов.');
  const options = args.options === undefined && !requireOptions ? [] : args.options;
  if (!Array.isArray(options) || (options.length !== 0 && (options.length < 2 || options.length > 4)) || requireOptions && options.length < 2 || options.some(o => typeof o !== 'string' || !o.trim() || o.length > 150)) throw Error('Нужны 2–4 коротких варианта или вопрос без вариантов.');
  const clean = options.map(o => o.trim());
  if (new Set(clean).size !== clean.length) throw Error('Варианты ответа должны различаться.');
  return { kind: 'choice', text, options: clean, allowText: true, why: String(args.reason || '').slice(0, 500) };
}

function questionAnswer(request, value) {
  if (typeof value !== 'string') return null;
  const answer = value.trim();
  return answer && answer.length <= 2000 && (request.allowText === true || request.options?.includes(answer)) ? answer : null;
}

module.exports = { ASK_USER, questionRequest, questionAnswer, EXECUTION_RULES };
