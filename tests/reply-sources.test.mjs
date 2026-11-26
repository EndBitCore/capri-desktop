import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, addListener() {} });
globalThis.window = globalThis;
const { clean, setSentenceCap } = await import('../src/renderer/js/chat.js');
const { Panel } = await import('../src/renderer/js/panel.js');

test('reply length follows the old two and five sentence settings without cutting literal output', () => {
  const text = 'Первое полное предложение. Второе полное предложение. Третье полное предложение. Четвёртое полное предложение. Пятое полное предложение. Шестое полное предложение.';
  setSentenceCap(2); assert.equal(clean(text).split('.').filter(Boolean).length, 2);
  assert.equal(clean(text, 'ru', true), text);
  setSentenceCap(5); assert.equal(clean(text).split('.').filter(Boolean).length, 5);
  setSentenceCap(0); assert.equal(clean(text), text);
});

test('overlay sources accept only web links and open on click', () => {
  const added=[]; const list={hidden:false,replaceChildren(...nodes){ added.splice(0,added.length,...nodes); }};
  const toggle={setAttribute(){},addEventListener(_,fn){this.click=fn;}};
  const box={hidden:true,addEventListener(){},querySelector(selector){return selector === '.panel__sources-toggle' ? toggle : list;}};
  const previousDocument=globalThis.document, previousWindow=globalThis.window;
  let opened='';
  globalThis.document={createElement(){ return { append(){}, addEventListener(_,fn){this.click=fn;} }; }};
  globalThis.window={host:{openUrl(url){opened=url;}}};
  try {
    const panel=Object.assign(Object.create(Panel.prototype),{el:{querySelector(){return box;}},place(){}});
    panel.setSources([{title:'News',url:'https://example.com/article'},{title:'bad',url:'file:///secret'}]);
    assert.equal(box.hidden,false); assert.equal(list.hidden,true); assert.equal(added.length,1);
    toggle.click(); assert.equal(list.hidden,false);
    added[0].click({preventDefault(){}}); assert.equal(opened,'https://example.com/article');
    panel.setSources([]);
    assert.equal(box.hidden,true); assert.equal(added.length,0); assert.equal(list.hidden,true);
  } finally {globalThis.document=previousDocument;globalThis.window=previousWindow;setSentenceCap(0);}
});
