'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const root = path.resolve(__dirname, '../src/renderer');
  const fixture = path.join(root, '.api-ui-check.html');
  let win;
  try {
    fs.writeFileSync(fixture, fs.readFileSync(path.join(root, 'mainframe.html'), 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''));
    win = new BrowserWindow({ width: 900, height: 680, show: false, webPreferences: { offscreen: true } });
    await win.loadFile(fixture);
    const source = fs.readFileSync(path.join(root, 'js/mainframe.js'), 'utf8');
    const functions = source.slice(source.indexOf('function renderApiModels()'), source.indexOf('function renderBrainDl()'));
    const result = await win.webContents.executeJavaScript(`
      const $=id=>document.getElementById(id);
      const el=(tag,props={},...kids)=>{const node=Object.assign(document.createElement(tag),props);node.append(...kids);return node;};
      const fill=(select,options,value)=>{select.replaceChildren(...options.map(([v,label])=>new Option(label,v)));select.value=value;};
      let s={lang:'ru',provider:'openrouter',model:'demo/first',models:['demo/first','demo/second','other/third'],providers:[{id:'openrouter',label:'OpenRouter',keyed:true,hasKey:true},{id:'custom',label:'Свой сервер',keyed:false,hasKey:false}]};
      const act=async(name,value)=>{if(name==='model')s.model=value;return {ok:true};};
      ${functions}
      document.querySelector('.frame').classList.remove('cp-pre','glitch');
      document.querySelectorAll('.page').forEach(p=>p.hidden=p.dataset.page!=='main');
      openApiModal();
      if (!$('api-models-box').hidden) throw Error('Models shown before key verification');
      apiVerified=true; $('api-provider').value='openrouter';
      $('api-model-search').value='second';renderApiModels();
      const matches=$('api-model-list').querySelectorAll('button');
      if($('api-key-modal').hidden||matches.length!==1||matches[0].textContent!=='demo/second'||$('api-key-input').type!=='password')throw Error('API dialog failed');
      matches[0].click();
      ({visible:!$('api-key-modal').hidden,models:matches.length,selected:s.model});
    `);
    if (result.selected !== 'demo/second') throw Error(JSON.stringify(result));
    await win.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    win.webContents.invalidate();
    const output = path.join(os.tmpdir(), 'capri-api-ui.png'); fs.writeFileSync(output, (await win.webContents.capturePage()).toPNG());
    console.log('API UI PASS', JSON.stringify(result), output);
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
  finally { if (fs.existsSync(fixture)) fs.unlinkSync(fixture); win?.destroy(); }
});
