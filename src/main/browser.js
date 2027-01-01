'use strict';
const { BrowserWindow,screen,View, WebContentsView, ipcMain, app, shell } = require('electron');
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
  const url = new URL(explicit ? text : looksLikeAddress ? 'https://' + text : 'https://www.google.com/search?q=' + encodeURIComponent(text));
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) throw Error('Введите HTTP или HTTPS адрес');
  return url.href;
}
const downloadSessions=new WeakSet();
function downloadFile(folder,name){const safe=path.basename(String(name||'download')).replace(/[<>:"|?*\x00-\x1f]/g,'_')||'download',ext=path.extname(safe),stem=path.basename(safe,ext);let file=path.join(folder,safe),i=1;while(fs.existsSync(file))file=path.join(folder,stem+' ('+(i++)+')'+ext);return file;}
let browserActive = false;
function register({ owner, restore, controlOwner }) {
  let view, host, proxyReady, viewport=null, tabs=[], nextId=1, bounds=null, mediaView=null, suspended = false, layoutVisible = false, handoffAudible = false, handoffStarted = false;
  const proxyFile = path.join(app.getPath('sessionData'), 'browser-proxy.json');
  let proxy = '';
  try { proxy = proxyAddress(JSON.parse(fs.readFileSync(proxyFile, 'utf8')).proxy); } catch {}
  const config=require('./config');
  const media=require('./browser-media'),mini=require('./mini-player');
  const playbackFrames = new WeakMap();
  async function readPlayback(wc) {
    const state = await deadline(wc.executeJavaScript(media.stateScript), 2000);
    playbackFrames.delete(wc);
    if (state.playing && state.canBoostRate) return state;
    const children = (wc.mainFrame?.framesInSubtree || []).filter(frame => frame.parent);
    if (!children.length) return state;
    const results = await Promise.allSettled(children.map(async frame => ({
      frame, state: await deadline(frame.executeJavaScript(media.stateScript), 500),
    })));
    const tracks = results.filter(result => result.status === 'fulfilled' && result.value.state.canBoostRate)
      .map(result => result.value);
    const selected = tracks.find(track => track.state.playing) ||
      tracks.find(track => !state.canBoostRate && track.state.hasMedia);
    if (!selected) return state;
    playbackFrames.set(wc, selected.frame);
    return {...selected.state, artwork:selected.state.artwork || state.artwork};
  }
  async function setTabVolume(wc,value){
    if(!Number.isFinite(value))throw Error('Некорректная громкость');
    const frame = playbackFrames.get(wc) || wc;
    await deadline(frame.executeJavaScript(media.commandScript('volume',value),true),1500);
    wc.setAudioMuted(false);
  }
  const deadline=(promise,ms)=>new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('Страница не отвечает на управление плеером.')),ms);promise.then(value=>{clearTimeout(timer);resolve(value);},error=>{clearTimeout(timer);reject(error);});});
  const audible=()=>tabs.find(t=>t.view&&!t.view.webContents.isDestroyed()&&t.view.webContents.isCurrentlyAudible()&&!t.view.webContents.isAudioMuted())?.view;
  const source=()=>{const active=audible();if(active)return active;return mediaView&&!mediaView.webContents.isDestroyed()?mediaView:view;};
  module.exports.mediaSession = async ({ audibleOnly = false } = {}) => {
    const wc = (audibleOnly ? audible() : source())?.webContents;
    if (!wc || wc.isDestroyed()) return null;
    try {
      const state = await readPlayback(wc);
      return state?.hasMedia ? { ...state, url: wc.getURL() } : null;
    } catch { return null; }
  };
  module.exports.controlPlayback = async action => {
    const wc = source()?.webContents;
    if (!wc || wc.isDestroyed()) return false;
    try {
      await readPlayback(wc);
      await deadline((playbackFrames.get(wc) || wc).executeJavaScript(media.commandScript(action), true), 3000);
      return true;
    } catch { return false; }
  };
  mini.register(require('./media-router').mediaRouter({sourceFrame:()=>source()&&!source().webContents.isDestroyed()?source().webContents.mainFrame:null,state:async()=>{const v=source();if(!v||v.webContents.isDestroyed())return null;const wc=v.webContents,state=await readPlayback(wc);return {...state,volume:wc.isAudioMuted()||state.muted?0:state.volume,source:wc.getURL(),sourceId:tabs.find(t=>t.view===v)?.id,audible:wc.isCurrentlyAudible()};},control:async(action,value,id)=>{const v=id!=null?tabs.find(t=>t.id===id)?.view:source();if(!v||v.webContents.isDestroyed())throw Error('Страница закрыта.');if(action==='disc-hold')mediaView=v;if(action==='volume'){await setTabVolume(v.webContents,value);mediaView=v;return;}return deadline((playbackFrames.get(v.webContents)||v.webContents).executeJavaScript(media.commandScript(action,value),true),3000);},restore:()=>{
    const track=source();
    if(floats.has(track)){floats.get(track).popup.focus();return;}
    if(track && track!==view){if(view)visible(view,false);view=track;if(bounds)place(view);visible(view,layoutVisible&&!suspended&&owner().isVisible());}
    restore();
    owner()?.webContents.send('browser:tabs-changed');
  }}));
  const containers=new Map(),floats=new Map();
  module.exports.detachedWindows = () => [...floats.values()].map(entry=>entry.popup);
  module.exports.readSelection = async () => {
    const current = [...floats].find(([,entry]) => entry.popup.isFocused())?.[0] || view;
    const wc = current?.webContents;
    if (!wc || wc.isDestroyed() || !wc.isFocused()) return null;
    // Keep page scripts out of the selection read. Embedded frames use Windows UIA.
    const result = await deadline(require('./browser-selection')(wc), 450);
    if (wc.isDestroyed() || !wc.isFocused()) return {selected:false};
    return result;
  };
  ipcMain.on?.('browser:selection', event => {
    const wc = event.sender;
    if (wc.isDestroyed() || !wc.isFocused() || event.senderFrame !== wc.mainFrame) return;
    const current = [...floats.keys()].find(item => item.webContents === wc) || view;
    if (wc !== current?.webContents) return;
    const parent = floats.get(current)?.popup || owner();
    const focused = () => !wc.isDestroyed() && wc.isFocused() && current.getVisible() &&
      parent && !parent.isDestroyed() && parent.isVisible() && parent.isFocused();
    if (!focused()) return;
    const h = parent.getNativeWindowHandle();
    const sourceWindow = h.length >= 8 ? Number(h.readBigUInt64LE()) : h.readUInt32LE();
    const origin = parent.getContentBounds(), clip = containers.get(current).getBounds(), page = current.getBounds();
    const point = screen.dipToScreenPoint(screen.getCursorScreenPoint());
    require('./selection-translate').selection(point, null, {
      sourceWindow, focused, wc, parent,
      read: async () => {
        const info = await deadline(require('./browser-selection')(wc, true), 450);
        if (info?.rect) {
          const zoom = wc.getZoomFactor();
          const pos = screen.dipToScreenPoint({
            x: Math.round(origin.x + clip.x + page.x + info.rect.right * zoom),
            y: Math.round(origin.y + clip.y + page.y + info.rect.top * zoom),
          });
          info.right = pos.x;
          info.y = pos.y;
          info.bottom = pos.y + Math.round(info.rect.height * zoom * screen.getDisplayMatching(origin).scaleFactor);
        }
        return info;
      },
    });
  });
  function attach(current,focus=true){
    const entry=floats.get(current);
    if(!entry)return;
    const {popup}=entry;
    floats.delete(current);
    const clip=containers.get(current);
    popup.contentView.removeChildView(clip);
    if(!host.isDestroyed()){
      host.contentView.addChildView(clip);
      if(focus){visible(view,false);view=current;restore();}
      if(bounds)place(current);
      visible(current,view===current&&layoutVisible&&!suspended&&host.isVisible());
      host.webContents.send('browser:tabs-changed');
    }
    popup.destroy();
  }
  function detach(tab,input){
    const current=tab.view,clip=containers.get(current);
    if(floats.has(current)){floats.get(current).popup.focus();return;}
    const mouse=screen.getCursorScreenPoint(),area=screen.getDisplayNearestPoint(mouse).workArea;
    const width=Math.min(860,area.width),height=Math.min(540,area.height);
    const x=Math.max(area.x,Math.min(mouse.x-110,area.x+area.width-width));
    const y=Math.max(area.y,Math.min(mouse.y-15,area.y+area.height-height));
    const popup=new BrowserWindow({x,y,width,height,minWidth:320,minHeight:200,frame:false,show:false,backgroundColor:'#100b19',
      webPreferences:{preload:path.join(__dirname,'../detached-preload.js'),sandbox:true,contextIsolation:true,nodeIntegration:false}});
    popup.setMenu(null);
    const entry={popup};floats.set(current,entry);placements.delete(current);visibility.delete(current);
    clip.setBorderRadius(0);
    host.contentView.removeChildView(clip);
    popup.contentView.addChildView(clip);
    entry.fit=()=>{
      const [w,h]=popup.getContentSize();
      // Leave room for the visible outline, resize edges and the narrow drag grip.
      clip.setBounds({x:5,y:14,width:w-10,height:h-19});
      current.setBounds({x:0,y:0,width:w-10,height:h-19});
    };
    popup.on('resize',entry.fit);entry.fit();clip.setVisible(false);current.setVisible(true);
    popup.on('close',e=>{e.preventDefault();attach(current,false);});
    popup.loadFile(path.join(__dirname,'../renderer/detached.html')).then(async()=>{
      if(popup.isDestroyed())return;
      popup.show();
      const motion=config.load().motion;
      let reduced=motion==='reduced';
      if(motion!=='full'&&!reduced)reduced=await popup.webContents.executeJavaScript("matchMedia('(prefers-reduced-motion: reduce)').matches").catch(()=>false);
      if(!reduced)await new Promise(resolve=>setTimeout(resolve,150));
      if(!popup.isDestroyed()&&floats.get(current)===entry)clip.setVisible(true);
    }).catch(()=>attach(current));
    if(view===current){
      view=activate(tabs.find(t=>!floats.has(t.view)));
      if(!view)ensure(true).webContents.loadURL('https://www.google.com/').catch(()=>{});
      if(bounds)place(view);visible(view,layoutVisible&&!suspended&&host.isVisible());
    }
  }
  ipcMain.on?.('browser:near-edge',(event,edge)=>{
    if (event.sender !== view?.webContents || floats.has(view) || !layoutVisible || suspended ||
        !host || host.isDestroyed() || !['top','side'].includes(edge)) return;
    host.webContents.send('browser:near-edge',edge);
  });
  ipcMain.on?.('browser:float',(e,command,edge)=>{
    for(const [current,entry] of floats){
      const {popup} = entry;
      if(popup.webContents!==e.sender)continue;
      if(command==='return'){attach(current);return;}
      if (command === 'drag-start' && ['move','n','s','e','w','ne','nw','se','sw'].includes(edge)) {
        entry.drag = {edge,start:screen.getCursorScreenPoint(),bounds:popup.getBounds()};
      }
      if (!entry.drag) return;
      const {start,bounds:initial,edge:direction} = entry.drag;
      const cursor = screen.getCursorScreenPoint();
      const dx = cursor.x-start.x, dy = cursor.y-start.y;
      if (command === 'drag' || command === 'drag-end') {
        if (direction === 'move') {
          popup.setPosition(initial.x+dx,initial.y+dy);
        } else {
          const [minWidth,minHeight] = popup.getMinimumSize();
          const width = Math.max(minWidth,initial.width+(direction.includes('e')?dx:direction.includes('w')?-dx:0));
          const height = Math.max(minHeight,initial.height+(direction.includes('s')?dy:direction.includes('n')?-dy:0));
          const x = initial.x+(direction.includes('w')?initial.width-width:0);
          const y = initial.y+(direction.includes('n')?initial.height-height:0);
          popup.setBounds({x,y,width,height});
        }
      }
      if (command === 'drag-end' || command === 'drag-cancel') entry.drag = null;
      if (command === 'drag-end' && direction === 'move' && Math.hypot(dx,dy)>=6 && host.isVisible()) {
        const area = host.getContentBounds();
        if (cursor.x>=area.x && cursor.x<area.x+232 && cursor.y>=area.y && cursor.y<area.y+area.height) attach(current);
      }
      return;
    }
  });
  const placements=new WeakMap(), visibility=new WeakMap(), awaitingPaint=new WeakSet();
  function visible(current,on){
    if(!current||floats.has(current))return;
    if(on)place(current);
    if(awaitingPaint.has(current))on=false;
    if(visibility.get(current)===on)return;
    current.setVisible(on);
    containers.get(current)?.setVisible(on);
    visibility.set(current,on);
  }
  function same(a,b){
    return a && a.x===b.x && a.y===b.y && a.width===b.width && a.height===b.height;
  }
  function place(current){
    if(!current||!bounds||floats.has(current))return;
    const clip=containers.get(current);
    if(!clip)return;
    const previous=placements.get(current);
    const full=viewport||bounds;
    if(previous?.clip===bounds && previous.full===full)return;
    const page={x:full.x-bounds.x,y:full.y-bounds.y,width:full.width,height:full.height};
    if(!same(previous?.clip,bounds))clip.setBounds(bounds);
    if(!same(previous?.page,page))current.setBounds(page);
    placements.set(current,{clip:bounds,page,full});
  }
  function ensure(force=false, restored=null) {
    const win = owner();
    if (!win || win.isDestroyed()) throw Error('Откройте Capri');
    if (!force && view && host === win && !view.webContents.isDestroyed()) return view;
    host = win;
    if(view&&!view.webContents.isDestroyed())visible(view,false);
    view = new WebContentsView({webPreferences:{preload:path.join(__dirname,'..','browser-preload.js'),partition:'persist:capri-browser',sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:true}});
    const current = view;const clip=new View();clip.setBorderRadius(1);clip.addChildView(current);containers.set(current,clip);current.webContents.setZoomFactor((config.load().browserZoom||100)/100);const tab=restored||{id:nextId++};tab.view=current;if(!restored)tabs.push(tab);if(bounds)place(current);
    // A native child view is always above the DOM. Keep its first blank frame
    // hidden until the page is ready, without waiting for every subresource.
    awaitingPaint.add(current);
    const reveal=()=>{
      if(!awaitingPaint.delete(current) || win.isDestroyed() || current.webContents.isDestroyed())return;
      if(current===view)visible(current,layoutVisible&&!suspended&&win.isVisible());
    };
    current.webContents.once('dom-ready',reveal);
    current.webContents.once('did-stop-loading',reveal);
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
      if((input.control&&['l','t','w','j','r','d','tab'].includes(key))||['f5','f11'].includes(key)||(input.alt&&['arrowleft','arrowright'].includes(key))){
        event.preventDefault();win.webContents.focus();win.webContents.send('browser:shortcut',{key,control:input.control,alt:input.alt,shift:input.shift});
      }
      if(input.control&&['+','=','-','0'].includes(key)){event.preventDefault();const percent=key==='0'?100:Math.max(50,Math.min(200,Math.round(current.webContents.getZoomFactor()*100)+(key==='-'?-10:10)));config.save({browserZoom:percent});for(const tab of tabs)tab.view?.webContents.setZoomFactor(percent/100);win.webContents.send('browser:tabs-changed');}
    });
    const changed = () => {
      if (win.isDestroyed() || current.webContents.isDestroyed()) return;
      const url = current.webContents.getURL();
      if (/^https?:\/\//i.test(url)) tab.url = url;
      win.webContents.send('browser:tabs-changed');
    };
    current.webContents.on('did-navigate',changed);
    current.webContents.on('did-navigate-in-page',(_event,_url,main)=>{ if(main) changed(); });
    current.webContents.on('will-navigate',guard);
    current.webContents.on('will-redirect',guard);
    current.webContents.setWindowOpenHandler(({url})=>{
      try { const target=address(url);ensure(true).webContents.loadURL(target).catch(()=>{});if(bounds)place(view);visible(view,layoutVisible&&!suspended&&win.isVisible());win.webContents.send('browser:tabs-changed'); } catch {}
      return {action:'deny'};
    });
    if(!win.__capriBrowserListeners){win.__capriBrowserListeners=true;
    win.on('show', () => {handoffStarted=false;handoffAudible=false;suspended=false;if(view&&!view.webContents.isDestroyed())visible(view,layoutVisible); });
    win.on('hide', () => {for(const t of tabs)if(t.view&&!t.view.webContents.isDestroyed())visible(t.view,false);const active=audible();if(!handoffStarted&&config.load().browserMiniPlayer!==false&&(handoffAudible||active)){mediaView=active||mediaView;mini.open({from:win.getBounds?.()});}handoffAudible=false;handoffStarted=false;});
    win.once('closed',()=>{for(const entry of floats.values())entry.popup.destroy();floats.clear();for(const t of tabs)if(t.view&&!t.view.webContents.isDestroyed())t.view.webContents.close();containers.clear();bounds=viewport=null;tabs=[];view=null;mediaView=null;});}
    return current;
  }
  // Unselected restored pages are just records. They own no renderer or network activity.
  function activate(tab) {
    if (!tab || tab.view) return tab?.view;
    const current = ensure(true,tab);
    proxyReady.then(() => {
      if (!current.webContents.isDestroyed()) return current.webContents.loadURL(tab.url);
    }).catch(()=>{});
    return current;
  }
  function tabState(tab) {
    const wc = tab.view?.webContents;
    const location = wc?.getURL();
    const url = location && location!=='about:blank' ? location : tab.url || '';
    return { id:tab.id, detached:floats.has(tab.view), url,
      title:wc?.getTitle() || tab.title || url || 'Новая вкладка', audible:!!wc?.isCurrentlyAudible() };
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
      nodeIntegration: false, backgroundThrottling:true,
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
    if(event.sender!==owner()?.webContents && !(['player','hide-player'].includes(action)&&event.sender===controlOwner?.()?.webContents)) throw Error('Недоступно');
    if(action==='resume'){suspended=false;if(view&&!view.webContents.isDestroyed())visible(view,layoutVisible&&owner().isVisible());return {ok:true};}
    if(action==='downloads'){const error=await shell.openPath(app.getPath('downloads'));if(error)throw Error(error);return {ok:true};}
    if(action==='hide-player'){mini.dismiss();return {ok:true};}
    if(action==='player'){mini.open({manual:true,from:(event.sender===controlOwner?.()?.webContents?controlOwner?.():owner())?.getBounds?.()});return {ok:config.load().browserMiniPlayer!==false};}
    if(action==='prepare-suspend'){mediaView=audible();handoffAudible=Boolean(mediaView);if(handoffAudible&&!handoffStarted&&config.load().browserMiniPlayer!==false){handoffStarted=true;mini.open({from:owner()?.getBounds?.(),defer:true});}return {handoff:handoffAudible};}
    if(action==='suspend') { layoutVisible=false;mediaView=audible();handoffAudible=Boolean(mediaView);suspended=true;visible(view,false);if(handoffAudible&&!handoffStarted&&config.load().browserMiniPlayer!==false){handoffStarted=true;mini.open({from:owner()?.getBounds?.(),defer:input.defer===true});}return {handoff:handoffAudible}; }
    if(action==='tab-detach'){
      const tab=tabs.find(t=>t.id===input.id);
      if(tab){ activate(tab); detach(tab,input); }
    }
    if(action==='restore-session' && Array.isArray(input.urls) && tabs.length<=1 &&
       (!view || !view.webContents.getURL() || view.webContents.getURL()==='about:blank')){
      const pages=[];
      for(const [i,url] of input.urls.slice(0,100).entries()){
        if(typeof url!=='string' || !/^https?:\/\//i.test(url))continue;
        try { pages.push({url:address(url), title:typeof input.titles?.[i]==='string'?input.titles[i].slice(0,180):''}); }
        catch { /* Skip a single malformed or credential-bearing URL. */ }
      }
      if(pages.length){
        const index=Number.isInteger(input.active)&&pages[input.active]?input.active:0;
        const current=ensure(), blank=tabs.find(t=>t.view===current);
        tabs=pages.map((page,i)=>Object.assign(i===index?blank:{id:nextId++},page));
        await proxyReady;
        if (!input.managed) current.webContents.loadURL(pages[index].url).catch(()=>{});
        if(bounds)place(current);
        visible(current,layoutVisible&&!suspended&&owner().isVisible());
      }
    }
    if(action==='tab-new'){const current=ensure(true);await proxyReady;if(bounds)place(current);visible(current,layoutVisible&&!suspended&&owner().isVisible());await current.webContents.loadURL(address(input.url||'https://www.google.com/'));}
    if(action==='tab-select'){const tab=tabs.find(t=>t.id===input.id);if(!tab)throw Error('Вкладка не найдена');attach(tab.view,false);visible(view,false);view=activate(tab);if(bounds)place(view);visible(view,layoutVisible&&!suspended&&owner().isVisible());}
    if(action==='tab-close'){const index=tabs.findIndex(t=>t.id===input.id);if(index<0)throw Error('Вкладка не найдена');const [tab]=tabs.splice(index,1);if(tab.view){attach(tab.view,false);if(mediaView===tab.view)mediaView=null;host.contentView.removeChildView(containers.get(tab.view));containers.delete(tab.view);tab.view.webContents.close();}if(view===tab.view){view=activate(tabs.filter(t=>!floats.has(t.view)).at(-1))||null;if(!view){ensure(true).webContents.loadURL('https://www.google.com/').catch(()=>{});}if(bounds)place(view);visible(view,layoutVisible&&!suspended&&owner().isVisible());}}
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
      bounds={x,y,width:Math.max(1,Math.min(width-x,Math.round(r.width))),height:Math.max(1,Math.min(height-y,Math.round(r.height)))};const full=input.viewport||bounds;if(!['x','y','width','height'].every(k=>Number.isFinite(full[k])))throw Error('Некорректные размеры страницы');viewport={x:Math.max(0,Math.min(width-1,Math.round(full.x))),y:Math.max(0,Math.min(height-1,Math.round(full.y))),width:Math.max(1,Math.min(width,Math.round(full.width))),height:Math.max(1,Math.min(height,Math.round(full.height)))};place(current);
      visible(current,!suspended && host.isVisible());
      return {ok:true};
    } else if(action==='navigate') { suspended=false;const url=address(input.url); browserActive=true; await wc.loadURL(url); }
    else if(action==='back' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
    else if(action==='forward' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
    else if(action==='reload') wc.reload();
    else if(action==='zoom'){const percent=Number(input.percent);if(!Number.isFinite(percent)||percent<50||percent>200)throw Error('Масштаб: от 50 до 200%');config.save({browserZoom:Math.round(percent)});for(const tab of tabs)tab.view?.webContents.setZoomFactor(percent/100);}
    else if(action==='mute') wc.setAudioMuted(Boolean(input.muted));
    else if(action==='stop') { browserActive=false; wc.stop(); await wc.loadURL('about:blank'); }
    return {zoom:Math.round(wc.getZoomFactor()*100),canGoBack:wc.navigationHistory.canGoBack(),canGoForward:wc.navigationHistory.canGoForward(),loading:wc.isLoading(),url:wc.getURL(),title:wc.getTitle(),audible:wc.isCurrentlyAudible(),muted:wc.isAudioMuted(),activeTab:tabs.find(t=>t.view===view)?.id,tabs:tabs.filter(t=>!t.view||!t.view.webContents.isDestroyed()).map(tabState),proxy,downloads:app.getPath('downloads')};
  });
}
module.exports={register,address,proxyAddress,downloadFile,active:()=>browserActive};
