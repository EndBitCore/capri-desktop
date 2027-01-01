'use strict';
const fs = require('node:fs');
const path = require('node:path');

// Updates are only applied on an explicit restart. Never install on app exit.
function createUpdates(app, updater, runtime = {}) {
  const resourcesPath = runtime.resourcesPath ?? process.resourcesPath;
  const defaultApp = runtime.defaultApp ?? process.defaultApp;
  const portable = runtime.portable ?? process.env.PORTABLE_EXECUTABLE_DIR;
  const exists = runtime.existsSync ?? fs.existsSync;
  // The source launcher renames electron.exe to Capri.exe. Electron can then
  // report isPackaged even though the application still lives in the checkout.
  const source = !app.isPackaged || defaultApp ||
    !resourcesPath || path.dirname(path.resolve(app.getAppPath())) !== path.resolve(resourcesPath);
  const reason = source ? 'source' : portable ? 'portable' :
    !exists(path.join(resourcesPath, 'app-update.yml')) ? 'configuration' : null;
  let state = { phase: reason ? 'unsupported' : 'idle', version: app.getVersion(), ...(reason && { reason }) };
  let pending = null;
  const set = (phase, extra = {}) => { state = { phase, version: app.getVersion(), ...extra }; };
  const snapshot = () => ({ ...state });
  const supported = () => !reason;
  if (supported()) {
    updater.autoDownload = false;
    updater.autoInstallOnAppQuit = false;
    updater.on('download-progress', p => set('downloading', { target: state.target, percent: Math.round(p.percent) }));
    updater.on('error', e => set('error', { error: e.message }));
  }
  function run(action) {
    if (!supported()) { set('unsupported', { reason }); return Promise.resolve(snapshot()); }
    if (pending) return pending;
    pending = (async () => {
      try {
        if (action === 'check' && state.phase !== 'ready') {
          set('checking');
          const result = await updater.checkForUpdates();
          const info = result?.updateInfo;
          if (!info || info.version === app.getVersion() || !result.isUpdateAvailable) {
            set('current');
          } else {
            set('downloading', { target: info.version, percent: 0 });
            await updater.downloadUpdate();
            set('ready', { target: info.version });
          }
        } else if (action === 'install' && state.phase === 'ready') {
          set('installing', { target: state.target });
          updater.quitAndInstall();
        }
      } catch (e) {
        set('error', { error: e.message });
      }
      return snapshot();
    })().finally(() => { pending = null; });
    return pending;
  }
  return { status: snapshot, run };
}
module.exports = { createUpdates };
