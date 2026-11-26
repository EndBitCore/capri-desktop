'use strict';

function releaseIdleBrain({ now, lastUse, free, total, busy }) {
  if (busy || !lastUse || total <= 0) return false;
  const idle = now - lastUse;
  const lowMemory = free < 2 * 1024 ** 3 || free / total < 0.2;
  return idle >= (lowMemory ? 3 : 15) * 60_000;
}

module.exports = { releaseIdleBrain };
