const english = {
  "Закрепить поверх окон": "Pin on top",
  "Отключить автооткрытие": "Disable auto-open",
  "Открыть в браузере": "Open in browser",
  "Повтор трека": "Repeat track",
  "Перемешать": "Shuffle",
  "Остановить и закрыть": "Stop and close",
  "Обложка трека": "Track artwork",
  "Осколочный диск (зажмите и крутите)": "Disc (hold and rotate)",
  "Снять или вернуть иглу": "Lift or lower the needle",
  "Ожидание музыки": "Waiting for music",
  "Источник воспроизведения": "Playback source",
  "Автовыбор": "Auto select",
  "Меню плеера": "Player menu",
  "Предыдущий трек": "Previous track",
  "Воспроизвести / Пауза": "Play / Pause",
  "Следующий трек": "Next track",
  "Выключить / включить звук": "Mute / unmute",
  "Громкость": "Volume",
  "Позиция воспроизведения": "Playback position",
  "Быстрые команды": "Quick commands",
  "Тише в Windows": "Windows volume down",
  "Включить или выключить звук Windows": "Mute or unmute Windows",
  "Звук ПК": "PC sound",
  "Громче в Windows": "Windows volume up",
  "Переводчик": "Translator",
  "Настройки": "Settings",
  "ТАЙМЕР": "TIMER",
  "5 мин": "5 min",
  "15 мин": "15 min",
  "25 мин": "25 min",
  "мин": "min",
  "Минуты": "Minutes",
  "Запустить таймер": "Start timer",
  "Капри на связи": "Capri is here",
  "Снимок экрана ×": "Screenshot ×",
  "Прикрепить снимок экрана": "Attach screenshot",
  "Сообщение Капри": "Message Capri",
  "Спросить Капри…": "Ask Capri…",
  "Отправить": "Send",
  "Вкл": "On",
  "Выкл": "Off",
  "Остановить трек": "Stop track",
  "Пауза": "Pause",
  "Воспроизвести": "Play",
  "Громкость приложения": "App volume",
  "Громкость проигрывателя": "Player volume",
  "Выключить или вернуть звук приложения": "Mute or unmute app",
  "Выключить или вернуть звук": "Mute or unmute",
  "Не удалось получить снимок": "Could not capture screenshot",
  "Снимок экрана": "Screenshot",
  "Вы · ": "You · ",
  "Капри · ": "Capri · ",
  "Не удалось отправить сообщение": "Could not send message",
  "Нет активных таймеров": "No active timers",
  "Отменить таймер": "Cancel timer",
  "Команда недоступна": "Command unavailable",
  "Укажите от 1 до 1440 минут": "Enter 1 to 1440 minutes",
  "Открепить от экрана": "Unpin",
  "Включить автооткрытие": "Enable auto-open"
};
export let language = new URLSearchParams(location.search).get("lang") === "en" ? "en" : "ru";
export const tr = value => language === "en" ? (english[value] ?? value) : value;
const originals = [];
let initialized = false;
export function localizePage(next = language){
 language = next === "en" ? "en" : "ru";
 document.documentElement.lang = language;
 if(!initialized){
   const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
   while(walker.nextNode()){
     const node=walker.currentNode, value=node.textContent.trim();
     if(value && english[value]) originals.push([node,null,node.textContent,value]);
   }
   for(const el of document.querySelectorAll("[aria-label],[title],[alt],[placeholder]"))
     for(const attr of ["aria-label","title","alt","placeholder"])
       if(el.hasAttribute(attr) && english[el.getAttribute(attr)])
         originals.push([el,attr,el.getAttribute(attr),el.getAttribute(attr)]);
   initialized = true;
 }
 for(const [node,attr,original,value] of originals){
   const translated=original.replace(value,tr(value));
   if(attr)node.setAttribute(attr,translated);
   else if(node.isConnected)node.textContent=translated;
 }
}
