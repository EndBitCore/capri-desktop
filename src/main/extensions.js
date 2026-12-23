'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const vm = require('node:vm');
const { WORKFLOWS, workflowPrompt } = require('./builtin-workflows');

// Built-in specialists are tool groups, not permanently running models/processes.
const GROUPS = {
  files: { name: 'Файлы и документы', tools: ['find_files','open_path','read_file','list_folder','create_file','edit_file','append_to_file','create_document','make_folder','move_file','copy_file','delete_file','recycle_bin','check_code','inspect_file'] },
  desktop: { name: 'Приложения и окна', tools: ['open_app','close_app','kill_process','list_open_apps','desktop_context','window','open_settings','type_text','press_keys','click_on','mouse','use_pc','scroll_page','read_screen','look_at_screen','look_at_image','look_at_clipboard_image','get_selected_text','replace_selected_text','read_clipboard','set_clipboard','screenshot','play_game'] },
  system: { name: 'Диагностика и ремонт', tools: ['system_info','diagnose_pc','fix_pc','run_command','install_app','list_installed_apps','uninstall_app','open_installed_apps','dark_mode','power','radio','local_network'] },
  web: { name: 'Интернет', tools: ['open_website','search_internet','read_webpage','web_search','find_image_online','identify_anime'] },
  media: { name: 'Звук и музыка', tools: ['play_music','media_control','set_volume','set_mic','recall_heard','meeting_context'] },
  memory: { name: 'Память и напоминания', tools: ['list_notes','read_note','save_note','delete_note','remind','remember','call_me','recall_conversation'] },
};
const BUILTIN_SKILLS = [
  { id: 'pc-repair', name: 'Диагностика без догадок', description: 'Неполадки компьютера, сети или звука.', text: 'Inspect capabilities and diagnose_pc before changing settings. Explain the observed fault. Ask before fixes or installation. Verify with the same diagnostic after a fix. Never claim a cause from symptoms alone.' },
  { id: 'hearing-setup', name: 'Настройка слуха', description: 'Не слышит голос, отсутствует распознавание речи.', text: 'Call agent_capabilities. If the local hearing model is missing, explain GigaAM v3 for Russian speech (about 232 MB), then install_capability(component="hearing"); it requests confirmation itself. If installed, diagnose audio/devices and offer microphone settings. Do not install Whisper or Python when the built-in local recognizer is available. Verify readiness afterwards, never pretend to have tested live speech without a real recording.' },
  { id: 'file-work', name: 'Работа с документами', description: 'Создать, изменить или упорядочить файлы.', text: 'Find exact paths first. Read before editing. Preserve originals unless the user explicitly requested replacement. Check the saved file contents, not merely its existence. Use the Recycle Bin for ordinary deletion.' },
];
const validId = id => /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id);
const plain = text => String(text || '').replace(/[\r\n]+/g, ' ').slice(0, 350);
const readSmall=(file,max)=>{if(fs.statSync(file).size>max)throw Error(`Файл слишком большой: ${path.basename(file)} (лимит ${max} байт).`);return fs.readFileSync(file,'utf8');};
function validatePlugin(manifest,id) {
  if(!validId(id)||id.length>24||manifest.id!==id||JSON.stringify(manifest).length>64000)throw Error('Неверный ID или слишком большой манифест. ID: до 24 латинских символов.');
  if(!Array.isArray(manifest.command)||!manifest.command.length||manifest.command.length>20||manifest.command.some(x=>typeof x!=='string'||x.length>2000))throw Error('Нужен command — массив исполняемого файла и аргументов.');
  if(!Array.isArray(manifest.tools)||!manifest.tools.length||manifest.tools.length>12)throw Error('Нужно от 1 до 12 инструментов.');
  const names=new Set();for(const tool of manifest.tools){if(!validId(tool.name)||tool.name.length>24||names.has(tool.name)||!tool.description||tool.parameters?.type!=='object'||JSON.stringify(tool.parameters).length>4000)throw Error('Неверная или повторяющаяся схема инструмента.');names.add(tool.name);}
  return manifest;
}

class Extensions {
  constructor(root) { this.root = path.resolve(root); this.stateFile = path.join(this.root, 'extensions.json'); }
  settings() { try { return JSON.parse(fs.readFileSync(this.stateFile, 'utf8')); } catch { return {}; } }
  enabled(kind, id) { return this.settings()[`${kind}:${id}`] !== false; }
  workflowPrompt(goal, messages) { return workflowPrompt(this, goal, messages); }
  toggle(kind, id, enabled) {
    if (!['skill','plugin'].includes(kind) || !validId(id)) throw Error('Неверное расширение.');
    const settings = this.settings(); settings[`${kind}:${id}`] = Boolean(enabled);
    fs.mkdirSync(this.root, { recursive: true }); fs.writeFileSync(this.stateFile, JSON.stringify(settings, null, 2));
    return this.list();
  }
  dirs(kind) { try { return fs.readdirSync(path.join(this.root, kind), { withFileTypes: true }).filter(d => d.isDirectory()).map(d => d.name); } catch { return []; } }
  // A skill can be a folder with SKILL.md or a single Markdown file dropped straight into the folder: both are picked up
  // at launch, so putting a file there actually works instead of silently doing nothing.
  skillEntry(id) {
    if (!validId(id)) return '';
    const folder = path.join(this.root, 'skills', id, 'SKILL.md');
    if (fs.existsSync(folder)) return folder;
    const single = path.join(this.root, 'skills', `${id}.md`);
    return fs.existsSync(single) ? single : '';
  }
  skillIds() {
    const ids = new Set(this.dirs('skills'));
    try { for (const item of fs.readdirSync(path.join(this.root, 'skills'), { withFileTypes: true })) if (!item.isDirectory() && /\.md$/i.test(item.name)) ids.add(item.name.replace(/\.md$/i, '')); } catch { /* empty */ }
    return [...ids].filter(id => this.skillEntry(id));
  }
  skill(id) {
    const builtin = BUILTIN_SKILLS.find(s => s.id === id);
    if (builtin) return { ...builtin, builtin: true };
    if (!validId(id)) throw Error('Неверный ID скилла.');
    const text = readSmall(this.skillEntry(id), 16000);
    const title = /^name:\s*['"]?(.+?)['"]?\s*$/m.exec(text)?.[1] || /^#\s+(.+)$/m.exec(text)?.[1] || id;
    const description = /^description:\s*(.+)$/m.exec(text)?.[1] || 'Пользовательские инструкции для задач';
    return { id, name: plain(title), description: plain(description), text, builtin: false };
  }
  manifest(id) {
    if (!validId(id)) throw Error('Неверный ID плагина.');
    const dir = path.join(this.root, 'plugins', id);
    const manifest = validatePlugin(JSON.parse(readSmall(path.join(dir, 'capri-plugin.json'),64000)),id);
    if (manifest.id !== id || !Array.isArray(manifest.command) || !manifest.command.length || manifest.command.length > 20 || manifest.command.some(x => typeof x !== 'string' || x.length > 2000)) throw Error('Плагин: нужны id и command (массив аргументов).');
    if (!Array.isArray(manifest.tools) || !manifest.tools.length || manifest.tools.length > 12) throw Error('Плагин: требуется от 1 до 12 инструментов.');
    for (const tool of manifest.tools) if (!validId(tool.name) || !tool.description || tool.parameters?.type !== 'object') throw Error('Инструмент: name, description и parameters.type=object обязательны.');
    return { ...manifest, dir };
  }
  list() {
    const errors = [];
    try {
      for (const entry of fs.readdirSync(path.join(this.root,'plugins'),{withFileTypes:true})) {
        if (entry.isFile() && /\.(?:js|json|capri)$/i.test(entry.name)) errors.push(`${entry.name}: нужен плагин в отдельной папке с capri-plugin.json; выберите папку при импорте.`);
      }
    } catch { /* Папка плагинов ещё не создана. */ }
    const skills = BUILTIN_SKILLS.map(s => ({ ...s, text: undefined, builtin: true }));
    for (const id of this.skillIds()) try { const s = this.skill(id); delete s.text; skills.push(s); } catch (e) { errors.push(`${id}: ${e.message}`); }
    const plugins = Object.entries(GROUPS).map(([id, group]) => ({ id, name: group.name, description: `${group.tools.length} встроенных инструментов`, builtin: true, tools: group.tools }));
    plugins.push(...WORKFLOWS.map(({id,name,description}) => ({id,name,description,builtin:true,workflow:true,tools:[]})));
    for (const id of this.dirs('plugins')) try { const p = this.manifest(id); plugins.push({ id, name: plain(p.name || id), description: plain(p.description), builtin: false, tools: p.tools.map(t => t.name), view: this.view(id) !== null, viewSize: {width:Math.max(280,Math.min(1100,Number(p.viewSize?.width)||600)),height:Math.max(180,Math.min(900,Number(p.viewSize?.height)||520))} }); } catch (e) { errors.push(`${id}: ${e.message}`); }
    return { root: this.root, skills: skills.map(s => ({ ...s, enabled: this.enabled('skill', s.id) })), plugins: plugins.map(p => ({ ...p, enabled: this.enabled('plugin', p.id) })), errors };
  }
  view(id) {
    const p = this.manifest(id);
    if (!p.view) return null;
    if (typeof p.view !== 'string' || !/^[a-z0-9_-]+\.html$/i.test(p.view)) throw Error('Интерфейс плагина: требуется HTML-файл в папке плагина.');
    const file = path.join(p.dir, p.view);
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024 * 1024) throw Error('Интерфейс плагина недоступен или слишком большой.');
    return file;
  }
  tools(all) {
    const disabled = new Set(Object.entries(GROUPS).filter(([id]) => !this.enabled('plugin', id)).flatMap(([,g]) => g.tools));
    const result = all.filter(t => !disabled.has(t.function.name));
    for (const id of this.dirs('plugins')) if (this.enabled('plugin', id)) try {
      const p = this.manifest(id);
      for (const tool of p.tools) result.push({ type: 'function', function: { name: `ext_${id}_${tool.name}`, description: `${plain(p.name || id)}: ${plain(tool.description)}`, parameters: tool.parameters } });
    } catch { /* invalid plugins are shown in the registry */ }
    return result;
  }
  command(id, tool) {
    if (!validId(id) || !this.enabled('plugin', id)) throw Error('Плагин не найден или выключен.');
    const plugin = this.manifest(id);
    const name = tool || (plugin.tools.length === 1 ? plugin.tools[0].name : '');
    if (!plugin.tools.some(item => item.name === name)) throw Error(`Укажите инструмент: ${plugin.tools.map(item => item.name).join(', ')}.`);
    return { name: `ext_${id}_${name}`, plugin: plugin.name || id, tool: name };
  }
  examples() {
    const dir=path.join(this.root,'examples');const plugin=path.join(dir,'hello-plugin');fs.mkdirSync(plugin,{recursive:true});
    const manifest={id:'hello',name:'Пример плагина',description:'Возвращает приветствие. Не меняет файлы.',command:['node','index.js'],tools:[{name:'greet',description:'Say hello to a name',parameters:{type:'object',properties:{name:{type:'string'}},required:['name']}}]};
    const examples=[['SKILL.md','---\nname: Мой помощник\ndescription: Помогает составлять план дня\n---\n# План дня\nУточни приоритеты. Предложи короткий план. Сохраняй файл только по просьбе пользователя.\n'],['README.txt','Импортируйте SKILL.md как скилл, hello-plugin — как папку плагина.\nПосле импорта включите расширение в настройках. Плагин получает JSON {tool,arguments} в stdin и должен вывести один JSON в stdout. console.log для отладки используйте только в stderr. Команда node использует встроенный runtime Capri; Python и другие программы должны уже быть установлены. Новые запросы используют обновлённый список; текущая задача сохраняет свои инструменты.\n']];
    for(const [name,text] of examples)if(!fs.existsSync(path.join(dir,name)))fs.writeFileSync(path.join(dir,name),text);
    if(!fs.existsSync(path.join(plugin,'capri-plugin.json')))fs.writeFileSync(path.join(plugin,'capri-plugin.json'),JSON.stringify(manifest,null,2));
    if(!fs.existsSync(path.join(plugin,'index.js')))fs.writeFileSync(path.join(plugin,'index.js'),"let text='';process.stdin.setEncoding('utf8');process.stdin.on('data',part=>text+=part);process.stdin.on('end',()=>{const request=JSON.parse(text);process.stdout.write(JSON.stringify({ok:true,text:'Привет, '+String(request.arguments.name||'друг')+'!'}));});\n");
    return dir;
  }
  create(kind, name, description, options = {}) {
    if (!['skill', 'plugin'].includes(kind)) throw Error('Неверный тип расширения.');
    const title = plain(String(name || '').trim()).slice(0, 80);
    const detail = plain(String(description || '').trim()).slice(0, 2000);
    if (!title || !detail) throw Error('Укажите название и описание.');
    const instructions = String(options.instructions || '').trim();
    const code = String(options.code || '').trim();
    if (instructions.length > 12000 || code.length > 32000) throw Error('Расширение слишком большое.');
    if (kind === 'plugin' && code) new vm.Script(code, { filename: 'index.js' });
    const prefix = kind === 'skill' ? 'skill' : 'plugin';
    const id = `${prefix}-${Date.now().toString(36)}`;
    const dir = path.join(this.root, kind === 'skill' ? 'skills' : 'plugins', id);
    const manifest = kind === 'plugin' ? { id, name: title, description: detail.slice(0, 200), command: ['node', 'index.js'], tools: [{ name: String(options.toolName || 'run').trim().toLowerCase(), description: detail.slice(0, 200), parameters: options.parameters || { type: 'object', properties: { text: { type: 'string' } } } }] } : null;
    if (manifest) validatePlugin(manifest, id);
    fs.mkdirSync(dir, { recursive: true });
    if (kind === 'skill') {
      fs.writeFileSync(path.join(dir, 'SKILL.md'), `---\nname: ${title}\ndescription: ${detail.slice(0, 200)}\n---\n# ${title}\n\n${instructions || detail}\n`);
    } else {
      fs.writeFileSync(path.join(dir, 'capri-plugin.json'), JSON.stringify(manifest, null, 2));
      fs.writeFileSync(path.join(dir, 'index.js'), code || "let input=''; process.stdin.setEncoding('utf8'); process.stdin.on('data', x => input += x); process.stdin.on('end', () => { const request = JSON.parse(input); process.stdout.write(JSON.stringify({ ok: true, text: String(request.arguments?.text || '') })); });\n");
    }
    this.toggle(kind, id, false);
    return { id, dir, state: this.list() };
  }
  async run(name, args, { confirm, signal }) {
    let plugin, tool;
    for (const id of this.dirs('plugins')) if (this.enabled('plugin', id)) {
      const p = this.manifest(id); const found = p.tools.find(t => `ext_${id}_${t.name}` === name);
      if (found) { plugin = p; tool = found; break; }
    }
    if (!plugin) return { ok: false, error: 'Плагин отключён или не найден.' };
    if (!(await confirm({ kind: 'plugin', text: `${plugin.name || plugin.id}: ${tool.name}`, why: JSON.stringify(args).slice(0, 1200) }))) return { ok: false, declined: true, error: 'the user said no' };
    signal?.throwIfAborted();
    return new Promise(resolve => {
      const [exe, ...argv] = plugin.command;
      const env = Object.fromEntries(['SystemRoot','WINDIR','PATH','PATHEXT','TEMP','TMP','USERPROFILE','APPDATA','LOCALAPPDATA'].filter(k => process.env[k]).map(k => [k, process.env[k]]));
      const child = spawn(exe === 'node' ? process.execPath : exe, argv, { cwd: plugin.dir, shell: false, windowsHide: true, env: { ...env, ...(exe === 'node' && { ELECTRON_RUN_AS_NODE: '1' }) }, stdio: ['pipe','pipe','pipe'] });
      let out = '', err = '', done = false;
      const end = result => { if (done) return; done = true; clearTimeout(timer); signal?.removeEventListener('abort', cancel); resolve(result); };
      const cancel = () => { child.kill(); end({ ok: false, stopped: true, error: 'Плагин остановлен.' }); };
      const timer = setTimeout(() => { child.kill(); end({ ok: false, error: 'Плагин превысил лимит 30 секунд.' }); }, 30000);
      signal?.addEventListener('abort', cancel, { once: true });
      child.on('error', e => end({ ok: false, error: e.message }));
      child.stdout.on('data', chunk => { out += chunk; if (out.length > 100000) { child.kill(); end({ ok: false, error: 'Слишком большой ответ плагина.' }); } });
      child.stderr.on('data', chunk => { err = (err + chunk).slice(-1200); });
      child.stdin.on('error', () => {});
      child.stdin.end(JSON.stringify({ tool: tool.name, arguments: args }) + '\n');
      child.on('close', code => { try { if (code !== 0) throw Error(err || `exit ${code}`); end(JSON.parse(out)); } catch (e) { end({ ok: false, error: `Плагин: ${e.message}` }); } });
      if (signal?.aborted) cancel();
    });
  }
  import(kind, source) {
    if (!['skill','plugin'].includes(kind)) throw Error('Неверный тип.');
    const stat = fs.lstatSync(source); if (stat.isSymbolicLink()) throw Error('Ссылки не импортируются.');
    const dir = stat.isDirectory() ? source : path.dirname(source);
    let foreignManifest=null,mcpServers=null;
    let bundledSkills = [];
    // Claude and Codex packages share SKILL.md; import their skills without executing hooks.
    if (kind === 'plugin' && !fs.existsSync(path.join(dir,'capri-plugin.json'))) {
      const metadata=['.claude-plugin','.codex-plugin'].map(name=>path.join(dir,name,'plugin.json')).find(file=>fs.existsSync(file));
      if (!metadata) {
        if(fs.existsSync(path.join(dir,'SKILL.md')))return this.import('skill',dir);
        throw Error('Не найден capri-plugin.json, .claude-plugin/plugin.json или .codex-plugin/plugin.json.');
      }
      const manifest=JSON.parse(readSmall(metadata,64000));
      if(manifest.skills && manifest.skills!=='./skills' && manifest.skills!=='skills')throw Error('Нестандартный путь skills: импортируйте папку SKILL.md отдельно.');
      if(manifest.hooks || fs.existsSync(path.join(dir,'hooks')))throw Error('Hooks Claude/Codex пока не поддерживаются. Импортируйте навыки или MCP отдельно.');
      const mcpFile=path.join(dir,'.mcp.json');
      const rawMcp=fs.existsSync(mcpFile)?JSON.parse(readSmall(mcpFile,64000)):manifest.mcpServers;
      mcpServers=rawMcp?.mcpServers||rawMcp;
      if(mcpServers){
        const names=Object.keys(mcpServers);
        if(!names.length||names.length>20)throw Error('Нужен от 1 до 20 MCP-серверов');
        for(const server of Object.values(mcpServers))if(typeof server.command!=='string'||server.url||!Array.isArray(server.args||[])||(server.args||[]).some(x=>typeof x!=='string'))throw Error('MCP: поддерживается stdio command/args; HTTP/OAuth пока не поддерживаются.');
        const id=String(manifest.name||path.basename(dir)).toLowerCase().replace(/[^a-z0-9_-]/g,'-').slice(0,24);
        foreignManifest={id,name:manifest.name||id,description:manifest.description||'MCP tools (stdio)',command:['node',path.join(__dirname,'mcp-plugin.js')],tools:[
          {name:'list_tools',description:'List MCP tool names and input schemas before calling a tool. Follow nextCursor for more tools.',parameters:{type:'object',properties:{server:{type:'string',enum:names},cursor:{type:'string'}},required:['server']}},
          {name:'call_tool',description:'Call an MCP tool using its name and arguments from list_tools.',parameters:{type:'object',properties:{server:{type:'string',enum:names},name:{type:'string'},arguments:{type:'object'}},required:['server','name','arguments']}}
        ]};
      }
      const skillsDir=path.join(dir,'skills');
      if (fs.existsSync(skillsDir)) {
        if (fs.lstatSync(skillsDir).isSymbolicLink()) throw Error('Ссылки не импортируются.');
        bundledSkills = fs.readdirSync(skillsDir, { withFileTypes: true })
          .filter(entry => entry.isDirectory())
          .map(entry => path.join(skillsDir, entry.name))
          .filter(folder => fs.existsSync(path.join(folder, 'SKILL.md')));
      }
      if (!foreignManifest) {
        if (!bundledSkills.length) throw Error('В пакете нет совместимых skills/SKILL.md. Команды и интеграции этого формата пока не поддерживаются.');
        this.importBundledSkills(bundledSkills);
        return this.list();
      }
    }
    let id;
    if (kind === 'plugin') { const p = foreignManifest || JSON.parse(readSmall(path.join(dir, 'capri-plugin.json'),64000)); id = p.id; }
    else {
      const text=readSmall(stat.isDirectory()?path.join(dir,'SKILL.md'):source,16000);
      const title=/^name:\s*['"]?(.+?)['"]?\s*$/m.exec(text)?.[1];
      id=(title||path.basename(stat.isDirectory()||/^skill\.md$/i.test(path.basename(source))?dir:source,'.md')).toLowerCase().replace(/[^a-z0-9_-]/g,'-').replace(/^-+|-+$/g,'').slice(0,64)||`skill-${Date.now()}`;
    }
    if (!validId(id) || GROUPS[id] || BUILTIN_SKILLS.some(s => s.id === id) || WORKFLOWS.some(p => p.id === id)) throw Error('Неверный или занятый ID.');
    const dest = path.join(this.root, kind === 'skill' ? 'skills' : 'plugins', id);
    if (fs.existsSync(dest)) throw Error('Такой ID уже установлен. Удалите старую версию через папку расширений.');
    const entries = []; let bytes = 0;
    const scan = (at, rel = '') => { for (const item of fs.readdirSync(at, { withFileTypes: true })) {
      if (['.git','node_modules','__pycache__'].includes(item.name)) continue;
      const absolute = path.join(at, item.name), relative = path.join(rel, item.name); const st = fs.lstatSync(absolute);
      if (st.isSymbolicLink()) throw Error('Ссылки не импортируются.');
      if (st.isDirectory()) scan(absolute, relative);
      else { bytes += st.size; entries.push([absolute, relative]); if (bytes > 20 * 1024 * 1024 || entries.length > 200) throw Error('Лимит пакета: 20 МБ и 200 файлов.'); }
    } };
    if (kind === 'skill' && !stat.isDirectory()) { if (stat.size > 16000) throw Error('SKILL.md: максимум 16000 байт.'); entries.push([source,'SKILL.md']); }
    else scan(dir);
    if (!foreignManifest && !entries.some(([,rel]) => rel === (kind === 'skill' ? 'SKILL.md' : 'capri-plugin.json'))) throw Error('Не найден SKILL.md или capri-plugin.json.');
    // Validate before copying; nothing is executed on import.
    if (kind === 'plugin') validatePlugin(foreignManifest || JSON.parse(readSmall(path.join(dir,'capri-plugin.json'),64000)),id);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.mkdirSync(dest);
    try {
      for (const [file, rel] of entries) { const target = path.join(dest,rel); fs.mkdirSync(path.dirname(target),{recursive:true}); fs.copyFileSync(file,target); }
      if(foreignManifest){fs.writeFileSync(path.join(dest,'capri-plugin.json'),JSON.stringify(foreignManifest,null,2));fs.writeFileSync(path.join(dest,'mcp-config.json'),JSON.stringify(mcpServers,null,2));}
      this.toggle(kind,id,false);
      if (bundledSkills.length) this.importBundledSkills(bundledSkills);
    } catch (error) {
      fs.rmSync(dest, { recursive: true, force: true });
      throw error;
    }
    return this.list();
  }
  importBundledSkills(folders) {
    const root = path.resolve(this.root, 'skills');
    const existing = new Set(this.skillIds());
    try {
      for (const folder of folders) this.import('skill', folder);
    } catch (error) {
      for (const id of this.skillIds()) {
        if (existing.has(id)) continue;
        const target = path.resolve(root, id);
        if (path.dirname(target) !== root) throw Error('Неверный путь отката импорта.');
        fs.rmSync(target, { recursive: true, force: true });
      }
      throw error;
    }
  }
}
module.exports = { Extensions, GROUPS, BUILTIN_SKILLS };
