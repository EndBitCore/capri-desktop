'use strict';

const fs = require('node:fs');
const path = require('node:path');
let compiled;
function loadEngine() {
  try {
    compiled ??= new WebAssembly.Module(fs.readFileSync(path.join(__dirname, 'commands.wasm')));
    return new WebAssembly.Instance(compiled).exports;
  } catch (error) {
    console.warn('Command index unavailable, using JS matching', error.message);
    return null;
  }
}

function compile(routes, engine) {
  if (!routes.length) return () => null;
  if (engine === undefined) engine = loadEngine();
  function write(text) {
    const bytes = Buffer.from(text);
    const ptr = engine.buffer(bytes.length);
    new Uint8Array(engine.memory.buffer, ptr, bytes.length).set(bytes);
  }
  if (engine) {
    routes.forEach(({prefix, channel, query}, index) => {
      write(prefix);
      engine.register(index + 1, channel, query);
    });
  }
  return (text, voice = false, exactOnly = false) => {
    const input = text.trim().replace(/^(?:(?:капри|capri|пожалуйста)[,\s]+)+/iu, '')
      .replace(/[,!.?]+$/u, '').trim().replace(/\s+/gu, ' ');
    if (!input) return null;
    const lower = input.toLowerCase();
    let route;
    if (engine) {
      write(lower);
      route = routes[engine.lookup(Boolean(voice), exactOnly) - 1];
    } else {
      for (const query of exactOnly ? [false] : [false, true]) {
        for (const fallback of [false, true]) {
          route = routes.find(r => r.query === query &&
            (r.channel !== 2 && r.channel !== Number(Boolean(voice))) === fallback &&
            (query ? lower.startsWith(r.prefix + ' ') : lower === r.prefix));
          if (route) break;
        }
        if (route) break;
      }
    }
    if (!route) return null;
    const result = {query:route.query ? input.split(' ').slice(route.words).join(' ') : ''};
    if (route.entry) result.entry = route.entry;
    return {graph:route.graph, input:result};
  };
}

module.exports = {compile};
