// Microphone capture for one spoken turn.
// The page only records after a tap, shows that it is listening, and lets go
// of the microphone as soon as the turn ends. Nothing is kept after sending.
const TWListen = (() => {
  const TARGET_RATE = 16000;

  // Collects microphone blocks, decides when the speaker has stopped, and
  // builds a 16 kHz mono WAV. No browser objects in here, so it can be tested.
  class Take {
    constructor(rate, options) {
      const o = options || {};
      this.rate = rate;
      this.silenceMs = o.silenceMs || 850;  // quiet after speech that ends the turn
      this.maxMs = o.maxMs || 20000;        // longest turn
      this.waitMs = o.waitMs || 8000;       // stop waiting if nobody speaks
      this.blocks = [];
      this.samples = 0;
      this.floor = 0;     // current estimate of the room noise
      this.recent = [];   // loudness of the latest blocks
      this.voiceMs = 0;
      this.quietMs = 0;
      this.heard = false;
      this.level = 0;
      this.peak = 0;
    }

    // Returns "more", "done" (send it) or "empty" (nothing was picked up).
    push(block) {
      const copy = new Float32Array(block);
      this.blocks.push(copy);
      this.samples += copy.length;
      let sum = 0;
      for (let i = 0; i < copy.length; i++) sum += copy[i] * copy[i];
      const rms = Math.sqrt(sum / Math.max(1, copy.length));
      const ms = copy.length / this.rate * 1000;
      this.level = rms;
      if (rms > this.peak) this.peak = rms;
      // Room noise = the quietest block of the last 2.5 s. Steady noise sets it;
      // speech does not, because speech keeps dipping between syllables.
      this.recent.push(rms);
      const keep = Math.max(4, Math.ceil(2500 / ms));
      if (this.recent.length > keep) this.recent.shift();
      this.floor = Math.min.apply(null, this.recent);
      const loud = rms > Math.max(0.01, Math.min(this.floor, 0.03) * 2.5);
      if (loud) {
        this.voiceMs += ms;
        this.quietMs = 0;
        if (this.voiceMs >= 150) this.heard = true;
      } else {
        this.quietMs += ms;
        if (!this.heard) this.voiceMs = Math.max(0, this.voiceMs - ms / 2);
      }
      const total = this.samples / this.rate * 1000;
      if (this.heard && this.quietMs >= this.silenceMs) return 'done';
      if (total >= this.maxMs) return 'done';
      if (!this.heard && total >= this.waitMs) return this.peak < 0.004 ? 'empty' : 'done';
      return 'more';
    }

    seconds() { return this.samples / this.rate; }

    // 16-bit mono WAV at 16 kHz, as bytes.
    wav() {
      const all = new Float32Array(this.samples);
      let at = 0;
      for (const block of this.blocks) { all.set(block, at); at += block.length; }
      const step = this.rate / TARGET_RATE;
      const count = step <= 1 ? all.length : Math.floor(all.length / step);
      const bytes = new Uint8Array(44 + count * 2);
      const view = new DataView(bytes.buffer);
      const text = (offset, s) => { for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i)); };
      const outRate = step <= 1 ? this.rate : TARGET_RATE;
      text(0, 'RIFF'); view.setUint32(4, 36 + count * 2, true); text(8, 'WAVE');
      text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
      view.setUint32(24, outRate, true); view.setUint32(28, outRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true);
      text(36, 'data'); view.setUint32(40, count * 2, true);
      for (let i = 0; i < count; i++) {
        let value;
        if (step <= 1) value = all[i];
        else { // average each group of input samples: a simple low-pass before dropping the rate
          const from = Math.floor(i * step);
          const to = Math.min(all.length, Math.max(from + 1, Math.floor((i + 1) * step)));
          let sum = 0;
          for (let j = from; j < to; j++) sum += all[j];
          value = sum / (to - from);
        }
        const clipped = Math.max(-1, Math.min(1, value));
        view.setInt16(44 + i * 2, clipped < 0 ? clipped * 0x8000 : clipped * 0x7fff, true);
      }
      return bytes;
    }
  }

  function toBase64(bytes) {
    if (typeof Buffer !== 'undefined' && typeof btoa === 'undefined') return Buffer.from(bytes).toString('base64');
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  }

  const supported = typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
    typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext);
  let live = null;

  // Call straight from a tap. handlers: { onLevel(level, heard), onAuto(verdict) }
  // options: { silenceMs } how long a pause ends the turn.
  async function start(handlers, options) {
    if (live) return;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const context = new AudioCtx();
    const resumed = context.resume ? context.resume().catch(() => {}) : null;
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      });
    } catch (error) {
      try { await context.close(); } catch (e) { /* already closed */ }
      throw Object.assign(new Error('microphone refused'), { code: 'no_microphone' });
    }
    if (resumed) await resumed;
    const source = context.createMediaStreamSource(stream);
    const node = context.createScriptProcessor(4096, 1, 1);
    const silent = context.createGain();
    silent.gain.value = 0;
    const take = new Take(context.sampleRate, options);
    const session = { context, stream, source, node, take, ended: false };
    live = session;
    node.onaudioprocess = (event) => {
      if (live !== session || session.ended) return;
      const verdict = take.push(event.inputBuffer.getChannelData(0));
      if (handlers && handlers.onLevel) handlers.onLevel(take.level, take.heard);
      if (verdict !== 'more') {
        session.ended = true;
        if (handlers && handlers.onAuto) handlers.onAuto(verdict);
      }
    };
    source.connect(node);
    node.connect(silent);
    silent.connect(context.destination);
  }

  // Lets go of the microphone and returns the recording, or null if none was running.
  async function stop() {
    const session = live;
    if (!session) return null;
    live = null;
    session.ended = true;
    try { session.node.onaudioprocess = null; session.source.disconnect(); session.node.disconnect(); } catch (e) { /* ignore */ }
    for (const track of session.stream.getTracks()) track.stop();
    try { await session.context.close(); } catch (e) { /* ignore */ }
    const take = session.take;
    // tailMs: how long the recording kept running after the last sound, so the page can time from the end of speech.
    return { base64: toBase64(take.wav()), seconds: take.seconds(), heard: take.heard, peak: take.peak, tailMs: take.heard ? take.quietMs : 0 };
  }

  return { supported, start, stop, isLive: () => !!live, Take, toBase64 };
})();

if (typeof module !== 'undefined') module.exports = TWListen;
