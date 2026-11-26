'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
app.whenReady().then(async () => {
  const root = path.resolve(__dirname, '../src/renderer');
  const fixture = path.join(root, '.agent-ui-check.html');
  let win;
  try {
    fs.writeFileSync(fixture, fs.readFileSync(path.join(root, 'mainframe.html'), 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''));
    win = new BrowserWindow({ width: 1000, height: 850, show: false, webPreferences: { contextIsolation: true, offscreen: true, backgroundThrottling: false } });
    await win.loadFile(fixture);
    const source = fs.readFileSync(path.join(root, 'js/mainframe.js'), 'utf8');
    const render = source.slice(source.indexOf('function renderAgent()'), source.indexOf('function renderChat(toBottom'));
    const state = { enabled: true, model: 'Gemma · локальная', running: true, tasks: [{ id: 'fixture', started: Date.now(), status: 'waiting', goal: 'Найди заметки и сохрани план на завтра', model: 'Gemma', calls: 3, phase: 'Ожидаю подтверждения', approval: { id: 7, text: 'Заменить файл «План.txt»?' }, steps: [{ status: 'done', label: 'Проверяю папку', target: 'Документы' }, { status: 'running', label: 'Редактирую файл', target: 'План.txt' }] }] };
    const result = await win.webContents.executeJavaScript(`
      const $=id=>document.getElementById(id);
      const el=(tag,props={},...kids)=>{const node=Object.assign(document.createElement(tag),props);node.append(...kids);return node;};
      let agentError=''; let agentState=${JSON.stringify(state)};
      const agentStatus={waiting:'Нужно подтверждение'};
      let answered=null; const mf={answer:(id,yes)=>{answered={id,yes};}};
      const setSendBusy=busy=>{ $('c-send').textContent=busy?'■ Стоп':'Отправить'; };
      const renderChat=()=>renderAgent();
      ${render}
      document.querySelectorAll('.page').forEach(node=>{node.hidden=node.dataset.page!=='chat';node.style.display=node.hidden?'none':'flex';});
      document.querySelector('.chatpage').classList.add('agent-mode');
      document.querySelector('.frame').classList.remove('cp-pre','glitch');
      $('c-agent-info').hidden=false; renderAgent();
      const buttons=[...document.querySelectorAll('.agent-approval button')];
      buttons[0].click();
      if(answered?.id!==7||answered?.yes!==true) throw Error('Approval did not route');
      agentState.tasks[0].approval={id:8,text:'Заменить файл «План.txt»?'}; renderAgent();
      if($('c-send').textContent!=='■ Стоп'||document.querySelectorAll('.agent-steps li').length!==2)throw Error('Wrong task rendering');
      ({cards:document.querySelectorAll('.agent-task').length,button:$('c-send').textContent,sidebar:getComputedStyle($('c-sidebar')).display});
    `);
    console.log(JSON.stringify(result));
    await win.webContents.executeJavaScript('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
    const image = await win.webContents.capturePage();
    const output = path.join(os.tmpdir(), 'capri-agent-ui.png'); fs.writeFileSync(output, image.toPNG()); console.log(output);
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
  finally { if (fs.existsSync(fixture)) fs.unlinkSync(fixture); win?.destroy(); }
});
