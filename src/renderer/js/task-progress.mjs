// Progress is a share of planned steps, never a timer or a count of tool calls.
export function taskProgress(task) {
  if (!task) return null;
  const plan = Array.isArray(task.plan) ? task.plan : [];
  const done = plan.filter(step => step.status === 'done').length;
  const total = plan.length;
  const complete = task.status === 'completed';
  const active = ['running', 'waiting', 'stopping'].includes(task.status);
  const percent = complete ? 100 : total ? Math.min(99, Math.floor(done / total * 100)) : null;
  const labels = { completed: '✓ Задача завершена', waiting: 'Ⅱ Ожидаю вашего ответа', stopping: '■ Останавливаю',
    failed: '✕ Задача не завершена', cancelled: '■ Остановлено', interrupted: '■ Прервано',
    unverified: '△ Результат не проверен', answered: '△ Ответ подготовлен — выполнение не подтверждено' };
  const stage = labels[task.status] || (total && done === total ? 'Проверяю результат' : task.phase || 'Выполняю задачу');
  const badges = { completed: 'Готово', failed: 'Ошибка', waiting: 'Ожидание', stopping: 'Остановка',
    cancelled: 'Отменено', interrupted: 'Прервано', unverified: 'Без проверки', answered: 'Ответ' };
  const caption = (task.status === 'failed' && task.phase ? task.phase : stage).replace(/^[✓✕Ⅱ■△]\s*/u, '');
  return { percent, active, status: task.status, badge: badges[task.status] || 'В работе', caption, text: `${stage}${total ? ` · шаги ${done}/${total}` : ''}${percent === null ? '' : ` · ${percent}%`}`,
    detail: total ? plan.map(step => `${step.status === 'done' ? '✓' : '○'} ${step.text}`).join(String.fromCharCode(10)) : 'План ещё не определён; процент завершения неизвестен.' };
}
