'use strict';

// Each screen has its own overlay. Do not span the virtual desktop: its gaps
// and other displays are not valid positions for the character on this screen.
function desktopSpace(displays, target, taskbar) {
  const selected = displays.find(d => d.id === target.id) || displays[0];
  const source = taskbar ? selected.bounds : selected.workArea;
  const area = taskbar ? { ...source, y: source.y + 1, height: source.height - 1 } : { ...source };
  const floor = selected.workArea.y + selected.workArea.height - area.y;
  return { area, spanning: false, gap: area.height - floor,
    regions: [{ id: selected.id, x: selected.bounds.x - area.x, y: selected.bounds.y - area.y,
      w: selected.bounds.width, h: selected.bounds.height, floor }] };
}
module.exports = { desktopSpace };
