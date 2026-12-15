/** How much of what was heard before the speech starts a clip takes in, in milliseconds. */
export const SPEECH_LEAD_IN_MS = 300;
/** How long a pause ends the clip under way, in milliseconds. */
export const SPEECH_PAUSE_MS = 800;
/** How much of the pause after the speech a clip keeps, in milliseconds. */
export const SPEECH_TRAIL_MS = 300;
/** How much speech a clip has to hold to be sent, in milliseconds; a cough or a click holds less. */
export const SPEECH_LEAST_VOICED_MS = 300;
/** How long a clip runs before it is cut, the speech going on in the next, in milliseconds. */
export const SPEECH_CUT_MS = 20_000;

/**
 * What a stretch of the microphone's sound is to the transcription: not to be sent, as when the voice
 * does not go out; heard, but too soft to be speech; or speech.
 */
export type SpeechStretch = 'off' | 'quiet' | 'voiced';

/** One stretch of speech, cut to be sent for the transcription. */
export interface SpeechClip {
  /** The sound, one channel, at the clipper's rate. */
  readonly samples: Float32Array<ArrayBuffer>;
  /** When the speech in it ended, in milliseconds on the clock the stretches were given by. */
  readonly endedAt: number;
}

interface ClipUnderWay {
  readonly chunks: Float32Array[];
  length: number;
  voiced: number;
  /** How long the pause at its end has lasted, in samples. */
  quiet: number;
  endedAt: number;
}

/**
 * Cuts the microphone's sound into clips of speech, one stretch after another: a clip starts with the
 * first speech, taking in a little of what was heard just before it, and ends with a long enough pause,
 * as the sound stops being one to send, or as it has run long enough. It keeps only a little of the
 * pause after the speech, drops a clip with too little speech in it, and pads one too short with
 * silence. Sound that is not to be sent never goes into a clip, not even before speech.
 */
export class SpeechClipper {
  private readonly leadIn: Float32Array[] = [];
  private leadInLength = 0;
  private clip: ClipUnderWay | null = null;

  /**
   * @param rate The rate of the samples given, in Hz.
   * @param shortestMs The shortest clip handed on; a shorter one is padded with silence to it.
   * @param onClip Handed each clip as it is cut.
   */
  constructor(
    private readonly rate: number,
    private readonly shortestMs: number,
    private readonly onClip: (clip: SpeechClip) => void
  ) {}

  /** Takes the next stretch of sound, what it is to the transcription, and when it ended. */
  push(samples: Float32Array, stretch: SpeechStretch, endedAt: number): void {
    if (stretch === 'off') {
      this.finish();
      this.dropLeadIn();
      return;
    }
    if (samples.length === 0) return;
    let clip = this.clip;
    if (!clip) {
      if (stretch === 'quiet') {
        this.keepLeadIn(samples);
        return;
      }
      clip = { chunks: [...this.leadIn], length: this.leadInLength, voiced: 0, quiet: 0, endedAt };
      this.clip = clip;
      this.dropLeadIn();
    }
    clip.chunks.push(samples);
    clip.length += samples.length;
    if (stretch === 'voiced') {
      clip.voiced += samples.length;
      clip.quiet = 0;
      clip.endedAt = endedAt;
    } else {
      clip.quiet += samples.length;
    }
    if (clip.quiet >= this.samplesIn(SPEECH_PAUSE_MS) || clip.length >= this.samplesIn(SPEECH_CUT_MS)) this.finish();
  }

  /** Ends the clip under way, handing it on where it holds enough speech. */
  finish(): void {
    const clip = this.clip;
    this.clip = null;
    if (!clip || clip.voiced < this.samplesIn(SPEECH_LEAST_VOICED_MS)) return;
    const kept = clip.length - Math.max(0, clip.quiet - this.samplesIn(SPEECH_TRAIL_MS));
    const samples = new Float32Array(Math.max(kept, this.samplesIn(this.shortestMs)));
    let at = 0;
    for (const chunk of clip.chunks) {
      if (at >= kept) break;
      const part = chunk.length <= kept - at ? chunk : chunk.subarray(0, kept - at);
      samples.set(part, at);
      at += part.length;
    }
    this.onClip({ samples, endedAt: clip.endedAt });
  }

  /** Forgets everything heard, the clip under way with it. */
  reset(): void {
    this.clip = null;
    this.dropLeadIn();
  }

  private keepLeadIn(samples: Float32Array): void {
    this.leadIn.push(samples);
    this.leadInLength += samples.length;
    const most = this.samplesIn(SPEECH_LEAD_IN_MS);
    while (this.leadInLength > most) {
      const first = this.leadIn[0];
      const over = this.leadInLength - most;
      if (first.length <= over) {
        this.leadIn.shift();
        this.leadInLength -= first.length;
      } else {
        this.leadIn[0] = first.subarray(over);
        this.leadInLength -= over;
      }
    }
  }

  private dropLeadIn(): void {
    this.leadIn.length = 0;
    this.leadInLength = 0;
  }

  private samplesIn(ms: number): number {
    return Math.round((ms * this.rate) / 1000);
  }
}

/**
 * Brings sound down to a lower rate as it comes, stretch by stretch: each sample out is the mean of the
 * samples in the stretch of time it stands for, which also keeps out most of what is too high to be
 * held at the lower rate.
 */
export class SpeechResampler {
  private readonly ratio: number;
  private sum = 0;
  private count = 0;
  private taken = 0;
  private nextEdge: number;

  constructor(fromRate: number, toRate: number) {
    this.ratio = fromRate / toRate;
    this.nextEdge = this.ratio;
  }

  /** The samples out for the next stretch in, carrying what is left over to the stretch after. */
  take(input: Float32Array): Float32Array<ArrayBuffer> {
    const out = new Float32Array(Math.ceil(input.length / this.ratio) + 1);
    let made = 0;
    for (const sample of input) {
      this.sum += sample;
      this.count++;
      this.taken++;
      if (this.taken >= this.nextEdge) {
        out[made++] = this.sum / this.count;
        this.sum = 0;
        this.count = 0;
        this.nextEdge += this.ratio;
      }
    }
    return out.slice(0, made);
  }
}

const WAV_HEADER_BYTES = 44;

/** A WAV file of the samples given, one channel of 16-bit little-endian PCM at the rate given. */
export function wavOf(samples: Float32Array, rate: number): ArrayBuffer {
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + samples.length * 2);
  const view = new DataView(buffer);
  const text = (at: number, value: string) => {
    for (let i = 0; i < value.length; i++) view.setUint8(at + i, value.charCodeAt(i));
  };
  text(0, 'RIFF');
  view.setUint32(4, buffer.byteLength - 8, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  text(36, 'data');
  view.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const sample = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(WAV_HEADER_BYTES + i * 2, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
  }
  return buffer;
}
