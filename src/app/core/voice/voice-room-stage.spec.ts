import { PLAIN_CHAIN, type VoiceChainPlan } from '@axe/core/voice/voice-chain-plan';
import type { VoiceChain, VoiceChainMaker } from '@axe/core/voice/voice-outlet';
import { VoiceRoomStage } from '@axe/core/voice/voice-room-stage';

const HALL: VoiceChainPlan = { ...PLAIN_CHAIN, reverb: { seconds: 1.8, wet: 0.3 } };
const ECHO: VoiceChainPlan = { ...PLAIN_CHAIN, echo: { delay: 0.45, feedback: 0.35, wet: 0.45 } };

function fakeGain() {
  const node = {
    edges: [] as unknown[],
    gain: { value: 1, setTargetAtTime: vi.fn((value: number) => (node.gain.value = value)) },
    connect: vi.fn((target: unknown) => node.edges.push(target)),
    disconnect: vi.fn(() => (node.edges = [])),
  };
  return node;
}

function setUp(load?: () => Promise<VoiceChainMaker>) {
  const gains: ReturnType<typeof fakeGain>[] = [];
  const context = {
    currentTime: 1,
    destination: { kind: 'speakers' },
    createGain: () => {
      const gain = fakeGain();
      gains.push(gain);
      return gain;
    },
  };
  const chain = {
    apply: vi.fn<(plan: VoiceChainPlan) => Promise<void>>(async () => undefined),
    dispose: vi.fn<() => void>(),
  } satisfies VoiceChain;
  const makeChain = vi.fn<VoiceChainMaker>(() => chain);
  const loadChain = vi.fn(load ?? (async () => makeChain));
  const stage = new VoiceRoomStage(context as unknown as AudioContext, loadChain);
  const [input, straight] = gains;
  return { context, stage, input, straight, chain, makeChain, loadChain };
}

describe('VoiceRoomStage', () => {
  it('lets every voice straight out to the speakers, loading nothing, while no space is asked for', async () => {
    const { context, stage, input, straight, loadChain } = setUp();

    await stage.apply(PLAIN_CHAIN);

    expect(input.edges).toEqual([straight]);
    expect(straight.edges).toEqual([context.destination]);
    expect(straight.gain.value).toBe(1);
    expect(loadChain).not.toHaveBeenCalled();
  });

  it('passes the voices over to the space as it is asked for', async () => {
    const { context, stage, input, straight, chain, makeChain } = setUp();

    await stage.apply(HALL);

    expect(makeChain).toHaveBeenCalledWith(context, input, context.destination);
    expect(chain.apply).toHaveBeenCalledWith(HALL);
    expect(straight.gain.value).toBe(0);
  });

  it('keeps the chain built, letting the voices through it as they come once the space is taken away', async () => {
    const { stage, straight, chain, loadChain } = setUp();

    await stage.apply(HALL);
    await stage.apply(PLAIN_CHAIN);
    await stage.apply(ECHO);

    expect(loadChain).toHaveBeenCalledTimes(1);
    expect(chain.apply.mock.calls.map(([plan]) => plan)).toEqual([HALL, PLAIN_CHAIN, ECHO]);
    expect(straight.gain.value).toBe(0);
  });

  it('stays straight where the space is taken away before the chain has loaded', async () => {
    let loaded!: (maker: VoiceChainMaker) => void;
    const { stage, straight, chain } = setUp(() => new Promise((resolve) => (loaded = resolve)));

    const asked = stage.apply(HALL);
    await stage.apply(PLAIN_CHAIN);
    loaded(() => chain);
    await asked;

    expect(chain.apply).not.toHaveBeenCalled();
    expect(straight.gain.value).toBe(1);
  });

  it('builds nothing once let go, and lets the chain go with it', async () => {
    const { stage, input, straight, chain, makeChain } = setUp();
    await stage.apply(HALL);

    stage.dispose();
    await stage.apply(ECHO);

    expect(chain.dispose).toHaveBeenCalledTimes(1);
    expect(chain.apply).toHaveBeenCalledTimes(1);
    expect(makeChain).toHaveBeenCalledTimes(1);
    expect(input.disconnect).toHaveBeenCalled();
    expect(straight.disconnect).toHaveBeenCalled();
  });

  it('stays straight where the chain cannot be loaded', async () => {
    const { stage, straight } = setUp(() => Promise.reject(new Error('offline')));

    await stage.apply(HALL);

    expect(straight.gain.value).toBe(1);
  });
});
