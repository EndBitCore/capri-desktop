const {app,BrowserWindow}=require('electron');
const fs=require('node:fs');const path=require('node:path');
app.disableHardwareAcceleration();
app.whenReady().then(async()=>{
 const win=new BrowserWindow({show:false});
 const file=path.resolve('src/renderer/new_datachip.html');
 let html=fs.readFileSync(file,'utf8').replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,'').replace(/<script src="js\/vault-host.js"><\/script>/,'');
 html=html.replace('</head>',()=>`<script>${fs.readFileSync('src/renderer/vendor/tailwind-build.js','utf8')}</script></head>`);
 // Include classes used by dynamically rendered cards and navigation.
 html=html.replace('</body>',()=>`<script type="text/plain">${fs.readFileSync('src/renderer/js/vault.js','utf8')}</script></body>`);
 await win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
 const source=fs.readFileSync('src/renderer/js/vault.js','utf8')+fs.readFileSync('src/renderer/js/vault-host.js','utf8');
 const classes=[...source.matchAll(/class="([^"]+)"/g)].flatMap(m=>m[1].split(/\s+/)).filter(c=>!c.includes('$'));
 await win.webContents.executeJavaScript(`tailwind.config={safelist:${JSON.stringify(classes)}}`);
 await new Promise(r=>setTimeout(r,2000));
 const css=await win.webContents.executeJavaScript(`[...document.querySelectorAll('style')].map(s=>s.textContent).join(String.fromCharCode(10))`);
 if(css.length<5000)throw Error('Missing generated utilities');
 fs.writeFileSync('src/renderer/styles/vault-utilities.css',css);
 console.log('Generated CSS:',css.length);app.quit();
}).catch(e=>{console.error(e);app.exit(1)});

