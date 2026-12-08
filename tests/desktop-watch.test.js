'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');

const source = fs.readFileSync(require.resolve('../src/main/desktop-watch'), 'utf8');
const watch = /const WATCH = `([\s\S]*?)`;/u.exec(source)?.[1];
assert.ok(watch, 'embedded Windows watcher source is present');

test('non-Explorer windows are rejected before UI Automation', () => {
  const start = watch.indexOf('static bool IsFile(P p)');
  const end = watch.indexOf('\n  public static void Run()', start);
  const isFile = watch.slice(start, end);
  const automation = isFile.indexOf('AutomationElement.FromPoint');
  assert.ok(isFile.indexOf('WindowFromPoint(p)') >= 0);
  assert.ok(isFile.indexOf('GetAncestor(WindowFromPoint(p), (uint)GetAncestorFlags.Root)') >= 0);
  assert.ok(isFile.indexOf('GetWindowThreadProcessId(root, out processId)') >= 0);
  assert.ok(isFile.indexOf('ProcessName.Equals("explorer"') >= 0);
  assert.ok(automation > isFile.indexOf('ProcessName.Equals("explorer"'));
});

test('file hit-testing waits for a modified drag threshold and runs once per press', () => {
  const press = /if \(lb && !down\) \{([\s\S]*?)\n      \}/u.exec(watch)?.[1];
  assert.ok(press);
  assert.doesNotMatch(press, /IsFile\s*\(/);
  assert.match(press, /fileChecked = false/);

  const gesture = /else if \(lb && down && !armed && \(ct \|\| sp\)[\s\S]*?\n      \}/u.exec(watch)?.[0];
  assert.ok(gesture);
  assert.match(gesture, /!fileChecked/);
  assert.match(gesture, /fileChecked = true; file = IsFile\(new P \{ X = sx, Y = sy \}\)/);
  assert.match(gesture, /if \(file\) \{ armed = true/);
});

test('Ctrl and Space remain live modifiers, including when pressed after mouse down', () => {
  const gesture = /else if \(lb && down && !armed && \(ct \|\| sp\)/u.exec(watch)?.[0];
  assert.ok(gesture);
  assert.match(watch, /bool lb = .*ct = \(GetAsyncKeyState\(0x11\).*sp = \(GetAsyncKeyState\(0x20\)/);
  assert.match(watch, /\(sp \? "space" : "ctrl"\)/);
});
