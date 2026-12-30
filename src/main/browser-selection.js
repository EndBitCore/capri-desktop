'use strict';

// Use an isolated DOM world so a page cannot replace getSelection or field accessors.
module.exports = (wc, geometry = false) => wc.executeJavaScriptInIsolatedWorld(1001, [{code: `(() => {
  let field = document.activeElement;
  while (field?.shadowRoot?.activeElement) field = field.shadowRoot.activeElement;
  if (field?.matches('iframe,frame')) return null;
  if (field?.matches('input[type=password]')) return { password:true };
  const input = field?.matches('input,textarea');
  const selection = window.getSelection();
  const text = input
    ? field.value.slice(field.selectionStart, field.selectionEnd)
    : String(selection || '');
  const result = {selected: Boolean(text.trim()), text: text.slice(0,12001)};
  if (${Boolean(geometry)} && result.selected) {
    const rect = input ? field.getBoundingClientRect() : selection.getRangeAt(0).getBoundingClientRect();
    if (rect.height && rect.top >= 0 && rect.top < innerHeight)
      result.rect = {right:Math.min(innerWidth,rect.right), top:rect.top, height:rect.height};
  }
  return result;
})()`}]);
