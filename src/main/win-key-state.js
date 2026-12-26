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
      getForegroundWindow: user32.func('uintptr_t __stdcall GetForegroundWindow()'),
      getClipboardSequenceNumber: user32.func('uint32 __stdcall GetClipboardSequenceNumber()'),
      keybdEvent: user32.func('void __stdcall keybd_event(uint8 vk, uint8 scan, uint32 flags, uintptr_t extra)'),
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

function foregroundWindow() {
  return Number(init()?.getForegroundWindow() || 0);
}

function clipboardSequence() {
  return init()?.getClipboardSequenceNumber() ?? null;
}

function modifiersHeld() {
  const ctx = init();
  return Boolean(ctx && [0x10, 0x11, 0x12, 0x5b, 0x5c].some(key => ctx.getAsyncKeyState(key) & 0x8000));
}

function sendKey(vk, scan, flags = 0) {
  init()?.keybdEvent(vk, scan, flags, 0);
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

module.exports = { isAvailable, foregroundWindow, clipboardSequence, modifiersHeld, sendKey, clearLatch, readDragModifiers };
