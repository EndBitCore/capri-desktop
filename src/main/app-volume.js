'use strict';
const {powershell}=require('./apps');

// Core Audio exposes one or more sessions per application, including browser subprocesses.
const mixer=String.raw`
if (-not ('CapriMixer' -as [type])) {
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
public static class CapriMixer {
 [ComImport,Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator {}
 [Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface Devices { void List(int flow,int state,out Collection items); }
 [Guid("0BD7A1BE-7A1A-44DB-8397-CC5392387B5E"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface Collection {void Count(out int n);void Item(int i,out Device d);}
 [Guid("D666063F-1587-4E43-81F1-B948E807363F"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface Device {void Activate(ref Guid id,int ctx,IntPtr args,out Manager manager);}
 [Guid("77AA99A0-1BD6-484F-8BC7-2C654C9A9B6F"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface Manager {void A(); void B();void Sessions(out Sessions sessions);}
 [Guid("E2F5BB11-0570-40CA-ACDD-3AA01277DEE8"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface Sessions {void Count(out int n);void Item(int i,out Control c);}
 [Guid("F4B1A599-7266-4319-A8CA-E70ACB11E8CD"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface Control {void State(out int state);}
 [Guid("BFB7FF88-7239-4FC9-8FA2-07C950BE9C6D"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface Details {void A();void B();void C();void D();void E();void F();void G();void H();void I();void J();void K();void Pid(out int pid);}
 [Guid("87CE5498-68D6-44E5-9215-6DA47EF883D8"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 interface Volume {void Set(float level,ref Guid ctx);void Get(out float level);void Mute(bool value,ref Guid ctx);void Muted(out bool muted);}
 public static int Level(string path,int level) {
   var devices=(Devices)new Enumerator(); Collection all; devices.List(0,1,out all);
   int count,result=-1; all.Count(out count);
   for(int i=0;i<count;i++) try {
     Device d;all.Item(i,out d); Manager manager;Guid id=typeof(Manager).GUID;
     d.Activate(ref id,23,IntPtr.Zero,out manager);
     Sessions list;manager.Sessions(out list);int n;list.Count(out n);
     for(int j=0;j<n;j++) try {
       Control c;list.Item(j,out c);int pid,state;c.State(out state);if(state==2)continue;
       ((Details)c).Pid(out pid);if(pid==0)continue;
       using(var process=Process.GetProcessById(pid)){
         string target=path.Contains(@"\")?process.MainModule.FileName:process.ProcessName;
         bool yandex = path == "Яндекс Музыка" && (String.Equals(target,"Yandex Music",StringComparison.OrdinalIgnoreCase) || String.Equals(target,"YandexMusic",StringComparison.OrdinalIgnoreCase));
         if(!yandex && !String.Equals(target,path,StringComparison.OrdinalIgnoreCase))continue;
       }
       var v=(Volume)c; Guid ctx=Guid.Empty;
       if(level>=0){if(level>0)v.Set(level/100f,ref ctx);v.Mute(level==0,ref ctx);}
       float value;bool muted;v.Get(out value);v.Muted(out muted);
       if(state==1||result<0)result=muted?0:(int)Math.Round(value*100);
     } catch(Exception){}
   } catch(COMException){}
   return result;
 }
}
'@
}
`;
function executableFor(app){
 if(/^(?:ru\.yandex\.desktop\.music|yandex[. _-]?music|Яндекс Музыка)(?:$|[.!])/i.test(app))return 'Яндекс Музыка';
 if(/^Chrome(?:$|[._!])/i.test(app))return 'chrome';
 if(/^(?:MSEdge|Microsoft\.MicrosoftEdge)(?:$|[._!])/i.test(app))return 'msedge';
 if(/^(?:Firefox|Mozilla\.Firefox)(?:$|[._!\s])/i.test(app))return 'firefox';
 if(/^Brave(?:$|[._!])/i.test(app))return 'brave';
 if(/^Opera(?:$|[._!\s])/i.test(app))return 'opera';
 if(/^Vivaldi(?:$|[._!])/i.test(app))return 'vivaldi';
 return '';
}
async function volume({app,level=null}){
 if(!app)return null;
 const encoded=Buffer.from(app).toString('base64');
 const raw=await powershell(mixer+String.raw`
 $appId=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${encoded}'))
 $exe='${executableFor(app)}'
 if(!$exe -and $appId -match '^[\w. ;-]+!?[\w. ;-]*$'){
   $link=(New-Object -ComObject Shell.Application).Namespace('shell:AppsFolder').ParseName($appId)
   if($link){$exe=$link.ExtendedProperty('System.Link.TargetParsingPath')}
 }
 if(!$exe -and $appId -match '^([a-zA-Z0-9_-]+)\.exe$'){$exe=$Matches[1]}
 if(!$exe -and $appId -match '^SpotifyAB\.SpotifyMusic_'){$exe='Spotify'}
 if($exe){[CapriMixer]::Level($exe.Trim('"'),${Number.isFinite(level)?Math.max(0,Math.min(100,Math.round(level))):-1})}
 `,5000,{interactive:level!==null});
 return /^\d+$/.test(raw.trim())?{level:Number(raw)}:null;
}
module.exports={volume};
