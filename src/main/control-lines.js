'use strict';
// What she says when she takes the PC under control, and when she gives it back (v73), in her five languages.
const LINES = {
  ru: {
    start: ['Беру управление. Esc — верну тебе.', 'Мышь и клавиатура пока у меня.', 'Подключаюсь. Начну с первого шага.', 'Я за мышью. Если понадоблюсь — Esc.', 'Перехватила управление. Поехали.'],
    game: ['Захожу в игру. Беру управление.', 'Берём игру под контроль. F8 — стоп.', 'Мышь и клавиши мои. Поехали играть.', 'Переключаюсь на игру. F8 — мой аварийный выход.', 'Так, игровая мышь у меня. Проверим, как тут устроен этот аттракцион.', 'В игре. Теперь клавиши делают вид, что слушаются.', 'Принимаю управление игрой. Не отвлекай звезду матча.', 'Иду в игру; если что — F8 вернёт руль тебе.'],
    done: ['Готово. ПК снова твой.', 'Всё, отпускаю управление.', 'Сделано. Мышь возвращаю.', 'Есть контакт. Управление у тебя.', 'На этом всё. Клавиатуру и мышь вернула.'],
    stopped: ['Поняла, отпускаю. ПК твой.', 'Останавливаюсь, мышь снова у тебя.', 'Стоп принят. Возвращаю тебе управление.', 'Прекращаю действие. Дальше твоя очередь.', 'Окей, торможу. Мышь у тебя.', 'Остановилась. Мой выход, твой ПК.', 'Команду услышала: отпускаю клавиатуру и мышь.', 'Всё, больше не управляю. Продолжай сам.'],
    failed: ['Не вышло довести до конца. Управление возвращаю.', 'Застряла. Отдаю управление, скажи, что поправить.', 'Не получилось. Спокойно переключаю план и возвращаю тебе управление.', 'Тут техника решила поспорить. Отдаю управление тебе; скажи, что исправить.', 'Не сработало как надо. Я меняю план, а управление пока у тебя.', 'Упёрлась в препятствие. Передаю руль тебе — подскажешь, куда дальше?', 'Не смогла завершить действие. Отпускаю мышь и клавиатуру, жду твоих указаний.', 'План А не прошёл. Возвращаю управление; подумаем, что поправить.'],
  },
  en: {
    start: ['Taking your PC under control.', 'PC under my control. Hands off the mouse.', 'I have the controls. Watch this.', 'Grabbing the mouse and keyboard.', 'It\'s mine now. Esc gives it back.'],
    game: ['Jumping into the game. I have the controls.', 'Taking the game over. F8 stops me.', 'Mouse and keys are mine. Let\'s play.'],
    done: ['Done. The PC is yours again.', 'That\'s it, letting go.', 'Finished. Mouse handed back.'],
    stopped: ['Got it, letting go. It\'s yours.', 'Stopping. The mouse is yours again.'],
    failed: ['Couldn\'t finish it. Handing the controls back.', 'Got stuck. Giving the controls back: tell me what to fix.'],
  },
  fr: {
    start: ['Je prends ton PC en main.', 'PC sous mon contrôle. Lâche la souris.', 'J\'ai les commandes. Regarde.', 'Je prends la souris et le clavier.'],
    game: ['J\'entre dans le jeu. J\'ai les commandes.', 'Je prends le jeu en main. F8 pour m\'arrêter.'],
    done: ['Fini. Le PC est de nouveau à toi.', 'Voilà, je lâche les commandes.'],
    stopped: ['Compris, je lâche. C\'est à toi.'],
    failed: ['Je n\'ai pas pu finir. Je rends les commandes.'],
  },
  es: {
    start: ['Tomo el control de tu PC.', 'PC bajo mi control. Suelta el ratón.', 'Tengo el control. Mira.', 'Cojo el ratón y el teclado.'],
    game: ['Entro al juego. Tengo el control.', 'Tomo el juego. F8 me detiene.'],
    done: ['Listo. El PC vuelve a ser tuyo.', 'Hecho, suelto el control.'],
    stopped: ['Entendido, lo suelto. Es tuyo.'],
    failed: ['No pude terminarlo. Devuelvo el control.'],
  },
  pt: {
    start: ['Assumo o controle do seu PC.', 'PC sob meu controle. Solte o mouse.', 'Estou no controle. Olha só.', 'Pego o mouse e o teclado.'],
    game: ['Entro no jogo. Estou no controle.', 'Assumo o jogo. F8 me para.'],
    done: ['Pronto. O PC é seu de novo.', 'Feito, largo o controle.'],
    stopped: ['Entendi, largo. É seu.'],
    failed: ['Não consegui terminar. Devolvo o controle.'],
  },
};
const bags = new WeakMap();
const pick = (list) => {
  let state = bags.get(list);
  if (!state) { state = { remaining: [], last: undefined }; bags.set(list, state); }
  if (!state.remaining.length) {
    state.remaining = [...new Set(list)];
    for (let i = state.remaining.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [state.remaining[i], state.remaining[j]] = [state.remaining[j], state.remaining[i]];
    }
    const end = state.remaining.length - 1;
    if (end > 0 && state.remaining[end] === state.last) {
      [state.remaining[0], state.remaining[end]] = [state.remaining[end], state.remaining[0]];
    }
  }
  return (state.last = state.remaining.pop());
};
const line = (lang, phase) => pick((LINES[lang] || LINES.en)[phase] || LINES.en[phase] || ['']);
module.exports = { line, LINES, pick };
