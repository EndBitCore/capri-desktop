// Read the live character state so input takes priority even between behaviour ticks.
export function occupied(c) {
  return Boolean(c.busy || c.act || c.speaking || c.thinking || c.pointing ||
    c.override || c.pressed || c.dragging || c.stowing || c.crossing ||
    c.pet?.since || c.air || c.recovery || c.braking || c.gameActive ||
    c.seatMotionAt != null || ['held', 'fall', 'fly'].includes(c.stance));
}

export function canPrepareDance(c, reducedMotion) {
  return Boolean(c.musicDance && !occupied(c) && !c.memeEyes &&
    !c.hidden && !c.stowed && !c.dormant && !c.debug &&
    (!reducedMotion || c.musicDance.manual));
}

export function canShowDance(c, now, reducedMotion) {
  return canPrepareDance(c, reducedMotion) && (c.mode === 'idle' || c.musicDance.manual) && c.stance === 'stand' &&
    (c.musicDance.manual || (!c.calm?.() && now >= (c.calmUntil || 0)));
}

export function canRest(c) {
  return !occupied(c) && !c.lounge && !c.hidden && !c.stowed && !c.dormant &&
    !c.dancing && !c.musicDance?.manual && !(c.systemIdle < 12000);
}
