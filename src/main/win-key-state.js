'use strict';

const VK_LBUTTON = 0x01;
const VK_RBUTTON = 0x02;
const VK_CONTROL = 0x11;
const VK_ESCAPE = 0x1B;
const SM_SWAPBUTTON = 23;

let api = null;
let initFailed = false;

function init() {
  if (api) return api;
  if (initFailed || process.platform !== 'win32') return null;
  try {
    const koffi = require('koffi');
    const user32 = koffi.load('user32.dll');
    api = {
      getAsyncKeyState: user32.func('int16 __stdcall GetAsyncKeyState(int32 vKey)'),
      getSystemMetrics: user32.func('int32 __stdcall GetSystemMetrics(int32 nIndex)'),
    };
    return api;
  } catch {
    initFailed = true;
    return null;
  }
}

function buttons() {
  const ctx = init();
  const swapped = Boolean(ctx && ctx.getSystemMetrics(SM_SWAPBUTTON));
  return {
    primaryVk: swapped ? VK_RBUTTON : VK_LBUTTON,
    cancelVk: swapped ? VK_LBUTTON : VK_RBUTTON,
  };
}

function isAvailable() {
  return Boolean(init());
}

function clearLatch() {
  const ctx = init();
  if (!ctx) return;
  const { cancelVk } = buttons();
  ctx.getAsyncKeyState(VK_ESCAPE);
  ctx.getAsyncKeyState(cancelVk);
}

function readDragModifiers() {
  const ctx = init();
  if (!ctx) return { escPressed: false, rmbPressed: false, ctrlHeld: false, lmbDown: false };
  const { primaryVk, cancelVk } = buttons();
  return {
    escPressed: (ctx.getAsyncKeyState(VK_ESCAPE) & 0x8001) !== 0,
    rmbPressed: (ctx.getAsyncKeyState(cancelVk) & 0x8001) !== 0,
    ctrlHeld: (ctx.getAsyncKeyState(VK_CONTROL) & 0x8000) !== 0,
    lmbDown: (ctx.getAsyncKeyState(primaryVk) & 0x8000) !== 0,
  };
}

module.exports = { isAvailable, clearLatch, readDragModifiers };
