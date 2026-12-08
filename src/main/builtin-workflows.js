'use strict';

const WORKFLOWS = [
  {
    id: 'builtin-research', name: 'Research',
    description: 'Поиск источников, сравнение данных и ответ со ссылками.',
    match: /research|исслед|найди|поищи|поиск|источник|сравни|сравнить|подбери|новост|search|compare|source/iu,
    instructions: 'Resolve the question from the dialogue. Search when evidence is needed, read relevant sources, compare claims and dates, and cite the sources used. State uncertainty. Use background research tools; open pages when requested.',
  },
  {
    id: 'builtin-automator', name: 'Automator',
    description: 'Выполнение действий на ПК с проверкой результата.',
    match: /automator|автоматиз|настрой|перемести|скопируй|переименуй|открой|запусти|установи|удали|упорядоч|automation|configure|open|launch|install|rename|move files/iu,
    instructions: 'Identify the target and desired result from the dialogue. Execute dependent steps in order, preserving completed actions. Use the existing confirmation policy. Observe the actual result after changes. Report blockers and verified results precisely.',
  },
  {
    id: 'builtin-coder', name: 'Coder',
    description: 'Создание и исправление кода, приложений и скриптов.',
    match: /coder|код|скрипт|программ|приложени|сайт|html|javascript|python|разработ|баг|code|script|implement|debug|app\b/iu,
    instructions: 'Read relevant existing code and requirements before editing. Make a focused implementation that preserves existing behavior. Save requested artifacts through tools, check syntax and run relevant available checks. Report what was verified and any remaining failures.',
  },
  {
    id: 'builtin-general', name: 'General',
    description: 'Разбор задачи, контекст диалога и последовательное выполнение.',
    instructions: 'Use the latest request and recent dialogue to identify the intended outcome. Resolve clear references and make routine reversible decisions. Ask a focused question only for missing essential information. Complete the requested work and answer concisely from observed results.',
  },
  {
    id: 'builtin-review', name: 'Review',
    description: 'Проверка кода, текста и результатов с конкретными замечаниями.',
    match: /review|ревью|проверь|проверить|проверка|оцени|ошибк|аудит|check|audit|validate/iu,
    instructions: 'Inspect the actual material under review. Prioritize correctness, missing requirements and regressions. Support findings with concrete locations or examples. Distinguish confirmed problems from uncertainty. Edit only when the user requests changes.',
  },
  {
    id: 'builtin-writer', name: 'Writer',
    description: 'Написание и редактирование текстов под задачу и аудиторию.',
    match: /writer|writher|райтер|напиши|перепиши|текст|письмо|стать[яюи]|документ|редактир|сформулируй|write|rewrite|draft|edit|article/iu,
    instructions: 'Write for the requested audience, purpose, format and tone. Preserve the author\'s meaning when editing. Keep factual claims grounded in supplied material or verified sources. Deliver the requested text directly and save a document when requested.',
  },
];

function workflowPrompt(registry, goal, messages = []) {
  const { recallQuery, isContextualFollowup, recentExchange } = require('./dialogue-context');
  const request = require('./task-intent').taskIntent(goal, messages).request;
  const previous = isContextualFollowup(request, messages) ? recentExchange(messages).user : null;
  const query = [typeof previous?.content === 'string' ? previous.content : '', recallQuery(messages, request)].join('\n');
  const selected = WORKFLOWS.filter(workflow => registry.enabled('plugin', workflow.id)
    && (!workflow.match || workflow.match.test(query)));
  if (!selected.length) return '';
  return 'Applicable built-in workflows for this request. Apply within the user\'s scope using the selected model and existing tools. Preserve the selected conversational role.\n'
    + selected.map(workflow => `${workflow.name}: ${workflow.instructions}`).join('\n');
}

module.exports = { WORKFLOWS, workflowPrompt };
