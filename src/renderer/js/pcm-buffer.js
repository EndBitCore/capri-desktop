// Network packets are not audio frames. Coalesce them into 80 ms PCM blocks.
export class PcmBuffer {
  constructor(samples = 1920) { this.bytes = new Uint8Array(samples * 2); this.used = 0; }
  take() {
    const length = this.used - this.used % 2;
    const view = new DataView(this.bytes.buffer);
    const out = new Float32Array(length / 2);
    for (let i = 0; i < out.length; i++) out[i] = view.getInt16(i * 2, true) / 32768;
    if (this.used % 2) this.bytes[0] = this.bytes[this.used - 1];
    this.used %= 2;
    return out;
  }
  push(bytes) {
    const out = [];
    for (let offset = 0; offset < bytes.length;) {
      const count = Math.min(this.bytes.length - this.used, bytes.length - offset);
      this.bytes.set(bytes.subarray(offset, offset + count), this.used);
      this.used += count; offset += count;
      if (this.used === this.bytes.length) out.push(this.take());
    }
    return out;
  }
  flush() { return this.take(); }
}
