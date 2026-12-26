'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {compileCommands, findCommand, run, validate} = require('../src/main/command-graphs');
const fs = require('node:fs');

function graph(type, phrase, name = type) {
  return validate({
    id:name, enabled:true, phrases:[phrase], voiceOnly:type==='voice',
    nodes:[{id:'action', kind:'message', value:name+' {query}'}],
    editor:{
      nodes:[{id:'start', type, data:type==='voice'?{phrase}:{trigger:phrase}}],
      edges:[{from:'start',fromPort:'out',to:'action'}]
    }
  });
}

for (const backend of ['Rust', 'fallback']) {
  function build(graphs) {
    const engine = backend==='Rust' ? new WebAssembly.Instance(new WebAssembly.Module(
      fs.readFileSync(require.resolve('../src/main/commands.wasm')))).exports : null;
    return compileCommands(graphs, engine);
  }
  test(backend+' routes spoken and typed input to the connected node', async()=>{
    for (const type of ['voice','text_cmd']) {
      const lookup=build([graph(type,'открой музыку | найди {query}')]);
      for (const voice of [true,false]) {
        const {graph:g,input}=lookup('Капри, открой музыку!',voice);
        assert.equal(input.entry,'action');
        assert.equal(await run(g,input,{}),type+' ');
        assert.equal(lookup('Найди   Мой Файл.',voice).input.query,'Мой Файл');
        assert.equal(lookup('найди',voice),null);
        assert.equal(lookup('найди файл',voice,true),null);
      }
    }
  });
  test(backend+' exact before templates, channel before library order',()=>{
    const lookup=build([graph('text_cmd','открой {query}'),graph('voice','открой музыку | тест','v'),graph('text_cmd','тест','t')]);
    assert.equal(lookup('открой музыку',false).graph.id,'v');
    assert.equal(lookup('тест',false).graph.id,'t');
    assert.equal(lookup('тест',true).graph.id,'v');
    assert.equal(lookup('открой файл',true).input.query,'файл');
  });
}
test('reload replaces the index, disabled and unconnected triggers stay inactive',()=>{
  const g=graph('voice','тест');
  assert.equal(findCommand([g],'тест').graph,g);
  assert.equal(findCommand([{...g,enabled:false}],'тест'),null);
  g.editor.nodes[0].disabled=true;
  assert.equal(findCommand([g],'тест'),null);
  g.editor.nodes[0].disabled=false;
  g.editor.edges=[];
  assert.equal(findCommand([g],'тест'),null);
  assert.equal(findCommand([{...g,editor:undefined}],'тест').graph.id,g.id);
  for(const type of ['hotkey','schedule'])assert.equal(findCommand([graph(type,'тест')],'тест'),null);
});

test('restore returns deleted presets once and preserves custom commands and edited presets', () => {
  const { restorePresets, presets } = require('../src/main/command-graphs');
  const custom = { id: 'mine', name: 'Моя команда' };
  const edited = {...presets[0], name:'Изменено', enabled:true};
  const restored = restorePresets([custom,edited]);
  assert.deepEqual(restored,[custom,edited,...presets.slice(1)]);
  assert.deepEqual(restorePresets(restored),restored);
  assert.deepEqual(restorePresets([]),presets);
});

test('voice output nodes cannot be saved', () => {
  assert.throws(() => validate({
    id: 'legacy', name: 'Legacy', enabled: true, phrases: ['legacy'],
    nodes: [{ id: 'action', kind: 'tts', value: 'Hello' }]
  }), /Некорректный узел/);
});
