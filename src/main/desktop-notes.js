'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const electron = require('electron');

function createDesktopNotes({ root, dialog, shell, onChange = () => {} } = {}) {
  const base = () => typeof root === 'function' ? root() : root;
  const db = () => path.join(base(), 'notes.json');
  const safeId = id => { if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id)) throw Error('Invalid note or attachment id'); return id; };
  function read() {for(const file of [db(),db()+'.bak']){try{const x=JSON.parse(fs.readFileSync(file,'utf8'));if(Array.isArray(x.notes))return x.notes;}catch(e){if(e.code!=='ENOENT' && file.endsWith('.bak'))throw e;}}return [];}
  function write(notes) { fs.mkdirSync(base(),{recursive:true}); const file=db(), tmp=file+'.tmp'; fs.writeFileSync(tmp,JSON.stringify({notes},null,2)); if(fs.existsSync(file)) fs.copyFileSync(file,file+'.bak'); fs.renameSync(tmp,file); onChange(); }
  const find=(notes,id)=>{const n=notes.find(x=>x.id===safeId(id));if(!n)throw Error('Note not found');return n;};
  const attachmentPath=(note,id)=>{const a=note.attachments.find(a=>a.id===id);const ext=a?path.extname(a.name).slice(0,40):'';const basePath=path.join(base(),safeId(note.id),safeId(id));return fs.existsSync(basePath)?basePath:basePath+ext;};
  async function run(command,input={}) {
    let notes=read();
    if(command==='list') return {ok:true,notes:notes.filter(n=>!n.archived)};
    if(command==='read') return {ok:true,note:find(notes.filter(n=>!n.archived),input.id)};
    if(command==='syncWidget') {
      if(!Array.isArray(input.notes)||input.notes.length>5000)throw Error('Invalid notes');
      const active=new Set();
      const baseline=Array.isArray(input.base)?new Map(input.base.map(n=>[n.id,n.updated])):null;
      for(const row of input.notes){const id=safeId(row.id);active.add(id);const old=notes.find(n=>n.id===id);if(baseline&&((old&&old.updated!==baseline.get(id))||(!old&&baseline.has(id))))continue;const n={...old,id,attachments:old?.attachments||[],title:String(row.title||'').slice(0,500),html:String(row.html||''),text:String(row.text||''),pinned:!!row.pinned,updated:Number(row.updated)||Date.now(),archived:false};const at=notes.findIndex(n=>n.id===id);if(at<0)notes.push(n);else notes[at]=n;}
      for(const n of notes)if(!active.has(n.id)&&(!baseline||baseline.get(n.id)===n.updated))n.archived=true;
      write(notes);return {ok:true};
    }
    if(command==='save') {
      let n=input.id?find(notes,input.id):{id:crypto.randomUUID(),attachments:[]};
      const text=input.text===undefined?String(n.text||''):String(input.text);
      const html=input.html===undefined?(input.text===undefined?String(n.html||''):text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/\n/g,'<br>')):String(input.html);
      n={...n,title:String(input.title??n.title??'').slice(0,500),html,text,color:String(input.color??n.color??''),pinned:input.pinned===undefined?!!n.pinned:!!input.pinned,archived:false,updated:Math.max(Date.now(),(n.updated||0)+1)};
      const index=notes.findIndex(x=>x.id===n.id);if(index<0)notes.push(n);else notes[index]=n;write(notes);return {ok:true,note:n};
    }
    if(command==='delete'){const n=find(notes,input.id);notes=notes.filter(x=>x!==n);write(notes);fs.rmSync(path.join(base(),n.id),{recursive:true,force:true});return {ok:true};}
    if(command==='attach'){let n=find(notes,input.id);const picked=await dialog.showOpenDialog({properties:['openFile','multiSelections']});if(picked.canceled)return {ok:true,canceled:true};notes=read();n=find(notes,input.id);fs.mkdirSync(path.join(base(),n.id),{recursive:true});for(const src of picked.filePaths){const id=crypto.randomUUID(),name=path.basename(src);n.attachments.push({id,name,bytes:fs.statSync(src).size});fs.copyFileSync(src,attachmentPath(n,id));}n.updated=Date.now();write(notes);return {ok:true,note:n};}
    if(command==='openAttachment'){const n=find(notes,input.id),a=n.attachments.find(x=>x.id===safeId(input.attachmentId));if(!a)throw Error('Attachment not registered');const p=attachmentPath(n,a.id);if(!fs.existsSync(p))throw Error('Attachment missing');const error=await shell.openPath(p);if(error)throw Error(error);return {ok:true};}
    if(command==='removeAttachment'){const n=find(notes,input.id),a=n.attachments.find(x=>x.id===safeId(input.attachmentId));if(!a)throw Error('Attachment not registered');fs.rmSync(attachmentPath(n,a.id),{force:true});n.attachments=n.attachments.filter(x=>x!==a);write(notes);return {ok:true,note:n};}
    if(command==='exportText'){const n=find(notes,input.id),r=await dialog.showSaveDialog({defaultPath:(n.title||'Note')+'.txt',filters:[{name:'Text',extensions:['txt']}]});if(r.canceled)return {ok:true,canceled:true};fs.writeFileSync(r.filePath,n.text,'utf8');return {ok:true};}
    if(command==='importText'){const r=await dialog.showOpenDialog({properties:['openFile'],filters:[{name:'Text',extensions:['txt']}]});if(r.canceled)return {ok:true,canceled:true};const s=fs.statSync(r.filePaths[0]);if(s.size>5*1024*1024)throw Error('Text file exceeds 5 MB');return {ok:true,text:fs.readFileSync(r.filePaths[0],'utf8'),name:path.basename(r.filePaths[0])};}
    throw Error('Unknown notes command');
  }
  return {run};
}
let shared;
function desktopNotes() {
  if(!shared){
    const {app,dialog,shell,BrowserWindow}=electron;
    shared=createDesktopNotes({root:()=>path.join(app.getPath('userData'),'desktop-notes'),dialog,shell,onChange:()=>{
      for(const win of BrowserWindow?.getAllWindows?.()||[])if(!win.isDestroyed())win.webContents.send('notes:changed');
    }});
  }
  return shared;
}
module.exports={createDesktopNotes,desktopNotes};
