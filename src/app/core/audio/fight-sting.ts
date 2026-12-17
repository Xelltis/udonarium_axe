import { seededRandom } from '@axe/core/util/seeded-random';

/** When the two sides meet in it, in seconds from its start. */
export const FIGHT_STING_MEETS = 0.3;

/** How long the room it is heard in rings on, and how much of that is heard. */
const HALL_SECONDS = 2.2;
const HALL_LEVEL = 0.26;

/** The partials of a blade struck: how high above the first each is, how loud, and how long it rings in seconds. */
const BLADE: readonly (readonly [ratio: number, gain: number, seconds: number])[] = [
  [1, 1, 1.2],
  [1.483, 0.8, 1],
  [1.932, 0.75, 0.9],
  [2.546, 0.62, 0.75],
  [2.93, 0.5, 0.7],
  [3.71, 0.45, 0.5],
  [4.89, 0.35, 0.4],
  [6.27, 0.28, 0.3],
];

/** What the voices of the sting are made on. */
interface Desk {
  readonly context: BaseAudioContext;
  readonly bus: AudioNode;
  readonly noise: AudioBuffer;
}

/** A frequency a voice comes to, and how long after its start. */
type Glide = readonly [hz: number, after: number];

/**
 * Schedules the sting that tells a fight begins, to start at `t0` on the context's clock: the air drawn in,
 * blade on blade as the two sides meet, and a great chord struck with the drums under it.
 */
export function scheduleFightSting(context: BaseAudioContext, destination: AudioNode, t0: number, volume = 0.85): void {
  const desk = deskOn(context, destination, volume);
  const meets = t0 + FIGHT_STING_MEETS;
  drawIn(desk, t0, FIGHT_STING_MEETS - 0.01);
  drum(desk, meets, 1, 36);
  blades(desk, meets, 1, 1180);
  chord(desk, meets, [38, 50, 57, 62, 65], { gain: 0.9, hold: 0.03, fade: 0.16, bright: 5200 });
  const struck = meets + 0.22;
  drum(desk, struck, 0.95, 32);
  blades(desk, struck + 0.01, 0.45, 1560);
  chord(desk, struck, [34, 46, 53, 58, 62, 65, 70], { gain: 1.15, hold: 0.28, fade: 1.15, bright: 6200 });
  for (let beat = 0; beat < 7; beat++) drum(desk, meets + 0.68 + beat * 0.075, 0.13 + beat * 0.02, 60);
}

/** Puts up what the voices go through: a little grit, a hall, and a limit on how loud they come out together. */
function deskOn(context: BaseAudioContext, destination: AudioNode, volume: number): Desk {
  const random = seededRandom(5);
  const bus = gainOf(context, 0.9);
  const grit = context.createWaveShaper();
  grit.curve = Float32Array.from({ length: 1025 }, (_, at) => Math.tanh(1.7 * (at / 512 - 1)) / Math.tanh(1.7));
  grit.oversample = '2x';
  const limiter = context.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 4;
  limiter.ratio.value = 14;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.16;
  const hall = context.createConvolver();
  hall.buffer = hallOf(context, random);
  bus.connect(grit);
  bus.connect(hall).connect(gainOf(context, HALL_LEVEL)).connect(grit);
  grit
    .connect(limiter)
    .connect(gainOf(context, volume * 1.25))
    .connect(destination);
  const noise = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  noise.getChannelData(0).forEach((_, at, data) => (data[at] = random() * 2 - 1));
  return { context, bus, noise };
}

/** The answer of a great hall to a clap, duller the longer it rings. */
function hallOf(context: BaseAudioContext, random: () => number): AudioBuffer {
  const length = Math.floor(context.sampleRate * HALL_SECONDS);
  const hall = context.createBuffer(2, length, context.sampleRate);
  for (let channel = 0; channel < 2; channel++) {
    const data = hall.getChannelData(channel);
    let dulled = 0;
    for (let at = 0; at < length; at++) {
      const along = at / length;
      dulled += (random() * 2 - 1 - dulled) * (0.75 - 0.6 * along);
      data[at] = at < context.sampleRate * 0.012 ? 0 : dulled * Math.pow(1 - along, 2.6);
    }
  }
  return hall;
}

function gainOf(context: BaseAudioContext, level: number): GainNode {
  const gain = context.createGain();
  gain.gain.value = level;
  return gain;
}

/** A level that rises to its peak, holds it and dies away. */
function swell({ context }: Desk, at: number, peak: number, rise: number, fade: number, hold = 0): GainNode {
  const level = context.createGain();
  level.gain.setValueAtTime(0.0001, at);
  level.gain.exponentialRampToValueAtTime(peak, at + rise);
  if (hold > 0) level.gain.setValueAtTime(peak, at + rise + hold);
  level.gain.exponentialRampToValueAtTime(0.0001, at + rise + hold + fade);
  return level;
}

function tone(
  { context }: Desk,
  type: OscillatorType,
  hz: number,
  at: number,
  seconds: number,
  glides: readonly Glide[]
): OscillatorNode {
  const voice = context.createOscillator();
  voice.type = type;
  voice.frequency.setValueAtTime(hz, at);
  for (const [to, after] of glides) voice.frequency.exponentialRampToValueAtTime(to, at + after);
  voice.start(at);
  voice.stop(at + seconds);
  return voice;
}

function hiss(
  { context, noise }: Desk,
  at: number,
  seconds: number,
  filter: { readonly type: BiquadFilterType; readonly q: number; readonly from: number; readonly to: Glide }
): AudioNode {
  const source = context.createBufferSource();
  source.buffer = noise;
  source.loop = true;
  const band = context.createBiquadFilter();
  band.type = filter.type;
  band.Q.value = filter.q;
  band.frequency.setValueAtTime(filter.from, at);
  band.frequency.exponentialRampToValueAtTime(filter.to[0], at + filter.to[1]);
  source.start(at);
  source.stop(at + seconds);
  return source.connect(band);
}

/** The air drawn in before the blow. */
function drawIn(desk: Desk, at: number, seconds: number): void {
  const level = desk.context.createGain();
  level.gain.setValueAtTime(0.0001, at);
  level.gain.exponentialRampToValueAtTime(0.9, at + seconds * 0.96);
  level.gain.linearRampToValueAtTime(0, at + seconds);
  hiss(desk, at, seconds + 0.02, { type: 'bandpass', q: 1.4, from: 300, to: [7000, seconds] })
    .connect(level)
    .connect(desk.bus);
}

/** A great drum, and what it shakes. */
function drum(desk: Desk, at: number, loud: number, deep: number): void {
  tone(desk, 'sine', 190, at, 1.3, [
    [deep * 1.5, 0.07],
    [deep, 0.35],
  ])
    .connect(swell(desk, at, 0.62 * loud, 0.003, 0.62))
    .connect(desk.bus);
  hiss(desk, at, 0.4, { type: 'lowpass', q: 1, from: 5200, to: [140, 0.22] })
    .connect(swell(desk, at, 0.95 * loud, 0.002, 0.26))
    .connect(desk.bus);
}

/** Two blades that meet. */
function blades(desk: Desk, at: number, loud: number, pitch: number): void {
  BLADE.forEach(([ratio, gain, seconds], nth) => {
    for (const out of [0.9975, 1.0032]) {
      const hz = pitch * ratio * out;
      tone(desk, nth % 3 ? 'sine' : 'triangle', hz * 1.03, at, seconds + 0.1, [[hz, 0.03]])
        .connect(swell(desk, at, 0.2 * gain * loud, 0.0015, seconds * 1.15))
        .connect(aside(desk, nth % 2 ? 0.35 : -0.35))
        .connect(desk.bus);
    }
  });
  hiss(desk, at, 0.2, { type: 'bandpass', q: 0.8, from: 5400, to: [5400, 0.2] })
    .connect(swell(desk, at, 0.75 * loud, 0.001, 0.12))
    .connect(desk.bus);
}

/** Brass and strings struck together, by the numbers of the keys they are on. */
function chord(
  desk: Desk,
  at: number,
  keys: readonly number[],
  how: { readonly gain: number; readonly hold: number; readonly fade: number; readonly bright: number }
): void {
  const { context } = desk;
  const seconds = how.hold + how.fade;
  const open = context.createBiquadFilter();
  open.type = 'lowpass';
  open.Q.value = 1.1;
  open.frequency.setValueAtTime(500, at);
  open.frequency.exponentialRampToValueAtTime(how.bright, at + 0.035);
  open.frequency.exponentialRampToValueAtTime(900, at + seconds);
  open.connect(swell(desk, at, 1, 0.012, how.fade, how.hold)).connect(desk.bus);
  const each = (0.24 * how.gain) / Math.sqrt(keys.length / 4);
  keys.forEach((key, nth) => {
    const pitch = 440 * Math.pow(2, (key - 69) / 12);
    for (const [out, to] of [
      [0.994, -0.6],
      [1, 0],
      [1.0065, 0.6],
    ]) {
      const hz = pitch * out;
      tone(desk, 'sawtooth', hz * 0.985, at, seconds + 0.1, [[hz, 0.03]])
        .connect(gainOf(context, each))
        .connect(aside(desk, nth % 2 ? to : -to))
        .connect(open);
    }
  });
}

/** What puts a voice to one side of the reader. */
function aside({ context }: Desk, to: number): StereoPannerNode {
  const panner = context.createStereoPanner();
  panner.pan.value = to;
  return panner;
}
