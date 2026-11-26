'use strict';
const {app, ipcMain, dialog, shell} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
function register({owner}) {
  const saved = path.join(app.getPath('userData'), 'zapret.json');
  let selected = '', busy = false;
  const valid = file => /^general[^\\/]*\.bat$/i.test(path.basename(file)) && fs.statSync(file).isFile();
  try { const value = JSON.parse(fs.readFileSync(saved, 'utf8')).selected; if (typeof value === 'string' && valid(value)) selected = value; } catch {}
  function state() {
    let files = [];
    try { files = fs.readdirSync(path.dirname(selected)).filter(name => /^general.*\.bat$/i.test(name)).map(name => path.join(path.dirname(selected), name)).filter(valid); } catch {}
    return {selected, files};
  }
  ipcMain.handle('zapret:action', async (event, action, input = {}) => {
    if (event.sender !== owner()?.webContents) throw Error('Недоступно');
    if (action === 'state') return state();
    if (busy) throw Error('Дождитесь завершения операции');
    busy = true;
    try {
      if (action === 'choose' || action === 'select') {
        let next;
        if (action === 'choose') {
          const picked = await dialog.showOpenDialog(owner(), {title:'Выберите general*.bat в папке Zapret', properties:['openFile'], filters:[{name:'General BAT', extensions:['bat']}]});
          if (picked.canceled) return state();
          next = picked.filePaths[0];
        } else {
          if (!state().files.includes(input.file)) throw Error('Выберите файл из списка');
          next = input.file;
        }
        if (!valid(next)) throw Error('Нужен существующий general*.bat');
        fs.mkdirSync(path.dirname(saved), {recursive:true});
        fs.writeFileSync(saved, JSON.stringify({selected:next}));
        selected = next;
      } else if (action === 'start') {
        if (!selected || !valid(selected)) throw Error('Сначала выберите general*.bat');
        const error = await shell.openPath(selected);
        if (error) throw Error(error);
      } else if (action === 'folder') {
        if (!selected) throw Error('Сначала выберите general*.bat');
        shell.showItemInFolder(selected);
      } else throw Error('Неизвестная операция');
      return state();
    } finally { busy = false; }
  });
}
module.exports = {register};
