'use strict';
const path = require('node:path');
const { app } = require('electron');
const sibling = require('./sibling');
module.exports = require('./memory-store').createMemoryStore({
  dir: () => path.join(sibling.root(), 'memory'),
  legacy: () => path.join(app.getPath('userData'), 'memory.json'),
});
