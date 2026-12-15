import { VoiceMixer } from '@axe/core/voice/voice-mixer';

type FakeNode = {
  kind: string;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  gain: { value: number; setTargetAtTime: ReturnType<typeof vi.fn> };
  fftSize: number;
  getFloatTimeDomainData: ReturnType<typeof vi.fn>;
  stream?: MediaStream;
};

function fakeNode(kind: string): FakeNode {
  return {
    kind,
    connect: vi.fn(),
    disconnect: vi.fn(),
    gain: { value: 1, setTargetAtTime: vi.fn() },
    fftSize: 2048,
    getFloatTimeDomainData: vi.fn(),
  };
}

function fakeContext() {
  const made: FakeNode[] = [];
  const make = (kind: string) => {
    const node = fakeNode(kind);
    made.push(node);
    return node;
  };
  const context = {
    currentTime: 2,
    destination: { kind: 'destination' },
    createGain: vi.fn(() => make('gain')),
    createAnalyser: vi.fn(() => make('analyser')),
    createMediaStreamSource: vi.fn((stream: MediaStream) => Object.assign(make('source'), { stream })),
  };
  return { context, made, of: (kind: string) => made.filter((node) => node.kind === kind) };
}

type FakeElement = {
  muted: boolean;
  srcObject: MediaStream | null;
  play: ReturnType<typeof vi.fn>;
  pause: ReturnType<typeof vi.fn>;
};

function fakeElement(): FakeElement {
  return { muted: false, srcObject: null, play: vi.fn(async () => undefined), pause: vi.fn() };
}

function setUp(speakers?: AudioNode) {
  const audio = fakeContext();
  const elements: FakeElement[] = [];
  const mixer = new VoiceMixer(
    audio.context as unknown as AudioContext,
    () => {
      const element = fakeElement();
      elements.push(element);
      return element as unknown as HTMLAudioElement;
    },
    speakers
  );
  const bus = audio.of('gain')[0];
  return { audio, elements, mixer, bus };
}

const streamA = { id: 'a' } as MediaStream;
const streamB = { id: 'b' } as MediaStream;

describe('the mix of the voices heard', () => {
  it('sends everything through one bus to the speakers', () => {
    const { bus, audio } = setUp();

    expect(bus.connect).toHaveBeenCalledWith(audio.context.destination);
  });

  it('sends the bus to the node given in the speakers’ place', () => {
    const space = { kind: 'space' } as unknown as AudioNode;
    const { bus, audio } = setUp(space);

    expect(bus.connect).toHaveBeenCalledWith(space);
    expect(bus.connect).not.toHaveBeenCalledWith(audio.context.destination);
  });

  it('plays each voice through a muted element, which Chrome needs to pass its sound on', () => {
    const { mixer, elements } = setUp();

    mixer.add('peer-a', streamA, 1);

    expect(elements).toHaveLength(1);
    expect(elements[0]).toMatchObject({ muted: true, srcObject: streamA });
    expect(elements[0].play).toHaveBeenCalled();
  });

  it('reads the level before the volume and sends the voice at its gain into the bus', () => {
    const { mixer, audio, bus } = setUp();

    mixer.add('peer-a', streamA, 0.5);

    const source = audio.of('source')[0];
    const analyser = audio.of('analyser')[0];
    const gain = audio.of('gain')[1];
    expect(source.stream).toBe(streamA);
    expect(source.connect).toHaveBeenCalledWith(analyser);
    expect(source.connect).toHaveBeenCalledWith(gain);
    expect(gain.gain.value).toBe(0.5);
    expect(gain.connect).toHaveBeenCalledWith(bus);
  });

  it('hands out the node a voice comes in on, before its volume, and none for a voice not mixed', () => {
    const { mixer, audio } = setUp();

    mixer.add('peer-a', streamA, 0.5);

    expect(mixer.sourceOf('peer-a')).toBe(audio.of('source')[0]);
    expect(mixer.sourceOf('peer-b')).toBeNull();
    mixer.remove('peer-a');
    expect(mixer.sourceOf('peer-a')).toBeNull();
  });

  it('mixes one voice under a key, the new stream in place of the old', () => {
    const { mixer, elements, audio } = setUp();
    mixer.add('peer-a', streamA, 1);

    mixer.add('peer-a', streamB, 1);

    expect(mixer.keys).toEqual(['peer-a']);
    expect(mixer.has('peer-a', streamB)).toBe(true);
    expect(mixer.has('peer-a', streamA)).toBe(false);
    expect(elements[0].srcObject).toBeNull();
    expect(audio.of('source')[0].disconnect).toHaveBeenCalled();
  });

  it('takes a voice out and lets its element go', () => {
    const { mixer, elements, audio } = setUp();
    mixer.add('peer-a', streamA, 1);

    mixer.remove('peer-a');
    mixer.remove('nobody');

    expect(mixer.has('peer-a')).toBe(false);
    expect(elements[0].pause).toHaveBeenCalled();
    expect(elements[0].srcObject).toBeNull();
    expect(audio.of('gain')[1].disconnect).toHaveBeenCalled();
  });

  it('glides one voice to a new volume, so the change never clicks', () => {
    const { mixer, audio } = setUp();
    mixer.add('peer-a', streamA, 1);

    mixer.setGain('peer-a', 0);
    mixer.setGain('nobody', 0);

    expect(audio.of('gain')[1].gain.setTargetAtTime).toHaveBeenCalledWith(0, 2, expect.any(Number));
  });

  it('silences every voice at the bus, and lets them be heard again', () => {
    const { mixer, bus } = setUp();

    mixer.setDeafened(true);
    mixer.setDeafened(false);

    expect(bus.gain.setTargetAtTime.mock.calls.map((call) => call[0])).toEqual([0, 1]);
  });

  it('reads how loud a voice is on the meter, and 0 for one not mixed', () => {
    const { mixer, audio } = setUp();
    mixer.add('peer-a', streamA, 0);
    audio.of('analyser')[0].getFloatTimeDomainData.mockImplementation((samples: Float32Array) => {
      samples.fill(10 ** (-40 / 20));
    });

    expect(mixer.meterOf('peer-a')).toBeCloseTo(50, 4);
    expect(mixer.meterOf('nobody')).toBe(0);
  });

  it('takes every voice out on disposal and mixes none in after', () => {
    const { mixer, bus, elements } = setUp();
    mixer.add('peer-a', streamA, 1);
    mixer.add('peer-b', streamB, 1);

    mixer.dispose();
    mixer.add('peer-c', streamA, 1);

    expect(mixer.keys).toEqual([]);
    expect(elements.every((element) => element.srcObject === null)).toBe(true);
    expect(bus.disconnect).toHaveBeenCalled();
  });
});
