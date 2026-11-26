'use strict';
const fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{randomBytes}=require('node:crypto'),{absolute}=require('./explorer-service');
const TYPES={'.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.bmp':'image/bmp','.svg':'image/svg+xml','.avif':'image/avif','.mp3':'audio/mpeg','.wav':'audio/wav','.ogg':'audio/ogg','.m4a':'audio/mp4','.flac':'audio/flac','.mp4':'video/mp4','.webm':'video/webm','.mov':'video/quicktime','.pdf':'application/pdf'};
const TEXT=/\.(txt|md|json|js|mjs|cjs|ts|tsx|jsx|py|ps1|cmd|bat|html?|css|xml|csv|log|ini|yaml|yml|toml|sql|sh|gitignore)$/i;
function byteRange(header,size){if(!header)return {start:0,end:size-1,status:200};const match=/^bytes=(\d*)-(\d*)$/.exec(header);if(!match||!size)return null;let start=match[1]?Number(match[1]):Math.max(0,size-Number(match[2])),end=match[1]&&match[2]?Math.min(size-1,Number(match[2])):size-1;if(!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start>end||start>=size)return null;return {start,end,status:206};}
async function prepare(file){
 file=absolute(file);const stat=await fs.promises.stat(file),base={file,name:path.basename(file)||file,size:stat.size,modified:stat.mtimeMs};
 if(stat.isDirectory()){const names=await fs.promises.readdir(file,{withFileTypes:true});return {...base,size:null,kind:'folder',items:names.slice(0,100).map(e=>({name:e.name,dir:e.isDirectory()})),count:names.length,dispose(){}};}
 if(TEXT.test(file)||!path.extname(file)){const handle=await fs.promises.open(file,'r');try{const data=Buffer.alloc(Math.min(stat.size,256*1024)),{bytesRead}=await handle.read(data,0,data.length,0);if(!data.subarray(0,Math.min(bytesRead,1000)).includes(0))return {...base,kind:'text',text:data.subarray(0,bytesRead).toString('utf8'),truncated:stat.size>bytesRead,dispose(){}};}finally{await handle.close();}}
 const type=TYPES[path.extname(file).toLowerCase()];if(!type)return {...base,kind:'unknown',dispose(){}};
 let disposed=false;const token='/'+randomBytes(24).toString('hex');
 const server=http.createServer((req,res)=>{
  if(!/^127\.0\.0\.1:\d+$/.test(req.headers.host||'')||req.url!==token||!['GET','HEAD'].includes(req.method)){res.writeHead(404);res.end();return;}
  const range=byteRange(req.headers.range,stat.size);if(!range){res.writeHead(416,{'Content-Range':`bytes */${stat.size}`});res.end();return;}
  const length=stat.size?range.end-range.start+1:0;
  res.writeHead(range.status,{'Content-Type':type,'Content-Disposition':"inline; filename*=UTF-8''"+encodeURIComponent(path.basename(file)),'Content-Length':length,'Accept-Ranges':'bytes','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox",...(range.status===206?{'Content-Range':`bytes ${range.start}-${range.end}/${stat.size}`}:{})});
  if(req.method==='HEAD'||!stat.size){res.end();return;}
  const stream=fs.createReadStream(file,{start:range.start,end:range.end});stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
 });
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
 return {...base,kind:type.startsWith('image/')?'image':type.startsWith('audio/')?'audio':type.startsWith('video/')?'video':'pdf',url:`http://127.0.0.1:${server.address().port}${token}`,dispose(){if(disposed)return;disposed=true;server.close();server.closeAllConnections?.();}};
}
module.exports={prepare,byteRange};
