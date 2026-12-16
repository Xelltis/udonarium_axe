import { meterOf, rmsOf } from '@axe/core/voice/voice-level';

/** How long a change of volume takes to settle, in seconds, so it never clicks. */
const GAIN_GLIDE_S = 0.03;
const ANALYSER_SIZE = 1024;

interface MixedVoice {
  readonly stream: MediaStream;
  readonly element: HTMLAudioElement;
  readonly source: MediaStreamAudioSourceNode;
  readonly analyser: AnalyserNode;
  readonly gain: GainNode;
  readonly samples: Float32Array<ArrayBuffer>;
}

/**
 * The voices of the others as this reader hears them, each at its own volume, all through one bus
 * that can be silenced at once, on its way to the speakers or to the node given in their place.
 *
 * Each voice plays through a muted audio element as well, since Chrome passes the sound of a WebRTC
 * stream on to Web Audio only while an element plays it. The level of each voice is read before
 * its volume, so a voice turned down here still shows when it speaks.
 */
export class VoiceMixer {
  private readonly voices = new Map<string, MixedVoice>();
  private readonly bus: GainNode;
  private disposed = false;

  constructor(
    private readonly context: AudioContext,
    private readonly makeElement: () => HTMLAudioElement = () => new Audio(),
    speakers: AudioNode = context.destination
  ) {
    this.bus = context.createGain();
    this.bus.connect(speakers);
  }

  /** The keys of the voices mixed just now. */
  get keys(): string[] {
    return [...this.voices.keys()];
  }

  /** Whether a voice is mixed under the key, from this very stream. */
  has(key: string, stream?: MediaStream): boolean {
    const voice = this.voices.get(key);
    return voice !== undefined && (stream === undefined || voice.stream === stream);
  }

  /** Mixes a voice in under a key at a gain, in place of any mixed under it before. */
  add(key: string, stream: MediaStream, gain: number): void {
    if (this.disposed) return;
    this.remove(key);
    const element = this.makeElement();
    element.muted = true;
    element.srcObject = stream;
    element.play().catch(() => undefined);
    const source = this.context.createMediaStreamSource(stream);
    const analyser = this.context.createAnalyser();
    analyser.fftSize = ANALYSER_SIZE;
    const gainNode = this.context.createGain();
    gainNode.gain.value = gain;
    source.connect(analyser);
    source.connect(gainNode);
    gainNode.connect(this.bus);
    this.voices.set(key, {
      stream,
      element,
      source,
      analyser,
      gain: gainNode,
      samples: new Float32Array(ANALYSER_SIZE),
    });
  }

  /** The node a voice comes in on, before the volume chosen for it, to take it from as it is; null for none mixed. */
  sourceOf(key: string): AudioNode | null {
    return this.voices.get(key)?.source ?? null;
  }

  /** Takes a voice out of the mix and lets its element go. */
  remove(key: string): void {
    const voice = this.voices.get(key);
    if (!voice) return;
    this.voices.delete(key);
    voice.source.disconnect();
    voice.gain.disconnect();
    voice.element.pause();
    voice.element.srcObject = null;
  }

  /** Changes how loud one voice plays, 1 as it comes and 0 for not at all. */
  setGain(key: string, gain: number): void {
    const voice = this.voices.get(key);
    if (!voice) return;
    voice.gain.gain.setTargetAtTime(gain, this.context.currentTime, GAIN_GLIDE_S);
  }

  /** Silences every voice at once, or lets them all be heard again. */
  setDeafened(deafened: boolean): void {
    this.bus.gain.setTargetAtTime(deafened ? 0 : 1, this.context.currentTime, GAIN_GLIDE_S);
  }

  /** How loud a voice is just now, on the meter's 0 to 100, whatever it plays at; 0 for none mixed. */
  meterOf(key: string): number {
    const voice = this.voices.get(key);
    if (!voice) return 0;
    voice.analyser.getFloatTimeDomainData(voice.samples);
    return meterOf(rmsOf(voice.samples));
  }

  /** Takes every voice out and the bus off the speakers; nothing can be mixed in after. */
  dispose(): void {
    if (this.disposed) return;
    for (const key of this.keys) this.remove(key);
    this.bus.disconnect();
    this.disposed = true;
  }
}
