'use strict';
const {contextBridge,ipcRenderer}=require('electron');
// The page is a native child view above the browser controls.
if (process.isMainFrame) {
 // Short gestures can finish between two samples of the desktop mouse watcher.
 const signalSelection = event => {
   if (!event.isTrusted || !document.hasFocus()) return;
   let field = document.activeElement;
   while (field?.shadowRoot?.activeElement) field = field.shadowRoot.activeElement;
   if (field?.matches('input[type=password]')) return;
   const selection = window.getSelection();
   if ((selection && !selection.isCollapsed) || field?.selectionEnd > field?.selectionStart)
     ipcRenderer.send('browser:selection');
 };
 // Chromium can update the selection after dispatching mouseup (notably on
 // double-click). Read it after the default action has completed.
 let selectionTimer;
 const scheduleSelection = event => {
   if (!event.isTrusted) return;
   clearTimeout(selectionTimer);
   selectionTimer = setTimeout(() => signalSelection(event), 30);
 };
 window.addEventListener('mouseup', e => { if (e.button === 0) scheduleSelection(e); }, true);
 window.addEventListener('keyup', e => {
   if (e.shiftKey || e.key === 'Shift' || (e.ctrlKey && e.code === 'KeyA')) scheduleSelection(e);
 }, true);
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
 const nativePause = HTMLMediaElement.prototype.pause;
 const nativePlay = HTMLMediaElement.prototype.play;
 const fades = new WeakMap();
 function cancelFade(media) {
   const fade = fades.get(media);
   if (!fade) return;
   clearInterval(fade.timer);
   if (media.volume === fade.applied) media.volume = fade.volume;
   fades.delete(media);
 }
 HTMLMediaElement.prototype.pause = function() {
   if (this.paused || this.ended || this.muted || !this.volume) {
     cancelFade(this);
     return nativePause.call(this);
   }
   if (fades.has(this)) return;
   const media = this;
   const fade = { volume: media.volume, applied: media.volume, start: performance.now(), source: media.currentSrc };
   fades.set(media, fade);
   fade.timer = setInterval(() => {
     if (media.currentSrc !== fade.source || media.volume !== fade.applied || media.paused) {
       cancelFade(media);
       return;
     }
     const progress = Math.min(1, (performance.now() - fade.start) / 140);
     fade.applied = fade.volume * (1 - progress) ** 2;
     media.volume = fade.applied;
     if (progress === 1) {
       nativePause.call(media);
       cancelFade(media);
     }
   }, 10);
 };
 HTMLMediaElement.prototype.play = function() {
   cancelFade(this);
   return nativePlay.call(this);
 };
 if(window.__capriMedia)return;
 const handlers=new Map(),session=navigator.mediaSession;let position=null,running=session?.playbackState==='playing';
 if(session){const original=session.setActionHandler.bind(session);session.setActionHandler=(name,handler)=>{const result=original(name,handler);handler?handlers.set(name,handler):handlers.delete(name);return result;};}
 if(session?.setPositionState){const original=session.setPositionState.bind(session);session.setPositionState=state=>{const result=original(state);position=state&&Number.isFinite(state.position)?{...state,at:performance.now()}:null;running=session.playbackState==='playing';return result;};}
 Object.defineProperty(window,'__capriMedia',{value:{position:()=>{if(!position)return null;const now=performance.now();position={...position,position:Math.min(position.duration,position.position+(running?(now-position.at)/1000*(position.playbackRate||1):0)),at:now};running=session.playbackState==='playing';return {...position};},has:name=>handlers.has(name),invoke:(name,args)=>handlers.get(name)?.({action:name,...args})},configurable:false});
}});
