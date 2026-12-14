import {
  VOICE_EFFECTS_PROCESSOR,
  voiceEffectsSource,
  type VoiceShifterMessage,
  type VoiceShiftOptions,
} from '@axe/core/voice/voice-effects-worklet';

/** How long one way of sounding takes to fade into the next, in seconds, so a change never clicks. */
export const VOICE_CHAIN_FADE_S = 0.05;
/** The rate a robot's voice is rung at, in hertz. */
const RING_HZ = 50;
/** How long a voice's sound is kept ringing after the fade before it is let go, in milliseconds. */
const LET_GO_MS = 150;

/** A narrowing of the voice's band, as a telephone or a radio passes it. */
export type VoiceChainBand = 'none' | 'phone' | 'radio';

/** A space the sound rings in: how long it takes to die away, and how much of it is heard. */
export interface VoiceChainReverb {
  /** In seconds, to 60 dB below. */
  readonly seconds: number;
  /** From 0 to 1, the sound as it came staying as loud. */
  readonly wet: number;
}

/** An echo: how late it comes back, how much of it comes back again, and how loud it is heard. */
export interface VoiceChainEcho {
  /** In seconds. */
  readonly delay: number;
  /** From 0 to less than 1. */
  readonly feedback: number;
  /** From 0 to 1. */
  readonly wet: number;
}

/** What a chain does to the sound passing through it, stage by stage, in Web Audio's own terms. */
export interface VoiceChainPlan {
  /** In semitones; moved only where this or `body` is not 0. */
  readonly pitch: number;
  /** In semitones the formants go down by. */
  readonly body: number;
  /** How much of the sound is rung at a low rate, as a robot sounds, from 0 to 1. */
  readonly ring: number;
  readonly band: VoiceChainBand;
  readonly reverb: VoiceChainReverb | null;
  readonly echo: VoiceChainEcho | null;
}

/** The plan that lets the sound through as it came. */
export const PLAIN_CHAIN: VoiceChainPlan = { pitch: 0, body: 0, ring: 0, band: 'none', reverb: null, echo: null };

/** Whether two plans do the same to a sound. */
export function sameChain(a: VoiceChainPlan, b: VoiceChainPlan): boolean {
  return (
    a.pitch === b.pitch &&
    a.body === b.body &&
    a.ring === b.ring &&
    a.band === b.band &&
    a.reverb?.seconds === b.reverb?.seconds &&
    a.reverb?.wet === b.reverb?.wet &&
    a.echo?.delay === b.echo?.delay &&
    a.echo?.feedback === b.echo?.feedback &&
    a.echo?.wet === b.echo?.wet
  );
}

/**
 * Makes the node that moves a sound's pitch and formants in an audio context, loading what it runs
 * once for the context; null where the context cannot run it, as one on a page served without TLS.
 */
export type VoiceShifterMaker = (context: AudioContext, shift: VoiceShiftOptions) => Promise<AudioWorkletNode | null>;

const loadedShifters = new WeakMap<AudioContext, Promise<boolean>>();

/** The browser's own way to make the node that moves a sound's pitch and formants. */
export const makeVoiceShifter: VoiceShifterMaker = async (context, shift) => {
  let loaded = loadedShifters.get(context);
  if (!loaded) {
    loaded = loadShifterModule(context);
    loadedShifters.set(context, loaded);
  }
  if (!(await loaded)) return null;
  return new AudioWorkletNode(context, VOICE_EFFECTS_PROCESSOR, {
    numberOfInputs: 1,
    numberOfOutputs: 1,
    outputChannelCount: [1],
    processorOptions: shift,
  });
};

async function loadShifterModule(context: AudioContext): Promise<boolean> {
  if (!context.audioWorklet) return false;
  const url = URL.createObjectURL(new Blob([voiceEffectsSource()], { type: 'text/javascript' }));
  try {
    await context.audioWorklet.addModule(url);
    return true;
  } catch {
    return false;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * The sound of a space ringing, one channel: noise dying away by 60 dB over the seconds given, the
 * same each time for the same rate and length.
 */
export function reverbImpulse(sampleRate: number, seconds: number): Float32Array<ArrayBuffer> {
  const length = Math.max(1, Math.round(sampleRate * seconds));
  const rise = Math.round(sampleRate * 0.004);
  const impulse = new Float32Array(length);
  let seed = 0x9e3779b9;
  for (let i = 0; i < length; i++) {
    seed ^= seed << 13;
    seed ^= seed >>> 17;
    seed ^= seed << 5;
    const noise = (seed >>> 0) / 0x80000000 - 1;
    const decay = Math.exp((-6.9 * i) / length);
    impulse[i] = noise * decay * (i < rise ? i / rise : 1);
  }
  return impulse;
}

interface Stage {
  /** The gain the stage's sound comes out through, faded in as it starts and out as it ends. */
  readonly fade: GainNode;
  /** The nodes the sound coming in is fed to. */
  readonly heads: AudioNode[];
  readonly nodes: AudioNode[];
  readonly oscillators: OscillatorNode[];
  readonly shifters: AudioWorkletNode[];
}

/**
 * The effects done to a sound between where it comes in and where it goes: its pitch and formants
 * moved, rung as a robot, narrowed to a band, ringing in a space and coming back as an echo, in that
 * order, each only where the plan asks for it.
 *
 * A new plan is built beside the one sounding and faded in as the old one fades out, the old one
 * then let go, so a change never clicks or cuts the voice. Of plans asked for one after another, the
 * last one stands. A pitch that cannot be moved, as where the context cannot run the node that moves
 * it, leaves the voice at its own pitch with the rest done to it.
 */
export class VoiceEffectChain {
  private stage: Stage | null = null;
  private plan: VoiceChainPlan | null = null;
  private turn = 0;
  private disposed = false;

  constructor(
    private readonly context: AudioContext,
    private readonly input: AudioNode,
    private readonly output: AudioNode,
    private readonly makeShifter: VoiceShifterMaker = makeVoiceShifter
  ) {}

  /** Does to the sound what the plan says, in place of what it did, once what it needs is loaded. */
  async apply(plan: VoiceChainPlan): Promise<void> {
    const turn = ++this.turn;
    if (this.disposed || (this.plan && sameChain(this.plan, plan))) return;
    const shifts = plan.pitch !== 0 || plan.body !== 0;
    const shifter = shifts ? await this.makeShifter(this.context, { pitch: plan.pitch, body: plan.body }) : null;
    if (this.disposed || turn !== this.turn) {
      if (shifter) letShifterGo(shifter);
      return;
    }
    const next = this.build(plan, shifter);
    const old = this.stage;
    this.stage = next;
    this.plan = plan;
    if (old) {
      this.fade(old.fade, old.fade.gain.value, 0);
      setTimeout(() => this.letGo(old), LET_GO_MS);
    }
  }

  /** Lets every node go and stops the sound passing through; nothing can be applied after. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.stage) this.letGo(this.stage);
    this.stage = null;
  }

  private build(plan: VoiceChainPlan, shifter: AudioWorkletNode | null): Stage {
    const stage: Stage = { fade: this.context.createGain(), heads: [], nodes: [], oscillators: [], shifters: [] };
    let tail: AudioNode = this.input;
    if (shifter) {
      stage.shifters.push(shifter);
      stage.nodes.push(shifter);
      this.link(stage, tail, shifter);
      tail = shifter;
    }
    if (plan.ring > 0) tail = this.ring(stage, tail, plan.ring);
    if (plan.band !== 'none') tail = this.band(stage, tail, plan.band);
    if (plan.reverb) tail = this.reverb(stage, tail, plan.reverb);
    if (plan.echo) tail = this.echo(stage, tail, plan.echo);
    stage.nodes.push(stage.fade);
    this.link(stage, tail, stage.fade);
    stage.fade.connect(this.output);
    this.fade(stage.fade, 0, 1);
    return stage;
  }

  /** Connects one node to the next, noting those the sound coming in is fed to. */
  private link(stage: Stage, from: AudioNode, to: AudioNode): void {
    from.connect(to);
    if (from === this.input) stage.heads.push(to);
  }

  private ring(stage: Stage, from: AudioNode, amount: number): AudioNode {
    const sum = this.gain(stage, 1);
    const dry = this.gain(stage, 1 - amount);
    const rung = this.gain(stage, 0);
    const wet = this.gain(stage, amount);
    const oscillator = this.context.createOscillator();
    oscillator.type = 'sine';
    oscillator.frequency.value = RING_HZ;
    oscillator.connect(rung.gain);
    oscillator.start();
    stage.oscillators.push(oscillator);
    stage.nodes.push(oscillator);
    this.link(stage, from, dry);
    this.link(stage, from, rung);
    rung.connect(wet);
    dry.connect(sum);
    wet.connect(sum);
    return sum;
  }

  private band(stage: Stage, from: AudioNode, band: Exclude<VoiceChainBand, 'none'>): AudioNode {
    const radio = band === 'radio';
    const low = this.filter(stage, 'highpass', radio ? 450 : 300, 0.7);
    const high = this.filter(stage, 'lowpass', radio ? 3000 : 3400, 0.7);
    const presence = this.filter(stage, 'peaking', radio ? 1800 : 1500, 1, radio ? 5 : 3);
    this.link(stage, from, low);
    low.connect(high);
    if (!radio) {
      high.connect(presence);
      return presence;
    }
    const shaper = this.context.createWaveShaper();
    shaper.curve = softClip(6);
    shaper.oversample = '2x';
    stage.nodes.push(shaper);
    const level = this.gain(stage, 0.7);
    high.connect(shaper);
    shaper.connect(presence);
    presence.connect(level);
    return level;
  }

  private reverb(stage: Stage, from: AudioNode, reverb: VoiceChainReverb): AudioNode {
    const sum = this.gain(stage, 1);
    const wet = this.gain(stage, reverb.wet);
    const impulse = reverbImpulse(this.context.sampleRate, reverb.seconds);
    const buffer = this.context.createBuffer(1, impulse.length, this.context.sampleRate);
    buffer.copyToChannel(impulse, 0);
    const convolver = this.context.createConvolver();
    convolver.normalize = true;
    convolver.buffer = buffer;
    stage.nodes.push(convolver);
    this.link(stage, from, sum);
    this.link(stage, from, convolver);
    convolver.connect(wet);
    wet.connect(sum);
    return sum;
  }

  private echo(stage: Stage, from: AudioNode, echo: VoiceChainEcho): AudioNode {
    const sum = this.gain(stage, 1);
    const delay = this.context.createDelay(1);
    delay.delayTime.value = echo.delay;
    stage.nodes.push(delay);
    const again = this.gain(stage, echo.feedback);
    const wet = this.gain(stage, echo.wet);
    this.link(stage, from, sum);
    this.link(stage, from, delay);
    delay.connect(again);
    again.connect(delay);
    delay.connect(wet);
    wet.connect(sum);
    return sum;
  }

  private gain(stage: Stage, value: number): GainNode {
    const node = this.context.createGain();
    node.gain.value = value;
    stage.nodes.push(node);
    return node;
  }

  private filter(stage: Stage, type: BiquadFilterType, frequency: number, q: number, gain = 0): BiquadFilterNode {
    const node = this.context.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    node.gain.value = gain;
    stage.nodes.push(node);
    return node;
  }

  private fade(node: GainNode, from: number, to: number): void {
    const now = this.context.currentTime;
    node.gain.cancelScheduledValues(now);
    node.gain.setValueAtTime(from, now);
    node.gain.linearRampToValueAtTime(to, now + VOICE_CHAIN_FADE_S);
  }

  private letGo(stage: Stage): void {
    for (const head of stage.heads) this.input.disconnect(head);
    for (const oscillator of stage.oscillators) oscillator.stop();
    for (const shifter of stage.shifters) letShifterGo(shifter);
    for (const node of stage.nodes) node.disconnect();
  }
}

function letShifterGo(shifter: AudioWorkletNode): void {
  shifter.port.postMessage({ stop: true } satisfies VoiceShifterMessage);
  shifter.disconnect();
}

/** A curve that rounds the loud peaks off, harder the higher the drive, as an overdriven radio does. */
function softClip(drive: number): Float32Array<ArrayBuffer> {
  const points = 1024;
  const curve = new Float32Array(points);
  const top = Math.tanh(drive);
  for (let i = 0; i < points; i++) {
    const x = (i / (points - 1)) * 2 - 1;
    curve[i] = Math.tanh(drive * x) / top;
  }
  return curve;
}
