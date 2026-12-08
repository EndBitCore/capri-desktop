'use strict';
const { View, WebContentsView, ipcMain, app, shell } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const loadPage = require('./browser-load');
function proxyAddress(value) {
  if (!value) return '';
  const url = new URL(String(value).trim());
  if (!['http:', 'socks5:'].includes(url.protocol) || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) || url.username || url.password || url.search || url.hash || url.pathname && url.pathname !== '/') throw Error('Укажите локальный прокси: http://127.0.0.1:8080 или socks5://127.0.0.1:1080');
  return url.protocol + '//' + url.host;
}
function address(value) {
  const text = String(value || '').trim();
  if (!text) throw Error('Введите адрес сайта или поисковый запрос');
  const explicit = /^https?:\/\//i.test(text);
  if (!explicit && /^[a-z][a-z0-9+.-]*:\/\//i.test(text)) throw Error('Поддерживаются только HTTP и HTTPS');
  const host = text.split(/[/?#]/, 1)[0];
  const looksLikeAddress = !/\s/.test(text) && (host.includes('.') || /^localhost(?::\d+)?$/i.test(host) || /^\[[0-9a-f:]+\](?::\d+)?$/i.test(host));
  const url = new URL(explicit ? text : looksLikeAddress ? 'https://' + text : 'https://duckduckgo.com/?q=' + encodeURIComponent(text));
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error('Введите HTTP или HTTPS адрес');
  return url.href;
}
const downloadSessions=new WeakSet();
function downloadFile(folder,name){const safe=path.basename(String(name||'download')).replace(/[<>:"|?*\x00-\x1f]/g,'_')||'download',ext=path.extname(safe),stem=path.basename(safe,ext);let file=path.join(folder,safe),i=1;while(fs.existsSync(file))file=path.join(folder,stem+' ('+(i++)+')'+ext);return file;}
let browserActive = false;
function register({ owner, restore, controlOwner }) {
  let view, host, proxyReady, viewport=null, tabs=[], nextId=1, bounds=null, mediaView=null, suspended = false, layoutVisible = false, handoffAudible = false, handoffStarted = false;
  const proxyFile = path.join(app.getPath('userData'), 'browser-proxy.json');
  let proxy = '';
  try { proxy = proxyAddress(JSON.parse(fs.readFileSync(proxyFile, 'utf8')).proxy); } catch {}
  const config=require('./config');
  const media=require('./browser-media'),mini=require('./mini-player');
  const deadline=(promise,ms)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Страница не отвечает на управление плеером.')),ms);promise.then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});});
  const audible=()=>tabs.find(t=>!t.view.webContents.isDestroyed()&&t.view.webContents.isCurrentlyAudible()&&!t.view.webContents.isAudioMuted())?.view;
  const source=()=>{const active=audible();if(mediaView&&!mediaView.webContents.isDestroyed()){if(active&&active!==mediaView&&!mediaView.webContents.isCurrentlyAudible())mediaView=active;return mediaView;}return active||view;};
  module.exports.mediaSession = async () => {
    const wc = source()?.webContents;
    if (!wc || wc.isDestroyed()) return null;
    try {
      const state = await deadline(wc.executeJavaScript(media.stateScript), 2000);
      return state?.hasMedia ? { ...state, url: wc.getURL() } : null;
    } catch { return null; }
  };
  module.exports.controlPlayback = async action => {
    const wc = source()?.webContents;
    if (!wc || wc.isDestroyed()) return false;
    try {
      await deadline(wc.executeJavaScript(media.commandScript(action), true), 3000);
      return true;
    } catch { return false; }
  };
  mini.register({sourceFrame:()=>source()&&!source().webContents.isDestroyed()?source().webContents.mainFrame:null,state:async()=>{const v=source();if(!v||v.webContents.isDestroyed())return null;return {...await deadline(v.webContents.executeJavaScript(media.stateScript),2000),source:v.webContents.getURL(),sourceId:tabs.find(t=>t.view===v)?.id,audible:v.webContents.isCurrentlyAudible()};},control:async(action,value)=>{const v=source();if(!v||v.webContents.isDestroyed())throw Error('Страница закрыта.');return deadline(v.webContents.executeJavaScript(media.commandScript(action,value),true),3000);},restore});
  const containers=new Map();
  function visible(current,on){if(!current)return;current.setVisible(on);containers.get(current)?.setVisible(on);}
  function place(current){if(!bounds)return;const clip=containers.get(current);clip.setBounds(bounds);clip.setBorderRadius(1);const full=viewport||bounds;current.setBounds({x:full.x-bounds.x,y:full.y-bounds.y,width:full.width,height:full.height});}
  function ensure(force=false) {
    const win = owner();
    if (!win || win.isDestroyed()) throw Error('Откройте Capri');
    if (!force && view && host === win && !view.webContents.isDestroyed()) return view;
    host = win;
    if(view&&!view.webContents.isDestroyed())visible(view,false);
    view = new WebContentsView({webPreferences:{preload:path.join(__dirname,'..','browser-preload.js'),partition:'persist:capri-browser',sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}});
    const current = view;const clip=new View();clip.addChildView(current);containers.set(current,clip);current.webContents.setZoomFactor((config.load().browserZoom||100)/100);const tab={id:nextId++,view:current};tabs.push(tab);if(bounds)place(current);
    const downloads=app.getPath('downloads');
    current.webContents.session.setDownloadPath(downloads);
    if(!downloadSessions.has(current.webContents.session)){downloadSessions.add(current.webContents.session);current.webContents.session.on('will-download',(_event,item)=>{try{const folder=app.getPath('downloads');fs.mkdirSync(folder,{recursive:true});item.setSavePath(downloadFile(folder,item.getFilename()));}catch(error){console.error('[capri] browser download:',error.message);}});}
    proxyReady = current.webContents.session.setProxy(proxy ? {mode:'fixed_servers',proxyRules:proxy} : {mode:'system'});
    proxyReady.catch(() => {});
    win.contentView.addChildView(clip); visible(current,false);
    current.webContents.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false));
    current.webContents.session.setPermissionCheckHandler(()=>false);
    const guard = (event, url) => { try { const parsed = new URL(url); if (!['http:','https:'].includes(parsed.protocol)) throw Error('Недопустимый протокол'); address(url); } catch { event.preventDefault(); } };
    current.webContents.on('before-input-event',(event,input)=>{
      if(input.type!=='keyDown')return;
      const key=input.key.toLowerCase();
      if((input.control&&['l','t','w','j','r','d','tab'].includes(key))||key==='f5'||(input.alt&&['arrowleft','arrowright'].includes(key))){
        event.preventDefault();win.webContents.focus();win.webContents.send('browser:shortcut',{key,control:input.control,alt:input.alt,shift:input.shift});
      }
      if(input.control&&['+','=','-','0'].includes(key)){event.preventDefault();const percent=key==='0'?100:Math.max(50,Math.min(200,Math.round(current.webContents.getZoomFactor()*100)+(key==='-'?-10:10)));config.save({browserZoom:percent});for(const tab of tabs)tab.view.webContents.setZoomFactor(percent/100);win.webContents.send('browser:tabs-changed');}
    });
    current.webContents.on('will-navigate',guard);
    current.webContents.on('will-redirect',guard);
    current.webContents.setWindowOpenHandler(({url})=>{
      try { const target=address(url);ensure(true).webContents.loadURL(target).catch(()=>{});if(bounds)place(view);visible(view,layoutVisible&&!suspended&&win.isVisible());win.webContents.send('browser:tabs-changed'); } catch {}
      return {action:'deny'};
    });
    if(!win.__capriBrowserListeners){win.__capriBrowserListeners=true;
    win.on('show', () => {handoffStarted=false;handoffAudible=false;suspended=false;if(view&&!view.webContents.isDestroyed())visible(view,layoutVisible); });
    win.on('hide', () => {for(const t of tabs)if(!t.view.webContents.isDestroyed())visible(t.view,false);const active=audible();if(!handoffStarted&&config.load().browserMiniPlayer!==false&&(handoffAudible||active)){mediaView=active||mediaView;mini.open({from:win.getBounds?.()});}handoffAudible=false;handoffStarted=false;});
    win.once('closed',()=>{mini.hide();for(const t of tabs)if(!t.view.webContents.isDestroyed())t.view.webContents.close();tabs=[];view=null;mediaView=null;});}
    return current;
  }
  module.exports.readCurrent = async ({max=6000,html=false}={}) => {
    const current=ensure(),wc=current.webContents;
    const page=await deadline(wc.executeJavaScript(`({url:location.href,title:document.title,text:(document.body?.innerText||'').slice(0,20000),html:${html?'document.documentElement.outerHTML':"''"},results:[...document.querySelectorAll('a:has(h3), a[data-testid="result-title-a"]')].map(a=>({url:a.href,title:a.innerText,snippet:a.parentElement?.innerText||''})).filter(a=>/^https?:/.test(a.url)).slice(0,8)})`),5000);
    return {...page,text:page.text.slice(0,max)};
  };
  module.exports.navigate = async (url,{reuse=false}={}) => { const target=address(url);suspended=false;browserActive=true;let current=ensure();const previous=current.webContents.getURL();if(!reuse&&previous&&previous!=='about:blank'&&previous!==target)current=ensure(true);await proxyReady;if(current.webContents.getURL()!==target)await loadPage(current.webContents,target);visible(current,layoutVisible&&owner().isVisible());owner().webContents.send('browser:tabs-changed');return current.webContents.getURL(); };
  module.exports.openImage = async (jpeg,{signal}={}) => {
    signal?.throwIfAborted();
    let current=ensure();
    if(current.webContents.getURL()&&current.webContents.getURL()!=='about:blank')current=ensure(true);
    const wc=current.webContents;
    await proxyReady;
    signal?.throwIfAborted();
    visible(current,layoutVisible&&owner().isVisible());
    owner().webContents.send('browser:tabs-changed');
    const timeout=AbortSignal.timeout(15000);
    const operation=signal?AbortSignal.any([signal,timeout]):timeout;
    const result=await require('./browser-image-search').uploadImage(wc,jpeg,operation);
    owner()?.webContents.send('browser:tabs-changed');
    return result;
  };
  module.exports.searchImage = async (jpeg, { signal } = {}) => {
    if (!config.load().browserOnlySearch) return require('./external-image-search').open(jpeg, { signal });
    const timeout = AbortSignal.timeout(10000);
    const operation = signal ? AbortSignal.any([signal, timeout]) : timeout;
    operation.throwIfAborted();
    const page = new WebContentsView({ webPreferences: {
      partition: 'persist:capri-browser', sandbox: true, contextIsolation: true,
      nodeIntegration: false, backgroundThrottling: false,
    } });
    page.setBounds({ x: 0, y: 0, width: 1100, height: 800 });
    const wc = page.webContents;
    wc.setWindowOpenHandler(() => ({ action: 'deny' }));
    wc.session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
    wc.session.setPermissionCheckHandler(() => false);
    const cancelled = Promise.withResolvers();
    const abort = () => cancelled.reject(operation.reason);
    operation.addEventListener('abort', abort, { once: true });
    try {
      const search = async () => {
        await wc.session.setProxy(proxy ? { mode: 'fixed_servers', proxyRules: proxy } : { mode: 'system' });
        operation.throwIfAborted();
        return require('./browser-image-search').searchImage(wc, jpeg, operation);
      };
      return await Promise.race([search(), cancelled.promise]);
    } finally {
      operation.removeEventListener('abort', abort);
      if (!wc.isDestroyed()) wc.close();
    }
  };
  ipcMain.handle('browser:action',async(event,action,input={})=>{
    if(event.sender!==owner()?.webContents && !(action==='player'&&event.sender===controlOwner?.()?.webContents)) throw Error('Недоступно');
    if(action==='resume'){suspended=false;if(view&&!view.webContents.isDestroyed())visible(view,layoutVisible&&owner().isVisible());return {ok:true};}
    if(action==='downloads'){const error=await shell.openPath(app.getPath('downloads'));if(error)throw Error(error);return {ok:true};}
    if(action==='player'){mini.open({from:(event.sender===controlOwner?.()?.webContents?controlOwner?.():owner())?.getBounds?.()});return {ok:config.load().browserMiniPlayer!==false};}
    if(action==='prepare-suspend'){mediaView=audible();handoffAudible=Boolean(mediaView);if(handoffAudible&&!handoffStarted&&config.load().browserMiniPlayer!==false){handoffStarted=true;mini.open({from:owner()?.getBounds?.(),defer:true});}return {handoff:handoffAudible};}
    if(action==='suspend') { mediaView=audible();handoffAudible=Boolean(mediaView);suspended=true;visible(view,false);if(handoffAudible&&!handoffStarted&&config.load().browserMiniPlayer!==false){handoffStarted=true;mini.open({from:owner()?.getBounds?.(),defer:input.defer===true});}return {handoff:handoffAudible}; }
    if(action==='tab-new'){const current=ensure(true);await proxyReady;if(bounds)place(current);visible(current,layoutVisible&&!suspended&&owner().isVisible());await current.webContents.loadURL(address(input.url||'https://duckduckgo.com/'));}
    if(action==='tab-select'){const tab=tabs.find(t=>t.id===input.id);if(!tab)throw Error('Вкладка не найдена');visible(view,false);view=tab.view;if(bounds)place(view);visible(view,layoutVisible&&!suspended&&owner().isVisible());}
    if(action==='tab-close'){const index=tabs.findIndex(t=>t.id===input.id);if(index<0)throw Error('Вкладка не найдена');const [tab]=tabs.splice(index,1);if(mediaView===tab.view)mediaView=null;host.contentView.removeChildView(containers.get(tab.view));containers.delete(tab.view);tab.view.webContents.close();if(view===tab.view){view=tabs[Math.min(index,tabs.length-1)]?.view||null;if(!view){ensure(true).webContents.loadURL('https://duckduckgo.com/').catch(()=>{});}if(bounds)place(view);visible(view,layoutVisible&&!suspended&&owner().isVisible());}}
    if(action==='layout') layoutVisible=Boolean(input.visible);
    if(action==='layout' && !input.visible) { visible(view,false); return {handoff:handoffAudible}; }
    const current=ensure(), wc=current.webContents;
    await proxyReady;
    if (action === 'proxy') {
      const next = proxyAddress(input.url);
      await wc.session.setProxy(next ? {mode:'fixed_servers',proxyRules:next} : {mode:'system'});
      await wc.session.closeAllConnections();
      fs.mkdirSync(path.dirname(proxyFile), {recursive:true});
      fs.writeFileSync(proxyFile, JSON.stringify({proxy:next}));
      proxy = next;
    }
    if(action==='layout') {
      const [width,height]=host.getContentSize();
      const r=input.rect || {};
      if(!['x','y','width','height'].every(k=>Number.isFinite(r[k]))) throw Error('Некорректные размеры');
      const x=Math.max(0,Math.min(width-1,Math.round(r.x))), y=Math.max(0,Math.min(height-1,Math.round(r.y)));
      bounds={x,y,width:Math.max(1,Math.min(width-x,Math.round(r.width))),height:Math.max(1,Math.min(height-y,Math.round(r.height)))};const full=input.viewport||bounds;if(!['x','y','width','height'].every(k=>Number.isFinite(full[k])))throw Error('Некорректные размеры страницы');viewport={x:Math.max(0,Math.min(width-1,Math.round(full.x))),y:Math.max(0,Math.min(height-1,Math.round(full.y))),width:Math.max(1,Math.min(width,Math.round(full.width))),height:Math.max(1,Math.min(height,Math.round(full.height)))};for(const tab of tabs)place(tab.view);
      visible(current,!suspended && host.isVisible());
    } else if(action==='navigate') { suspended=false;const url=address(input.url); browserActive=true; await wc.loadURL(url); }
    else if(action==='back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    else if(action==='forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    else if(action==='reload') wc.reload();
    else if(action==='zoom'){const percent=Number(input.percent);if(!Number.isFinite(percent)||percent<50||percent>200)throw Error('Масштаб: от 50 до 200%');config.save({browserZoom:Math.round(percent)});for(const tab of tabs)tab.view.webContents.setZoomFactor(percent/100);}
    else if(action==='mute') wc.setAudioMuted(Boolean(input.muted));
    else if(action==='stop') { browserActive=false; wc.stop(); await wc.loadURL('about:blank'); }
    return {zoom:Math.round(wc.getZoomFactor()*100),canGoBack:wc.navigationHistory.canGoBack(),canGoForward:wc.navigationHistory.canGoForward(),loading:wc.isLoading(),url:wc.getURL(),title:wc.getTitle(),audible:wc.isCurrentlyAudible(),muted:wc.isAudioMuted(),activeTab:tabs.find(t=>t.view===view)?.id,tabs:tabs.filter(t=>!t.view.webContents.isDestroyed()).map(t=>({id:t.id,title:t.view.webContents.getTitle()||'Новая вкладка',url:t.view.webContents.getURL(),audible:t.view.webContents.isCurrentlyAudible()})),proxy,downloads:app.getPath('downloads')};
  });
}
module.exports={register,address,proxyAddress,downloadFile,active:()=>browserActive};
