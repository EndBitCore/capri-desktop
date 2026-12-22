'use strict';

// The island and the player share one read of the active Capri tab.
function mediaRouter(browser) {
  let active = null;
  let reading = null;

  async function read() {
    const local = await browser.state().catch(() => null);
    active = local && !local.external && (local.hasMedia || local.playing)
      ? { ...local, key: 'capri' } : null;
    return active || { hasMedia: false, playing: false };
  }

  function state() {
    reading ??= read().finally(() => { reading = null; });
    return reading;
  }

  async function control(action, value, target) {
    if (!active || action === 'source') return;
    if (target && (active.sourceId !== target.sourceId ||
        (target.key && target.key !== active.key) ||
        (action !== 'volume' && active.mediaId !== target.mediaId))) {
      if (action === 'volume') throw Error('Источник звука изменился');
      return;
    }
    if (action === 'disc-boost' && !active.canBoostRate) return;
    return browser.control(action, value, active.sourceId);
  }

  return {
    state, control,
    playing: async () => Boolean((await state()).playing),
    sourceFrame: () => active ? browser.sourceFrame() : null,
    restore: () => browser.restore(),
  };
}

module.exports = { mediaRouter };
