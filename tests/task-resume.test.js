'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {resumeCandidate, resumeContext} = require('../src/main/task-resume');

test('only explicit requests for interrupted tasks can resume', () => {
  const task = {id:'12345678-1234-1234-1234-123456789abc', status:'interrupted', goal:'Read report', steps:[{id:1,tool:'read_file',status:'done'}]};
  assert.equal(resumeCandidate('продолжи задачу ' + task.id, [task]), task);
  assert.equal(resumeCandidate('не продолжи задачу ' + task.id, [task]), null);
  assert.equal(resumeCandidate('продолжи задачу ' + task.id, [{...task,status:'completed'}]), null);
  assert.match(resumeContext(task), /Inspect current state/);
  assert.match(resumeContext(task), /read_file/);
});
