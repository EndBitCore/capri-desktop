const {app,BrowserWindow,protocol,net}=require('electron');
const {pathToFileURL}=require('url');const path=require('path');const fs=require('fs');const os=require('os');const assert=require('assert/strict');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'capri-vault-'));
app.setPath('userData',path.join(root,'session'));app.disableHardwareAcceleration();
protocol.registerSchemesAsPrivileged([{scheme:'capri',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
app.whenReady().then(async()=>{
require('../src/main/config').save({capriData:root,backpackRoot:path.join(root,'files')});
protocol.handle('capri',r=>net.fetch(pathToFileURL(path.join(path.resolve(__dirname,'..'),decodeURIComponent(new URL(r.url).pathname))).href));
const chip=require('../src/main/backpack');chip.register();chip.open();
const win=BrowserWindow.getAllWindows()[0];let errors=[];win.webContents.on('console-message',(_e,d)=>{if(d.level==='error')errors.push(d.message)});
await new Promise(r=>win.webContents.once('did-finish-load',r));await new Promise(r=>setTimeout(r,700));
const js=s=>win.webContents.executeJavaScript(s);
await js(`chip.add({text:'Проверка хранилища',tabId:'main'})`);await new Promise(r=>setTimeout(r,500));
assert.equal(await js(`document.querySelectorAll('.chip-card').length`),1);
assert.equal(await js(`getComputedStyle(document.getElementById('previewModal')).display`),'none');
await js(`openChipPreview(files[0].id)`);
assert.equal(await js(`document.getElementById('previewModal').classList.contains('hidden')`),false);
assert.equal(await js(`typeof lucide.createIcons`),'function');
await js("closeModal('previewModal')");
const imagePath=path.join(root,'sample.png');
fs.writeFileSync(imagePath,require('electron').nativeImage.createFromBitmap(Buffer.alloc(16*16*4,255),{width:16,height:16}).toPNG());
await js('chip.add({files:'+JSON.stringify([imagePath])+',tabId:"main"})');
await new Promise(r=>setTimeout(r,800));
assert.ok(await js('document.querySelector(".chip-card .vault-media img")?.naturalWidth > 0'));
assert.ok(await js('chip.diskUsage().then(d=>d.total > 0)'));
const videoPath=path.join(root,'sample.mp4');
require('child_process').execFileSync(require('../src/main/inspect').ffmpegPath(),['-hide_banner','-loglevel','error','-f','lavfi','-i','color=c=green:s=64x64:d=0.2','-pix_fmt','yuv420p','-y',videoPath],{windowsHide:true});
await js('chip.add({files:'+JSON.stringify([videoPath])+',tabId:"main"})');
await new Promise(r=>setTimeout(r,1400));
assert.ok(await js('document.querySelector(".is-video img")?.naturalWidth > 0'));
assert.ok(await js(`getComputedStyle(document.querySelector('[data-format="image"] .vault-format-badge')).backgroundColor !==
  getComputedStyle(document.querySelector('[data-format="video"] .vault-format-badge')).backgroundColor`));
await js(`document.getElementById('btnVaultSort').click();
  [...document.querySelectorAll('#explorerMenu [role="menuitemradio"]')].find(item => item.textContent === 'Объём').click();`);
assert.equal(await js('state.sortBy'), 'size');
assert.equal(await js('document.querySelector("#btnVaultSort span").textContent'), 'Объём');
assert.equal(await js('Boolean(document.getElementById("visibleCounterBadge"))'), false);
for(const width of [680,850,1200,1040]) {
 win.setSize(width,720);await new Promise(r=>setTimeout(r,120));
 assert.ok(await js('(()=>{const b=document.querySelector(\'button[onclick="chip.close()"]\').getBoundingClientRect();return b.right<=innerWidth && b.left>=0})()'));
}
// Explorer: nested folders, rename, multi-selection and context menus.
const parent=await js('chip.action("createTab",{name:"Проект"})');
const child=await js('chip.action("createTab",{name:"Вложенная",parentId:'+JSON.stringify(parent.tab.id)+'})');
await new Promise(r=>setTimeout(r,350));
await js('explorerExpanded.add('+JSON.stringify(parent.tab.id)+');renderSidebar()');
assert.ok(await js('document.getElementById("sidebarTree").textContent.includes("Вложенная")'));
await js('vaultAction("renameTab",{id:'+JSON.stringify(child.tab.id)+',name:"Материалы"})');
assert.ok(await js('document.getElementById("sidebarTree").textContent.includes("Материалы")'));
await js('navigateToFolder('+JSON.stringify(parent.tab.id)+')');
assert.ok(await js('document.getElementById("foldersGrid").textContent.includes("Материалы")'));
await js('navUp()');assert.equal(await js('state.currentFolderId'),null);
await js('document.querySelector(".chip-card-wrap").click()');
assert.equal(await js('explorerSelection.size'),1);
await js('document.querySelector("main").click()');
assert.equal(await js('explorerSelection.size'),0);
assert.equal(await js('document.getElementById("explorerSelectionBar").hidden'),true);
assert.equal(await js('document.getElementById("previewModal").classList.contains("hidden")'),true);
await js('document.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyA",ctrlKey:true,bubbles:true}))');
assert.equal(await js('explorerSelection.size'),await js('document.querySelectorAll(".chip-card-wrap").length'));
await js('document.querySelector(".chip-card-wrap").dispatchEvent(new MouseEvent("contextmenu",{bubbles:true,clientX:400,clientY:300}))');
assert.ok(await js('document.getElementById("explorerMenu").textContent.includes("Вырезать")'));
assert.ok(await js('document.getElementById("explorerMenu").textContent.includes("В чат")'));
await js('document.getElementById("explorerMenu").hidden=true;explorerSelection.clear();explorerSyncSelection()');
win.setSize(394,350);
await new Promise(r=>setTimeout(r,300));
assert.equal(win.getBounds().width,394);
assert.equal(win.getBounds().height,350);
assert.ok(await js(`['btnNewFolder','btnVaultTools'].every(id=>{
  const el=document.getElementById(id),r=el.getBoundingClientRect();
  return r.width>0 && r.left>=0 && r.right<innerWidth && document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===el;
})`));
assert.equal(await js('Boolean(document.getElementById("btnOverviewMode"))'),false);
assert.ok(await js('document.querySelector("#sidebarTree .lucide-folder")'));
await js('document.getElementById("btnToggleSidebar").click()');
await new Promise(r=>setTimeout(r,260));
assert.equal(await js('getComputedStyle(document.getElementById("sidebarPanel")).visibility'),'hidden');
const rail=await js('document.querySelector(".vault-sidebar-rail").getBoundingClientRect().toJSON()');
const cardsX=await js('document.getElementById("filesGrid").getBoundingClientRect().x');
win.webContents.sendInputEvent({type:'mouseMove',x:Math.round(rail.x+5),y:Math.round(rail.y+10)});
await new Promise(r=>setTimeout(r,260));
assert.equal(await js('getComputedStyle(document.getElementById("sidebarPanel")).visibility'),'visible');
assert.equal(await js('document.getElementById("filesGrid").getBoundingClientRect().x'),cardsX);
win.webContents.sendInputEvent({type:'mouseMove',x:370,y:150});
await new Promise(r=>setTimeout(r,260));
assert.equal(await js('getComputedStyle(document.getElementById("sidebarPanel")).visibility'),'hidden');
await js('document.getElementById("btnVaultTools").click()');
assert.equal(await js('document.getElementById("explorerMenu").hidden'),false);
assert.ok(await js('document.querySelector("#explorerMenu svg")'));
assert.equal(await js('Boolean(document.getElementById("newChipModal"))'),false);
await js('document.getElementById("btnVaultTools").click()');
assert.equal(await js('document.getElementById("explorerMenu").hidden'),true);
await js('document.getElementById("btnToggleSidebar").click()');
assert.equal(await js('Boolean(document.querySelector("#sidebarTree .lucide-folder-plus"))'),false);
await js(`document.getElementById('btnNewFolder').click();
const dialog = document.getElementById('explorerEdit');
dialog.querySelector('input').value = 'Новая папка с панели';
dialog.querySelector('form').requestSubmit();`);
await new Promise(r=>setTimeout(r,350));
assert.ok(await js('folders.some(f=>f.id===state.currentFolderId && f.name==="Новая папка с панели" && !f.parentId)'));
const targetTab = await js('state.currentFolderId');
const incoming = path.join(root, 'incoming.txt');
fs.writeFileSync(incoming, 'Incoming content');
const collection = path.join(root, 'Drop collection');
fs.mkdirSync(collection);
fs.writeFileSync(path.join(collection,'inside.txt'),'Imported folder content');
win.webContents.debugger.attach('1.3');
async function dropFromDisk(selector, filename) {
  const point = await js(`(() => {const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
  const data = {items:[], files:[filename], dragOperationsMask:17};
  for (const type of ['dragEnter','dragOver','drop']) {
    await win.webContents.debugger.sendCommand('Input.dispatchDragEvent',{type,...point,data});
  }
  await new Promise(r=>setTimeout(r,350));
}
await dropFromDisk('#appWindow main',incoming);
assert.equal(fs.existsSync(incoming),false);
assert.ok(await js(`files.some(file => file.folderId === ${JSON.stringify(targetTab)} && file.name === 'incoming.txt')`));
await js(`(() => {
  const file = files.find(item => item.name === 'incoming.txt');
  const drag = new DataTransfer();
  document.querySelector('[data-chip-id="' + file.id + '"]').dispatchEvent(new DragEvent('dragstart', {bubbles:true,dataTransfer:drag}));
  document.querySelector('.explorer-folder[data-folder-id="main"]').dispatchEvent(new DragEvent('drop', {bubbles:true,dataTransfer:drag}));
})()`);
await new Promise(r=>setTimeout(r,300));
assert.ok(await js('files.some(file => file.folderId === "main" && file.name === "incoming.txt")'));
await dropFromDisk('#sidebarTree',collection);
assert.equal(fs.existsSync(collection),false);
assert.ok(await js(`folders.some(folder => folder.id === state.currentFolderId && folder.name === 'Drop collection' && !folder.parentId)`));
assert.ok(await js(`files.some(file => file.folderId === state.currentFolderId && file.name === 'inside.txt')`));
win.webContents.debugger.detach();
const exportDir = path.join(root,'export');
fs.mkdirSync(exportDir);
const {dialog} = require('electron');
const dialogOriginal = dialog.showOpenDialog;
try {
  dialog.showOpenDialog = async () => ({canceled:false,filePaths:[exportDir]});
  await js('document.querySelector(".vault-file-export").click()');
  await new Promise(r=>setTimeout(r,300));
  assert.equal(fs.readFileSync(path.join(exportDir,'inside.txt'),'utf8'),'Imported folder content');
  assert.ok(await js('!files.some(file => file.name === "inside.txt")'));
} finally { dialog.showOpenDialog = dialogOriginal; }
await js('chip.close()');
assert.equal(win.isVisible(),false);
await new Promise(r=>setTimeout(r,700));
assert.equal(win.isVisible(),false);
chip.open();
assert.ok(await js('!document.body.classList.contains("vault-closing")'));
assert.equal(win.isVisible(),true);
assert.deepEqual(errors,[]);
fs.writeFileSync(path.join(root,'vault-preview.png'),(await win.webContents.capturePage()).toPNG());
console.log('Passed vault render, persistent data, icons, utilities and preview');app.quit();
}).catch(e=>{console.error(e);app.exit(1)});



