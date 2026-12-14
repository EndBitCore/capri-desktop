'use strict';
const {app,BrowserWindow,ipcMain}=require('electron'),http=require('node:http'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');app.disableHardwareAcceleration();app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'capri-browser-test-')),downloads=path.join(root,'Profile Downloads');await fs.mkdir(downloads);app.setPath('userData',root);app.setPath('downloads',downloads);const file=path.join(root,'host.html');await fs.writeFile(file,'<!doctype html><h1>Browser host</h1>');
 const server=http.createServer((req,res)=>{if(req.url==='/download'){res.writeHead(200,{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="report.txt"'});res.end('download payload');}else{res.setHeader('Content-Type','text/html');res.end('<title>Working browser</title><h1>Visible page</h1><a href="/download" id="download">Download</a>');}});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const win=new BrowserWindow({width:900,height:700,show:true,webPreferences:{offscreen:true,preload:path.resolve(__dirname,'../src/mainframe-preload.js'),contextIsolation:true,sandbox:true}});require('../src/main/browser').register({owner:()=>win,restore:()=>{}});await win.loadFile(file);const js=code=>win.webContents.executeJavaScript(code),url=`http://127.0.0.1:${server.address().port}`;
 try{
  await js(`mf.browser('navigate',{url:${JSON.stringify(url)}})`);await js(`mf.browser('layout',{visible:true,rect:{x:0,y:50,width:850,height:600}})`);const view=win.contentView.children.find(v=>v.children.some(child=>child.webContents));const page=view.children.find(child=>child.webContents).webContents;assert(view.getVisible());assert.equal(await page.executeJavaScript('document.querySelector("h1").textContent'),'Visible page');
  const surface=view.children.find(child=>child.webContents);
  let updates=0;
  for(const layer of [view,surface]){
    const set=layer.setBounds.bind(layer);
    layer.setBounds=bounds=>{updates++;return set(bounds);};
  }
  await js(`(async()=>{for(let i=0;i<60;i++)await mf.browser('layout',{visible:true,rect:{x:0,y:50,width:850,height:600}})})()`);
  assert.equal(updates,0,'Identical layouts must not resize either native layer');
  await js(`mf.browser('layout',{visible:true,rect:{x:0,y:50,width:800,height:580}})`);
  assert.equal(updates,2,'A resize must update both layers once');
  await js(`mf.browser('suspend')`);assert.equal(view.getVisible(),false);await js(`mf.browser('resume')`);assert.equal(view.getVisible(),true);
  for(const expected of ['report.txt','report (1).txt']){const done=new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Download timed out')),6000);page.session.once('will-download',(_e,item)=>{item.once('done',(_e,state)=>{clearTimeout(timer);state==='completed'?resolve(item.getSavePath()):reject(Error(state));});});});await page.executeJavaScript('document.querySelector("a").click()',true);const saved=await done;assert.equal(saved,path.join(downloads,expected));assert.equal(await fs.readFile(saved,'utf8'),'download payload');}
  console.log('Browser passed: real page loads and resumes, downloads use profile Downloads, duplicate names preserve existing files.');
 }finally{win.destroy();server.close();app.quit();}
}).catch(error=>{console.error(error);app.exit(1)});
