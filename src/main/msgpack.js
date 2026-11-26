'use strict';
// MessagePack request encoder: the Fish API requires binary reference audio,
// which cannot be represented as raw bytes in an ordinary JSON request.
function encode(value) {
  const parts = [];
  const length = (small, code16, code32, size, limit) => {
    if (limit && size < limit) { parts.push(Buffer.from([small | size])); return; }
    const b = Buffer.alloc(size <= 65535 ? 3 : 5);
    b[0] = size <= 65535 ? code16 : code32;
    if (b.length === 3) b.writeUInt16BE(size, 1); else b.writeUInt32BE(size, 1);
    parts.push(b);
  };
  const put = v => {
    if (v == null) { parts.push(Buffer.from([0xc0])); return; }
    if (typeof v === 'boolean') { parts.push(Buffer.from([v ? 0xc3 : 0xc2])); return; }
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) throw Error('Non-finite MessagePack number');
      if (Number.isInteger(v) && v >= 0 && v < 128) parts.push(Buffer.from([v]));
      else if (Number.isInteger(v) && v >= 0 && v <= 0xffffffff) {
        const bytes = v <= 255 ? 1 : v <= 65535 ? 2 : 4, b = Buffer.alloc(bytes + 1);
        b[0] = bytes === 1 ? 0xcc : bytes === 2 ? 0xcd : 0xce; b.writeUIntBE(v, 1, bytes); parts.push(b);
      } else if (Number.isInteger(v) && v >= -32 && v < 0) parts.push(Buffer.from([v & 255]));
      else if (Number.isInteger(v) && v >= -2147483648 && v < 0) {
        const bytes = v >= -128 ? 1 : v >= -32768 ? 2 : 4, b = Buffer.alloc(bytes + 1);
        b[0] = bytes === 1 ? 0xd0 : bytes === 2 ? 0xd1 : 0xd2; b.writeIntBE(v, 1, bytes); parts.push(b);
      } else { const b = Buffer.alloc(9); b[0] = 0xcb; b.writeDoubleBE(v, 1); parts.push(b); }
      return;
    }
    if (typeof v === 'string') { const b = Buffer.from(v); length(0xa0, 0xda, 0xdb, b.length, 32); parts.push(b); return; }
    if (Buffer.isBuffer(v) || v instanceof Uint8Array) {
      const b = Buffer.from(v); const h = Buffer.alloc(5); h[0] = 0xc6; h.writeUInt32BE(b.length, 1); parts.push(h, b); return;
    }
    if (Array.isArray(v)) { length(0x90, 0xdc, 0xdd, v.length, 16); v.forEach(put); return; }
    if (typeof v === 'object') { const entries = Object.entries(v).filter(([, x]) => x !== undefined); length(0x80, 0xde, 0xdf, entries.length, 16); for (const [k, x] of entries) { put(k); put(x); } return; }
    throw Error('Unsupported MessagePack value');
  };
  put(value); return Buffer.concat(parts);
}
module.exports = { encode };
