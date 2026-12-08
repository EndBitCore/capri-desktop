'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { Extensions } = require('../src/main/extensions');

test('built-in workflows are available, task-specific and retain individual switches after restart', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-workflows-'));
  t.after(() => fs.rmSync(root, {recursive:true,force:true}));
  let registry = new Extensions(root);
  const entries = registry.list().plugins.filter(plugin => plugin.workflow);
  assert.deepEqual(entries.map(plugin => plugin.name), ['Research','Automator','Coder','General','Review','Writer']);
  assert.ok(entries.every(plugin => plugin.builtin && plugin.enabled));
  const cases = [
    ['builtin-research','Найди источники о Марсе','Research'],
    ['builtin-automator','Настрой микрофон','Automator'],
    ['builtin-coder','Исправь код приложения','Coder'],
    ['builtin-general','Помоги разобраться в задаче','General'],
    ['builtin-review','Проверь этот результат','Review'],
    ['builtin-writer','Напиши письмо коллегам','Writer'],
  ];
  for (const [id, request, name] of cases) {
    assert.ok(registry.workflowPrompt(request).includes(`${name}:`));
    registry.toggle('plugin',id,false);
    registry = new Extensions(root);
    assert.equal(registry.list().plugins.find(plugin => plugin.id === id).enabled,false);
    assert.ok(!registry.workflowPrompt(request).includes(`${name}:`));
    registry.toggle('plugin',id,true);
    assert.ok(registry.workflowPrompt(request).includes(`${name}:`));
  }
  assert.doesNotMatch(registry.workflowPrompt('Привет'), /Research:|Coder:|Writer:/);
  for(const entry of entries) registry.toggle('plugin',entry.id,false);
  assert.equal(registry.workflowPrompt('Напиши код, проверь и найди источники'),'');
});

test('short follow-ups retain relevant workflows without reviving unrelated topics',t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'capri-workflow-context-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const registry=new Extensions(root);
  const messages=[{role:'user',content:'Напиши скрипт Python'}, {role:'assistant',content:'Какая задача у скрипта?'},{role:'user',content:'Подробнее'}];
  assert.match(registry.workflowPrompt('Подробнее',messages),/Coder:/);
  assert.doesNotMatch(registry.workflowPrompt('Привет',messages),/Coder:/);
});
