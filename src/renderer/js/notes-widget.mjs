import {markup,start} from './notes-import.mjs';
import {sanitizeNoteHtml} from './desktop-notes.mjs';
export function createNotesController(host,{toast=()=>{}}={}){
 let records=[],ready=false,pending=new Set(),flight=Promise.resolve();
 const roots=new Set(),views=new Map();
 const fromStore=rows=>rows.map(n=>({...n,body:sanitizeNoteHtml(n.html||n.text||''),updatedAt:n.updated}));
 function persist(rows,base){const data=rows.map(n=>({id:n.id,title:n.title,html:sanitizeNoteHtml(n.body),text:(()=>{const d=document.createElement('div');d.innerHTML=sanitizeNoteHtml(n.body);return d.textContent;})(),pinned:n.pinned,updated:n.updatedAt}));records=data.map(n=>({...n,body:n.html,updatedAt:n.updated}));flight=flight.catch(()=>{}).then(async()=>{const r=await host.notes('syncWidget',{notes:data,base});if(r.ok===false)toast(r.error);});}
 let refreshVersion=0;
 async function refresh(){const version=++refreshVersion;await flight;const r=await host.notes('list');if(version!==refreshVersion||r.ok===false)return;records=fromStore(r.notes||[]);for(const [root,view]of views){if(!root.isConnected){views.delete(root);roots.delete(root);}else view.replace(records.map(n=>({...n})));}}
 host.onNotesChanged?.(()=>{refresh().catch(error=>toast(error.message));});
 function mount(root){roots.add(root);if(!ready){pending.add(root);return;}if(root.shadowRoot)return;const shadow=root.attachShadow({mode:'open'});const link=document.createElement('link');link.rel='stylesheet';link.href=new URL('../styles/notes-import.css',import.meta.url);shadow.append(link);const content=document.createElement('div');content.innerHTML=markup;while(content.firstChild)shadow.append(content.firstChild);
 let expanded=false;
 function expand(value,minimized=false){expanded=value;root.classList.toggle('imported-notes-expanded',value);shadow.getElementById('capriWidget').style.height='100%';root.dispatchEvent(new CustomEvent('notes:resize',{bubbles:true,detail:{expanded:value,minimized}}));}
 async function attachments(note){let bar=shadow.querySelector('.attachment-bar');if(!bar){bar=document.createElement('div');bar.className='attachment-bar';shadow.querySelector('.editor-well').append(bar);}bar.replaceChildren();if(!note)return;const add=document.createElement('button');add.textContent='+ Вложение';add.onclick=async()=>{await flight;const result=await host.notes('attach',{id:note.id});if(result.note)attachments(note);};bar.append(add);const result=await host.notes('list');if(shadow.getElementById('noteTitleInput').value!==(note.title||''))return;for(const a of result.notes?.find(n=>n.id===note.id)?.attachments||[]){const b=document.createElement('button');b.textContent=a.name;b.onclick=()=>host.notes('openAttachment',{id:note.id,attachmentId:a.id});bar.append(b);}}
 let baseline=records.map(n=>({id:n.id,updated:n.updated}));
 const controller=start(shadow,records.map(n=>({...n})),rows=>{const base=baseline;baseline=rows.map(n=>({id:n.id,updated:n.updatedAt}));persist(rows,base);},expand,attachments);
 views.set(root,{replace(rows){baseline=rows.map(n=>({id:n.id,updated:n.updated}));controller.replace(rows);}});
 shadow.querySelector('.widget-head').classList.add('w-head');root.dispatchEvent(new CustomEvent('notes:mounted',{bubbles:true,detail:{head:shadow.querySelector('.widget-head')}}));
 }
 return {mount,flush:()=>flight,async init(legacy){const r=await host.notes('list');records=(r.notes||[]).map(n=>({...n,body:sanitizeNoteHtml(n.html||n.text||''),updatedAt:n.updated}));if(!records.length&&legacy?.trim()){const r=await host.notes('save',{title:'Заметка',text:legacy,html:sanitizeNoteHtml(legacy)});records=[{...r.note,body:r.note.html,updatedAt:r.note.updated}];}ready=true;for(const root of pending)if(root.isConnected)mount(root);pending.clear();}};
}
