'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {selectedVision}=require('../src/main/vision-selection');

test('explicit model uses its own projector and never silently selects another model',()=>{
  const models=[{name:'heretic',eyes:'heretic-mmproj.gguf'},{name:'gemma4',eyes:'gemma4-mmproj.gguf'}];
  assert.equal(selectedVision('heretic',models).model.name,'heretic');
  const noProjector=selectedVision('heretic',[{name:'heretic',eyes:null},models[1]]);
  assert.equal(noProjector.model,null);
  assert.match(noProjector.error,/mmproj/);
  assert.match(selectedVision('missing',models).error,/не найдена/);
  assert.equal(selectedVision('',models).explicit,false);
});
