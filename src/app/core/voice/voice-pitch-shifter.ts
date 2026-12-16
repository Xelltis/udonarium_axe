/**
 * Moves a voice up or down in pitch and, apart from that, makes it thicker or thinner, sample by
 * sample as it streams.
 *
 * It is a phase vocoder: each overlapping frame is taken into its spectrum, the partials are moved by
 * the pitch's ratio, and the frames are put back together. The spectrum's envelope, its formants, is
 * read by smoothing the spectrum's cepstrum and laid back over the moved partials, moved by the
 * thickness's own ratio, so a voice raised in pitch does not sound sped up.
 *
 * The class stands alone, reaching nothing outside itself, as its source is handed to the audio
 * worklet as it is written (see `voiceEffectsSource`). The voice comes out late by `delay` samples.
 */
export class VoicePitchShifter {
  private readonly size: number;
  private readonly overlap: number;
  private readonly step: number;
  /** How many samples the voice comes out late by. */
  readonly delay: number;
  private readonly binHz: number;
  private readonly expected: number;
  private readonly liftered: number;
  private readonly window: Float64Array;
  private readonly cos: Float64Array;
  private readonly sin: Float64Array;
  private readonly reversed: Uint32Array;
  private readonly inFifo: Float64Array;
  private readonly outFifo: Float64Array;
  private readonly accum: Float64Array;
  private readonly re: Float64Array;
  private readonly im: Float64Array;
  private readonly cepRe: Float64Array;
  private readonly cepIm: Float64Array;
  private readonly lastPhase: Float64Array;
  private readonly sumPhase: Float64Array;
  private readonly anaMagn: Float64Array;
  private readonly anaFreq: Float64Array;
  private readonly synMagn: Float64Array;
  private readonly synFreq: Float64Array;
  private readonly envelope: Float64Array;
  /** The most a partial is made louder or softer in laying the envelope back, so no hiss is raised. */
  private readonly mostGain = 10;
  private rover: number;
  private pitchRatio = 1;
  private formantRatio = 1;

  /** `size` is the frame's length, a power of two, and `overlap` how many frames lie over each sample. */
  constructor(size: number, overlap: number, sampleRate: number) {
    const half = size / 2;
    this.size = size;
    this.overlap = overlap;
    this.step = size / overlap;
    this.delay = size - this.step;
    this.binHz = sampleRate / size;
    this.expected = (2 * Math.PI * this.step) / size;
    this.liftered = Math.max(8, Math.round(sampleRate * 0.0015));
    this.window = new Float64Array(size);
    for (let k = 0; k < size; k++) this.window[k] = 0.5 - 0.5 * Math.cos((2 * Math.PI * k) / size);
    this.cos = new Float64Array(half);
    this.sin = new Float64Array(half);
    for (let k = 0; k < half; k++) {
      this.cos[k] = Math.cos((2 * Math.PI * k) / size);
      this.sin[k] = Math.sin((2 * Math.PI * k) / size);
    }
    this.reversed = new Uint32Array(size);
    const bits = Math.round(Math.log2(size));
    for (let i = 0; i < size; i++) {
      let r = 0;
      for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
      this.reversed[i] = r;
    }
    this.inFifo = new Float64Array(size);
    this.outFifo = new Float64Array(size);
    this.accum = new Float64Array(2 * size);
    this.re = new Float64Array(size);
    this.im = new Float64Array(size);
    this.cepRe = new Float64Array(size);
    this.cepIm = new Float64Array(size);
    this.lastPhase = new Float64Array(half + 1);
    this.sumPhase = new Float64Array(half + 1);
    this.anaMagn = new Float64Array(half + 1);
    this.anaFreq = new Float64Array(half + 1);
    this.synMagn = new Float64Array(half + 1);
    this.synFreq = new Float64Array(half + 1);
    this.envelope = new Float64Array(half + 1);
    this.rover = this.delay;
  }

  /** Moves the pitch by semitones, and the formants down by `body` semitones, up for one below 0. */
  setShift(pitch: number, body: number): void {
    this.pitchRatio = Math.pow(2, pitch / 12);
    this.formantRatio = Math.pow(2, -body / 12);
  }

  /** Takes in the samples of `input` and writes as many out to `output`, a missing input being silence. */
  process(input: Float32Array | undefined, output: Float32Array): void {
    for (let i = 0; i < output.length; i++) {
      this.inFifo[this.rover] = input && i < input.length ? input[i] : 0;
      output[i] = this.outFifo[this.rover - this.delay];
      this.rover++;
      if (this.rover >= this.size) {
        this.rover = this.delay;
        this.frame();
      }
    }
  }

  private frame(): void {
    const n = this.size;
    const half = n / 2;
    const twoPi = 2 * Math.PI;
    const re = this.re;
    const im = this.im;
    for (let k = 0; k < n; k++) {
      re[k] = this.inFifo[k] * this.window[k];
      im[k] = 0;
    }
    this.transform(re, im, false);
    for (let k = 0; k <= half; k++) {
      const phase = Math.atan2(im[k], re[k]);
      let delta = phase - this.lastPhase[k] - k * this.expected;
      this.lastPhase[k] = phase;
      delta -= twoPi * Math.round(delta / twoPi);
      this.anaMagn[k] = 2 * Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      this.anaFreq[k] = (k + (delta * this.overlap) / twoPi) * this.binHz;
    }
    this.readEnvelope();
    this.synMagn.fill(0);
    this.synFreq.fill(0);
    for (let k = 0; k <= half; k++) {
      const j = Math.round(k * this.pitchRatio);
      if (j > half) break;
      const gain = this.envelopeAt(j / this.formantRatio) / this.envelope[k];
      this.synMagn[j] += this.anaMagn[k] * Math.min(this.mostGain, Math.max(1 / this.mostGain, gain));
      this.synFreq[j] = this.anaFreq[k] * this.pitchRatio;
    }
    for (let j = 0; j <= half; j++) {
      let delta = this.synFreq[j] / this.binHz - j;
      delta = (twoPi * delta) / this.overlap + j * this.expected;
      this.sumPhase[j] += delta;
      re[j] = this.synMagn[j] * Math.cos(this.sumPhase[j]);
      im[j] = this.synMagn[j] * Math.sin(this.sumPhase[j]);
    }
    for (let k = half + 1; k < n; k++) {
      re[k] = 0;
      im[k] = 0;
    }
    this.transform(re, im, true);
    const scale = 2 / (half * this.overlap);
    for (let k = 0; k < n; k++) this.accum[k] += scale * this.window[k] * re[k];
    for (let k = 0; k < this.step; k++) this.outFifo[k] = this.accum[k];
    this.accum.copyWithin(0, this.step, this.step + n);
    for (let k = 0; k < this.delay; k++) this.inFifo[k] = this.inFifo[k + this.step];
  }

  /** Reads the spectrum's envelope: the log spectrum smoothed by keeping its cepstrum's first terms. */
  private readEnvelope(): void {
    const n = this.size;
    const half = n / 2;
    const cr = this.cepRe;
    const ci = this.cepIm;
    for (let k = 0; k <= half; k++) cr[k] = Math.log(this.anaMagn[k] + 1e-9);
    for (let k = half + 1; k < n; k++) cr[k] = cr[n - k];
    ci.fill(0);
    this.transform(cr, ci, true);
    for (let q = this.liftered + 1; q < n - this.liftered; q++) cr[q] = 0;
    ci.fill(0);
    this.transform(cr, ci, false);
    for (let k = 0; k <= half; k++) this.envelope[k] = Math.exp(cr[k] / n);
  }

  private envelopeAt(bin: number): number {
    const half = this.size / 2;
    if (bin >= half) return this.envelope[half];
    const low = Math.floor(bin);
    const t = bin - low;
    return this.envelope[low] * (1 - t) + this.envelope[low + 1] * t;
  }

  /** The fast Fourier transform in place, unscaled either way. */
  private transform(re: Float64Array, im: Float64Array, inverse: boolean): void {
    const n = this.size;
    for (let i = 0; i < n; i++) {
      const j = this.reversed[i];
      if (j > i) {
        const r = re[i];
        re[i] = re[j];
        re[j] = r;
        const m = im[i];
        im[i] = im[j];
        im[j] = m;
      }
    }
    for (let length = 2; length <= n; length <<= 1) {
      const halfLength = length >> 1;
      const stride = n / length;
      for (let i = 0; i < n; i += length) {
        for (let k = 0; k < halfLength; k++) {
          const wr = this.cos[k * stride];
          const wi = inverse ? this.sin[k * stride] : -this.sin[k * stride];
          const a = i + k;
          const b = a + halfLength;
          const tr = re[b] * wr - im[b] * wi;
          const ti = re[b] * wi + im[b] * wr;
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
  }
}
