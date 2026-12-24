'use strict';
const {app,BrowserWindow,ipcMain,net,protocol,screen}=require('electron');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
app.setPath('userData',fs.mkdtempSync(path.join(require('node:os').tmpdir(),'capri-widget-test-')));
protocol.registerSchemesAsPrivileged([{scheme:'capri',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
app.whenReady().then(async()=>{
  const project=path.resolve(__dirname,'..');
  protocol.handle('capri',request=>{
    const file=path.resolve(project,'.'+decodeURIComponent(new URL(request.url).pathname));
    if(!file.startsWith(project+path.sep))return new Response(null,{status:403});
    return net.fetch(pathToFileURL(file).href);
  });
  const area=screen.getPrimaryDisplay().workArea;
  const bounds={x:area.x+area.width-500,y:area.y+area.height-440,width:460,height:400};
  const neighbourBounds={x:bounds.x-320,y:bounds.y,width:300,height:240};
  const data={desktopFloaters:{tasks:bounds,sys:neighbourBounds}};
  const config=require.resolve('../src/main/config');
  require.cache[config]={loaded:true,exports:{load:()=>data,save:patch=>Object.assign(data,patch)}};
  for(const [key,value] of Object.entries({state:{tabs:[{id:'00000000-0000-4000-8000-000000000001',name:'Demo'}],items:[],motion:'full'},systemUsage:{},diskUsage:null,notes:{notes:[]},timer:[],windowControl:{ok:true}})){
    ipcMain.handle('backpack:'+key,()=>value);
  }
  const widgets=require('../src/main/widget-windows');
  widgets.register();
  const [win, neighbour]=['tasks','sys'].map(type=>
    BrowserWindow.getAllWindows().find(w=>w.getTitle()==='Capri · '+type));
  win.webContents.setAudioMuted(true);
  const js=code=>win.webContents.executeJavaScript(code);
  await new Promise(resolve=>win.webContents.once('did-finish-load',resolve));
  await wait(400);
  const shadow="document.querySelector('[data-tasks-widget]').shadowRoot";
  if(process.platform==='win32'){
    const user=require('koffi').load('user32.dll');
    const below=user.func('intptr_t GetWindow(intptr_t,uint32_t)');
    const find=user.func('intptr_t FindWindowExW(intptr_t,intptr_t,str16,str16)');
    const pid=user.func('uint32_t GetWindowThreadProcessId(intptr_t,_Out_ uint32_t *)');
    const dock=find(0,0,'rustyfiles.DockBackdropGlass',null);
    if(dock){
      const owner=[0],next=[0];
      pid(dock,owner);
      const visible=user.func('bool IsWindowVisible(intptr_t)');
      let h=below(win.getNativeWindowHandle().readUInt32LE(),2);
      while(h){
        pid(h,next);
        if(visible(h)&&next[0]!==process.pid)break;
        h=below(h,2);
      }
      pid(h,next);
      assert.equal(next[0],owner[0],'Widget should sit directly above RustyFiles');
    }
  }
  assert.equal(await js("getComputedStyle("+shadow+".querySelector('#quickAddForm button')).clipPath"),'none');
  const toggle=()=>js(shadow+".querySelector('#toggleExpandBtn').click()");
  const idle=async()=>{
    for(let n=0;n<60;n++){
      await wait(50);
      if(await js("!document.body.classList.contains('workspace-transitioning')"))return;
    }
    throw Error('Widget animation stalled');
  };
  for(let i=0;i<2;i++){
    for (const expanded of [true, false]) {
      const widths = [];
      const neighbourPositions = new Set();
      const recordNeighbour = () => {
        const {x,y}=neighbour.getBounds();
        neighbourPositions.add(`${x},${y}`);
      };
      neighbour.on('move', recordNeighbour);
      let paintedFrames = 0;
      const countFrame = () => { paintedFrames++; };
      win.webContents.ipc.on('window:resize-frame-ready', countFrame);
      let sampleOpacity;
      const trackResize = () => {
        widths.push(win.getBounds().width);
        sampleOpacity ??= js("getComputedStyle(document.querySelector('#capri-shell')).opacity");
      };
      win.on('resize', trackResize);
      await toggle();
      await idle();

      win.removeListener('resize', trackResize);
      neighbour.removeListener('move', recordNeighbour);
      win.webContents.ipc.removeListener('window:resize-frame-ready', countFrame);
      assert.ok(new Set(widths).size >= 3, 'native window passes through intermediate widths');
      assert.ok(paintedFrames >= 5, 'renderer confirms intermediate viewport frames');
      assert.equal(await sampleOpacity, '1');
      assert.ok(neighbourPositions.size >= 3, 'neighbour travels through intermediate positions');
      if (expanded) {
        assert.equal(win.getBounds().width,Math.min(880,area.width));
        assert.notDeepEqual(neighbour.getBounds(),neighbourBounds);
      } else {
        assert.deepEqual(win.getBounds(),bounds);
        assert.deepEqual(neighbour.getBounds(),neighbourBounds);
      }
    }
  }
  await toggle();await wait(70);await toggle();await wait(850);
  assert.deepEqual(win.getBounds(),bounds);
  widgets.toggleDesktopWidgets();
  await wait(85);
  assert.ok(await js("document.querySelector('.window-red-reveal')"));
  await wait(300);
  assert.equal(win.isVisible(),false);
  widgets.toggleDesktopWidgets();
  await wait(125);
  assert.equal(win.isVisible(),true);
  assert.ok(await js("document.querySelector('.window-red-reveal')"));
  assert.equal(await js("getComputedStyle(document.querySelector('#capri-shell')).opacity"),'1');
  await js("chip.widgetDrag('start',100,100);chip.widgetDrag('move',40,60)");
  await wait(200);
  assert.ok(win.getBounds().x<bounds.x);
  assert.ok(BrowserWindow.getAllWindows().some(w=>w!==win&&w!==neighbour&&w.isVisible()));
  await js("chip.widgetDrag('end',40,60)");
  await wait(100);
  assert.ok(!BrowserWindow.getAllWindows().some(w=>w!==win&&w!==neighbour&&w.isVisible()));
  widgets.showFolder('00000000-0000-4000-8000-000000000001',{x:area.x+60,y:area.y+30,width:350,height:300});
  const folder=BrowserWindow.getAllWindows().find(w=>w!==win&&!w.isDestroyed()&&!w.isVisible()&&w.getBounds().width===350);
  folder.webContents.setAudioMuted(true);
  await new Promise(resolve=>folder.webContents.once('did-finish-load',resolve));
  await wait(450);
  for(const height of [42,300]){
    await folder.webContents.executeJavaScript("document.querySelector('[data-fold]').click()");
    await wait(575);
    assert.equal(folder.getBounds().height,height);
  }
  const desk=new BrowserWindow({width:840,height:590,frame:false,show:false,transparent:true,
    webPreferences:{preload:path.join(project,'src/backpack-preload.js')}});
  desk.webContents.setAudioMuted(true);
  await desk.loadURL('capri://app/src/renderer/new_datachip.html?tab=00000000-0000-4000-8000-000000000001');
  desk.showInactive();
  for(const visible of [true,false,true]){
    desk.webContents.send('backpack:visibility',visible,'full');
    await wait(90);
    assert.ok(await desk.webContents.executeJavaScript("document.querySelector('.window-red-reveal') !== null"));
    await wait(245);
    const style=await desk.webContents.executeJavaScript("(()=>{const s=getComputedStyle(document.querySelector('#capri-shell'));return [s.opacity,s.transform]})()");
    assert.deepEqual(style,[visible?'1':'0','none']);
  }
  widgets.freeze();
  console.log('Desktop passed: layer, rectangular OK, expansion with moving neighbours, reversal, visibility, drag grid, folder folding and reopening.');
  app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
