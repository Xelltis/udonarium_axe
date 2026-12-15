import { PLAIN_CHAIN, type VoiceChainPlan } from '@axe/core/voice/voice-chain-plan';
import { type VoiceChain, type VoiceChainMaker, VoiceOutlet } from '@axe/core/voice/voice-outlet';

class FakeTrack {
  enabled = true;
  stopped = false;
  readonly copies: FakeTrack[] = [];

  clone(): FakeTrack {
    const copy = new FakeTrack();
    this.copies.push(copy);
    return copy;
  }

  stop(): void {
    this.stopped = true;
  }
}

function fakeGain() {
  const node = {
    edges: [] as unknown[],
    gain: { value: 1, setTargetAtTime: vi.fn((value: number) => (node.gain.value = value)) },
    connect: vi.fn((target: unknown) => node.edges.push(target)),
    disconnect: vi.fn(() => (node.edges = [])),
  };
  return node;
}

function fakeContext() {
  const sent: FakeTrack[] = [];
  const gains: ReturnType<typeof fakeGain>[] = [];
  const destinations: { channelCount: number; channelCountMode: string }[] = [];
  const context = {
    currentTime: 1,
    destination: { kind: 'speakers' },
    createGain: () => {
      const gain = fakeGain();
      gains.push(gain);
      return gain;
    },
    createMediaStreamDestination: () => {
      const track = new FakeTrack();
      sent.push(track);
      const destination = { channelCount: 2, channelCountMode: 'max', stream: { getAudioTracks: () => [track] } };
      destinations.push(destination);
      return destination;
    },
  };
  return { context, sent, gains, destinations };
}

function fakeChain() {
  return {
    apply: vi.fn<(plan: VoiceChainPlan) => Promise<void>>(async () => undefined),
    dispose: vi.fn<() => void>(),
  } satisfies VoiceChain;
}

function setUp(load?: () => Promise<VoiceChainMaker>, speakers?: AudioNode) {
  const audio = fakeContext();
  const microphone = new FakeTrack();
  const chains: ReturnType<typeof fakeChain>[] = [];
  const maker: VoiceChainMaker = () => {
    const chain = fakeChain();
    chains.push(chain);
    return chain;
  };
  const loadChain = vi.fn(load ?? (async () => maker));
  const outlet = new VoiceOutlet(
    audio.context as unknown as AudioContext,
    { kind: 'source' } as unknown as AudioNode,
    microphone as unknown as MediaStreamTrack,
    loadChain,
    speakers
  );
  const copy = microphone.copies[0];
  const monitor = () => audio.gains.find((gain) => gain.edges.includes(audio.context.destination));
  return { audio, outlet, copy, chains, loadChain, maker, monitor };
}

const robot: VoiceChainPlan = { ...PLAIN_CHAIN, ring: 1 };
const phone: VoiceChainPlan = { ...PLAIN_CHAIN, band: 'phone' };

describe('a microphone’s voice on its way out', () => {
  it('sends the voice as it is as a copy of the microphone’s track, off at first, through no chain at all', async () => {
    const { outlet, copy, loadChain } = setUp();

    expect(outlet.track).toBe(copy);
    expect(copy.enabled).toBe(false);
    expect(await outlet.apply(PLAIN_CHAIN)).toBe(false);
    expect(loadChain).not.toHaveBeenCalled();
  });

  it('turns the track sent on and off', () => {
    const { outlet, copy } = setUp();

    outlet.setSending(true);
    expect(copy.enabled).toBe(true);
    outlet.setSending(false);
    expect(copy.enabled).toBe(false);
  });

  it('sends a changed voice out of the chain, as one channel, on or off as the copy was', async () => {
    const { audio, outlet, chains } = setUp();
    outlet.setSending(true);

    expect(await outlet.apply(robot)).toBe(true);

    expect(chains[0].apply).toHaveBeenCalledWith(robot);
    expect(outlet.track).toBe(audio.sent[0]);
    expect(audio.sent[0].enabled).toBe(true);
    expect(audio.destinations[0]).toMatchObject({ channelCount: 1, channelCountMode: 'explicit' });
  });

  it('keeps the track for one changed voice after another, the chain taking the new one', async () => {
    const { outlet, chains, loadChain } = setUp();
    await outlet.apply(robot);

    expect(await outlet.apply(phone)).toBe(false);

    expect(chains).toHaveLength(1);
    expect(chains[0].apply).toHaveBeenLastCalledWith(phone);
    expect(loadChain).toHaveBeenCalledTimes(1);
  });

  it('goes back to the copy for the voice as it is, letting the chain and its track go', async () => {
    const { audio, outlet, copy, chains } = setUp();
    await outlet.apply(robot);

    expect(await outlet.apply(PLAIN_CHAIN)).toBe(true);

    expect(outlet.track).toBe(copy);
    expect(chains[0].dispose).toHaveBeenCalled();
    expect(audio.sent[0].stopped).toBe(true);
  });

  it('goes on sending the copy until the changed voice sounds, so the voice is never cut off', async () => {
    let sounded!: () => void;
    const slow: VoiceChain = { apply: () => new Promise<void>((done) => (sounded = done)), dispose: vi.fn() };
    const { audio, outlet, copy } = setUp(async () => () => slow);

    const applying = outlet.apply(robot);
    for (let i = 0; i < 5; i++) await Promise.resolve();
    expect(sounded).toBeDefined();
    expect(outlet.track).toBe(copy);
    sounded();

    expect(await applying).toBe(true);
    expect(outlet.track).toBe(audio.sent[0]);
  });

  it('keeps the voice as it is where the chain cannot be loaded', async () => {
    const { outlet, copy } = setUp(async () => {
      throw new Error('offline');
    });

    expect(await outlet.apply(robot)).toBe(false);
    expect(outlet.track).toBe(copy);
  });

  it('builds no chain for a change taken back before the chain was loaded', async () => {
    let load!: (maker: VoiceChainMaker) => void;
    const { outlet, copy, chains, maker } = setUp(() => new Promise((done) => (load = done)));

    const first = outlet.apply(robot);
    expect(await outlet.apply(PLAIN_CHAIN)).toBe(false);
    load(maker);

    expect(await first).toBe(false);
    expect(chains).toHaveLength(0);
    expect(outlet.track).toBe(copy);
  });

  it('lets the reader hear the voice as it is through the chain, sending the copy still', async () => {
    const { audio, outlet, copy, chains, monitor } = setUp();

    await outlet.hear(true);

    expect(chains[0].apply).toHaveBeenCalledWith(PLAIN_CHAIN);
    expect(monitor()?.gain.value).toBe(1);
    expect(outlet.track).toBe(copy);
    expect(audio.sent[0].stopped).toBe(false);
  });

  it('lets the reader hear the voice where the speakers are given in another node’s place', async () => {
    const space = { kind: 'space' } as unknown as AudioNode;
    const { audio, outlet } = setUp(undefined, space);

    await outlet.hear(true);

    const heard = audio.gains.find((gain) => gain.edges.includes(space));
    expect(heard?.gain.value).toBe(1);
    expect(audio.gains.some((gain) => gain.edges.includes(audio.context.destination))).toBe(false);
  });

  it('lets the chain go as the reader stops hearing the voice as it is', async () => {
    const { outlet, chains } = setUp();
    await outlet.hear(true);

    await outlet.hear(false);

    expect(chains[0].dispose).toHaveBeenCalled();
  });

  it('only quiets the voice heard back where it is changed, the changed voice going on', async () => {
    const { audio, outlet, chains, monitor } = setUp();
    await outlet.apply(robot);
    await outlet.hear(true);

    await outlet.hear(false);

    expect(monitor()?.gain.value).toBe(0);
    expect(chains[0].dispose).not.toHaveBeenCalled();
    expect(outlet.track).toBe(audio.sent[0]);
  });

  it('keeps a change on its way when the reader stops hearing the voice meanwhile', async () => {
    const { audio, outlet, chains } = setUp();
    await outlet.hear(true);
    let sounded!: () => void;
    chains[0].apply.mockImplementationOnce(() => new Promise<void>((done) => (sounded = done)));
    const applying = outlet.apply(robot);
    for (let i = 0; i < 5; i++) await Promise.resolve();

    await outlet.hear(false);
    sounded();

    expect(await applying).toBe(true);
    expect(chains[0].dispose).not.toHaveBeenCalled();
    expect(outlet.track).toBe(audio.sent[0]);
  });

  it('lets everything go as it is done with, and changes nothing after', async () => {
    const { outlet, copy, chains } = setUp();
    await outlet.apply(robot);

    outlet.dispose();

    expect(copy.stopped).toBe(true);
    expect(chains[0].dispose).toHaveBeenCalled();
    expect(await outlet.apply(phone)).toBe(false);
  });
});
