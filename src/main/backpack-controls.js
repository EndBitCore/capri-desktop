'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { app, BrowserWindow, dialog, shell } = require('electron');

async function chooseRoot(backpack, owner = BrowserWindow.getFocusedWindow()) {
  const current = backpack.root();
  const lang = require('./config').load().lang;
  const ru = lang === 'ru' || ((!lang || lang === 'auto') && app.getLocale().startsWith('ru'));
  const options = {
    title: ru ? 'Выбрать место для Capri-chip' : 'Choose where to store Capri-chip',
    defaultPath: path.dirname(current),
    properties: ['openDirectory', 'createDirectory'],
  };
  const selected = owner ? await dialog.showOpenDialog(owner, options) : await dialog.showOpenDialog(options);
  if (selected.canceled || !selected.filePaths[0]) return;
  const folder = path.resolve(selected.filePaths[0]);
  const root = path.basename(folder).toLowerCase() === 'capri-chip' ? folder : path.join(folder, 'Capri-chip');
  await backpack.setRoot(root);
}

async function openRoot(backpack) {
  const root = backpack.root();
  await fs.mkdir(root, { recursive: true });
  const error = await shell.openPath(root);
  if (error) throw Error(error);
}

module.exports = { chooseRoot, openRoot };
