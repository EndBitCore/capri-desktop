'use strict';
const {contextBridge,ipcRenderer}=require('electron');
// The page is a native child view above the browser controls.
if (process.isMainFrame) {
 let lastEdge = '';
 window.addEventListener('pointermove', e => {
   if (!e.isTrusted || e.buttons) return;
   const edge = e.clientY < 18 ? 'top' : e.clientX < 18 ? 'side' : '';
   if (edge === lastEdge) return;
   lastEdge = edge;
   if (edge) ipcRenderer.send('browser:near-edge',edge);
 },true);
 window.addEventListener('pointerout', e => { if (!e.relatedTarget) lastEdge = ''; },true);
}
contextBridge.executeInMainWorld({func:()=>{
 if(window.__capriMedia)return;
 const handlers=new Map(),session=navigator.mediaSession;let position=null,running=session?.playbackState==='playing';
 if(session){const original=session.setActionHandler.bind(session);session.setActionHandler=(name,handler)=>{const result=original(name,handler);handler?handlers.set(name,handler):handlers.delete(name);return result;};}
 if(session?.setPositionState){const original=session.setPositionState.bind(session);session.setPositionState=state=>{const result=original(state);position=state&&Number.isFinite(state.position)?{...state,at:performance.now()}:null;running=session.playbackState==='playing';return result;};}
 Object.defineProperty(window,'__capriMedia',{value:{position:()=>{if(!position)return null;const now=performance.now();position={...position,position:Math.min(position.duration,position.position+(running?(now-position.at)/1000*(position.playbackRate||1):0)),at:now};running=session.playbackState==='playing';return {...position};},has:name=>handlers.has(name),invoke:(name,args)=>handlers.get(name)?.({action:name,...args})},configurable:false});
}});
