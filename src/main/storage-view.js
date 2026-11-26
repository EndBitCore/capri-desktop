"use strict";
const fs=require('node:fs').promises,path=require('node:path');
async function scan(folder,{budget=15000,maxEntries=250000}={}) {
 const until=Date.now()+budget, entries=await fs.readdir(folder,{withFileTypes:true});
 const rows=entries.filter(e=>!e.isSymbolicLink()).map(e=>({id:path.join(folder,e.name),path:path.join(folder,e.name),name:e.name,dir:e.isDirectory(),bytes:0,partial:false,drive:path.parse(folder).root.slice(0,2),kind:e.isDirectory()?'folder':'file',pending:1,observed:0}));
 const queue=rows.map(row=>({file:row.path,row}));let cursor=0,visited=0,denied=0;
 // Breadth first: every top-level entry is observed before descending into large folders.
 async function worker(){
  while(cursor<queue.length && visited<maxEntries && Date.now()<until){
   const {file,row}=queue[cursor++];visited++;
   try{
    const stat=await fs.lstat(file);row.observed++;
    if(!stat.isSymbolicLink()){
     if(stat.isDirectory()){
      const children=await fs.readdir(file);
      for(const child of children){if(queue.length>=maxEntries){row.partial=true;break;}queue.push({file:path.join(file,child),row});row.pending++;}
     }else row.bytes+=stat.size;
    }
   }catch{denied++;row.partial=true;}
   finally{row.pending--;}
  }
 }
 await Promise.all(Array.from({length:16},worker));
 for(const row of rows){row.partial ||= row.pending>0;if(!row.observed)row.bytes=null;delete row.pending;delete row.observed;}
 return {rows,partial:rows.some(r=>r.partial),denied};
}
function createScanner(cacheDir,{ttl=120000,scanner=scan}={}) {
 const cache=new Map(),pending=new Map();
 return async function cachedScan(folder,{refresh=false}={}) {
  const key=path.resolve(folder),file=path.join(cacheDir,require('node:crypto').createHash('sha256').update(process.platform==='win32'?key.toLowerCase():key).digest('hex')+'.json');
  if(!refresh){
   let entry=cache.get(key);
   if(!entry)try{entry=JSON.parse(await fs.readFile(file,'utf8'));}catch{}
   if(entry?.folder===key&&Date.now()-entry.at<ttl){cache.set(key,entry);return {...entry.result,source:'cache',builtAt:entry.at};}
  }
  if(pending.has(key))return pending.get(key);
  const job=(async()=>{
   const result=await scanner(key),entry={folder:key,at:Date.now(),result};
   cache.delete(key);cache.set(key,entry);if(cache.size>32)cache.delete(cache.keys().next().value);
   try{await fs.mkdir(cacheDir,{recursive:true});const temp=file+'.tmp';await fs.writeFile(temp,JSON.stringify(entry));await fs.rename(temp,file);}catch{}
   return {...result,source:'scan',builtAt:entry.at};
  })();
  pending.set(key,job);try{return await job;}finally{pending.delete(key);}
 };
}
async function details(program,software,ps) {
 const folder=software.folderOf(program);if(!folder)return {folder:null,executables:[],processes:[],limited:true};
 const entries=await fs.readdir(folder,{withFileTypes:true});
 const executables=entries.filter(e=>e.isFile()&&/\.exe$/i.test(e.name)).map(e=>path.join(folder,e.name));
 const result=await ps('Get-CimInstance Win32_Process | Select-Object ProcessId,Name,ExecutablePath | ConvertTo-Json -Compress',15000,{raw:true});
 if(!result.ok)throw Error('Не удалось прочитать процессы Windows');
 const prefix=folder.toLowerCase()+path.sep;
 const processes=[].concat(JSON.parse(result.output||'[]')).filter(p=>p&&typeof p.ExecutablePath==='string'&&p.ExecutablePath.toLowerCase().startsWith(prefix)).map(p=>({pid:p.ProcessId,name:p.Name,path:p.ExecutablePath}));
 return {folder,executables,processes,limited:true};
}
module.exports={scan,details,createScanner};
