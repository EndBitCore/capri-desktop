'use strict';

const { parentPort, workerData } = require('node:worker_threads');
const path = require('node:path');
const { createBackpackStore } = require('./backpack-store');

const ignored=new Set(workerData.ignored);
const store=createBackpackStore(()=>workerData.root,()=>workerData.legacyRoot,{
  isIgnoredPath:file=>ignored.has(path.resolve(file).toLowerCase()),
});

try {
  const { operation, args }=workerData;
  if(!['add','importFolder','relocate','exportMany','moveManyToTab'].includes(operation))throw Error('Неизвестный перенос');
  const result=store[operation](...args);
  parentPort.postMessage({ok:true,result});
} catch(error) {
  parentPort.postMessage({ok:false,error:error.message});
}
