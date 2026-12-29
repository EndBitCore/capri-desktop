'use strict';

// Full access simplifies routine direct-tool work. It never grants permission for
// deletion, installation, arbitrary commands, elevation or screen automation.
function autoConfirm(cfg, request, onlyLooks = () => false) {
  if (cfg.pcControl === false) return false;
  if (request?.kind === 'command' && onlyLooks(request.text)) return true;
  return cfg.fullAccess === true && cfg.pcControl !== false && ['close', 'edit', 'overwrite'].includes(request?.kind);
}
module.exports = { autoConfirm };
