import test from 'node:test';
import assert from 'node:assert/strict';
import { taskProgress } from '../src/renderer/js/task-progress.mjs';
test('progress uses planned steps rather than tool calls or elapsed time', () => {
 const task={status:'running',plan:[{text:'Открыть',status:'done'},{text:'Проверить',status:'running'}]};
 assert.equal(taskProgress(task).percent,50);
 assert.match(taskProgress(task).text,/1\/2/);
 assert.equal(taskProgress({...task,calls:100}).percent,50);
});
test('unknown plans have no fabricated percentage and expose the current phase', () => {
 const state=taskProgress({status:'running',phase:'Открываю браузер',plan:[]});
 assert.equal(state.percent,null);assert.match(state.text,/Открываю браузер/);
 assert.equal(taskProgress(null),null);
});
test('only verified completion reaches 100 percent', () => {
 const plan=[{text:'Действие',status:'done'}];
 for(const status of ['running','waiting','failed','cancelled','unverified','answered','interrupted']) assert.ok(taskProgress({status,plan}).percent<100,status);
 assert.equal(taskProgress({status:'completed',plan:[]}).percent,100);
});
test('terminal states stop activity and waiting is clearly labeled', () => {
 assert.match(taskProgress({status:'waiting'}).text,/Ожидаю/);
 for(const status of ['failed','cancelled','interrupted','unverified','completed']) assert.equal(taskProgress({status}).active,false);
});
