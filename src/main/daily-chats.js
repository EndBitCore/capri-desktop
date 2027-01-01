'use strict';

function splitDays(memory, state, localDate) {
  const threads = [], routes = new Map();
  for (const thread of state.threads) {
    const days = new Map();
    let day;
    for (const message of memory.iterateRecords({ threadId: thread.id })) {
      if (!day || message.role === 'user') day = localDate(message.t || thread.created);
      if (!days.has(day)) days.set(day, { created: message.t });
      days.get(day).updated = message.t;
    }
    if (days.size < 2) {
      threads.push({ ...thread, day: day || thread.day || localDate(thread.created) });
      continue;
    }
    const ids = new Map();
    routes.set(thread.id, ids);
    for (const [date, times] of days) {
      const id = date === day ? thread.id : `${thread.id}-date-${date}`;
      ids.set(date, id);
      const title = new Date(date + 'T12:00:00').toLocaleDateString('ru-RU', { dateStyle: 'long' });
      threads.push({ id, day: date, daily: true, ...times, remember: thread.remember !== false,
        excludedAt: thread.excludedAt, title: thread.daily || thread.id === 'original' ? title : thread.title + ' · ' + title });
    }
  }
  if (routes.size) {
    const turns = new Map();
    memory.groupRecords((message, id) => {
      if (!routes.has(id)) return;
      if (!turns.has(id) || message.role === 'user') turns.set(id, localDate(message.t));
      const target = routes.get(id).get(turns.get(id));
      return target !== id ? target : null;
    });
  }
  threads.sort((a,b) => b.updated - a.updated);
  const patch = { threads, threadIndexVersion: 4 };
  if (routes.has(state.activeThread)) {
    patch.history = memory.records({ threadId: state.activeThread }).slice(-200);
    patch.summary = null;
  }
  memory.save(patch);
  return threads;
}
module.exports = { splitDays };
