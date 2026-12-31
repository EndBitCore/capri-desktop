'use strict';

// Full access simplifies routine direct-tool work. It never grants permission for
// deletion, installation, arbitrary commands, elevation or screen automation.
function autoConfirm(cfg, request, onlyLooks = () => false) {
  if (cfg.pcControl === false) return false;
  if (request?.kind === 'command' && onlyLooks(request.text)) return true;
  return cfg.fullAccess === true && cfg.pcControl !== false && ['close', 'edit', 'overwrite'].includes(request?.kind);
}
// Per task only. Never reuse consent to execute another action.
function actionGuard() {
  const started = new Set();
  return (name, args = {}) => {
    let target;
    switch (name) {
      case 'install_app':
      case 'uninstall_app':
        target = [args.id || '', String(args.name || '').trim().toLowerCase()];
        break;
      case 'install_capability': target = args.component; break;
      case 'delete_file': target = [args.path, Boolean(args.permanent)]; break;
      case 'move_file': target = [args.from, args.to]; break;
      case 'recycle_bin': if (args.action !== 'empty') return; target = 'empty'; break;
      case 'run_command': {
        const command = String(args.command || '').trim();
        if (!args.admin && require('./repair').onlyLooks(command)) return;
        target = [command, Boolean(args.admin)];
        break;
      }
      case 'fix_pc':
      case 'power':
        target = Object.keys(args).sort().map(key => [key, args[key]]);
        break;
      default: return;
    }
    const key = JSON.stringify([name, target]);
    if (started.has(key)) return {ok:false, duplicate:true, error:'Действие уже запрашивалось. Используй предыдущий результат или проверь состояние чтением. Не повторяй другим способом.'};
    started.add(key);
  };
}

function redundantQuestion(question) {
  return /^(?:подтвердите|подтверди|подтверждаете|разрешаете|разрешите|можно(?: мне)?|точно|вы уверены,? что хотите|are you sure you want to|may i|should i)\s+(?:ли\s+)?(?:удал|установ|очист|выполн|запуст|выключ|перезагруз|перенес|перенос|перемест|переимен|move |rename |install|uninstall|delete|remove|run )/iu.test(String(question || '').trim());
}
module.exports = { autoConfirm, actionGuard, redundantQuestion };
