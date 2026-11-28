class PcmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this._bufferSize = 1600; // ~100ms at 16kHz
    this._accum = new Float32Array(this._bufferSize);
    this._offset = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channel = input[0];
    if (!channel || channel.length === 0) return true;

    // Resample to 16kHz mono if browser AudioContext ignored requested sampleRate
    let samples = channel;
    if (sampleRate !== 16000) {
      const ratio = sampleRate / 16000;
      const outLen = Math.max(1, Math.floor(channel.length / ratio));
      const resampled = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const srcIdx = i * ratio;
        const lo = Math.floor(srcIdx);
        const hi = Math.min(channel.length - 1, lo + 1);
        const frac = srcIdx - lo;
        resampled[i] = channel[lo] * (1 - frac) + channel[hi] * frac;
      }
      samples = resampled;
    }

    let readIdx = 0;
    while (readIdx < samples.length) {
      const space = this._bufferSize - this._offset;
      const count = Math.min(space, samples.length - readIdx);
      this._accum.set(samples.subarray(readIdx, readIdx + count), this._offset);
      this._offset += count;
      readIdx += count;

      if (this._offset >= this._bufferSize) {
        const int16 = new Int16Array(this._bufferSize);
        for (let i = 0; i < this._bufferSize; i++) {
          const s = Math.max(-1, Math.min(1, this._accum[i]));
          int16[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
        }
        this.port.postMessage(int16.buffer, [int16.buffer]);
        this._offset = 0;
      }
    }

    return true;
  }
}

registerProcessor("pcm-capture-processor", PcmCaptureProcessor);
