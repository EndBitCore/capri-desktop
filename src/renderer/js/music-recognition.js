import { TempoAnalyser, loadScratchProcessor } from './audio-waveform.mjs';

let processor;

export async function hasMusicalPulse(signal) {
  processor ??= loadScratchProcessor().catch(error => {
    processor = null;
    throw error;
  });
  await processor;
  if (signal.aborted) return false;
  const stream = await navigator.mediaDevices.getDisplayMedia({
    video: { width: 1, height: 1, frameRate: 1 }, audio: true,
  });
  let context;
  const stop = () => {
    stream.getTracks().forEach(track => track.stop());
    if (context && context.state !== 'closed') context.close().catch(() => {});
  };
  signal.addEventListener('abort', stop, { once: true });
  try {
    stream.getVideoTracks().forEach(track => track.stop());
    if (signal.aborted || !stream.getAudioTracks().length) return false;
    context = new AudioContext();
    const meter = new TempoAnalyser();
    meter.context = context;
    meter.vinyl = context.createAnalyser();
    meter.vinyl.fftSize = 8192;
    context.createMediaStreamSource(stream).connect(meter.vinyl);
    context.resume().catch(() => {});
    const until = performance.now() + 7500;
    let previous = 0;
    let matches = 0;
    let lastEstimate;
    while (!signal.aborted && performance.now() < until) {
      meter.sampleTempo();
      if (meter.nextEstimate !== lastEstimate) {
        lastEstimate = meter.nextEstimate;
        const bpm = meter.candidate;
        matches = bpm && Math.abs(bpm - previous) < 4 ? matches + 1 : 0;
        previous = bpm;
        if (matches >= 2 && bpm >= 45 && bpm <= 220) return true;
      }
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    return false;
  } finally {
    signal.removeEventListener('abort', stop);
    stop();
  }
}
