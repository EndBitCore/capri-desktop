'use strict';
// What she says when she takes the PC under control, and when she gives it back (v73), in her five languages.
const LINES = {
  ru: {
    start: ['Беру ПК под контроль.', 'ПК под моим контролем. Руки прочь от мыши.', 'Беру управление на себя. Смотри, как это делается.', 'Перехватываю мышь и клавиатуру.', 'Управление за мной. Esc — отдам обратно.'],
    game: ['Захожу в игру. Беру управление.', 'Берём игру под контроль. F8 — стоп.', 'Мышь и клавиши мои. Поехали играть.'],
    done: ['Готово. ПК снова твой.', 'Всё, отпускаю управление.', 'Сделано. Мышь возвращаю.'],
    stopped: ['Поняла, отпускаю. ПК твой.', 'Останавливаюсь, мышь снова у тебя.'],
    failed: ['Не вышло довести до конца. Управление возвращаю.', 'Застряла. Отдаю управление, скажи, что поправить.'],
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
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const line = (lang, phase) => pick((LINES[lang] || LINES.en)[phase] || LINES.en[phase] || ['']);
module.exports = { line, LINES };
