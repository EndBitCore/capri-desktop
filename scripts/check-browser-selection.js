'use strict';
const { app, BrowserWindow, ipcMain } = require('electron');
const assert = require('node:assert/strict');
const readSelection = require('../src/main/browser-selection');

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: {
    sandbox: true, preload: require.resolve('../src/browser-preload.js'),
  } });
  const wc = win.webContents;
  await win.loadURL('data:text/html,' + encodeURIComponent(
    '<p>Capri selection</p><textarea>alpha beta</textarea><input type="password" value="hidden">'
  ));
  await wc.executeJavaScript(`
    const range = document.createRange();
    range.selectNodeContents(document.querySelector('p'));
    getSelection().addRange(range);
    window.getSelection = () => 'page override';
    void 0;
  `);
  assert.deepEqual(await readSelection(wc), {selected:true, text:'Capri selection'});
  await wc.executeJavaScript(`
    const field = document.querySelector('textarea');
    field.focus(); field.setSelectionRange(6,10);
  `);
  assert.deepEqual(await readSelection(wc), {selected:true, text:'beta'});
  await wc.executeJavaScript('field.setSelectionRange(0,0)');
  assert.equal((await readSelection(wc)).selected, false);
  await wc.executeJavaScript("document.querySelector('input').focus(); document.querySelector('input').select()");
  assert.deepEqual(await readSelection(wc), {password:true});
  if (process.argv.includes('--gesture')) {
    win.show();
    win.focus();
    wc.focus();
    await new Promise(resolve=>setTimeout(resolve,250));
    const point = await wc.executeJavaScript(`(() => {
      const rect = document.querySelector('p').getBoundingClientRect();
      return {x:Math.round(rect.left+1),y:Math.round(rect.top+rect.height/2)};
    })()`);
    const signal = new Promise((resolve,reject)=>{
      const timeout=setTimeout(()=>reject(Error('Missing browser:selection after drag')),2000);
      ipcMain.once('browser:selection',event=>{
        clearTimeout(timeout);
        resolve(event.sender===wc && event.senderFrame===wc.mainFrame);
      });
    });
    wc.sendInputEvent({...point,type:'mouseDown',button:'left',clickCount:1});
    wc.sendInputEvent({...point,x:point.x+180,type:'mouseMove',modifiers:['leftButtonDown']});
    wc.sendInputEvent({...point,x:point.x+180,type:'mouseUp',button:'left',clickCount:1});
    assert.ok(await signal);
    const selected=await readSelection(wc,true);
    assert.ok(selected.rect && selected.text.includes('Capri selection'));
    console.log('Browser drag and selection IPC PASS');
  }
  console.log('Browser selection PASS');
  win.destroy();
  app.exit(0);
}).catch(error => { console.error(error); app.exit(1); });
