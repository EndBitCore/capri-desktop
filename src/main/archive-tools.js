'use strict';
const fs=require('node:fs/promises'),sync=require('node:fs'),path=require('node:path'),os=require('node:os'),{execFile}=require('node:child_process');
const supported=file=>/\.(?:zip|7z|rar|tar|tgz|gz|bz2|xz|iso|cab)$/i.test(file||'');
function engine(){for(const file of [path.join(process.env.ProgramFiles||'C:/Program Files','7-Zip','7z.exe'),path.join(process.env['ProgramFiles(x86)']||'C:/Program Files (x86)','7-Zip','7z.exe')])if(sync.existsSync(file))return file;return null;}
function run(file,args,options={}){return new Promise((resolve,reject)=>execFile(file,args,{windowsHide:true,encoding:'utf8',timeout:600000,maxBuffer:48*1024*1024,...options},(error,stdout,stderr)=>error?reject(Error(String(stderr||stdout||error.message).trim().slice(0,1200))):resolve(stdout)));}
function safeName(name){
 const normalized=String(name).replace(/\\/g,'/').replace(/\/$/,'').replace(/^(?:\.\/)+/,'');
 if(!normalized||normalized.startsWith('/')||/[\x00-\x1f:]/.test(normalized)||normalized.split('/').some(part=>part==='..'||part==='.'||!part||/[. ]$/.test(part)||/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)))throw Error('В архиве небезопасный путь: '+String(name).slice(0,100));
 return normalized;
}
function parse(output){
 return output.trim().split(/\r?\n\s*\r?\n/).filter(Boolean).map(block=>{const fields={};for(const line of block.split(/\r?\n/)){const i=line.indexOf(' = ');if(i>=0)fields[line.slice(0,i)]=line.slice(i+3);}if(!fields.Path||/^\.(?:[\\/])?$/.test(fields.Path))return null;return {name:safeName(fields.Path),dir:fields.Folder==='+'||/^D/.test(fields.Attributes||''),bytes:Number(fields.Size)||0,packed:Number(fields['Packed Size'])||0,link:Boolean(fields['Symbolic Link']||fields['Hard Link']||fields['Reparse Point'])||/^[^ ]*L/.test(fields.Attributes||'')};}).filter(Boolean);
}
async function list(file,password=''){
 file=path.resolve(file);if(!supported(file)||!(await fs.stat(file)).isFile())throw Error('Выберите поддерживаемый архив.');const exe=engine();let entries;
 if(exe)entries=parse(await run(exe,['l',password?'-p'+password:'-p-','-slt','-ba','-sccUTF-8','--',file]));
 else {const names=await run('tar.exe',['-tf',file]),verbose=await run('tar.exe',['-tvf',file]);if(verbose.split(/\r?\n/).some(line=>/^[lh]/.test(line)))throw Error('Для архива со ссылками нужен 7-Zip.');entries=names.split(/\r?\n/).filter(name=>name&&!/^\.\/?$/.test(name)).map(name=>({name:safeName(name.replace(/^\.\//,'')),dir:/\/$/.test(name),bytes:null}));}
 if(entries.length>200000)throw Error('В архиве слишком много объектов для просмотра.');
 return {file,name:path.basename(file),entries,bytes:entries.reduce((sum,e)=>sum+(e.bytes||0),0),engine:exe?'7-Zip':'Windows tar'};
}
async function freshFolder(parent,name){let dest=path.join(parent,name),i=1;for(;;){try{await fs.mkdir(dest);return dest;}catch(error){if(error.code!=='EEXIST')throw error;dest=path.join(parent,`${name} (${i++})`);}}}
async function extract(file,parent,members,password=''){
 const data=await list(file,password);if(data.entries.some(e=>e.link))throw Error('Архив содержит файловые ссылки. Автоматическая распаковка ссылок отключена.');
 const chosen=members?.length?members.map(safeName):null;
 if(chosen?.some(name=>!data.entries.some(e=>e.name===name)))throw Error('Объект не найден в архиве.');
 parent=await fs.realpath(parent);if(!(await fs.stat(parent)).isDirectory())throw Error('Выберите папку назначения.');
 const dest=await freshFolder(parent,path.basename(file).replace(/\.(?:tar\.)?(?:zip|7z|rar|tar|tgz|gz|bz2|xz|iso|cab)$/i,'')||'Архив'),exe=engine();
 try{if(exe)await run(exe,['x',password?'-p'+password:'-p-','-y','-aos','-spd','-o'+dest,'--',data.file,...(chosen||[])]);else await run('tar.exe',['-xf',data.file,'-C',dest,...(chosen?['--',...chosen]:[])]);}catch(error){throw Error(error.message+'\nЧастично извлечённые файлы: '+dest);}
 return {ok:true,path:dest,count:chosen?.length||data.entries.length};
}
async function create(files,destination,format='zip'){
 if(!['zip','7z'].includes(format)||!Array.isArray(files)||!files.length)throw Error('Выберите файлы и формат ZIP или 7z.');
 files=files.map(file=>path.resolve(file));const base=path.dirname(files[0]);if(files.some(file=>path.dirname(file)!==base))throw Error('Для упаковки выберите объекты из одной папки.');
 destination=path.resolve(destination);if(sync.existsSync(destination))throw Error('Архив с таким именем уже существует.');
 for(const file of files){await fs.lstat(file);const rel=path.relative(file,destination);if(!rel||rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel))throw Error('Архив нельзя создавать внутри упаковываемой папки.');}
 const exe=engine();if(exe)await run(exe,['a','-t'+format,'-y','-spd','--',destination,...files.map(file=>path.basename(file))],{cwd:base});
 else {if(format==='7z')throw Error('Для создания 7z установите 7-Zip. Упаковка ZIP доступна без него.');await run('tar.exe',['-a','-cf',destination,'--',...files.map(file=>path.basename(file))],{cwd:base});}
 return {ok:true,path:destination};
}
async function preview(file,member,password=''){const root=await fs.mkdtemp(path.join(os.tmpdir(),'capri-archive-preview-')),dispose=()=>fs.rm(root,{recursive:true,force:true}).catch(()=>{});try{const result=await extract(file,root,[member],password);return {file:path.join(result.path,...safeName(member).split('/')),dispose};}catch(error){await dispose();throw error;}}
module.exports={list,extract,create,preview,supported,safeName,parse};
