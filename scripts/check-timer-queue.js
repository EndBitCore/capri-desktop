'use strict';
const { app, BrowserWindow, protocol, ipcMain, net } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const { setTimeout: wait } = require('node:timers/promises');
const queue = require('../src/main/timer-queue');
app.setPath('userData', fs.mkdtempSync(path.join(app.getPath('temp'), 'capri-queue-check-')));
protocol.registerSchemesAsPrivileged([{scheme:'capri',privileges:{standard:true,secure:true,supportFetchAPI:true}}]);
app.whenReady().then(async () => {
  const project = path.resolve(__dirname, '..');
  protocol.handle('capri', request => {
    const file = path.resolve(project, '.' + decodeURIComponent(new URL(request.url).pathname));
    if (!file.startsWith(project + path.sep)) return new Response('', {status:403});
    return net.fetch(pathToFileURL(file).href);
  });
  const made = Date.now();
  ipcMain.handle('widget:control',()=>({ok:true}));
  const cfg = {
    reminders:[{id:'desk',source:'desktop',timer:true,at:made+180000,text:'Desktop'},
      {id:'chat',timer:true,at:made+60000,text:'Chat'}],
    powerTimer:{id:'power',what:'restart',made,at:made+120000},
  };
  for(const [key,value] of Object.entries({state:{tabs:[],items:[],motion:'reduced'},systemUsage:{},diskUsage:null,notes:{notes:[]},windowControl:{ok:true}}))
    ipcMain.handle('backpack:'+key,()=>value);
  ipcMain.handle('backpack:timer',(_,cmd,input)=>cmd==='list' ? queue.list(cfg)
    : queue.remove(cfg,input.id,p=>Object.assign(cfg,p),async()=>{cfg.powerTimer=null;return true;}));
  const win = new BrowserWindow({width:340,height:220,show:false,webPreferences:{
    preload:path.join(project,'src/backpack-preload.js'),sandbox:true,backgroundThrottling:false}});
  const js=code=>win.webContents.executeJavaScript(code);
  await win.loadURL('capri://app/src/renderer/new_datachip.html?widget=queue&lang=ru');
  await wait(400);
  const ids = () => js('Array.from(document.querySelectorAll("[data-timer]"),el=>el.dataset.timer)');
  assert.deepEqual(await ids(),['chat','power','desk']);
  const first = await js('document.querySelector("[data-timer]").textContent');
  await wait(1200);
  assert.notEqual(await js('document.querySelector("[data-timer]").textContent'),first);
  await js('document.querySelector("[data-delete-timer=power]").click()');
  await wait(250);
  assert.deepEqual(await ids(),['chat','desk']);
  console.log('Timer queue PASS');
  app.exit(0);
}).catch(error=>{console.error(error);app.exit(1);});
