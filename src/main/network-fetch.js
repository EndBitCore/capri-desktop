'use strict';

// Electron follows the Windows proxy/VPN settings for external HTTPS requests.
// Keep loopback/local requests on Node's fetch for predictable local-server use.
let electronFetch = null;
try {
  const electron = require('electron');
  if (typeof electron.net?.fetch === 'function') electronFetch = electron.net.fetch.bind(electron.net);
} catch { /* Node tests and scripts */ }

module.exports = (input, options) =>
  electronFetch && /^https:\/\//i.test(String(input))
    ? electronFetch(input, options)
    : globalThis.fetch(input, options);
