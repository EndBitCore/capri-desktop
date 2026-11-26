'use strict';
const http = require('node:http');
const fs = require('node:fs');
const { randomBytes } = require('node:crypto');

// Each browser view has a private URL and only exposes its own HTML and model bridge.
async function openPluginWeb({ id, file, model, open }) {
  const secret = randomBytes(24).toString('hex');
  const prefix = `/${secret}`;
  const page = `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Capri / плагин</title><style>html,body{margin:0;height:100%;background:#10141e}iframe{border:0;width:100%;height:100%}</style><iframe sandbox="allow-scripts" src="${prefix}/view" title="Интерфейс плагина"></iframe><script>let busy=false;const frame=document.querySelector('iframe');window.addEventListener('message',async e=>{const d=e.data;if(e.source!==frame.contentWindow||!d||d.type!=='capri-model-request'||typeof d.requestId!=='string'||d.requestId.length>100||typeof d.prompt!=='string'||d.prompt.length>4000)return;let result;if(busy)result={ok:false,error:'Дождитесь предыдущего ответа модели.'};else{busy=true;try{const res=await fetch('${prefix}/model',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({prompt:d.prompt})});result=await res.json()}catch(err){result={ok:false,error:err.message}}finally{busy=false}}e.source.postMessage({type:'capri-model-response',requestId:d.requestId,...result},'*')});</script></html>`;
  let timer;
  const server = http.createServer((req,res) => {
    const finish=(status,body,type='text/plain; charset=utf-8',csp="default-src 'none'")=>{res.writeHead(status,{'Content-Type':type,'Content-Security-Policy':csp,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(body)};
    if (!/^127\.0\.0\.1:\d+$/.test(req.headers.host || '')) return finish(403,'Forbidden');
    clearTimeout(timer); timer=setTimeout(()=>server.close(),30*60*1000); timer.unref();
    if (req.method==='GET' && req.url===prefix+'/') return finish(200,page,'text/html; charset=utf-8',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; frame-src 'self'; connect-src 'self'; base-uri 'none'");
    if (req.method==='GET' && req.url===prefix+'/view') {
      try { return finish(200,fs.readFileSync(file),'text/html; charset=utf-8',"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'"); }
      catch { return finish(404,'Файл интерфейса недоступен.'); }
    }
    if (req.method==='POST' && req.url===prefix+'/model') {
      let input='';req.setEncoding('utf8');req.on('data',chunk=>{input+=chunk;if(input.length>12000)req.destroy()});
      req.on('end',async()=>{try{const data=JSON.parse(input);const result=await model(id,data.prompt);finish(200,JSON.stringify(result),'application/json; charset=utf-8')}catch(e){finish(400,JSON.stringify({ok:false,error:e.message}),'application/json; charset=utf-8')}});return;
    }
    return finish(404,'Not found');
  });
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
  timer=setTimeout(()=>server.close(),30*60*1000);timer.unref();
  try {await open(`http://127.0.0.1:${server.address().port}${prefix}/`);} catch(error){clearTimeout(timer);server.close();throw error;}
  return {ok:true,message:'Плагин открывается в браузере.'};
}
module.exports={openPluginWeb};
