'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');

test('cancellation distinguishes Windows countdown, legacy task, missing timer and error', async () => {
  const source = fs.readFileSync(require.resolve('../src/main/system'), 'utf8');
  for (const [code,status,expected] of [[0,'none',true],[1116,'cancelled',true],[1116,'none',false],[5,'cancelled',false],[0,'',false]]) {
    const module = {exports:{}};
    vm.runInNewContext(source, {module,process:{platform:'win32'},require(name) {
      if(name==='electron')return {};
      if(name==='./apps')return {powershell:async()=>status};
      if(name==='node:child_process')return {execFile(file,args,opts,done) {
        assert.equal(file,'shutdown.exe');
        assert.equal(args.join(' '),'/a');
        assert.equal(opts.windowsHide,true);
        done(code ? {code} : null);
      }};
      throwIfUnexpected(name);
      return require(name);
    }});
    assert.equal(await module.exports.act({action:'power',what:'cancel'}),expected);
  }
  function throwIfUnexpected(name) { assert.ok(['node:fs','node:os'].includes(name)); }
});
