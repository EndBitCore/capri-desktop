const button = document.getElementById('translate');
button.onclick = () => {
  button.classList.add('pressed');
  setTimeout(() => window.selectionTranslate.run(), 90);
};
window.selectionTranslate.onBusy(busy => {
  button.disabled = Boolean(busy);
  button.classList.toggle('departing', Boolean(busy));
  button.classList.remove('pressed');
  button.classList.remove('failed');
  button.title = busy ? 'Перевожу…' : 'Перевести выделенное';
});
window.selectionTranslate.onError(() => {
  button.classList.add('failed');
  button.title = 'Не удалось перевести. Нажмите, чтобы повторить.';
});
