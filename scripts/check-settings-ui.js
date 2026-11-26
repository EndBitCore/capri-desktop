'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const root = path.resolve(__dirname, '../src/renderer');
  const fixture = path.join(root, '.settings-ui-check.html');
  let win;
  try {
    fs.writeFileSync(fixture, fs.readFileSync(path.join(root, 'mainframe.html'), 'utf8').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ''));
    win = new BrowserWindow({ width: 950, height: 760, show: false, webPreferences: { offscreen: true } });
    await win.loadFile(fixture);
    console.log('loaded settings fixture');
    const result = await win.webContents.executeJavaScript(`
      document.querySelector('.frame').classList.remove('cp-pre','glitch');
      document.querySelectorAll('.page').forEach(p => p.hidden = p.dataset.page !== 'settings');
      const labels = [['Мозг и ответы','Модель · ответы'],['Слух','Микрофон · речь'],['Экран','Зрение · экран'],['Действия','Инструменты · доступ'],['Внешний вид','Тема · движение'],['Поведение','Реакции Капри'],['Пользователь','Имя · язык'],['Загрузки','Модели · файлы'],['Все настройки','Полный список']];
      const nav = document.getElementById('settings-sections');
      nav.innerHTML='<div class="settings-sections__head"><b>НАСТРОЙКИ</b><small>PROJECT CAPRI / CONFIG</small></div>';
      labels.forEach(([label,desc],i) => { const b=document.createElement('button'); b.className=i===0?'on':''; b.innerHTML='<span class="settings-sections__index">'+String(i+1).padStart(2,'0')+'</span><span class="settings-sections__text"><b>'+label+'</b><small>'+desc+'</small></span>';nav.append(b); });
      document.querySelectorAll('.settings-content > section').forEach(sec => sec.hidden = sec.dataset.cat !== 'brain');
      document.getElementById('h-device').textContent='МОЗГ НА ЭТОМ ПК';
      document.getElementById('h-speed').textContent='Скорость ответа и нагрузка';
      document.getElementById('speed').innerHTML='<div class="radio on"><i></i><b>Базовый</b><small>Баланс скорости и подробности</small></div><div class="radio"><i></i><b>Быстрый</b><small>Короткий ответ и меньше вычислений</small></div><div class="radio"><i></i><b>Тяжёлый</b><small>Больше времени на сложные вопросы</small></div>';
      document.getElementById('h-reply').textContent='Её ответы';
      const page=document.querySelector('.page[data-page="settings"]');
      ({nav:nav.getBoundingClientRect().width, content:page.querySelector('.settings-content').getBoundingClientRect().width, overflow:page.scrollWidth-page.clientWidth});
    `);
    if (result.overflow > 2 || result.content < 300) throw Error(JSON.stringify(result));
    console.log('settings layout', JSON.stringify(result));
    await win.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
    win.webContents.invalidate();
    const output = path.join(os.tmpdir(), 'capri-settings-ui.png');
    fs.writeFileSync(output, (await win.webContents.capturePage()).toPNG());
    console.log(JSON.stringify(result), output);
    app.exit(0);
  } catch (error) { console.error(error); app.exit(1); }
  finally { if (fs.existsSync(fixture)) fs.unlinkSync(fixture); win?.destroy(); }
});
