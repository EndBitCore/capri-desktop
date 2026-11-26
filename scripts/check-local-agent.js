'use strict';
// Run with Electron, not Node. The smoke task can touch only its temporary fixture.
const { app, nativeImage } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
app.setPath('userData', path.join(process.env.APPDATA, 'capri-desktop'));
app.whenReady().then(async () => {
  const brain = require('../src/main/brain');
  const llm = require('../src/main/llm');
  const config = require('../src/main/config');
  const pctools = require('../src/main/pctools');
  const { createLocalAgentHost } = require('../src/main/local-agent-host');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'capri-agent-smoke-'));
  const fixture = path.join(dir, 'hello.txt');
  let status = 1;
  try {
    console.log('MODEL', brain.pick()?.name);
    const agent = createLocalAgentHost({
      llm, brain, nativeImage, display: () => ({}), confirm: async () => false,
      onChange: state => { const task = state.tasks[0]; console.log(task.status, task.calls, task.phase, task.steps.at(-1)?.tool || ''); },
      pctools: { TOOLS: pctools.TOOLS, run: async (name, args, ctx) => {
        if (!['create_file', 'read_file', 'list_folder'].includes(name) || path.resolve(String(args.path || '')) !== fixture) return { ok: false, error: 'Smoke fixture only: use create_file or read_file at the exact supplied path.' };
        return pctools.run(name, args, ctx);
      } },
    });
    agent.start({ goal: `Создай текстовый файл ${fixture} с единственной строкой CAPRI_LOCAL_OK. Не открывай приложения. Затем прочитай этот же файл и проверь точное содержимое. Заверши задачу через finish_task.`, model: brain.pick(), config: config.load() });
    await agent.wait();
    const result = agent.snapshot().tasks[0];
    fs.writeFileSync(path.join(os.tmpdir(), 'capri-local-agent-smoke.json'), JSON.stringify(result, null, 2));
    if (result.status !== 'completed' || fs.readFileSync(fixture, 'utf8').trim() !== 'CAPRI_LOCAL_OK') throw Error(result.message);
    console.log('PASS', result.message); status = 0;
  } catch (error) { console.error('FAIL', error.message); }
  finally { brain.stop(); if (fs.existsSync(fixture)) fs.unlinkSync(fixture); fs.rmdirSync(dir); app.exit(status); }
});
