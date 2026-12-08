'use strict';

// Keep the game budget while the user briefly switches to Capri's chat.
function gameWindow(previous, snapshot) {
  const windows = snapshot.allWins || snapshot.wins || [];
  const foreground = windows.find((win) => win.id === snapshot.fg);
  if (foreground && (snapshot.game || foreground.fullscreen)) return foreground.id;
  return windows.some((win) => win.id === previous) ? previous : null;
}

module.exports = { gameWindow };
