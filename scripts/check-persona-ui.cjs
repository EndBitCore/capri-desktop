// Offline overlay regression: real Chromium layout, no models or PC actions.
'use strict';
const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:720,height:620,show:true,webPreferences:{contextIsolation:true,backgroundThrottling:false}});
 win.webContents.session.webRequest.onBeforeRequest((details,callback)=>callback({cancel:/\/js\/app\.js(?:\?|$)|^https?:/.test(details.url)}));
 await win.loadFile(path.join(__dirname,'../src/renderer/index.html'));
 const result=await win.webContents.executeJavaScript(`(async()=>{
  const {Panel}=await import('./js/panel.js');
  document.documentElement.dataset.theme='capri';
  const el=document.getElementById('panel');el.hidden=false;el.classList.add('is-chat');
  el.style.cssText='position:absolute;left:0;top:0;transform:none;opacity:1;visibility:visible';
  el.querySelector('.panel__line').textContent='Открыла страницу. Проверяю результат.';
  el.querySelector('.panel__chat').hidden=false;
  const panel={el,taskProgressEl:el.querySelector('.panel__task-progress'),place(){}};
  Panel.prototype.setTaskProgress.call(panel,{status:'running',phase:'Проверяю результат',plan:[{text:'Открыть',status:'done'},{text:'Проверить',status:'running'}]});
  Panel.prototype.setSources.call(panel,[{title:'Пример источника',url:'https://example.com/result'}]);
  const toggle=el.querySelector('.panel__sources-toggle'),list=el.querySelector('.panel__sources-list');
  const initiallyClosed=list.hidden;toggle.click();const opened=!list.hidden;
  const toggleVisible=toggle.getBoundingClientRect().height>=28;
  const url=list.querySelector('small').textContent;
  toggle.click();const closed=list.hidden;toggle.click();
  let focusRequested=false;window.host={fileThumbnail:async()=>'',fileIcon:async()=>'',focusOverlay:on=>{focusRequested=on;}};
  panel.attachments=[];panel.found=document.createElement('div');panel.chatInput=el.querySelector('.panel__input');panel.attachmentBar=document.createElement('div');panel.attachmentBar.className='panel__attachments';el.querySelector('.panel__chat').before(panel.attachmentBar);
  panel.renderAttachments=()=>Panel.prototype.renderAttachments.call(panel);
  Panel.prototype.attachFiles.call(panel,[{path:'C:/notes.txt',name:'notes.txt',kind:'text'},{path:'C:/photo.jpg',name:'photo.jpg',kind:'image'}]);
  if(!focusRequested)throw Error('Native keyboard focus not requested after attachment');
  panel.chatInput.disabled=false;panel.chatInput.focus();
  if(document.activeElement!==panel.chatInput)throw Error('Input focus lost after attachment');
  if(panel.attachmentBar.querySelectorAll('.panel__attachment').length!==2)throw Error('Attachments missing');
  if(panel.attachmentBar.querySelector('.panel__file-btns'))throw Error('Legacy actions present');
  panel.attachmentBar.querySelector('button').click();if(panel.attachments.length!==1)throw Error('Remove attachment failed');
  const {icon}=await import('./js/icons.js');
  el.querySelector('.panel__send').replaceChildren(icon('sendUp'));
  el.querySelector('.panel__close').replaceChildren(icon('close'));
  el.querySelector('.panel__mic').hidden=false;
  await document.fonts.ready;
  if(getComputedStyle(el.querySelector('.panel__body')).transform!=='none')throw Error('Content must not be rotated');
  if(parseFloat(getComputedStyle(el.querySelector('.panel__send svg')).width)<18)throw Error('Control glyph too small');
  if(el.querySelector('.panel__who').textContent!=='Capri')throw Error('Speaker name missing');
  const {createVoiceInput}=await import('./js/voice-input.mjs');
  const form=el.querySelector('.panel__chat');
  const recorder=createVoiceInput(form,()=>recorder.setActive(false));
  window.previewRecorder=recorder;
  panel.chatInput.value='Сохранённый черновик';
  panel.chatInput.focus();
  const inputSlot=panel.chatInput.getBoundingClientRect();
  recorder.setActive(true);recorder.level(.7);
  for(const button of form.querySelectorAll('.panel__action:not([hidden]):not(.panel__send)')) {
    const style=getComputedStyle(button);
    if(button.inert || style.visibility==='hidden' || style.opacity==='0')throw Error('Recording hides or disables toolbar');
  }
  const recordRect=form.querySelector('.voice-input__wave').getBoundingClientRect();
  if(getComputedStyle(form.querySelector('.voice-input')).position!=='static' || Math.abs(inputSlot.top-recordRect.top)>1)throw Error('Recorder must occupy the input row in normal layout');
  for(const bar of form.querySelectorAll('.voice-input__wave i')){
    const bounds=bar.getBoundingClientRect();
    if(bounds.left<recordRect.left || bounds.right>recordRect.right || bounds.top<recordRect.top || bounds.bottom>recordRect.bottom)throw Error('Equalizer bar outside recording row');
  }
  const send=form.querySelector('.panel__send'),stop=form.querySelector('.voice-input__cancel');
  if(!send.inert || getComputedStyle(send).display!=='none')throw Error('Send arrow must be removed during recording');
  if(Math.abs(form.getBoundingClientRect().right-stop.getBoundingClientRect().right)>1)throw Error('Stop must occupy the send slot');
  if(!panel.chatInput.inert)throw Error('Hidden input must not receive keyboard events');
  if(getComputedStyle(el.querySelector('.panel__state')).display!=='none')throw Error('AI broadcast badge still visible');
  form.querySelector('.voice-input__cancel').click();
  if(panel.chatInput.inert || panel.chatInput.value!=='Сохранённый черновик' || document.activeElement!==panel.chatInput)throw Error('Recording must restore draft and focus');
  panel.chatInput.value='';
  panel.view={w:720,h:900};panel.tickerEl={hidden:true};
  for(const x of [100,620]) {
    panel.anchor={x,y:800,top:760};Panel.prototype.place.call(panel);
    if(el.dataset.speakerSide!==(x===100?'left':'right'))throw Error('Speaker side not mirrored');
    if(x===620 && getComputedStyle(el.querySelector('.panel__who')).top!=='-3px')throw Error('Right speaker name must float above frame');
    if(getComputedStyle(el.querySelector('.panel__frame'),'::before').animationName!=='none')throw Error('Frame must stay rigid');
  }
  panel.anchor={x:100,y:800,top:760};Panel.prototype.place.call(panel);
  if(el.querySelector('.panel__burst'))throw Error('Unwanted right ornament');
  if(getComputedStyle(el.querySelector('.panel__tail')).display!=='none')throw Error('Duplicate pointer');
  if(getComputedStyle(el.querySelector('.panel__who')).rotate!=='-12deg')throw Error('Name must tilt with plate');
  if(getComputedStyle(el.querySelector('.panel__plate')).paddingLeft!=='88px')throw Error('Controls must clear the sloping left rim');
  if(getComputedStyle(el).filter!=='none')throw Error('Panel text must not be rasterized by a filter');
  document.documentElement.dataset.motion='reduced';
  el.classList.add('is-entering');
  if(getComputedStyle(el.querySelector('.panel__frame')).animationName!=='none' || getComputedStyle(el.querySelector('.panel__who')).animationName!=='none')throw Error('Reduced motion ignored');
  el.classList.remove('is-entering');
  document.documentElement.dataset.motion='full';
  // Native viewport corners, normal and mini forms, plus streaming-height changes.
  panel.view={w:innerWidth,h:innerHeight};
  for(const mini of [false,true]) {
    el.classList.toggle('is-mini',mini);
    await new Promise(resolve=>setTimeout(resolve,180));
    for(const [x,y] of [[70,90],[innerWidth-70,90],[70,innerHeight-60],[innerWidth-70,innerHeight-60]]) {
      panel.anchor=mini?{box:{x:x-20,y:y-20,w:40,h:40}}:{x,y,top:y};
      Panel.prototype.place.call(panel);
      const r=el.getBoundingClientRect();
      if(r.left<13 || r.top<13 || r.right>innerWidth-13 || r.bottom>innerHeight-13)throw Error('Corner overflow');
      const tipX=parseFloat(el.style.getPropertyValue('--persona-origin-x'));
      if(Math.abs(r.top+parseFloat(el.style.getPropertyValue('--persona-tip-y'))-y)>1)throw Error('Corner notch must track speaker y '+JSON.stringify({mini,x,y,top:r.top,tip:el.style.getPropertyValue('--persona-tip-y'),height:r.height}));
      const clearance=mini?0:(el.dataset.speakerSide==='right'?-36:36);
      const faceX=mini?(x>innerWidth/2?x-20:x+20):x;
      if(Math.abs(r.left+tipX-faceX-clearance)>1)throw Error('Notch must clear speaker x '+JSON.stringify({mini,x,y,left:r.left,tipX,width:r.width,style:el.style.transform}));
      if(getComputedStyle(el.querySelector('.panel__close')).display!=='none')throw Error('Close control must be hidden');
      for(const button of el.querySelectorAll('.panel__chat .panel__action:not([hidden])')){
        const box=button.getBoundingClientRect();
        if(box.left<r.left+12 || box.right>r.right-12 || box.bottom>r.bottom-12)throw Error('Toolbar button outside frame');
      }
    }
  }
  el.classList.remove('is-mini');
  panel.anchor={x:70,y:400,top:400};Panel.prototype.place.call(panel);
  const r=el.getBoundingClientRect();
  if(Math.abs(r.top+parseFloat(el.style.getPropertyValue('--persona-tip-y'))-400)>1)throw Error('Notch must track speaker y');
  el.style.transform='translate3d(60px,55px,0)';
  await new Promise(resolve=>setTimeout(resolve,220));
  return {initiallyClosed,opened,closed,toggleVisible,url,percent:el.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'),width:el.getBoundingClientRect().width};
 })()`);
 for(const key of ['initiallyClosed','opened','closed','toggleVisible'])assert.equal(result[key],true,key);
 assert.equal(result.percent,'50');assert.equal(result.url,'https://example.com/result');assert.ok(result.width<=440);
 await win.webContents.insertText('Опиши вложенный файл');
 assert.equal(await win.webContents.executeJavaScript(`document.querySelector('.panel__input').value`),'Опиши вложенный файл','Typing after attaching must reach the input');
 await win.webContents.executeJavaScript(`new Promise(resolve=>setTimeout(resolve,250))`);
 const output=path.join(__dirname,'../.codex/persona/dialogue-v3.png');fs.mkdirSync(path.dirname(output),{recursive:true});
 fs.writeFileSync(output,(await win.webContents.capturePage()).toPNG());
 await win.webContents.executeJavaScript(`(async()=>{previewRecorder.setActive(true);for(let i=0;i<48;i++){previewRecorder.level((Math.sin(i*.7)+1)/2);await new Promise(resolve=>setTimeout(resolve,50));}const wave=document.querySelector('.voice-input__wave').getBoundingClientRect();for(const bar of document.querySelectorAll('.voice-input__wave i')){const r=bar.getBoundingClientRect();if(r.left<wave.left-.5||r.right>wave.right+.5||r.top<wave.top-.5||r.bottom>wave.bottom+.5)throw Error('Animated equalizer bar outside recording row '+JSON.stringify({r:r.toJSON(),wave:wave.toJSON()}));}})()`);
 fs.writeFileSync(path.join(path.dirname(output),'persona-recording.png'),(await win.webContents.capturePage()).toPNG());
 await win.webContents.executeJavaScript(`(async()=>{
   previewRecorder.setActive(false);
   const el=document.getElementById('panel');
   for(const selector of ['.panel__sources','.panel__task-progress','.panel__attachments'])el.querySelector(selector).hidden=true;
   el.querySelector('.panel__line').textContent='Я здесь. Расскажи, чем займёмся сегодня?';
   el.querySelector('.panel__input').value='';
   el.querySelector('.panel__input').placeholder='Напиши Капри…';
   const {Panel}=await import('./js/panel.js');
   const panel={el,view:{w:innerWidth,h:innerHeight},anchor:{x:90,y:400,top:400},tickerEl:{hidden:true}};
   Panel.prototype.place.call(panel);
   window.previewPanel=panel;
   window.previewPlace=()=>Panel.prototype.place.call(panel);
   await new Promise(resolve=>setTimeout(resolve,300));
 })()`);
 fs.writeFileSync(path.join(path.dirname(output),'compact.png'),(await win.webContents.capturePage()).toPNG());
 await win.webContents.executeJavaScript(`(async()=>{previewPanel.el.classList.add('is-mini');previewPlace();await new Promise(resolve=>setTimeout(resolve,180))})()`);
 fs.writeFileSync(path.join(path.dirname(output),'mini.png'),(await win.webContents.capturePage()).toPNG());
 await win.webContents.executeJavaScript(`(async()=>{previewPanel.anchor={box:{x:innerWidth-72,y:16,w:40,h:40}};previewPlace();await new Promise(resolve=>setTimeout(resolve,180))})()`);
 fs.writeFileSync(path.join(path.dirname(output),'mini-top-right.png'),(await win.webContents.capturePage()).toPNG());
 await win.webContents.executeJavaScript(`(()=>{previewPanel.el.classList.remove('is-mini');previewPlace()})()`);
 const crop=await win.webContents.executeJavaScript(`(()=>{const r=previewPanel.el.getBoundingClientRect();return {x:Math.max(0,Math.floor(r.x-4)),y:Math.max(0,Math.floor(r.y-20)),width:Math.ceil(r.width+8),height:Math.ceil(r.height+24)};})()`);
 fs.writeFileSync(path.join(path.dirname(output),'compact-detail.png'),(await win.webContents.capturePage(crop)).toPNG());
 await win.webContents.executeJavaScript(`(()=>{
   const el=previewPanel.el;el.classList.add('is-entering');
   const frame=el.querySelector('.panel__frame');
   const animation=frame.getAnimations()[0];
   if(!animation || animation.animationName!=='capri-dialogue-in')throw Error('Persona entrance missing');
   animation.pause();animation.currentTime=110;
   if(getComputedStyle(frame).transform==='none')throw Error('Entrance does not expand');
 })()`);
 fs.writeFileSync(path.join(path.dirname(output),'entrance.png'),(await win.webContents.capturePage()).toPNG());
 await win.webContents.executeJavaScript(`previewPanel.el.classList.remove('is-entering')`);

 await win.webContents.executeJavaScript(`(async()=>{
   const el=previewPanel.el;
   el.querySelector('.panel__line').textContent=('Длинный ответ остаётся внутри рамки. Текст можно прокрутить, а поле ввода всегда доступно. ').repeat(35);
   previewPlace();
   const r=el.getBoundingClientRect(),input=el.querySelector('.panel__input').getBoundingClientRect();
   if(r.bottom>innerHeight-13 || input.bottom>r.bottom-20)throw Error('Long response clips composer');
   const line=el.querySelector('.panel__line');
   if(line.scrollHeight<=line.clientHeight)throw Error('Long response should scroll');
   line.scrollTop=100;
   if(line.scrollTop!==100)throw Error('Response does not scroll');
   await new Promise(resolve=>setTimeout(resolve,250));
 })()`);
 fs.writeFileSync(path.join(path.dirname(output),'long-response.png'),(await win.webContents.capturePage()).toPNG());
 await win.webContents.executeJavaScript(`(async()=>{const el=previewPanel.el;el.classList.remove('is-chat');el.querySelector('.panel__chat').hidden=true;el.querySelector('.panel__line').textContent='Ух. Повторим?';el.dataset.kind='info';previewPanel.anchor={x:innerWidth-80,y:innerHeight/2,top:innerHeight/2};previewPlace();if(getComputedStyle(el.querySelector('.panel__face')).display!=='none')throw Error('Prepared phrase still shows portrait');await new Promise(resolve=>setTimeout(resolve,180))})()`);
 fs.writeFileSync(path.join(path.dirname(output),'prepared-phrase.png'),(await win.webContents.capturePage()).toPNG());
 console.log('Dialogue UI passed: progress 50%, source expand/collapse, visible toggle and URL. Screenshot: '+output);
 win.destroy();app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
setTimeout(()=>{console.error('Dialogue UI timed out');app.exit(1);},15000).unref();
