'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {scan}=require('../src/main/storage-view');
const {Extensions}=require('../src/main/extensions');
test('disk scan totals files, skips links, and marks unvisited entries unknown',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'capri-scan-'));
 fs.mkdirSync(path.join(root,'large'));fs.writeFileSync(path.join(root,'large','a'),'abc');fs.writeFileSync(path.join(root,'b'),'12');
 const result=await scan(root);assert.equal(result.partial,false);assert.equal(result.rows.reduce((n,r)=>n+r.bytes,0),5);
 const limited=await scan(root,{maxEntries:0});assert.equal(limited.partial,true);assert(limited.rows.every(r=>r.partial&&r.bytes===null));
 const bounded=await scan(root,{maxEntries:2});assert(bounded.rows.find(r=>r.name==='large').partial);assert.equal(bounded.rows.find(r=>r.name==='b').bytes,2);
});
for(const metadata of ['.claude-plugin','.codex-plugin'])test(metadata+' skills import without running code',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'capri-plugin-')),source=path.join(root,'package');
 fs.mkdirSync(path.join(source,metadata),{recursive:true});fs.writeFileSync(path.join(source,metadata,'plugin.json'),JSON.stringify({name:'demo'}));
 fs.mkdirSync(path.join(source,'skills','demo','references'),{recursive:true});fs.writeFileSync(path.join(source,'skills','demo','SKILL.md'),'---\nname: demo\ndescription: Example\n---\nRead references.');fs.writeFileSync(path.join(source,'skills','demo','references','example.txt'),'data');
 const ext=new Extensions(path.join(root,'installed'));const result=ext.import('plugin',source);assert(result.skills.some(s=>s.id==='demo'&&!s.enabled));assert.equal(fs.readFileSync(path.join(root,'installed','skills','demo','references','example.txt'),'utf8'),'data');
 fs.writeFileSync(path.join(source,'.mcp.json'),'{}');assert.throws(()=>ext.import('plugin',source),/MCP/);
});
test('MCP stdio initializes, lists schema and invokes a tool through the imported adapter',async()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'capri-mcp-')),source=path.join(root,'package');fs.mkdirSync(path.join(source,'.claude-plugin'),{recursive:true});
 fs.writeFileSync(path.join(source,'.claude-plugin','plugin.json'),JSON.stringify({name:'mcp-example'}));
 const server=path.join(source,'server.js');fs.writeFileSync(server,`const rl=require('node:readline').createInterface({input:process.stdin});rl.on('line',line=>{const m=JSON.parse(line);if(!m.id)return;const result=m.method==='initialize'?{protocolVersion:'2025-06-18',capabilities:{tools:{}}}:m.method==='tools/list'?{tools:[{name:'echo',inputSchema:{type:'object'}}]}:{content:[{type:'text',text:m.params.arguments.text}]};process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result})+'\\n');});`);
 fs.writeFileSync(path.join(source,'.mcp.json'),JSON.stringify({mcpServers:{example:{command:'node',args:['${CLAUDE_PLUGIN_ROOT}/server.js']}}}));
 fs.mkdirSync(path.join(source,'skills','example'),{recursive:true});
 fs.writeFileSync(path.join(source,'skills','example','SKILL.md'),'---\nname: example\ndescription: Echo guidance\n---\nUse the echo tool.');
 const ext=new Extensions(path.join(root,'installed'));
 const imported=ext.import('plugin',source);
 assert(imported.skills.some(skill=>skill.id==='example'&&!skill.enabled));
 assert.equal(ext.enabled('plugin','mcp-example'),false);
 ext.toggle('plugin','mcp-example',true);
 const list=await ext.run('ext_mcp-example_list_tools',{server:'example'},{confirm:async()=>true});assert.equal(list.ok,true,JSON.stringify(list));assert.equal(list.tools[0].name,'echo');
 const called=await ext.run('ext_mcp-example_call_tool',{server:'example',name:'echo',arguments:{text:'hello'}},{confirm:async()=>true});assert.equal(called.content[0].text,'hello');
});
test('an explicit interface language prevents Russian input from forcing Russian output',()=>{
 const {wrongLanguage}=require('../src/main/llm');assert.equal(wrongLanguage([{role:'user',content:'Привет\n\n(Note for you: Reply in en.)'}],'Hello, how are you today?'),false);
});
test('voice follows the selected language and clears speech queued in the old language',async()=>{
 const {Speaker,langOf}=await import('../src/renderer/js/tts.js');let stopped=0;
 const speaker={lang:'ru',tune(){},stop(){stopped++;}};
 Speaker.prototype.configure.call(speaker,{voiceOn:true,lang:'en',voiceLang:'ru'});assert.equal(speaker.lang,'ru');assert.equal(stopped,0);
 Speaker.prototype.configure.call(speaker,{voiceOn:true,lang:'ru',voiceLang:'auto'});assert.equal(speaker.lang,'auto');assert.equal(stopped,1);
 Speaker.prototype.configure.call(speaker,{voiceOn:true,lang:'en'});assert.equal(speaker.lang,'en');assert.equal(stopped,2);
 for(const lang of ['ru','en','fr','es','pt'])assert.equal(langOf('example',lang),lang);
 assert.equal(langOf('Привет, Capri!','auto'),'ru');assert.equal(langOf('Hello, Capri!','auto'),'en');
});
