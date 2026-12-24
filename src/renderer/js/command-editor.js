
    const CAT_LABELS = {
      trigger: 'Запуск',
      ai: 'ИИ Капри',
      system: 'Система',
      logic: 'Логика'
    };

    const NODE_CATALOG = [
      {
        category: 'trigger',
        label: 'Как запустить',
        items: [
          { type: 'hotkey', title: 'Горячая клавиша', icon: 'keyboard', defaultData: { key: 'Ctrl+Shift+F8' } },
          { type: 'voice', title: 'Голосовая фраза', icon: 'mic', defaultData: { phrase: 'найди файл' } },
          { type: 'text_cmd', title: 'Фраза в чате', icon: 'terminal', defaultData: { trigger: '/run' } },
          { type: 'schedule', title: 'По расписанию', icon: 'clock', defaultData: { cron: '09:00' } }
        ]
      },
      {
        category: 'ai',
        label: 'ИИ Капри',
        items: [
          { type: 'llm_prompt', title: 'Спросить ИИ', icon: 'sparkles', defaultData: { prompt: 'Суммаризируй: {{input}}' } },
          { type: 'llm_classify', title: 'Классификатор', icon: 'git-branch', defaultData: { labels: 'код, текст, ссылка' } },
          { type: 'llm_json', title: 'Извлечь JSON', icon: 'braces', defaultData: { schema: '{ "action": "string" }' } },
          { type: 'tts', title: 'Озвучить (TTS)', icon: 'volume-2', defaultData: { text: '{{output}}' } }
        ]
      },
      {
        category: 'system',
        label: 'Система и ОС',
        items: [
          { type: 'open_url', title: 'Открыть сайт', icon: 'link', defaultData: { url: 'https://localhost' } },
          { type: 'run_app', title: 'Открыть файл или программу', icon: 'app-window', defaultData: { path: 'Telegram.exe' } },
          { type: 'shell', title: 'Shell / PowerShell', icon: 'square-terminal', defaultData: { cmd: 'Get-Process' } },
          { type: 'clipboard', title: 'Буфер обмена', icon: 'clipboard', defaultData: { mode: 'read' } },
          { type: 'media', title: 'Медиа-контроль', icon: 'pause-circle', defaultData: { action: 'Play/Pause' } }
        ]
      },
      {
        category: 'logic',
        label: 'Логика и вывод',
        items: [
          { type: 'condition', title: 'Если текст содержит…', icon: 'split', defaultData: { expr: 'музыка' }, hasBranch: true },
          { type: 'delay', title: 'Подождать', icon: 'hourglass', defaultData: { ms: '500' } },
          { type: 'notify', title: 'Показать сообщение', icon: 'bell', defaultData: { text: 'Готово!' } }
        ]
      }
    ];

    function findNodeMeta(type) {
      for (const cat of NODE_CATALOG) {
        const found = cat.items.find(i => i.type === type);
        if (found) return { ...found, category: cat.category };
      }
      return { type, title: type, icon: 'box', category: 'system', defaultData: {} };
    }

    const state = {
      commands: [],
      groups: ['main', 'Мои команды'],
      selectedCommandId: 'cmd-ai-summary',
      selectedNodeId: null,
      searchQuery: '',
      pan: { x: 0, y: 0 },
      zoom: 1,
      history: [],
      historyIndex: -1,
      settings: {
        provider: 'ollama',
        model: 'qwen2.5:7b',
        temp: 0.3,
        showGrid: true,
        autosave: true
      },
      isRunning: false,
      collapsedGroups: {}
    };

    const api=parent.capriCommands;
    const escapeHTML=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
    const fields={media:['media','action'],read:['clipboard','mode'],prompt:['llm_prompt','prompt'],classify:['llm_classify','labels'],json:['llm_json','schema'],tts:['tts','text'],site:['open_url','url'],windows:['run_app','path'],if:['condition','expr'],message:['notify','text'],wait:['delay','ms'],keys:['keys','key'],clipboard:['clear','value'],lock:['lock','value'],unsupported:['unsupported','value']};
    function fromGraph(graph){
      if(graph.editor)return structuredClone(graph.editor);
      const nodes=[{id:'start',type:graph.voiceOnly?'voice':'text_cmd',x:52,y:30,data:{[graph.voiceOnly?'phrase':'trigger']:graph.phrases.join(' | ')}}];
      const edges=[];
      function link(from,to,fromPort='out'){
        if(to)edges.push({id:crypto.randomUUID(),from,to,fromPort});
      }
      link('start',graph.nodes[0]?.id);
      graph.nodes.forEach((node,i)=>{
        const [type,key]=fields[node.kind];
        nodes.push({id:node.id,type,x:52+(node.x||0),y:155+i*125+(node.y||0),data:{[key]:node.value}});
        link(node.id,node.next,node.kind==='if'?'out-true':'out');
        link(node.id,node.otherwise,'out-false');
      });
      return {id:graph.id,name:graph.name,group:'main',enabled:graph.enabled,nodes,edges};
    }
    function toGraph(cmd){
      const triggers=cmd.nodes.filter(n=>findNodeMeta(n.type).category==='trigger');
      const link=(node,port)=>cmd.edges.find(e=>e.from===node.id&&e.fromPort===port)?.to||'';
      const start=triggers.find(n=>!n.disabled&&link(n,'out'));
      const first=start&&link(start,'out');
      const nodes=cmd.nodes.filter(n=>!triggers.includes(n)).map(n=>{
        const [kind,[,key]]=Object.entries(fields).find(([,v])=>v[0]===n.type)||['unsupported',['','value']];
        return {id:n.id,kind,disabled:n.disabled===true,value:n.data[key]||'',model:n.data.model,next:link(n,kind==='if'?'out-true':'out'),otherwise:link(n,'out-false')};
      });
      nodes.sort((a,b)=>Number(b.id===first)-Number(a.id===first));
      const phrases=String(start?.data.trigger||start?.data.phrase||'').split('|').map(v=>v.trim()).filter(Boolean);
      return {id:cmd.id,name:cmd.name,enabled:cmd.enabled,phrases,nodes,editor:cmd,entry:first||''};
    }
    function loadState(){
      state.commands=api.graphs().map(fromGraph);
      for(const command of state.commands){
        if(!command.group||command.group==='Без группы')command.group='Мои команды';
      }
      state.groups=[...new Set(['main','Мои команды',...state.commands.map(c=>c.group)])];
      state.selectedCommandId=state.commands[0]?.id;
    }
    let pending=Promise.resolve();
    function saveState(){
      const cmd=getActiveCommand();
      if(cmd)return persist(cmd);
    }
    function persist(cmd){
      const snapshot=structuredClone(toGraph(cmd));
      pending=pending.then(()=>api.act('commandGraphSave',snapshot)).then(r=>{
        if(!r.ok)showToast(r.error);
        return r;
      }).catch(e=>showToast(e.message));
      return pending;
    }
    function getActiveCommand() {
      return state.commands.find(c => c.id === state.selectedCommandId) || state.commands[0] || null;
    }

    function pushHistory() {
      const cmd = getActiveCommand();
      if (!cmd) return;
      const snapshot = JSON.stringify({ nodes: cmd.nodes, edges: cmd.edges, name: cmd.name });
      if (state.history[state.historyIndex] === snapshot) return;
      state.history = state.history.slice(0, state.historyIndex + 1);
      state.history.push(snapshot);
      if (state.history.length > 40) state.history.shift();
      state.historyIndex = state.history.length - 1;
      updateHistoryButtons();
      saveState();
    }

    function resetHistoryForCommand() {
      const cmd = getActiveCommand();
      state.history = cmd ? [JSON.stringify({ nodes: cmd.nodes, edges: cmd.edges, name: cmd.name })] : [];
      state.historyIndex = state.history.length - 1;
      updateHistoryButtons();
    }

    function updateHistoryButtons() {
      document.getElementById('undoBtn').disabled = state.historyIndex <= 0;
      document.getElementById('redoBtn').disabled = state.historyIndex >= state.history.length - 1;
    }

    function showToast(msg) {
      const box = document.getElementById('toastContainer');
      const el = document.createElement('div');
      el.className = 'toast';
      el.textContent = msg;
      box.appendChild(el);
      setTimeout(() => el.remove(), 2400);
    }

    function renderSidebar() {
      const listEl = document.getElementById('commandList');
      const q = state.searchQuery.trim().toLowerCase();
      const filtered = state.commands.filter(c => c.name.toLowerCase().includes(q));

      listEl.innerHTML = '';

      const renderCmdRow = (cmd) => {
        const row = document.createElement('div');
        row.className = 'cmd-item' + (cmd.id === state.selectedCommandId ? ' active' : '');
        row.onclick = () => selectCommand(cmd.id);

        const left = document.createElement('div');
        left.className = 'cmd-item-left';
        const nameSpan = document.createElement('span');
        nameSpan.className = 'cmd-item-name';
        nameSpan.textContent = cmd.name;
        left.appendChild(nameSpan);

        const right = document.createElement('div');
        right.className = 'cmd-item-right';

        if (cmd.iconBadge === 'send') {
          const badge = document.createElement('span');
          badge.className = 'cmd-mini-icon';
          badge.innerHTML = '<i data-lucide="send" style="width:10px;height:10px;"></i>';
          right.appendChild(badge);
        }

        const sw = document.createElement('button');
        sw.className = 'switch' + (cmd.enabled ? ' on' : '');
        sw.title = cmd.enabled ? 'Отключить' : 'Включить';
        sw.onclick = (e) => {
          e.stopPropagation();
          cmd.enabled = !cmd.enabled;
          persist(cmd);
          renderSidebar();
          showToast(`${cmd.name}: ${cmd.enabled ? 'включена' : 'выключена'}`);
        };
        right.appendChild(sw);

        row.appendChild(left);
        row.appendChild(right);
        return row;
      };

      const mainCmds = filtered.filter(c => c.group === 'main');


      const otherGroups = state.groups.filter(g => g !== 'main');
      otherGroups.forEach(grp => {
        const grpCmds = filtered.filter(c => c.group === grp);
        if (grpCmds.length === 0 && q) return;

        const hdr = document.createElement('div');
        hdr.className = 'group-header';
        hdr.innerHTML = `<span>${escapeHTML(grp)}</span><span class="group-count">${grpCmds.length}</span>`;
        hdr.onclick = () => {
          state.collapsedGroups[grp] = !state.collapsedGroups[grp];
          renderSidebar();
        };
        listEl.appendChild(hdr);

        if (!state.collapsedGroups[grp]) {
          grpCmds.forEach(c => listEl.appendChild(renderCmdRow(c)));
        }
      });

      if (window.lucide) lucide.createIcons();
      if(mainCmds.length){
        const heading=document.createElement('div');
        heading.className='group-header';
        heading.textContent='Готовые команды · '+mainCmds.length;
        heading.onclick=()=>{
          state.collapsedGroups.main=!state.collapsedGroups.main;
          renderSidebar();
        };
        listEl.append(heading);
        if(!state.collapsedGroups.main)mainCmds.forEach(c=>listEl.appendChild(renderCmdRow(c)));
      }
    }

    function selectCommand(id) {
      state.selectedCommandId = id;
      if(innerWidth<=580)document.getElementById('editorWorkspace').classList.add('sidebar-collapsed');
      state.selectedNodeId = null;
      state.pan={x:0,y:0};
      const cmd = getActiveCommand();
      document.getElementById('cmdTitleInput').value = cmd ? cmd.name : '';
      closeInspector();
      resetHistoryForCommand();
      renderSidebar();
      renderCanvas();
      document.getElementById('nodesLayer').animate([{opacity:0,transform:'translateY(7px)'},{opacity:1,transform:'none'}],{duration:180});
      if(!api.graphs().some(graph=>graph.id===cmd?.id))saveState();
    }

    function getNodeSummary(node) {
      const d = node.data || {};
      if(d.trigger||d.phrase)return (d.trigger||d.phrase).split('|').map(t=>t.trim()).join('  ·  ');
      if(d.path)return d.path.split(/[\\/]/).pop()||d.path;
      const val = d.ms ? d.ms+' мс' : d.key || d.phrase || d.trigger || d.cron || d.url || d.path || d.cmd || d.model || d.action || d.expr || d.text || d.mode || '';
      return String(val).slice(0, 32) || 'параметры';
    }

    function updateViewport() {
      const viewport = document.getElementById('canvasViewport');
      viewport.style.transform = `translate(${state.pan.x}px, ${state.pan.y}px) scale(${state.zoom})`;
      document.getElementById('zoomReadout').textContent = Math.round(state.zoom * 100) + '%';

    }

    function renderCanvas() {
      updateViewport();
      const cmd = getActiveCommand();
      const nodesLayer = document.getElementById('nodesLayer');
      nodesLayer.innerHTML = '';
      if (!cmd) {
        renderConnections();
        return;
      }

      document.getElementById('cmdTitleInput').value = cmd.name;

      cmd.nodes.forEach(node => {
        const meta = findNodeMeta(node.type);
        const card = document.createElement('div');
        card.className = `node-card cat-${meta.category}` +
          (state.selectedNodeId === node.id ? ' selected' : '') +
          (node._executing ? ' executing' : '');
        card.style.left = node.x + 'px';
        card.style.top = node.y + 'px';
        card.dataset.nodeId = node.id;
        card.classList.toggle('node-disabled',!!node.disabled);
        card.oncontextmenu=event=>openNodeMenu(event,cmd,node);

        const portIn = document.createElement('div');
        portIn.className = 'port port-in';
        portIn.dataset.portType = 'in';
        portIn.dataset.nodeId = node.id;
        portIn.title = 'Вход';
        if(meta.category!=='trigger')card.appendChild(portIn);

        const band = document.createElement('div');
        band.className = 'node-band';
        band.innerHTML = `<span class="node-band-left"><i data-lucide="${meta.icon}" style="width:12px;height:12px;"></i>${CAT_LABELS[meta.category] || 'Узел'}</span>`;
        card.appendChild(band);

        const body = document.createElement('div');
        body.className = 'node-body';
        body.innerHTML = `<div class="node-title">${meta.title}</div>
                          <div class="node-param-chip">${escapeHTML(getNodeSummary(node))}</div>`;
        card.appendChild(body);

        if (meta.hasBranch) {
          const pTrue = document.createElement('div');
          pTrue.className = 'port port-out-true';
          pTrue.dataset.portType = 'out-true';
          pTrue.dataset.nodeId = node.id;
          pTrue.title = 'Да (True)';
          card.appendChild(pTrue);

          const pFalse = document.createElement('div');
          pFalse.className = 'port port-out-false';
          pFalse.dataset.portType = 'out-false';
          pFalse.dataset.nodeId = node.id;
          pFalse.title = 'Нет (False)';
          card.appendChild(pFalse);
        } else {
          const portOut = document.createElement('div');
          portOut.className = 'port port-out';
          portOut.dataset.portType = 'out';
          portOut.dataset.nodeId = node.id;
          portOut.title = 'Выход (потяните для связи)';
          card.appendChild(portOut);
        }

        nodesLayer.appendChild(card);
      });

      if (window.lucide) lucide.createIcons();
      renderConnections();
    }

    function getPortCoords(nodeId, portType) {
      const el = document.querySelector(`.node-card[data-node-id="${nodeId}"]`);
      const cmd = getActiveCommand();
      const node = cmd?.nodes.find(n => n.id === nodeId);
      if (!node) return { x: 0, y: 0 };
      const w = el ? el.offsetWidth : 220;
      const h = el ? el.offsetHeight : 84;
      if (portType === 'in') return { x: node.x + w / 2, y: node.y };
      if (portType === 'out-true') return { x: node.x + w * 0.32, y: node.y + h };
      if (portType === 'out-false') return { x: node.x + w * 0.68, y: node.y + h };
      return { x: node.x + w / 2, y: node.y + h };
    }

    function makeBezier(p1, p2) {
      const dy = Math.max(36, Math.abs(p2.y - p1.y) * 0.52);
      return `M ${p1.x} ${p1.y} C ${p1.x} ${p1.y + dy}, ${p2.x} ${p2.y - dy}, ${p2.x} ${p2.y}`;
    }

    const edgePaths = new Map();
    function renderConnections() {
      edgePaths.clear();
      const svg = document.getElementById('connectionsSvg');
      const cmd = getActiveCommand();
      svg.innerHTML = '';

      if (cmd) {
        cmd.edges.forEach(edge => {
          const p1 = getPortCoords(edge.from, edge.fromPort || 'out');
          const p2 = getPortCoords(edge.to, 'in');
          const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          path.setAttribute('d', makeBezier(p1, p2));
          path.setAttribute('class', 'conn-path' + (edge._active ? ' active-flow' : ''));
          path.setAttribute('title', 'Нажмите, чтобы удалить связь');
          path.onclick = (e) => {
            e.stopPropagation();
            cmd.edges = cmd.edges.filter(ed => ed.id !== edge.id);
            pushHistory();
            renderConnections();
            showToast('Связь удалена');
          };
          edgePaths.set(edge, path);
          svg.appendChild(path);
        });
      }

    }

    // Snapshot port positions once. Only incident paths move with the card.
    function attachedPaths(node) {
      const paths = [];
      for (const [edge, path] of edgePaths) {
        if (edge.from !== node.id && edge.to !== node.id) continue;
        const start = getPortCoords(edge.from, edge.fromPort || 'out');
        const end = getPortCoords(edge.to, 'in');
        paths.push({path, start, end, outgoing:edge.from === node.id});
      }
      return paths;
    }

    function buildPalette() {
      const body = document.getElementById('paletteBody');
      body.innerHTML = '';
      NODE_CATALOG.forEach(cat => {
        const sec = document.createElement('div');
        sec.innerHTML = `<div class="palette-cat-title">${cat.label}</div>`;
        const grid = document.createElement('div');
        grid.className = 'palette-grid';
        cat.items.filter(item=>item.type!=='unsupported').forEach(item => {
          const btn = document.createElement('button');
          btn.className = 'palette-item';
          btn.innerHTML = `<i data-lucide="${item.icon}" style="width:14px;height:14px;flex-shrink:0;"></i><span>${item.title}</span>`;
          btn.onclick = () => {
            addNodeToCanvas(item.type);
            document.getElementById('nodePalette').classList.remove('open');
          };
          grid.appendChild(btn);
        });
        sec.appendChild(grid);
        body.appendChild(sec);
      });
      if (window.lucide) lucide.createIcons();
    }

    function addNodeToCanvas(type) {
      const cmd = getActiveCommand();
      if (!cmd) return;
      const meta = findNodeMeta(type);
      const offset = (cmd.nodes.length % 5) * 24;
      const newNode = {
        id: 'n_' + crypto.randomUUID().replaceAll('-','').slice(0,20),
        type,
        x: Math.round((210 - state.pan.x) / state.zoom + offset),
        y: Math.round((100 - state.pan.y) / state.zoom + offset),
        data: { ...meta.defaultData }
      };
      if(meta.category==='trigger'){
        state.pan.x=0;
        newNode.x=40;
        newNode.y=30;
        while(cmd.nodes.some(n=>Math.abs(n.x-newNode.x)<245&&Math.abs(n.y-newNode.y)<110))newNode.y+=125;
        state.pan.y=Math.min(0,50-newNode.y*state.zoom);
        showToast('Потяните нижнюю точку к действию, которое нужно запустить');
      }
      cmd.nodes.push(newNode);
      state.selectedNodeId = newNode.id;
      pushHistory();
      renderCanvas();
      openNodeInspector(newNode.id);
    }

    function phraseField(node,key,wrap){
      const tags=document.createElement('div');
      tags.className='phrase-list';
      const input=document.createElement('input');
      input.className='field-input';
      input.placeholder='Введите фразу и нажмите Enter';
      input.maxLength=100;
      const phrases=node.data[key].split('|').map(v=>v.trim()).filter(Boolean);
      function commit(){
        node.data[key]=phrases.join(' | ');
        pushHistory();
        renderCanvas();
        paint();
      }
      function paint(){
        tags.replaceChildren();
        phrases.forEach((phrase,index)=>{
          const chip=document.createElement('span');
          chip.textContent=phrase;
          const remove=document.createElement('button');
          remove.type='button';
          remove.textContent='×';
          remove.title='Удалить «'+phrase+'»';
          remove.onclick=()=>{phrases.splice(index,1);commit();input.focus();};
          chip.append(remove);
          tags.append(chip);
        });
      }
      input.onkeydown=e=>{
        if(e.key!=='Enter'||e.isComposing)return;
        e.preventDefault();
        e.stopPropagation();
        const value=input.value.trim().replace(/\s+/g,' ');
        if(!value)return;
        if(phrases.length>=30||value.includes('|'))return showToast('До 30 фраз, каждая вводится отдельно');
        if(!phrases.some(p=>p.toLowerCase()===value.toLowerCase())){
          phrases.push(value);
          commit();
        }
        input.value='';
      };
      paint();
      wrap.append(tags,input);
    }

    function openNodeInspector(nodeId) {
      const cmd = getActiveCommand();
      const node = cmd?.nodes.find(n => n.id === nodeId);
      if (!node) return;
      const meta = findNodeMeta(node.type);
      api.expand?.();

      document.getElementById('inspectorTitle').textContent = meta.title;
      const body = document.getElementById('inspectorBody');
      body.innerHTML = '';

      const hints={
        unsupported:'Импортированный узел без аналога в Капри. Замените его подходящим действием или отключите, чтобы пропустить.',
        lock:'Блокирует сеанс Windows. Приложения остаются открытыми.',
        voice:'Скажите фразу или введите её в чат. При совпадении фраз голосовой ввод выбирает этот узел.',
        text_cmd:'Введите фразу в чат или произнесите её. Для поиска добавьте в конце {query}. При совпадении фраз ввод в чате выбирает этот узел.',
        hotkey:'Нажмите сочетание клавиш в поле ниже.',
        schedule:'Выберите время ежедневного запуска.',
        condition:'Если в предыдущем результате есть этот текст, сработает выход «Да». Иначе — «Нет».',
        delay:'Укажите время ожидания от 0 до 3000 миллисекунд.',
        llm_prompt:'Этот шаг отправит запрос выбранной модели. {{output}} подставит предыдущий результат.'
      };
      if(hints[node.type]){
        const hint=document.createElement('p');
        hint.className='node-help';
        hint.textContent=hints[node.type];
        body.append(hint);
      }
      const fields = Object.entries(node.data || {});
      if (fields.length === 0) {
        body.innerHTML = '<div style="color:var(--text-muted);font-size:12.5px;">Нет параметров.</div>';
      } else {
        fields.forEach(([key, val]) => {
          const wrap = document.createElement('div');
          const lbl = document.createElement('label');
          lbl.className = 'field-label';
          lbl.textContent = translateFieldLabel(key);
          wrap.appendChild(lbl);

          if(key==='phrase'||key==='trigger'){
            lbl.textContent=key==='phrase'?'Голосовые фразы':'Фразы для запуска';
            phraseField(node,key,wrap);
            body.append(wrap);
            return;
          }
          let input;
          if (key === 'prompt' || key === 'cmd' || key === 'schema' || key === 'text') {
            input = document.createElement('textarea');
            input.className = 'field-textarea';
            input.value = val;
          } else if (key === 'mode') {
            input = document.createElement('select');
            input.className = 'field-select';
            ['read', 'write'].forEach(optVal => {
              const opt = document.createElement('option');
              opt.value = optVal;
              opt.textContent = optVal === 'read' ? 'Прочитать' : 'Записать';
              if (val === optVal) opt.selected = true;
              input.appendChild(opt);
            });
          } else {
            input = document.createElement('input');
            input.type = 'text';
            input.className = 'field-input';
            input.value = val;
          }

          if(key==='cron')input.type='time';
          if(key==='ms'){input.type='number';input.min=0;input.max=3000;}
          if(key==='action'&&node.type==='media'){
            input=document.createElement('select');
            input.className='field-select';
            for(const [value,title] of [['Play/Pause','Пауза или продолжить'],['Next','Следующий трек'],['Previous','Предыдущий трек']]){
              input.add(new Option(title,value,false,value.toLowerCase()===val.toLowerCase()));
            }
          }
          const tags=document.createElement('div');
          tags.className='phrase-list';
          function paintValue(){
            tags.replaceChildren();
            const value=String(node.data[key]||'');
            input.hidden=Boolean(value);
            if(!value)return;
            const chip=document.createElement('span');
            chip.textContent=value;
            const remove=document.createElement('button');
            remove.type='button';
            remove.textContent='×';
            remove.title='Удалить значение';
            remove.onclick=()=>{
              node.data[key]='';
              input.value='';
              pushHistory();
              renderCanvas();
              paintValue();
              input.focus();
            };
            chip.append(remove);
            tags.append(chip);
          }
          function commitValue(){
            const value=input.value.trim();
            if(!value)return;
            node.data[key]=value;
            pushHistory();
            renderCanvas();
            paintValue();
          }
          if(key==='key'){
            input.readOnly=true;
            input.placeholder='Нажмите сочетание клавиш';
            input.onkeydown=e=>{
              if(['Tab','Escape'].includes(e.key))return;
              e.preventDefault();
              e.stopPropagation();
              if(e.repeat||['Control','Shift','Alt','Meta'].includes(e.key))return;
              let pressed=e.code.replace(/^(Key|Digit|Arrow)/,'');
              const aliases={Space:'Space',Equal:e.shiftKey?'Plus':'Equal',NumpadAdd:'numadd',NumpadSubtract:'numsub'};
              pressed=aliases[e.code]||pressed;
              input.value=[e.ctrlKey&&'Ctrl',e.altKey&&'Alt',e.shiftKey&&'Shift',e.metaKey&&'Super',pressed].filter(Boolean).join('+');
              commitValue();
            };
          }else{
            input.onkeydown=e=>{
              if(e.key==='Enter'&&!e.isComposing&&!e.shiftKey){
                e.preventDefault();
                e.stopPropagation();
                commitValue();
              }
            };
          }
          input.oninput=()=>{};
          input.onchange=()=>{
            if(input.matches('select,input[type=time]'))commitValue();
          };
          wrap.append(tags);
          paintValue();
          if(key==='path'){
            const chooser=document.createElement('div');
            chooser.className='file-chooser';
            const browse=document.createElement('button');
            browse.className='capri-btn capri-btn-mint';
            browse.textContent='Обзор…';
            browse.onclick=async()=>{
              const result=await api.act('commandPickFile');
              if(!result.ok)return showToast(result.error);
              if(!result.file||!input.isConnected)return;
              input.value=result.file;
              input.title=result.file;
              commitValue();
            };
            chooser.append(input,browse);
            wrap.append(chooser);
          }else wrap.appendChild(input);
          body.appendChild(wrap);
        });
      }

      const footer = document.getElementById('inspectorFooter');
      footer.innerHTML = '';
      document.getElementById('inspectorDrawer').classList.add('open');
    }

    let nodeMenu;
    function closeNodeMenu(){
      nodeMenu?.remove();
      nodeMenu=null;
    }
    function openNodeMenu(event,cmd,node){
      event.preventDefault();
      closeNodeMenu();
      const menu=document.createElement('div');
      menu.className='node-context-menu';
      menu.setAttribute('role','menu');
      const items=[
        ['Копировать',async()=>{
          try{
            await navigator.clipboard.writeText(JSON.stringify(node,null,2));
            showToast('Узел скопирован');
          }catch{showToast('Не удалось скопировать узел');}
        }],
        ['Дублировать',()=>{
          const copy={...structuredClone(node),id:'n_'+crypto.randomUUID().replaceAll('-','').slice(0,20),x:node.x+30,y:node.y+30};
          cmd.nodes.push(copy);
          state.selectedNodeId=copy.id;
          pushHistory();
          renderCanvas();
          openNodeInspector(copy.id);
        }],
        [node.disabled?'Включить':'Отключить',()=>{
          node.disabled=!node.disabled;
          pushHistory();
          renderCanvas();
        }],
        ['Удалить',()=>{
          cmd.nodes=cmd.nodes.filter(n=>n.id!==node.id);
          cmd.edges=cmd.edges.filter(edge=>edge.from!==node.id&&edge.to!==node.id);
          state.selectedNodeId=null;
          closeInspector();
          pushHistory();
          renderCanvas();
        }]
      ];
      for(const [label,action] of items){
        const button=document.createElement('button');
        button.type='button';
        button.setAttribute('role','menuitem');
        button.textContent=label;
        button.onclick=()=>{closeNodeMenu();action();};
        menu.append(button);
      }
      document.body.append(menu);
      nodeMenu=menu;
      menu.style.left=Math.max(0,Math.min(event.clientX,innerWidth-menu.offsetWidth-4))+'px';
      menu.style.top=Math.max(0,Math.min(event.clientY,innerHeight-menu.offsetHeight-4))+'px';
      menu.firstElementChild.focus();
    }
    document.addEventListener('pointerdown',event=>{
      if(nodeMenu&&!nodeMenu.contains(event.target))closeNodeMenu();
    });
    document.addEventListener('keydown',event=>{
      if(event.key==='Escape')closeNodeMenu();
    });
    window.addEventListener('blur',closeNodeMenu);

    function openCommandInspector() {
      const cmd = getActiveCommand();
      if (!cmd) return;
      document.getElementById('inspectorTitle').textContent = 'Параметры команды';
      const body = document.getElementById('inspectorBody');
      body.innerHTML = '';

      const grpWrap = document.createElement('div');
      grpWrap.innerHTML = '<label class="field-label">Группа</label>';
      const sel = document.createElement('select');
      sel.className = 'field-select';
      state.groups.forEach(g => {
        const opt = document.createElement('option');
        opt.value = g;
        opt.textContent = g === 'main' ? 'Основной список' : g;
        if (cmd.group === g) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.onchange = () => {
        cmd.group = sel.value;
        saveState();
        renderSidebar();
      };
      grpWrap.appendChild(sel);
      body.appendChild(grpWrap);

      const info = document.createElement('div');
      info.style.fontSize = '12px';
      info.style.color = 'var(--capri-crimson)';
      info.innerHTML = `Узлов: <b>${cmd.nodes.length}</b> · Связей: <b>${cmd.edges.length}</b>`;
      body.appendChild(info);

      document.getElementById('inspectorFooter').innerHTML = '';
      document.getElementById('inspectorDrawer').classList.add('open');
    }

    function closeInspector() {
      document.getElementById('inspectorDrawer').classList.remove('open');
    }

    function translateFieldLabel(k) {
      const map = {
        key: 'Клавиша / сочетание',
        phrase: 'Голосовая фраза',
        trigger: 'Текстовый триггер',
        cron: 'Время запуска',
        model: 'Локальная модель',
        prompt: 'Промпт',
        labels: 'Классы',
        schema: 'JSON-схема',
        voice: 'Голос синтеза',
        url: 'URL адрес',
        path: 'Файл',
        cmd: 'Команда терминала',
        mode: 'Режим',
        action: 'Действие',
        expr: 'Условие',
        ms: 'Задержка (мс)',
        text: 'Текст уведомления'
      };
      return map[k] || k;
    }

    let dragState = null;
    const canvasContainer = document.getElementById('canvasContainer');

    canvasContainer.addEventListener('mousedown', (e) => {
      if(e.button===2)return;
      if(e.target.closest('.inspector-drawer,.node-palette,.floating-dock,.console-drawer'))return;
      const portEl = e.target.closest('.port');
      if (portEl) {
        e.stopPropagation();
        const nodeId = portEl.dataset.nodeId;
        const portType = portEl.dataset.portType;
        if (portType !== 'in') {
          const p1 = getPortCoords(nodeId, portType);
          const preview = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          preview.setAttribute('class', 'conn-preview');
          document.getElementById('connectionsSvg').appendChild(preview);
          dragState = { type: 'wire', fromNode: nodeId, fromPort: portType, p1, preview };
        }
        return;
      }

      const nodeEl = e.target.closest('.node-card');
      if (nodeEl) {
        e.stopPropagation();
        const nodeId = nodeEl.dataset.nodeId;
        state.selectedNodeId = nodeId;
        const cmd = getActiveCommand();
        const node = cmd.nodes.find(n => n.id === nodeId);
        document.querySelectorAll('.node-card').forEach(el => {
          el.classList.toggle('selected', el.dataset.nodeId === nodeId);
        });
        openNodeInspector(nodeId);
        dragState = {
          type: 'node',
          node, el:nodeEl, paths:attachedPaths(node),
          startX: e.clientX,
          startY: e.clientY,
          origX: node.x,
          origY: node.y,
          moved: false
        };
        return;
      }

      state.selectedNodeId = null;
      document.querySelectorAll('.node-card').forEach(el => el.classList.remove('selected'));
      dragState = {
        type: 'pan',
        startX: e.clientX,
        startY: e.clientY,
        origPanX: state.pan.x,
        origPanY: state.pan.y
      };
    });

    let dragFrame = 0, latestMove;
    window.addEventListener('mousemove', (e) => {
      if (!dragState) return;
      latestMove = e;
      if (!dragFrame) dragFrame = requestAnimationFrame(paintDrag);
    });
    function paintDrag() {
      dragFrame = 0;
      const e = latestMove;
      latestMove = null;
      if (!dragState || !e) return;

      if (dragState.type === 'node') {
        const dx = (e.clientX - dragState.startX) / state.zoom;
        const dy = (e.clientY - dragState.startY) / state.zoom;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragState.moved = true;
        dragState.node.x = Math.round(dragState.origX + dx);
        dragState.node.y = Math.round(dragState.origY + dy);
        const {el, node, origX, origY, paths} = dragState;
        el.style.left = node.x + 'px';
        el.style.top = node.y + 'px';
        const move = p => ({x:p.x + node.x - origX, y:p.y + node.y - origY});
        for (const {path, start, end, outgoing} of paths) {
          path.setAttribute('d', outgoing ? makeBezier(move(start), end) : makeBezier(start, move(end)));
        }
      } else if (dragState.type === 'pan') {
        state.pan.x = dragState.origPanX + (e.clientX - dragState.startX);
        state.pan.y = dragState.origPanY + (e.clientY - dragState.startY);
        document.getElementById('canvasViewport').style.transform =
          `translate(${state.pan.x}px, ${state.pan.y}px) scale(${state.zoom})`;
      } else if (dragState.type === 'wire') {
        const rect = canvasContainer.getBoundingClientRect();
        const p2 = {
          x: (e.clientX - rect.left - state.pan.x) / state.zoom,
          y: (e.clientY - rect.top - state.pan.y) / state.zoom
        };
        dragState.preview.setAttribute('d', makeBezier(dragState.p1, p2));
      }
    }

    window.addEventListener('mouseup', (e) => {
      if (!dragState) return;
      if (dragFrame) { cancelAnimationFrame(dragFrame); paintDrag(); }
      if (dragState.type === 'node' && dragState.moved) {
        pushHistory();
      } else if (dragState.type === 'wire') {
        const targetPort = e.target.closest('.port-in');
        const cmd = getActiveCommand();
        if (targetPort && cmd) {
          const toNode = targetPort.dataset.nodeId;
          if (toNode !== dragState.fromNode && findNodeMeta(cmd.nodes.find(n=>n.id===toNode).type).category!=='trigger') {
            const exists = cmd.edges.some(
              ed => ed.from === dragState.fromNode && ed.to === toNode && ed.fromPort === dragState.fromPort
            );
            if (!exists) {
              cmd.edges=cmd.edges.filter(edge=>edge.from!==dragState.fromNode||edge.fromPort!==dragState.fromPort);
              cmd.edges.push({
                id: 'e_' + Date.now().toString(36),
                from: dragState.fromNode,
                fromPort: dragState.fromPort,
                to: toNode
              });
              pushHistory();
            }
          }
        }
        renderConnections();
      }
      dragState = null;
    });

    canvasContainer.addEventListener('wheel', (e) => {
      if(e.target.closest('.inspector-drawer,.node-palette,.console-drawer,textarea,select'))return;
      e.preventDefault();
      if(!e.ctrlKey){
        state.pan.x-=e.shiftKey?e.deltaY:e.deltaX;
        if(!e.shiftKey)state.pan.y-=e.deltaY;
        document.getElementById('canvasViewport').style.transform='translate('+state.pan.x+'px,'+state.pan.y+'px) scale('+state.zoom+')';
        return;
      }
      const delta = e.deltaY < 0 ? 0.1 : -0.1;
      state.zoom = Math.min(1.8, Math.max(0.45, +(state.zoom + delta).toFixed(2)));
      updateViewport();
    }, { passive: false });

    document.getElementById('zoomInBtn').onclick = () => {
      state.zoom = Math.min(1.8, +(state.zoom + 0.15).toFixed(2));
      updateViewport();
    };
    document.getElementById('zoomOutBtn').onclick = () => {
      state.zoom = Math.max(0.45, +(state.zoom - 0.15).toFixed(2));
      updateViewport();
    };
    document.getElementById('undoBtn').onclick = () => {
      if (state.historyIndex <= 0) return;
      state.historyIndex--;
      const snap = JSON.parse(state.history[state.historyIndex]);
      const cmd = getActiveCommand();
      if (cmd) {
        cmd.nodes = snap.nodes;
        cmd.edges = snap.edges;
        cmd.name = snap.name;
      }
      closeInspector();
      updateHistoryButtons();
      renderSidebar();
      renderCanvas();
      saveState();
    };

    document.getElementById('redoBtn').onclick = () => {
      if (state.historyIndex >= state.history.length - 1) return;
      state.historyIndex++;
      const snap = JSON.parse(state.history[state.historyIndex]);
      const cmd = getActiveCommand();
      if (cmd) {
        cmd.nodes = snap.nodes;
        cmd.edges = snap.edges;
        cmd.name = snap.name;
      }
      closeInspector();
      updateHistoryButtons();
      renderSidebar();
      renderCanvas();
      saveState();
    };

    function openModal(title, contentHtml, actions) {
      document.getElementById('modalTitle').textContent = title;
      document.getElementById('modalContent').innerHTML = contentHtml;
      const actEl = document.getElementById('modalActions');
      actEl.innerHTML = '';
      actions.forEach(a => {
        const btn = document.createElement('button');
        btn.className = 'capri-btn ' + (a.cls || '');
        btn.innerHTML = `<span>${a.label}</span>`;
        btn.onclick = a.onClick;
        actEl.appendChild(btn);
      });
      document.getElementById('modalBackdrop').classList.add('open');
    }

    function closeModal() {
      document.getElementById('modalBackdrop').classList.remove('open');
    }

    document.getElementById('closeModalBtn').onclick = closeModal;
    document.getElementById('modalBackdrop').onclick = (e) => {
      if (e.target.id === 'modalBackdrop') closeModal();
    };

    document.getElementById('aiBuilderBtn').onclick=()=>api.build();
    window.addCommandDraft=async graph=>{
      const draft=fromGraph({...graph,id:crypto.randomUUID(),enabled:false});
      draft.group='Мои команды';
      state.commands.unshift(draft);
      state.searchQuery='';
      document.getElementById('searchInput').value='';
      state.collapsedGroups[draft.group]=false;
      selectCommand(draft.id);
      if(!(await pending)?.ok)throw Error('Не удалось сохранить черновик');
      showToast('Проверьте схему перед включением');
    };

    document.getElementById('cmdTitleInput').onchange=pushHistory;
    document.getElementById('cmdTitleInput').oninput = (e) => {
      const cmd = getActiveCommand();
      if (!cmd) return;
      cmd.name = e.target.value || 'Без названия';
      renderSidebar();
      saveState();
    };

    document.getElementById('searchInput').oninput = (e) => {
      state.searchQuery = e.target.value;
      renderSidebar();
    };

    document.getElementById('newCmdBtn').onclick = () => {
      const id = 'cmd_' + Date.now().toString(36);
      state.collapsedGroups['Мои команды']=false;
      state.commands.unshift({
        id,
        name: 'Новая команда',
        group: 'Мои команды',
        enabled: false,
        nodes: [
          { id: 'n1', type: 'voice', x: 52, y: 30, data: { phrase: 'привет капри' } },
          { id: 'n2', type: 'notify', x: 52, y: 165, data: { text: 'Привет!' } }
        ],
        edges: [{ id: 'e1', from: 'n1', fromPort: 'out', to: 'n2' }]
      });
      selectCommand(id);
      showToast('Создана новая команда');
    };

    document.getElementById('newGroupBtn').onclick = () => {
      openModal(
        'Новая группа команд',
        `<label class="field-label">Название группы</label>
         <input type="text" id="newGroupInput" class="field-input" placeholder="Например: ИИ Капри" />`,
        [
          { label: 'Отмена', onClick: closeModal },
          {
            label: 'Создать',
            cls: 'capri-btn-mint',
            onClick: () => {
              const name = (document.getElementById('newGroupInput').value || '').trim();
              if (name && !state.groups.includes(name)) {
                state.groups.push(name);
                saveState();
                renderSidebar();
                showToast(`Группа «${name}» добавлена`);
              }
              closeModal();
            }
          }
        ]
      );
    };

    document.getElementById('restoreCommandsBtn').onclick = () => {
      openModal('Восстановить встроенные команды?',
        '<p>Вернутся все удалённые встроенные команды. Ваши команды и изменения сохранятся.</p>', [
          { label: 'Отмена', onClick: closeModal },
          { label: 'Восстановить', cls: 'capri-btn-mint', onClick: () => {
            closeModal();
            pending = pending.then(async () => {
              const result = await api.act('commandGraphRestore');
              if (!result.ok) return showToast(result.error);
              const ids = new Set(state.commands.map(cmd => cmd.id));
              const restored = api.graphs().filter(graph => !ids.has(graph.id)).map(fromGraph);
              if (!restored.length) return showToast('Все встроенные команды уже на месте');
              state.commands.push(...restored);
              state.collapsedGroups.main = false;
              state.searchQuery = '';
              document.getElementById('searchInput').value = '';
              selectCommand(restored[0].id);
              showToast('Восстановлено команд: ' + restored.length);
            }).catch(error => showToast(error.message));
          } }
        ]);
    };

    document.getElementById('deleteCmdBtn').onclick = () => {
      const cmd = getActiveCommand();
      if (!cmd) return;
      openModal(
        'Удалить команду?',
        `<p style="color:var(--text-secondary);font-size:13.5px;">Команда «<b>${escapeHTML(cmd.name)}</b>» будет удалена.</p>`,
        [
          { label: 'Отмена', onClick: closeModal },
          {
            label: 'Удалить',
            cls: 'capri-btn-danger',
            onClick: () => {
              pending=pending.then(()=>api.act('commandGraphDelete',cmd.id));
              state.commands = state.commands.filter(c => c.id !== cmd.id);
              state.selectedCommandId = state.commands[0]?.id || null;
              state.selectedNodeId = null;
              closeInspector();
              resetHistoryForCommand();
              document.getElementById('cmdTitleInput').value = getActiveCommand()?.name || '';
              closeModal();
              renderSidebar();
              renderCanvas();
              showToast('Команда удалена');
            }
          }
        ]
      );
    };

    document.getElementById('exportBtn').onclick = () => {
      const payload = JSON.stringify({
        version: 1,
        assistant: 'CAPRI',
        runner: state.settings,
        commands: state.commands
      }, null, 2);

      openModal(
        'Экспорт JSON',
        `<textarea id="exportArea" class="field-textarea" style="min-height:180px;">${escapeHTML(payload)}</textarea>`,
        [
          {
            label: 'Копировать',
            onClick: () => {
              const el = document.getElementById('exportArea');
              el.select();
              try {
                navigator.clipboard?.writeText(payload).catch(() => document.execCommand('copy'));
              } catch { document.execCommand('copy'); }
              showToast('JSON скопирован');
            }
          },
          {
            label: 'Скачать .json',
            cls: 'capri-btn-mint',
            onClick: () => {
              const blob = new Blob([payload], { type: 'application/json' });
              const a = document.createElement('a');
              a.href = URL.createObjectURL(blob);
              a.download = 'capri-ai-commands.json';
              a.click();
              closeModal();
            }
          }
        ]
      );
    };

    document.getElementById('importBtn').onclick = () => {
      openModal(
        'Импорт JSON',
        `<label class="field-label">Вставьте JSON-конфигурацию</label>
         <textarea id="importArea" class="field-textarea" style="min-height:160px;" placeholder='{"commands": [...]}'></textarea>`,
        [
          { label: 'Отмена', onClick: closeModal },
          {
            label: 'Импортировать',
            cls: 'capri-btn-mint',
            onClick: () => {
              try {
                const parsed = JSON.parse(document.getElementById('importArea').value);
                const cmds = Array.isArray(parsed) ? parsed : parsed.commands;
                if (!Array.isArray(cmds) || cmds.length === 0) throw new Error('bad');
                for(const cmd of cmds){
                  if(!Array.isArray(cmd.nodes)||!Array.isArray(cmd.edges)||!cmd.nodes.every(n=>/^[a-z0-9_-]+$/i.test(n.id)&&n.data&&NODE_CATALOG.some(c=>c.items.some(i=>i.type===n.type))))throw Error();
                  cmd.id=crypto.randomUUID();cmd.enabled=false;cmd.group=cmd.group==='Без группы'?'Мои команды':String(cmd.group||'Мои команды');
                }
                state.commands = [...cmds,...state.commands];
                state.groups=[...new Set([...state.groups,...cmds.map(c=>c.group)])];
                cmds.forEach(persist);
                resetHistoryForCommand();
                state.selectedCommandId = cmds[0].id;
                saveState();
                renderSidebar();
                renderCanvas();
                closeModal();
                showToast(`Импортировано команд: ${cmds.length}`);
              } catch {
                showToast('Ошибка: некорректный JSON');
              }
            }
          }
        ]
      );
    };

    document.getElementById('sidebarPullTab').onclick = () => {
      const ws = document.getElementById('editorWorkspace');
      const collapsed = ws.classList.toggle('sidebar-collapsed');
      const icon = document.getElementById('sidebarPullIcon');
      if(!icon)return;
      icon.setAttribute('data-lucide', collapsed ? 'chevron-right' : 'chevron-left');
      if (window.lucide) lucide.createIcons();
    };

    document.getElementById('addNodesBtn').onclick = () => {
      document.getElementById('nodePalette').classList.toggle('open');
    };
    document.getElementById('closePaletteBtn').onclick = () => {
      document.getElementById('nodePalette').classList.remove('open');
    };
    document.getElementById('closeInspectorBtn').onclick = closeInspector;
    for(const category of NODE_CATALOG){
      category.items=category.items.filter(item=>!['shell'].includes(item.type));
    }
    NODE_CATALOG.push({category:'system',label:'Действия Капри',items:[
      {type:'keys',title:'Нажать клавиши',icon:'keyboard',defaultData:{key:'ctrl+t'}},
      {type:'clear',title:'Очистить буфер',icon:'clipboard',defaultData:{}},
      {type:'lock',title:'Заблокировать ПК',icon:'lock',defaultData:{}},
      {type:'unsupported',title:'Требует замены',icon:'alert-triangle',defaultData:{value:''}}
    ]});
    document.getElementById('runGraph').onclick=async()=>{
      const cmd=getActiveCommand();if(!cmd)return;
      const graph=toGraph(cmd);
      const selected=cmd.nodes.find(n=>n.id===state.selectedNodeId);
      if(selected&&findNodeMeta(selected.type).category==='trigger'){
        graph.entry=cmd.edges.find(edge=>edge.from===selected.id)?.to||'';
      }
      const result=await api.act('commandGraphRun',{graph,query:''});
      const message=result.line||result.error||'Готово';
      showToast(message);
    };
    loadState();
    canvasContainer.classList.toggle('no-grid', !state.settings.showGrid);
    buildPalette();
    resetHistoryForCommand();
    renderSidebar();
    renderCanvas();
    if (window.lucide) lucide.createIcons();
