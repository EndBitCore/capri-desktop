'use strict';

function resumeCandidate(request, tasks) {
  const match = /^\s*(?:продолжи|возобнови|resume)\s+(?:задачу|task)\s+([0-9a-f-]{36})\s*[.!]?\s*$/iu.exec(request);
  if (!match) return null;
  return tasks.find(task => task.id === match[1] && task.status === 'interrupted') || null;
}

function resumeContext(task) {
  return [
    'User confirmed continuing this interrupted task. Inspect current state before any changes.',
    'Prior actions may have completed. Never replay them automatically. Ask for any required approvals.',
    JSON.stringify({
      goal: task.goal,
      plan: task.plan,
      steps: (task.steps || []).slice(-12).map(({id, tool, target, status}) => ({id, tool, target, status})),
    }),
  ].join('\n');
}

module.exports = { resumeCandidate, resumeContext };
