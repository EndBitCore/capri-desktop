'use strict';
const fs=require('node:fs/promises'),path=require('node:path');
function absolute(value){if(typeof value!=='string'||!path.isAbsolute(value)||value.includes('\0'))throw Error('Требуется абсолютный путь.');return path.resolve(value);}
function fileName(value){if(typeof value!=='string'||!value.trim()||value!==value.trim()||/[<>:"/\\|?*\x00-\x1f]/.test(value)||/[. ]$/.test(value)||['.','..'].includes(value)||/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(value))throw Error('Недопустимое имя файла или папки.');return value;}
function mutable(value){const file=absolute(value);if(path.parse(file).root===file)throw Error('Операции с корнем диска запрещены.');return file;}
async function unused(file){try{await fs.lstat(file);}catch(e){if(e.code==='ENOENT')return;throw e;}throw Error('Объект с таким именем уже существует. Перезапись не выполнялась.');}
async function list(folder,{hidden=false}={}){
 folder=absolute(folder);const entries=await fs.readdir(folder,{withFileTypes:true});const rows=entries.filter(e=>hidden||!e.name.startsWith('.')&&!/^(\$|System Volume Information|pagefile\.sys|hiberfil\.sys|swapfile\.sys|desktop\.ini|thumbs\.db)/i.test(e.name)).map(e=>({id:path.join(folder,e.name),path:path.join(folder,e.name),name:e.name,dir:e.isDirectory(),link:e.isSymbolicLink(),bytes:null,time:null,type:e.isDirectory()?'Папка':path.extname(e.name).slice(1).toUpperCase()||'Файл'}));
 let cursor=0;await Promise.all(Array.from({length:16},async()=>{while(cursor<rows.length){const row=rows[cursor++];try{const st=await fs.stat(row.path);row.dir=st.isDirectory();row.bytes=row.dir?null:st.size;row.time=st.mtimeMs;}catch{row.unavailable=true;}}}));
 return {folder,rows};
}
async function transfer(sources,destination,{move=false}={}){
 destination=absolute(destination);if(!(await fs.stat(destination)).isDirectory())throw Error('Папка назначения не найдена.');
 const realDest=await fs.realpath(destination),jobs=[],seen=new Set();
 for(const source of sources){
  const src=mutable(source),real=await fs.realpath(src),target=path.join(destination,path.basename(src));
  const relative=path.relative(real,realDest);
  if(relative===''||relative!== '..'&&!relative.startsWith('..'+path.sep)&&!path.isAbsolute(relative))throw Error('Нельзя помещать папку внутрь самой себя.');
  await unused(target);const key=target.toLowerCase();if(seen.has(key))throw Error('В выделении есть объекты с одинаковыми именами.');seen.add(key);jobs.push({src,target});
 }
 const completed=[];
 for(const {src,target}of jobs){
  try{
   if(move){try{await fs.rename(src,target);}catch(error){if(error.code!=='EXDEV')throw error;await fs.cp(src,target,{recursive:true,force:false,errorOnExist:true,dereference:false});const resolved=path.resolve(src);if(resolved!==src||path.parse(src).root===src)throw Error('Неверный исходный путь перемещения.');await fs.rm(src,{recursive:true,force:false});}}
   else await fs.cp(src,target,{recursive:true,force:false,errorOnExist:true,dereference:false});
   completed.push(target);
  }catch(error){return {ok:false,error:error.message,completed};}
 }
 return {ok:true,completed};
}
async function rename(file,name){file=mutable(file);const target=path.join(path.dirname(file),fileName(name));if(target===file)return {ok:true,path:file};await unused(target);await fs.rename(file,target);return {ok:true,path:target};}
async function create(folder,name,type='folder'){folder=absolute(folder);const target=path.join(folder,fileName(name));if(type==='folder')await fs.mkdir(target);else if(type==='file')await fs.writeFile(target,'',{flag:'wx'});else throw Error('Неизвестный тип объекта.');return {ok:true,path:target};}
async function properties(file){file=absolute(file);const st=await fs.stat(file);return {path:file,name:path.basename(file),dir:st.isDirectory(),bytes:st.isDirectory()?null:st.size,created:st.birthtimeMs,modified:st.mtimeMs};}
module.exports={absolute,mutable,fileName,list,transfer,rename,create,properties};
