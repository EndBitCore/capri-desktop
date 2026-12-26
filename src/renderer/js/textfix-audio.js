var interfaceSound = null;
import('./sound-palette.mjs').then(function ({ interfaceAudio, typingFeedback }) { interfaceSound = interfaceAudio; typingFeedback(document, function () { return audio.on; }); }).catch(function () {});
var audio = {
  on: true,
  play: function (cue) { if (this.on) interfaceSound?.play(cue); },
  hover: function () { this.play('hover'); },
  select: function () { this.play('select'); },
  swap: function () { this.play('tab'); },
  translate: function () { this.play('done'); },
  copy: function () { this.play('click'); },
  toggle: function (on) { interfaceSound?.play(on ? 'toggle-on' : 'toggle-off'); }
};
