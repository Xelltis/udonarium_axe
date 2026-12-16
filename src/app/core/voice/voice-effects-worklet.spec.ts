import { VOICE_EFFECTS_PROCESSOR, voiceEffectsSource } from '@axe/core/voice/voice-effects-worklet';

const RATE = 48000;
const BLOCK = 128;

interface Processor {
  port: { onmessage: ((event: { data: { pitch: number; body: number } | { stop: true } }) => void) | null };
  process(inputs: Float32Array[][], outputs: Float32Array[][]): boolean;
}

type ProcessorClass = new (options: { processorOptions?: { pitch: number; body: number } }) => Processor;

/** Runs the worklet's source as the audio worklet would, alone, and hands back what it registered. */
function loadProcessor(): { name: string; Processor: ProcessorClass } {
  let registered: { name: string; Processor: ProcessorClass } | null = null;
  class FakeAudioWorkletProcessor {
    readonly port = { onmessage: null };
  }
  const run = new Function('AudioWorkletProcessor', 'registerProcessor', 'sampleRate', voiceEffectsSource());
  run(FakeAudioWorkletProcessor, (name: string, Processor: ProcessorClass) => (registered = { name, Processor }), RATE);
  return registered!;
}

/** Streams a signal through a processor block by block, as the audio thread does. */
function streamThrough(processor: Processor, signal: Float32Array): Float32Array {
  const out = new Float32Array(signal.length);
  for (let at = 0; at + BLOCK <= signal.length; at += BLOCK) {
    const output = new Float32Array(BLOCK);
    processor.process([[signal.subarray(at, at + BLOCK)]], [[output]]);
    out.set(output, at);
  }
  return out;
}

function tone(frequency: number, seconds: number): Float32Array {
  const signal = new Float32Array(Math.round(RATE * seconds));
  for (let i = 0; i < signal.length; i++) signal[i] = 0.5 * Math.sin((2 * Math.PI * frequency * i) / RATE);
  return signal;
}

/** A buzz at `f0` whose harmonics are loudest around a formant, as a voiced vowel is. */
function vowel(f0: number, formant: number, seconds: number): Float32Array {
  const signal = new Float32Array(Math.round(RATE * seconds));
  for (let h = 1; h * f0 < 6000; h++) {
    const f = h * f0;
    const amplitude = 0.05 / (1 + ((f - formant) / 150) ** 2);
    for (let i = 0; i < signal.length; i++) signal[i] += amplitude * Math.sin((2 * Math.PI * f * i) / RATE);
  }
  return signal;
}

/** How strong a frequency is in the settled part of a signal, by the Goertzel filter over a Hann window. */
function strength(signal: Float32Array, frequency: number): number {
  const from = Math.round(RATE * 0.3);
  const length = signal.length - from;
  const coefficient = 2 * Math.cos((2 * Math.PI * frequency) / RATE);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < length; i++) {
    const windowed = signal[from + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length));
    const s0 = windowed + coefficient * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return Math.sqrt(s1 * s1 + s2 * s2 - coefficient * s1 * s2) / length;
}

function strongestOf(signal: Float32Array, frequencies: number[]): number {
  return frequencies.reduce((best, f) => (strength(signal, f) > strength(signal, best) ? f : best));
}

function semitonesBetween(a: number, b: number): number {
  return 12 * Math.log2(b / a);
}

function scan(from: number, to: number, step: number): number[] {
  const frequencies: number[] = [];
  for (let f = from; f <= to; f += step) frequencies.push(f);
  return frequencies;
}

describe('the audio worklet that moves a voice’s pitch and formants', () => {
  it('registers under the name the voice effects are known by, from its source alone', () => {
    expect(loadProcessor().name).toBe(VOICE_EFFECTS_PROCESSOR);
  });

  it('leaves a voice as it was, only late, where it is asked to move it nowhere', () => {
    const { Processor } = loadProcessor();
    const out = streamThrough(new Processor({ processorOptions: { pitch: 0, body: 0 } }), tone(440, 0.6));

    expect(strongestOf(out, scan(380, 500, 2))).toBe(440);
    expect(strength(out, 440)).toBeGreaterThan(strength(tone(440, 0.6), 440) * 0.7);
  });

  for (const pitch of [12, 5, -5, -9]) {
    it(`moves a tone ${pitch} semitones within a semitone`, () => {
      const { Processor } = loadProcessor();
      const out = streamThrough(new Processor({ processorOptions: { pitch, body: 0 } }), tone(330, 0.8));

      const heard = strongestOf(out, scan(150, 800, 1));

      expect(Math.abs(semitonesBetween(330 * 2 ** (pitch / 12), heard))).toBeLessThan(1);
    });
  }

  it('does not drown a lone tone moved far from where its own envelope peaks', () => {
    const { Processor } = loadProcessor();
    const out = streamThrough(new Processor({ processorOptions: { pitch: 12, body: 0 } }), tone(330, 0.8));

    expect(strength(out, 660)).toBeGreaterThan(strength(tone(330, 0.8), 330) * 0.08);
  });

  it('keeps a vowel’s formant where it was as it raises the pitch, so it does not sound sped up', () => {
    const { Processor } = loadProcessor();
    const out = streamThrough(new Processor({ processorOptions: { pitch: 7, body: 0 } }), vowel(150, 1000, 0.8));
    const raised = 150 * 2 ** (7 / 12);

    const loudest = strongestOf(
      out,
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((h) => h * raised)
    );

    expect(Math.abs(loudest - 1000)).toBeLessThan(raised);
  });

  for (const f0 of [110, 150, 220]) {
    it(`raises a ${f0} Hz vowel an octave, leaving the raised pitch’s harmonics and not the old odd ones`, () => {
      const { Processor } = loadProcessor();
      const out = streamThrough(new Processor({ processorOptions: { pitch: 12, body: 0 } }), vowel(f0, 1000, 0.8));
      const sum = (harmonics: number[]) => harmonics.reduce((total, h) => total + strength(out, h * f0), 0);

      expect(sum([2, 4, 6, 8])).toBeGreaterThan(sum([3, 5, 7, 9]) * 10);
    });
  }

  it('moves a vowel’s formant down for a thicker voice and leaves its pitch', () => {
    const { Processor } = loadProcessor();
    const out = streamThrough(new Processor({ processorOptions: { pitch: 0, body: 6 } }), vowel(150, 1000, 0.8));

    const loudest = strongestOf(
      out,
      [1, 2, 3, 4, 5, 6, 7, 8, 9].map((h) => h * 150)
    );

    expect(Math.abs(loudest - 1000 * 2 ** (-6 / 12))).toBeLessThanOrEqual(150);
    expect(strength(out, 150 * 2.5)).toBeLessThan(strength(out, loudest) * 0.2);
  });

  it('takes a new shift sent to it as it runs', () => {
    const { Processor } = loadProcessor();
    const processor = new Processor({ processorOptions: { pitch: 0, body: 0 } });

    processor.port.onmessage!({ data: { pitch: 12, body: 0 } });
    const out = streamThrough(processor, tone(330, 0.8));

    expect(Math.abs(semitonesBetween(660, strongestOf(out, scan(150, 800, 1))))).toBeLessThan(1);
  });

  it('asks to be kept running until it is told to stop, and then no more', () => {
    const { Processor } = loadProcessor();
    const processor = new Processor({ processorOptions: { pitch: 5, body: 0 } });
    const block = () => processor.process([[new Float32Array(BLOCK)]], [[new Float32Array(BLOCK)]]);

    expect(block()).toBe(true);
    processor.port.onmessage!({ data: { stop: true } });
    expect(block()).toBe(false);
  });

  it('writes silence for a missing input', () => {
    const { Processor } = loadProcessor();
    const processor = new Processor({ processorOptions: { pitch: 5, body: 0 } });
    const output = new Float32Array(BLOCK).fill(1);

    expect(processor.process([[]], [[output]])).toBe(true);
    expect(output.every((sample) => sample === 0)).toBe(true);
  });
});
