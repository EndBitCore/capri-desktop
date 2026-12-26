'use strict';
const { app, BrowserWindow, net, protocol, screen } = require('electron');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
const selection = require('../src/main/selection-translate');
const result = require('../src/main/text-result');
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
app.disableHardwareAcceleration();
app.commandLine.appendSwitch('force-renderer-accessibility');
app.on('window-all-closed', () => {});
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'capri-selection-translate-')));
protocol.registerSchemesAsPrivileged([{ scheme:'capri', privileges:{standard:true,secure:true,supportFetchAPI:true} }]);
app.whenReady().then(async () => {
  const project = path.resolve(__dirname, '..');
  protocol.handle('capri', request => net.fetch(pathToFileURL(path.join(project, decodeURIComponent(new URL(request.url).pathname))).href));
  if (process.argv.includes('--edit-field')) {
    app.setAccessibilitySupportEnabled(true);
    const fixture = new BrowserWindow({width:500,height:240,show:true});
    const pctools = require('../src/main/pctools');
    const textfix = require('../src/main/textfix');
    const source = 'ghbdtn';
    await fixture.loadURL('data:text/html,<input value="ghbdtn">');
    // Scope UI Automation to the fixture even when another app owns foreground focus.
    const hwnd = Number(fixture.getNativeWindowHandle().readBigUInt64LE());
    const apps = require('../src/main/apps');
    const run = apps.powershell;
    apps.powershell = (script, ...args) => run(script.replace(
      '$focused = [System.Windows.Automation.AutomationElement]::FocusedElement',
      `$root = [System.Windows.Automation.AutomationElement]::FromHandle([IntPtr]${hwnd})
       $edit = [System.Windows.Automation.PropertyCondition]::new([System.Windows.Automation.AutomationElement]::ControlTypeProperty, [System.Windows.Automation.ControlType]::Edit)
       $focused = $root.FindFirst([System.Windows.Automation.TreeScope]::Descendants, $edit)`), ...args);
    await fixture.webContents.executeJavaScript("document.querySelector('input').focus();document.querySelector('input').setSelectionRange(1,1)");
    await wait(450);
    const selection = await pctools.selectionBounds(undefined, false, {readText:true,copiedText:source});
    assert.ok(selection?.text === source);
    assert.equal(selection.editable, true);
    assert.ok(selection.controlId);
    await fixture.webContents.executeJavaScript("document.querySelector('input').select()");
    await wait(150);
    let effect;
    textfix.init({
      thoughts:{add(){}}, onReplace: bounds => { effect = bounds; },
      pctools: {
        foreground: async () => hwnd, selectionBounds: pctools.selectionBounds,
        grabSelection: async () => ({ok:true,text:await fixture.webContents.executeJavaScript(
          "document.activeElement.value.slice(document.activeElement.selectionStart, document.activeElement.selectionEnd)")}),
        async replaceSelectedText(text, target) {
          assert.equal(target.hwnd, hwnd);
          assert.equal(target.controlId,selection.controlId);
          assert.equal(target.sourceText,source);
          await fixture.webContents.insertText(text);
          return {ok:true};
        },
      },
    });
    const result = await textfix.direct({mode:'layout',sourceWindow:hwnd,presentation:'editor'});
    assert.equal(result.changed, true, result.error);
    assert.equal(await fixture.webContents.executeJavaScript("document.querySelector('input').value"), 'привет');
    assert.ok(effect?.width > 0);
    require('../src/main/apps').stopPowershell();
    fixture.close();
    console.log('Windows selection, layout replacement via insertText and effect bounds passed.');
    return app.exit(0);
  }
  if (process.argv.includes('--uia')) {
    const fixture = new BrowserWindow({width:500,height:300,x:150,y:150,show:true});
    await fixture.loadURL('data:text/html,<html><body><p id="article">This is a selected article sentence.</p></body></html>');
    fixture.show(); fixture.focus(); fixture.webContents.focus();
    await wait(250);
    const pctools = require('../src/main/pctools');
    const area = fixture.getContentBounds();
    let info;
    for (let attempt = 0; attempt < 4 && !info?.selected; attempt++) {
      fixture.focus();
      fixture.webContents.focus();
      await fixture.webContents.executeJavaScript("getSelection().selectAllChildren(document.getElementById('article'))");
      await wait(150);
      if (fixture.isFocused()) info = await pctools.selectionBounds(screen.dipToScreenPoint({x:area.x+30,y:area.y+16}), true);
    }
    console.log('Native selection:', info?.selected, 'lines:', info?.rects?.length, 'pixels:', Boolean(info?.rects?.[0]?.png));
    assert.ok(info?.selected || info?.textContext, 'The native article exposes text context for selection detection');
    const selectedText = await pctools.grabSelection('', {copy:()=>fixture.webContents.copy(), maxChars:256, copyWait:350});
    assert.equal(selectedText.text,'This is a selected article sentence.');
    require('../src/main/apps').stopPowershell();
    fixture.close();
  }
  const point = screen.dipToScreenPoint({x:350,y:250});
  const start = {...point,x:point.x-50};
  let selected = false, textContext = false, probeFound = false, calls = 0;
  selection.init({
    enabled: () => true,
    foreground: async () => 42,
    isOwnWindow: () => false,
    selectionBounds: async () => ({ selected, textContext, x:point.x-50, y:point.y, right:point.x, bottom:point.y+20 }),
    probeSelection: async () => probeFound,
    translate: async source => {
      calls++;
      assert.equal(source.sourceWindow,42);
      assert.ok(source.selectionAnchor);
      await result.show({text:'Перевод выделенного предложения.',mode:'translate',lang:'ru',sourceLang:'en',anchor:source.selectionAnchor,bottom:source.selectionBottom,motion:'reduced'});
      return {ok:true};
    },
  });
  selection.selection(point);
  await wait(250);
  assert.equal(BrowserWindow.getAllWindows().length,0,'No icon for ordinary, unselected text');
  textContext = true;
  selection.selection(point,start);
  await wait(250);
  assert.equal(BrowserWindow.getAllWindows().length,0,'A text control with no copied selection does not show the icon');
  probeFound = true;
  selection.selection(point);
  await wait(250);
  assert.equal(BrowserWindow.getAllWindows().length,0,'A click without a drag does not probe the selection');
  selection.selection(point,start);
  await wait(400);
  const icon = BrowserWindow.getAllWindows()[0];
  assert.equal(icon.isVisible(),true);
  assert.equal(icon.getBounds().width,32);
  assert.equal(await icon.webContents.executeJavaScript("document.getElementById('translate').getAttribute('aria-label')"),'Перевести выделенный текст');
  await icon.webContents.executeJavaScript("document.getElementById('translate').click()");
  await wait(350);
  assert.equal(calls,1);
  assert.equal(icon.isVisible(),false);
  const popup = BrowserWindow.getAllWindows().find(win=>win!==icon);
  assert.equal(popup.isVisible(),true);
  const painted = await popup.webContents.executeJavaScript(`(async () => {
    const { glitchSelection } = await import('./js/selection-glitch.mjs');
    glitchSelection({rects:[{x:screenX+120,y:screenY+50,bottom:screenY+70,width:140},
                             {x:screenX+90,y:screenY+70,bottom:screenY+90,width:80}]});
    return [...document.querySelectorAll('canvas')].map(c => {
      const r = c.getBoundingClientRect();
      return [r.left,r.top,r.width,r.height,c.getContext('2d').getImageData(0,0,c.width,c.height).data.some(Boolean)];
    });
  })()`);
  assert.deepEqual(painted, [[50,50,140,20,true],[50,70,80,20,true]]);
  await wait(750);
  assert.equal(await popup.webContents.executeJavaScript("document.querySelectorAll('canvas').length"),0);
  assert.equal(await popup.webContents.executeJavaScript("document.getElementById('result-text').textContent"),'Перевод выделенного предложения.');
  popup.close();
  selection.stop();
  console.log('Selection translate passed: nonempty selection, icon click, popup and dismissal.');
  app.quit();
}).catch(error=>{console.error(error);app.exit(1);});
