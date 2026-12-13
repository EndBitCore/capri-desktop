'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {createDesktopNotes}=require('../src/main/desktop-notes');

test('assistant edits preserve omitted fields, escape plain text and notify the widget',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'notes-agent-'));let changes=0;
 const svc=createDesktopNotes({root,onChange:()=>changes++});
 try{
  const {note}=await svc.run('save',{title:'Shopping',text:'Milk\n<bread>',pinned:true});
  assert.equal(note.html,'Milk<br>&lt;bread&gt;');
  const edited=await svc.run('save',{id:note.id,text:'Milk\nTea'});
  assert.equal(edited.note.title,'Shopping');assert.equal(edited.note.pinned,true);
  assert.equal((await svc.run('read',{id:note.id})).note.text,'Milk\nTea');
  await svc.run('save',{id:note.id,pinned:false});
  assert.equal((await svc.run('read',{id:note.id})).note.text,'Milk\nTea');
  assert.equal(changes,3);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});

test('stale widget cannot archive, resurrect or overwrite notes changed by the assistant',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'notes-sync-')),svc=createDesktopNotes({root});
 try{
  const {note}=await svc.run('save',{title:'Original',text:'Old'}),base=[{id:note.id,updated:note.updated}];
  const added=await svc.run('save',{title:'New from voice',text:'Tea'});
  await svc.run('save',{id:note.id,text:'Updated from voice'});
  await svc.run('syncWidget',{notes:[note],base});
  assert.equal((await svc.run('read',{id:note.id})).note.text,'Updated from voice');
  await svc.run('syncWidget',{notes:[],base});
  assert.equal((await svc.run('list')).notes.length,2);
  await svc.run('delete',{id:note.id});
  await svc.run('syncWidget',{notes:[note],base});
  assert.deepEqual((await svc.run('list')).notes.map(n=>n.id),[added.note.id]);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('notes persist, reject traversal, and safely manage attachments/import',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'notes-'));const source=path.join(dir,'sample.txt');fs.writeFileSync(source,'hello');let open='';const svc=createDesktopNotes({root:path.join(dir,'store'),dialog:{showOpenDialog:async()=>({canceled:false,filePaths:[source]}),showSaveDialog:async()=>({canceled:true})},shell:{openPath:async p=>{open=p;return '';}}});
 const made=await svc.run('save',{title:'test',html:'<p>hi</p>',text:'hi'});assert.equal(made.ok,true);const attached=await svc.run('attach',{id:made.note.id});assert.equal(attached.note.attachments.length,1);await svc.run('openAttachment',{id:made.note.id,attachmentId:attached.note.attachments[0].id});assert.ok(fs.existsSync(open));assert.equal((await svc.run('list')).notes.length,1);await assert.rejects(()=>svc.run('delete',{id:'../bad'}));await svc.run('removeAttachment',{id:made.note.id,attachmentId:attached.note.attachments[0].id});assert.equal((await svc.run('list')).notes[0].attachments.length,0);fs.rmSync(dir,{recursive:true,force:true});
});

test('editing a note preserves attachments and restores a damaged index from backup',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'notes-save-')),root=path.join(dir,'store'),source=path.join(dir,'source.txt');fs.writeFileSync(source,'original');
 const service=createDesktopNotes({root,dialog:{showOpenDialog:async()=>({canceled:false,filePaths:[source]})},shell:{openPath:async()=>''}});
 try{const {note}=await service.run('save',{title:'before',text:'one'});await service.run('attach',{id:note.id});await service.run('save',{id:note.id,title:'after',text:'two',html:'<b>two</b>',attachments:[]});
 const saved=(await service.run('list')).notes[0];assert.equal(saved.title,'after');assert.equal(saved.text,'two');assert.equal(saved.attachments.length,1);
 assert.ok(fs.existsSync(path.join(root,note.id,saved.attachments[0].id+'.txt')));assert.ok(fs.existsSync(source));
 await service.run('save',{...saved,text:'three'});fs.writeFileSync(path.join(root,'notes.json'),'broken');assert.equal((await service.run('list')).notes[0].text,'two');
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
test('attachment picker does not overwrite edits made while it is open',async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'notes-race-')),source=path.join(dir,'file.txt');fs.writeFileSync(source,'a');let finish;
 const service=createDesktopNotes({root:path.join(dir,'store'),dialog:{showOpenDialog:()=>new Promise(resolve=>{finish=resolve;})}});
 try{const {note}=await service.run('save',{title:'first',text:'old'});const pending=service.run('attach',{id:note.id});await service.run('save',{id:note.id,title:'edited',text:'new'});finish({canceled:false,filePaths:[source]});await pending;const saved=(await service.run('list')).notes[0];assert.equal(saved.title,'edited');assert.equal(saved.attachments.length,1);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
