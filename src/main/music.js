'use strict';

// Music on the PC. What's playing comes from Windows itself (the media controls every player reports to: Spotify,
// YouTube or Yandex Music in a browser, the Media Player, VLC…): playing or not, title and artist. She looks every
// few seconds (one cheap call in her PowerShell that stays open) and shows green notes over her head while it plays.

const apps = require('./apps');
const { musicKind } = require('./music-kind');

const WIN = process.platform === 'win32';
const EVERY_MS = 1500;
// Windows exposes transient shell previews as media sessions. They are not user playback.
const IGNORED_APPS = /(?:^|[\\/.])(?:PowerToys(?:\.Peek)?|QuickLook|explorer|Capri)(?:\.exe)?(?:$|[!\\/.])/i;
function usable(m) { return m && typeof m === 'object' && !IGNORED_APPS.test(String(m.app || '')); }

const NOW = `Add-Type -AssemblyName System.Runtime.WindowsRuntime
if (-not $global:CapriAsTask) { $global:CapriAsTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation\`1' })[0] }
function CapriAwait($op, $type) { $t = $global:CapriAsTask.MakeGenericMethod($type).Invoke($null, @($op)); if(-not $t.Wait(1800)){throw 'Media timeout'}; $t.Result }
$null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
$mgr = CapriAwait ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
`;
const NOW_LIST = NOW + `$out = @()
foreach ($s in $mgr.GetSessions()) {
  try {
    $p = CapriAwait ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
    $info=$s.GetPlaybackInfo()
    $c=$info.Controls
    $time=$s.GetTimelineProperties()
    $updated=0
    try { $updated=([DateTimeOffset]$time.LastUpdatedTime).ToUnixTimeMilliseconds() } catch {}
    $out += [ordered]@{ rate=$info.PlaybackRate; canRate=$c.IsPlaybackRateEnabled; position=$time.Position.TotalSeconds; duration=[Math]::Max($time.EndTime.TotalSeconds,$time.MaxSeekTime.TotalSeconds); updated=$updated; seek=$c.IsPlaybackPositionEnabled; previous=$c.IsPreviousEnabled; next=$c.IsNextEnabled; toggle=$c.IsPlayPauseToggleEnabled; pause=$c.IsPauseEnabled; play=$c.IsPlayEnabled; app = $s.SourceAppUserModelId; playing = ($s.GetPlaybackInfo().PlaybackStatus.ToString() -eq 'Playing'); title = $p.Title; artist = $p.Artist; album = $p.AlbumTitle }
  } catch {}
}
ConvertTo-Json -InputObject @($out) -Compress`;

/** The players Windows knows of: [{ app, playing, title, artist, album }] (the playing ones first). */
function parse(raw) {
  try {
    const s = String(raw || '');
    const list = JSON.parse(s.slice(s.indexOf('[')));
    return [].concat(list || []).filter(usable)
      .map((m) => ({ app: String(m.app || ''), playing: Boolean(m.playing), title: String(m.title || '').trim(), artist: String(m.artist || '').trim(), album: String(m.album || '').trim() }))
      .sort((a, b) => Number(b.playing) - Number(a.playing));
  } catch {
    return [];
  }
}

// The desktop watcher and player can ask Windows for the same snapshot.
let reading;
function readSessions(){
  if(!reading)reading=apps.powershell(NOW_LIST,5000).finally(()=>{reading=null;});
  return reading;
}

/** What plays right now: { app, playing, title, artist } or null. */
async function now() {
  if (!WIN) return null;
  try {
    return parse(await readSessions())[0] || null;
  } catch {
    return null;
  }
}

let timer = null;
let firstTimer = null;
let last = '';
/** Calls onChange({ playing, title, artist, app }) whenever that changes. */
function watch(onChange, enabled = () => true) {
  if (!WIN || timer) return;
  let busy = false;
  let playingState = null;
  let missingSince = null;
  const look = async () => {
    if (busy) return;
    if (!enabled()) {
      if (last) onChange({ playing: false });
      last = '';
      playingState = null;
      missingSince = null;
      return;
    }
    busy = true;
    try {
      let m = await now();
      const tab = await require('./browser').mediaSession?.({ audibleOnly: true });
      if (tab?.playing && !tab.muted && tab.volume !== 0 && (!m?.playing || musicKind(m) === 'unknown')) {
        m = { ...tab, app: 'Capri' };
      }
      if (!enabled()) return;
      const state = { playing: Boolean(m?.playing && !m.muted && m.volume !== 0), title: m?.title || '', artist: m?.artist || '', app: m?.app || '', kind: musicKind(m ?? {}) };
      if (state.playing) {
        playingState = state;
        missingSince = null;
      } else if (playingState) {
        missingSince ??= Date.now();
        // A missing Windows session can be transient. An explicit pause or mute
        // must stop the dance immediately.
        if (!m && Date.now() - missingSince < 3000) {
          onChange(playingState);
          return;
        }
        playingState = null;
      }
      const key = JSON.stringify(state);
      // The overlay can finish loading or reload while the same song plays.
      last = key;
      onChange(state);
    } catch {
      last = '';
      onChange({ playing: false });
    } finally {
      busy = false;
    }
  };
  timer = setInterval(look, EVERY_MS);
  timer.unref?.();
  firstTimer = setTimeout(look, 1000);
  firstTimer.unref?.();
}

const covers=new Map();
const quote=s=>"([Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('"+Buffer.from(String(s)).toString('base64')+"')))";
function coverFor(m){
 const key=JSON.stringify([m.app,m.title,m.artist,m.album]);
 const existing=covers.get(key);
 if(existing&&existing.until>Date.now())return existing.url;
 const entry={url:'',until:Infinity};
 covers.delete(key);
 if(covers.size>=16)covers.delete(covers.keys().next().value);
 covers.set(key,entry);
 // Read bytes independently of the timeline. Browsers can supply a blank MIME type.
 apps.powershell(NOW+`
 foreach($s in $mgr.GetSessions()){
   if($s.SourceAppUserModelId -ne ${quote(m.app)}){continue}
   $item=CapriAwait ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
   if($item.Title -ne ${quote(m.title)} -or $item.Artist -ne ${quote(m.artist||'')} -or $item.AlbumTitle -ne ${quote(m.album||'')} -or !$item.Thumbnail){continue}
   $stream=CapriAwait ($item.Thumbnail.OpenReadAsync()) ([Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime])
   try {
     $convert=[System.IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsStream' -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1
     $inputStream=$convert.Invoke($null,@($stream))
     try {
       $bytes=New-Object byte[] 16384
       $memory=New-Object System.IO.MemoryStream
       try {
         while(($size=$inputStream.Read($bytes,0,$bytes.Length)) -gt 0){
           $memory.Write($bytes,0,$size)
           if($memory.Length -gt 8388608){throw 'Cover too large'}
         }
         [Convert]::ToBase64String($memory.ToArray())
       } finally { $memory.Dispose() }
     } finally { $inputStream.Dispose() }
   } finally { if ([Runtime.InteropServices.Marshal]::IsComObject($stream)) { [void][Runtime.InteropServices.Marshal]::ReleaseComObject($stream) } }
   break
 }`,4500).then(raw=>{
   if(!raw)return;
   const bytes=Buffer.from(raw,'base64');
   const image=require('electron').nativeImage.createFromBuffer(bytes);
   if(!image.isEmpty()){
     const {width,height}=image.getSize();
     const side=Math.min(width,height);
     const square=image.crop({x:Math.floor((width-side)/2),y:Math.floor((height-side)/2),width:side,height:side});
     entry.url=(side>160?square.resize({width:160,quality:'good'}):square).toDataURL();
   }else if(bytes.toString('ascii',8,12)==='WEBP'){
     entry.url='data:image/webp;base64,'+raw;
   }
 }).catch(error=>{
   console.warn('[capri] Cover read failed',error.message.split('\n')[0]);
 }).finally(()=>{
   entry.until=Date.now()+(entry.url?300000:1500);
   // Limit retained base64 strings, including WebP covers Electron could not resize.
   let chars=0;
   for(const [id,item] of [...covers].reverse()){
     if(!item.url)continue;
     if(chars+item.url.length>12*1024*1024)covers.delete(id);
     else chars+=item.url.length;
   }
 });
 return '';
}

function sessionState(m,stamp=Date.now()){
 const duration=Math.max(0,Number(m.duration)||0);
 const playbackRate=Number(m.rate)>0?Number(m.rate):1;
 const age=stamp-Number(m.updated);
 const elapsed=m.playing&&m.updated>0&&age>=0&&age<86400000?age*playbackRate/1000:0;
 const position=Math.min(duration||Infinity,Math.max(0,(Number(m.position)||0)+elapsed));
 return {...m,external:true,hasMedia:true,sourceId:'win:'+m.app,mediaId:m.app+'|'+m.title,
   sampledAt:stamp,duration,position,playbackRate,
   canSeek:Boolean(m.seek&&duration),canPlay:Boolean(m.toggle||(m.playing?m.pause:m.play)),advancing:m.playing};
}
let cached=[],until=0,pending,revision=0;
async function sessions({artwork=true}={}){
 if(!WIN)return [];
 if(Date.now()>=until&&!pending){
   const ticket=revision;
   pending=readSessions().then(raw=>{
     if(ticket!==revision)return;
     const list=JSON.parse(raw.slice(raw.indexOf('[')));
     cached=list.filter(m=>usable(m)&&m.app&&m.title).map(m=>{
       const previous=cached.find(row=>row.app===m.app&&row.title===m.title);
       // Some browsers publish the old timeline while an accepted seek is buffering.
       if(previous?.seekUntil>Date.now()&&m.updated<previous.updated&&previous.playing===m.playing)
         return {...m,position:previous.position,updated:previous.updated,seekUntil:previous.seekUntil};
       const unchanged=previous&&previous.position===m.position&&previous.playing===m.playing;
       const updated=Number(m.updated)|| (unchanged?previous.updated:Date.now());
       return {...m,updated};
     });
     until=Date.now()+150;
   }).catch(()=>{until=Date.now()+2000;}).finally(()=>pending=null);
 }
 await pending;
 return cached.map(m=>({...sessionState(m),artwork:artwork?coverFor(m):undefined}));
}
async function control(m,action,value){
 const methods={play:'TryPlayAsync()',pause:'TryPauseAsync()',stop:'TryPauseAsync()',previous:'TrySkipPreviousAsync()',next:'TrySkipNextAsync()',toggle:m.toggle?'TryTogglePlayPauseAsync()':m.playing?'TryPauseAsync()':'TryPlayAsync()'};
 if(action==='rate'&&m.canRate&&Number.isFinite(value)){
   methods.rate='TryChangePlaybackRateAsync([double]'+Math.max(.25,Math.min(4,value))+')';
 }
 if(action==='seek'&&m.duration>0&&Number.isFinite(value))methods.seek='TryChangePlaybackPositionAsync([long]'+Math.round(Math.max(0,Math.min(m.duration,value))*1e7)+')';
 if(!Object.hasOwn(methods,action))throw Error(action==='seek'?'У записи нет шкалы времени':'Неизвестная команда');
 const raw=await apps.powershell(NOW+`
 foreach($s in $mgr.GetSessions()){
   if($s.SourceAppUserModelId -ne ${quote(m.app)}){continue}
   $item=CapriAwait ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
   if($item.Title -ne ${quote(m.title)}){continue}
   CapriAwait ($s.${methods[action]}) ([bool])
   break
 }`,4500,{interactive:true});
 if(!/true/i.test(raw))throw Error('Windows не выполнила команду');
 revision++;
 if(action==='seek'){
   const entry=cached.find(row=>row.app===m.app&&row.title===m.title);
   if(entry){entry.position=Math.max(0,Math.min(m.duration,value));entry.updated=Date.now();entry.seekUntil=entry.updated+1200;}
 }else until=0;
}
module.exports = { coverFor,volume:options=>require('./app-volume').volume(options),sessionState,sessions,control,now, watch, parse, stop: () => { clearInterval(timer); clearTimeout(firstTimer); timer = null; firstTimer = null; } };
