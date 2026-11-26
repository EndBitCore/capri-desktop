// Offline overlay regression: real Chromium layout, no models or PC actions.
'use strict';
const {app,BrowserWindow}=require('electron');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:720,height:620,show:false,webPreferences:{contextIsolation:true}});
 win.webContents.session.webRequest.onBeforeRequest((details,callback)=>callback({cancel:/\/js\/app\.js(?:\?|$)|^https?:/.test(details.url)}));
 await win.loadFile(path.join(__dirname,'../src/renderer/index.html'));
 const result=await win.webContents.executeJavaScript(`(async()=>{
  const {Panel}=await import('./js/panel.js');
  document.documentElement.dataset.theme='nightcity';
  const el=document.getElementById('panel');el.hidden=false;el.classList.add('is-chat');
  el.style.cssText='position:absolute;left:90px;top:70px;width:400px;transform:none;opacity:1;visibility:visible';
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
  await document.fonts.ready;
  return {initiallyClosed,opened,closed,toggleVisible,url,percent:el.querySelector('[role="progressbar"]').getAttribute('aria-valuenow'),width:el.getBoundingClientRect().width};
 })()`);
 for(const key of ['initiallyClosed','opened','closed','toggleVisible'])assert.equal(result[key],true,key);
 assert.equal(result.percent,'50');assert.equal(result.url,'https://example.com/result');assert.ok(result.width<=420);
 const output=path.join(__dirname,'../.codex/dialogue-progress.png');fs.mkdirSync(path.dirname(output),{recursive:true});
 fs.writeFileSync(output,(await win.webContents.capturePage()).toPNG());
 console.log('Dialogue UI passed: progress 50%, source expand/collapse, visible toggle and URL. Screenshot: '+output);
 win.destroy();app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
setTimeout(()=>{console.error('Dialogue UI timed out');app.exit(1);},15000).unref();
