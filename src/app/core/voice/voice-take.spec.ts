import {
  VOICE_TAKE_LEAD_MS,
  VOICE_TAKE_LONGEST_MS,
  VoiceTake,
  voiceTakeMimeType,
  type VoiceTakePiece,
} from '@axe/core/voice/voice-take';

type FakeNode = {
  kind: string;
  connect: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
  delayTime: { value: number };
  channelCount: number;
  channelCountMode: string;
  stream: MediaStream;
};

function fakeNode(kind: string): FakeNode {
  return {
    kind,
    connect: vi.fn(),
    disconnect: vi.fn(),
    delayTime: { value: 0 },
    channelCount: 2,
    channelCountMode: 'max',
    stream: { id: `${kind}-stream` } as MediaStream,
  };
}

class FakeRecorder {
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/webm;codecs=opus';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;

  constructor(readonly stream: MediaStream) {}

  start(): void {
    this.state = 'recording';
  }

  stop(): void {
    this.state = 'inactive';
  }

  /** Hands over what was taken down and says it stopped, as the browser does after `stop`. */
  finish(bytes = 'voice'): void {
    this.ondataavailable?.({ data: new Blob([bytes]) });
    this.onstop?.();
  }
}

function setUp() {
  const made: FakeNode[] = [];
  const make = (kind: string) => {
    const node = fakeNode(kind);
    made.push(node);
    return node;
  };
  const context = {
    createDelay: vi.fn(() => make('delay')),
    createMediaStreamDestination: vi.fn(() => make('destination')),
  };
  const recorders: FakeRecorder[] = [];
  const pieces: VoiceTakePiece[] = [];
  const source = make('source');
  const take = new VoiceTake(
    context as unknown as AudioContext,
    source as unknown as AudioNode,
    (piece) => pieces.push(piece),
    (stream) => {
      const recorder = new FakeRecorder(stream);
      recorders.push(recorder);
      return recorder as unknown as MediaRecorder;
    }
  );
  const delay = made.find((node) => node.kind === 'delay')!;
  const destination = made.find((node) => node.kind === 'destination')!;
  return { take, recorders, pieces, source, delay, destination, make };
}

describe('voiceTakeMimeType', () => {
  it('keeps a voice as Opus in WebM where the browser records it', () => {
    expect(voiceTakeMimeType(() => true)).toBe('audio/webm;codecs=opus');
  });

  it('falls back to Ogg, then to what Safari records, then to the browser choosing', () => {
    expect(voiceTakeMimeType((type) => type.startsWith('audio/ogg'))).toBe('audio/ogg;codecs=opus');
    expect(voiceTakeMimeType((type) => type === 'audio/mp4')).toBe('audio/mp4');
    expect(voiceTakeMimeType(() => false)).toBe('');
  });
});

describe('VoiceTake', () => {
  it('takes the voice through a delay as long as the lead into one channel', () => {
    const { source, delay, destination } = setUp();

    expect(delay.delayTime.value).toBe(VOICE_TAKE_LEAD_MS / 1000);
    expect(source.connect).toHaveBeenCalledWith(delay);
    expect(delay.connect).toHaveBeenCalledWith(destination);
    expect(destination.channelCount).toBe(1);
    expect(destination.channelCountMode).toBe('explicit');
  });

  it('takes nothing down until the voice speaks', () => {
    const { take, recorders } = setUp();

    take.update(false, 1_000);
    take.update(false, 2_000);

    expect(recorders).toHaveLength(0);
  });

  it('starts a piece as the voice speaks, timed from the lead before it', () => {
    const { take, recorders, destination } = setUp();

    take.update(true, 10_000);

    expect(recorders).toHaveLength(1);
    expect(recorders[0].stream).toBe(destination.stream);
    expect(recorders[0].state).toBe('recording');
  });

  it('ends the piece once the voice has been quiet as long as the lead, at the moment it fell quiet', () => {
    const { take, recorders, pieces } = setUp();
    take.update(true, 10_000);
    take.update(true, 12_000);

    take.update(false, 12_050);
    take.update(false, 12_050 + VOICE_TAKE_LEAD_MS - 1);
    expect(recorders[0].state).toBe('recording');
    take.update(false, 12_050 + VOICE_TAKE_LEAD_MS);
    expect(recorders[0].state).toBe('inactive');
    recorders[0].finish();

    expect(pieces).toHaveLength(1);
    expect(pieces[0].startedAt).toBe(10_000 - VOICE_TAKE_LEAD_MS);
    expect(pieces[0].endedAt).toBe(12_050);
    expect(pieces[0].blob.type).toBe('audio/webm;codecs=opus');
  });

  it('goes on with the same piece where the voice speaks again before the delay catches up', () => {
    const { take, recorders } = setUp();
    take.update(true, 10_000);
    take.update(false, 11_000);

    take.update(true, 11_100);
    take.update(false, 11_100 + VOICE_TAKE_LEAD_MS);

    expect(recorders).toHaveLength(1);
    expect(recorders[0].state).toBe('recording');
  });

  it('cuts a long piece and goes on in the next from the same moment', () => {
    const { take, recorders, pieces } = setUp();
    take.update(true, 10_000);
    const cut = 10_000 + VOICE_TAKE_LONGEST_MS;

    take.update(true, cut - 1);
    expect(recorders).toHaveLength(1);
    take.update(true, cut);
    recorders[0].finish();

    expect(recorders).toHaveLength(2);
    expect(recorders[1].state).toBe('recording');
    expect(pieces[0].endedAt).toBe(cut - VOICE_TAKE_LEAD_MS);
  });

  it('hands on nothing for a piece with nothing taken down', () => {
    const { take, recorders, pieces } = setUp();
    take.update(true, 10_000);
    take.update(false, 10_100);
    take.update(false, 10_100 + VOICE_TAKE_LEAD_MS);

    recorders[0].onstop?.();

    expect(pieces).toHaveLength(0);
  });

  it('takes the voice from a new node, letting the old one go', () => {
    const { take, source, delay, make } = setUp();
    const next = make('source');

    take.useSource(next as unknown as AudioNode);

    expect(source.disconnect).toHaveBeenCalledWith(delay);
    expect(next.connect).toHaveBeenCalledWith(delay);
  });

  it('ends the piece under way as it is let go, and takes nothing down after', () => {
    const { take, recorders, pieces, source, delay } = setUp();
    take.update(true, 10_000);

    take.dispose(11_000);
    recorders[0].finish();
    take.update(true, 12_000);

    expect(pieces[0].endedAt).toBe(11_000 - VOICE_TAKE_LEAD_MS);
    expect(recorders).toHaveLength(1);
    expect(source.disconnect).toHaveBeenCalledWith(delay);
    expect(delay.disconnect).toHaveBeenCalled();
  });

  it('gives up taking a voice the browser cannot record', () => {
    const made: FakeNode[] = [];
    const context = {
      createDelay: vi.fn(() => {
        const node = fakeNode('delay');
        made.push(node);
        return node;
      }),
      createMediaStreamDestination: vi.fn(() => fakeNode('destination')),
    };
    const makeRecorder = vi.fn(() => {
      throw new Error('unsupported');
    });
    const take = new VoiceTake(
      context as unknown as AudioContext,
      fakeNode('source') as unknown as AudioNode,
      () => undefined,
      makeRecorder
    );

    take.update(true, 10_000);
    take.update(true, 10_050);

    expect(makeRecorder).toHaveBeenCalledTimes(1);
  });
});
