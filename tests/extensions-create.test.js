const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { Extensions } = require('../src/main/extensions');
const { TaskHarness, TaskLedger } = require('../src/main/task-harness');
const { taskIntent } = require('../src/main/task-intent');

test('created skills and plugins persist disabled until enabled', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-ext-'));
  try {
    const first = new Extensions(root);
    const skill = first.create('skill', 'Мои задачи', 'Сначала уточни цель.');
    const plugin = first.create('plugin', 'Мой инструмент', 'Возвращает текст.');
    assert.match(fs.readFileSync(path.join(skill.dir, 'SKILL.md'), 'utf8'), /Сначала уточни цель/);
    const manifest = JSON.parse(fs.readFileSync(path.join(plugin.dir, 'capri-plugin.json'), 'utf8'));
    assert.equal(manifest.id, plugin.id);
    const reopened = new Extensions(root);
    assert.equal(reopened.list().skills.find(item => item.id === skill.id).enabled, false);
    assert.equal(reopened.list().plugins.find(item => item.id === plugin.id).enabled, false);
    reopened.toggle('skill', skill.id, true);
    assert.equal(new Extensions(root).list().skills.find(item => item.id === skill.id).enabled, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Capri can author a disabled plugin from chat and verify its files', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-author-'));
  try {
    const goal = 'напиши плагин для себя, который считает слова';
    assert.equal(taskIntent(goal).actionRequired, true);
    const controller = new AbortController();
    const extensions = new Extensions(root);
    const harness = new TaskHarness({ goal, model: 'fixture', provider: 'capri', signal: controller.signal, abort: () => controller.abort(), extensions, ledger: new TaskLedger(null), runTool: async () => ({ ok: true }), confirm: async () => true, choose: async () => '' });
    harness.configure([]);
    const made = await harness.run('create_plugin', {
      name: 'Счётчик слов', description: 'Считает слова в тексте', toolName: 'count',
      parameters: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
      code: "let input=''; process.stdin.on('data', part => input += part); process.stdin.on('end', () => { const request=JSON.parse(input); process.stdout.write(JSON.stringify({ok:true,count:String(request.arguments.text||'').trim().split(/\\s+/).length})); });",
    });
    assert.equal(made.ok, true);
    assert.equal(extensions.list().plugins.find(plugin => plugin.id === made.id).enabled, false);
    assert.equal(extensions.manifest(made.id).tools[0].name, 'count');
    assert.equal((await harness.run('finish_task', { success: true, summary: 'Плагин создан и проверен', verifiedBy: [made.agentStep] })).ok, true);
    assert.equal(harness.complete(''), 'Плагин создан и проверен');
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('authored skill keeps instructions and invalid plugin code is rejected before installation', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-skill-author-'));
  try {
    const extensions = new Extensions(root);
    const made = extensions.create('skill', 'Порядок работы', 'Помогает с файлами', { instructions: '1. Найди файл.\n2. Прочитай его.\n3. Проверь результат.' });
    assert.match(extensions.skill(made.id).text, /2\. Прочитай его/);
    assert.equal(extensions.enabled('skill', made.id), false);
    assert.throws(() => extensions.create('plugin', 'Сломанный', 'Невалидный код', { code: 'const = ;' }), SyntaxError);
    assert.equal(extensions.list().plugins.filter(plugin => !plugin.builtin).length, 0);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('a chess skill is classified as a skill instead of a game artifact', () => {
  const intent = taskIntent('напиши скилл для игры в шахматы, чтобы обыгрывать хороших игроков');
  assert.equal(intent.extension, true);
  assert.equal(intent.artifact, false);
  assert.equal(intent.actionRequired, true);
});
