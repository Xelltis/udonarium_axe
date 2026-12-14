import { PLAIN_CHAIN, sameChain, type VoiceChainPlan } from '@axe/core/voice/voice-chain-plan';
import { reverbImpulse, VoiceEffectChain } from '@axe/core/voice/voice-effect-chain';

class FakeParam {
  value: number;
  readonly setValueAtTime = vi.fn((value: number) => {
    this.value = value;
  });
  readonly linearRampToValueAtTime = vi.fn((value: number) => {
    this.value = value;
  });
  readonly cancelScheduledValues = vi.fn();

  constructor(value = 0) {
    this.value = value;
  }
}

interface FakeNode {
  readonly kind: string;
  edges: unknown[];
  readonly connect: ReturnType<typeof vi.fn>;
  readonly disconnect: ReturnType<typeof vi.fn>;
  readonly [key: string]: unknown;
}

function fakeNode(kind: string, extra: Record<string, unknown> = {}): FakeNode {
  const node: FakeNode = {
    kind,
    edges: [],
    connect: vi.fn((target: unknown) => {
      node.edges.push(target);
    }),
    disconnect: vi.fn((target?: unknown) => {
      node.edges = target === undefined ? [] : node.edges.filter((edge) => edge !== target);
    }),
    ...extra,
  };
  return node;
}

function fakeContext() {
  const made: FakeNode[] = [];
  const make = (kind: string, extra: Record<string, unknown> = {}) => {
    const node = fakeNode(kind, extra);
    made.push(node);
    return node;
  };
  const context = {
    currentTime: 3,
    sampleRate: 8000,
    createGain: () => make('gain', { gain: new FakeParam(1) }),
    createOscillator: () =>
      make('oscillator', { type: 'sine', frequency: new FakeParam(440), start: vi.fn(), stop: vi.fn() }),
    createBiquadFilter: () =>
      make('filter', { type: 'lowpass', frequency: new FakeParam(), Q: new FakeParam(), gain: new FakeParam() }),
    createWaveShaper: () => make('shaper', { curve: null, oversample: 'none' }),
    createConvolver: () => make('convolver', { normalize: false, buffer: null }),
    createDelay: () => make('delay', { delayTime: new FakeParam() }),
    createBuffer: (channels: number, length: number, sampleRate: number) => ({
      channels,
      length,
      sampleRate,
      copyToChannel: vi.fn(),
    }),
  };
  const of = (kind: string) => made.filter((node) => node.kind === kind);
  return { context, made, of };
}

function setUp(
  makeShifter: ReturnType<typeof vi.fn<() => Promise<FakeNode | null>>> = vi.fn(async () =>
    fakeNode('shifter', { port: { postMessage: vi.fn() } })
  )
) {
  const audio = fakeContext();
  const input = fakeNode('input');
  const output = fakeNode('output');
  const chain = new VoiceEffectChain(
    audio.context as unknown as AudioContext,
    input as unknown as AudioNode,
    output as unknown as AudioNode,
    makeShifter as never
  );
  return { audio, input, output, chain, makeShifter };
}

/** Whether sound put into one node comes out of another, following the connections. */
function reaches(from: unknown, to: unknown): boolean {
  const seen = new Set<unknown>();
  const next = [from];
  while (next.length) {
    const node = next.pop() as FakeNode;
    if (node === to) return true;
    if (seen.has(node) || !node?.edges) continue;
    seen.add(node);
    next.push(...node.edges);
  }
  return false;
}

const plan = (change: Partial<VoiceChainPlan>): VoiceChainPlan => ({ ...PLAIN_CHAIN, ...change });

describe('the chain of effects done to a voice', () => {
  afterEach(() => vi.useRealTimers());

  it('lets the voice straight through one gain where nothing is to be done to it', async () => {
    const { audio, input, output, chain, makeShifter } = setUp();

    await chain.apply(PLAIN_CHAIN);

    expect(audio.made).toHaveLength(1);
    expect(input.edges).toEqual([audio.made[0]]);
    expect(audio.made[0].edges).toEqual([output]);
    expect(makeShifter).not.toHaveBeenCalled();
  });

  it('fades the voice in as it starts, so it does not click', async () => {
    const { audio, chain } = setUp();

    await chain.apply(PLAIN_CHAIN);
    const fade = audio.made[0].gain as FakeParam;

    expect(fade.setValueAtTime).toHaveBeenCalledWith(0, 3);
    expect(fade.linearRampToValueAtTime).toHaveBeenCalledWith(1, 3.05);
  });

  it('moves the pitch and formants first, through the node made for them', async () => {
    const { input, output, chain, makeShifter } = setUp();

    await chain.apply(plan({ pitch: 5, body: -1, band: 'phone' }));
    const shifter = await makeShifter.mock.results[0].value;

    expect(makeShifter).toHaveBeenCalledWith(expect.anything(), { pitch: 5, body: -1 });
    expect(input.edges).toEqual([shifter]);
    expect(reaches(shifter, output)).toBe(true);
  });

  it('does the rest to a voice whose pitch cannot be moved where it is', async () => {
    const { audio, input, output, chain } = setUp(vi.fn(async () => null));

    await chain.apply(plan({ pitch: 5, echo: { delay: 0.3, feedback: 0.3, wet: 0.4 } }));

    expect(audio.of('delay')).toHaveLength(1);
    expect(reaches(input, output)).toBe(true);
  });

  it('rings a robot’s voice at a low rate by its own amount, the rest left as it came', async () => {
    const { audio, input, output, chain } = setUp();

    await chain.apply(plan({ ring: 0.75 }));
    const [oscillator] = audio.of('oscillator');
    const rung = audio.of('gain').find((node) => oscillator.edges.includes(node.gain))!;
    const gains = audio.of('gain').map((node) => (node.gain as FakeParam).value);

    expect((oscillator.frequency as FakeParam).value).toBe(50);
    expect(oscillator.start).toHaveBeenCalled();
    expect(input.edges).toContain(rung);
    expect(gains).toEqual(expect.arrayContaining([0.25, 0.75]));
    expect(reaches(rung, output)).toBe(true);
  });

  it('narrows a telephone’s voice to its band', async () => {
    const { audio, chain } = setUp();

    await chain.apply(plan({ band: 'phone' }));
    const filters = audio.of('filter').map((node) => [node.type, (node.frequency as FakeParam).value]);

    expect(filters).toEqual(
      expect.arrayContaining([
        ['highpass', 300],
        ['lowpass', 3400],
      ])
    );
    expect(audio.of('shaper')).toHaveLength(0);
  });

  it('narrows a radio’s voice further and overdrives it', async () => {
    const { audio, input, output, chain } = setUp();

    await chain.apply(plan({ band: 'radio' }));
    const [shaper] = audio.of('shaper');

    expect(shaper.curve).toBeInstanceOf(Float32Array);
    expect(reaches(input, shaper) && reaches(shaper, output)).toBe(true);
  });

  it('overdrives a radio’s voice only on its loud peaks, its quiet sounds going out at their own level', async () => {
    const { audio, chain } = setUp();

    await chain.apply(plan({ band: 'radio' }));
    const curve = audio.of('shaper')[0].curve as Float32Array;
    const middle = (curve.length - 1) / 2;
    const slope = (curve[Math.ceil(middle)] - curve[Math.floor(middle)]) / (2 / (curve.length - 1));
    const level = audio.of('gain').find((node) => {
      const value = (node.gain as FakeParam).value;
      return value > 0 && value < 1;
    })!;

    expect(slope * (level.gain as FakeParam).value).toBeCloseTo(1, 1);
    expect(curve.at(-1)! * (level.gain as FakeParam).value).toBeLessThan(0.5);
  });

  it('rings the voice in a space as long as asked, beside the voice as it came', async () => {
    const { audio, input, output, chain } = setUp();

    await chain.apply(plan({ reverb: { seconds: 1.5, wet: 0.3 } }));
    const [convolver] = audio.of('convolver');

    expect(convolver.buffer).toMatchObject({ channels: 1, length: 12000, sampleRate: 8000 });
    expect(input.edges).toContain(convolver);
    expect(input.edges).toHaveLength(2);
    expect(reaches(convolver, output)).toBe(true);
  });

  it('brings the voice back as an echo as late as asked, again and again', async () => {
    const { audio, output, chain } = setUp();

    await chain.apply(plan({ echo: { delay: 0.35, feedback: 0.4, wet: 0.5 } }));
    const [delay] = audio.of('delay');
    const again = audio.of('gain').find((node) => (node.gain as FakeParam).value === 0.4)!;

    expect((delay.delayTime as FakeParam).value).toBe(0.35);
    expect(delay.edges).toContain(again);
    expect(again.edges).toContain(delay);
    expect(reaches(delay, output)).toBe(true);
  });

  it('builds nothing anew for a plan that does what is done already', async () => {
    const { audio, chain } = setUp();

    await chain.apply(plan({ band: 'phone' }));
    const count = audio.made.length;
    await chain.apply(plan({ band: 'phone' }));

    expect(audio.made).toHaveLength(count);
  });

  it('fades the old effects out as the new fade in, and lets the old go after', async () => {
    vi.useFakeTimers();
    const { audio, input, output, chain, makeShifter } = setUp();
    await chain.apply(plan({ pitch: 4, ring: 1 }));
    const oldShifter = await makeShifter.mock.results[0].value;
    const [oscillator] = audio.of('oscillator');
    const oldFade = audio.of('gain').find((node) => node.edges.includes(output))!;

    await chain.apply(PLAIN_CHAIN);
    const newFade = audio.made.at(-1)!;

    expect((oldFade.gain as FakeParam).linearRampToValueAtTime).toHaveBeenLastCalledWith(0, 3.05);
    expect((newFade.gain as FakeParam).linearRampToValueAtTime).toHaveBeenLastCalledWith(1, 3.05);
    expect(input.edges).toContain(oldShifter);

    vi.advanceTimersByTime(150);

    expect(input.edges).toEqual([newFade]);
    expect(oscillator.stop).toHaveBeenCalled();
    expect((oldShifter.port as { postMessage: ReturnType<typeof vi.fn> }).postMessage).toHaveBeenCalledWith({
      stop: true,
    });
  });

  it('keeps the last plan asked for when an earlier one is still waiting for its pitch to be moved', async () => {
    let resolve!: (node: FakeNode) => void;
    const late = fakeNode('shifter', { port: { postMessage: vi.fn() } });
    const { input, output, chain } = setUp(vi.fn(() => new Promise<FakeNode>((done) => (resolve = done))));

    const first = chain.apply(plan({ pitch: 7 }));
    await chain.apply(plan({ band: 'phone' }));
    resolve(late);
    await first;

    expect(input.edges).not.toContain(late);
    expect((late.port as { postMessage: ReturnType<typeof vi.fn> }).postMessage).toHaveBeenCalledWith({ stop: true });
    expect(reaches(input, output)).toBe(true);
  });

  it('lets everything go as it is done with, and builds nothing after', async () => {
    const { audio, input, chain } = setUp();
    await chain.apply(plan({ ring: 1 }));
    const [oscillator] = audio.of('oscillator');

    chain.dispose();
    const count = audio.made.length;
    await chain.apply(plan({ band: 'radio' }));

    expect(input.edges).toEqual([]);
    expect(oscillator.stop).toHaveBeenCalled();
    expect(audio.made).toHaveLength(count);
  });
});

describe('the plans of a chain', () => {
  it('tell apart plans that differ in any stage, and match those that do not', () => {
    const echo = { delay: 0.3, feedback: 0.3, wet: 0.4 };

    expect(sameChain(plan({ echo }), plan({ echo: { ...echo } }))).toBe(true);
    expect(sameChain(plan({ echo }), plan({ echo: { ...echo, wet: 0.5 } }))).toBe(false);
    expect(sameChain(plan({ reverb: { seconds: 1, wet: 0.2 } }), PLAIN_CHAIN)).toBe(false);
    expect(sameChain(plan({ body: 1 }), PLAIN_CHAIN)).toBe(false);
  });
});

describe('the sound of a space ringing', () => {
  it('lasts as long as asked and is the same each time', () => {
    const impulse = reverbImpulse(8000, 2);

    expect(impulse).toHaveLength(16000);
    expect(reverbImpulse(8000, 2)).toEqual(impulse);
  });

  it('dies away by about 60 dB over its length', () => {
    const impulse = reverbImpulse(8000, 2);
    const energy = (from: number, to: number) => impulse.slice(from, to).reduce((sum, x) => sum + x * x, 0);

    const drop = 10 * Math.log10(energy(100, 1700) / energy(14400, 16000));

    expect(drop).toBeGreaterThan(45);
    expect(drop).toBeLessThan(70);
  });
});
