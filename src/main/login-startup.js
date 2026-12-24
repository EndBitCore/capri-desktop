'use strict';

const path = require('node:path');
const sameWindowsPath = (a, b) => path.win32.normalize(a).toLowerCase() === path.win32.normalize(b).toLowerCase();

function createLoginStartup(app, { platform, defaultApp, executable, root }) {
  const sourceLaunch = platform === 'win32' && (defaultApp || !app.isPackaged);
  const options = sourceLaunch ? { path: executable, args: [`"${root}"`], name: 'capri.desktop' } : {};
  const status = () => app.getLoginItemSettings(options);
  const sourceItem = () => status().launchItems?.find(item =>
    item.scope === 'user' && item.name === options.name && sameWindowsPath(item.path, executable));

  function set(enabled) {
    app.setLoginItemSettings({ ...options, openAtLogin: enabled });
  }

  return {
    enabled() {
      if (!sourceLaunch) return status().openAtLogin;
      const item = sourceItem();
      return Boolean(item?.enabled && item.args.length === 1 && sameWindowsPath(item.args[0], root));
    },
    set,
    repair() {
      if (!sourceLaunch) return;
      const item = sourceItem();
      // Older versions could register the renamed Electron runtime without its app path.
      if (item && (!item.args.length ||
          (item.args.length > 1 && sameWindowsPath(item.args.join(' '), root)))) {
        app.setLoginItemSettings({ ...options, openAtLogin: true, enabled: item.enabled });
      }
    },
  };
}

module.exports = { createLoginStartup };
