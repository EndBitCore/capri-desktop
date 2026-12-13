import {markup,start} from './tasks-import.mjs';
export function mountTasksWidget(root,{getTasks,saveTasks}){
 const shadow=root.attachShadow({mode:'open'}),link=document.createElement('link');link.rel='stylesheet';link.href=new URL('../styles/tasks-import.css',import.meta.url);shadow.append(link);
 const content=document.createElement('div');content.innerHTML=markup;while(content.firstChild)shadow.append(content.firstChild);
 const initial=getTasks().map((t,index)=>({...t,title:String(t.title??t.text??''),note:String(t.note||''),tag:String(t.tag||''),done:!!t.done,priority:!!t.priority,createdAt:Number(t.createdAt)||Date.now()-index}));
 start(shadow,initial,items=>saveTasks(items.map(t=>({...t,text:t.title}))), (expanded,minimized=false)=>{
  root.classList.toggle('imported-notes-expanded',expanded);
  root.dispatchEvent(new CustomEvent('notes:resize',{bubbles:true,detail:{expanded,minimized}}));
 });
 shadow.querySelector('.widget-head').classList.add('w-head');root.dispatchEvent(new CustomEvent('notes:mounted',{bubbles:true,detail:{head:shadow.querySelector('.widget-head')}}));
}
