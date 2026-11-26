'use strict';
const {app}=require('electron');const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
app.on('window-all-closed',()=>{});
app.whenReady().then(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'capri-preview-test-'));let code=1;
 try {
  const {preview}=require('../src/main/web-preview');
  const file=path.join(dir,'working.html');fs.writeFileSync(file,'<!doctype html><html><body><canvas id="game"></canvas><script>const c=document.getElementById("game").getContext("2d");c.fillRect(1,1,10,10);</script></body></html>');
  const good=await preview(file);console.log('GOOD',JSON.stringify(good));if(!good.ok)throw Error('Working fixture failed');
  fs.writeFileSync(file,'<!doctype html><html><body><script>throw Error("fixture-runtime-error");</script></body></html>');
  const bad=await preview(file);console.log('BAD',JSON.stringify(bad));if(bad.ok||!bad.errors.some(e=>e.includes('fixture-runtime-error')))throw Error('Runtime error not caught');
  console.log('PREVIEW PASS');code=0;
 }catch(error){console.error(error.message);}
 finally{if(path.resolve(dir).startsWith(path.resolve(os.tmpdir())+path.sep))fs.rmSync(dir,{recursive:true,force:true});app.exit(code);}
});
