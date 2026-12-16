import { createEnvironmentInjector, EnvironmentInjector, runInInjectionContext } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ChatSpeakerService } from '@axe/application/chat/chat-speaker.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { VoiceCallService } from '@axe/application/voice/voice-call.service';
import { VOICE_CALL_DEVICES, type VoiceCallDevices } from '@axe/application/voice/voice-call-devices';
import { VoiceChoiceService } from '@axe/application/voice/voice-choice.service';
import { localDispatch, VOICE_CHANGED } from '@axe/core/network/network-messaging';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { readVoiceCallRoom, writeVoiceCallRoom } from '@axe/core/storage/voice-call-room';
import { ObjectStore } from '@axe/core/sync/object-store';
import { MicrophoneError, type MicrophoneOptions } from '@axe/core/voice/microphone';
import type { VoiceChainPlan } from '@axe/core/voice/voice-chain-plan';
import type { VoiceMixer } from '@axe/core/voice/voice-mixer';
import { type VoiceChainMaker, VoiceOutlet } from '@axe/core/voice/voice-outlet';
import type { VoiceRoomStage } from '@axe/core/voice/voice-room-stage';
import type { VoiceTransport } from '@axe/core/voice/voice-transport';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { presetVoice } from '@axe/domain/voice/voice-effect';
import { voiceRoomChainOf } from '@axe/domain/voice/voice-room-space';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

class FakeTrack {
  enabled = true;
  stopped = false;
  /** The copies made of it, as the call sends one. */
  readonly copies: FakeTrack[] = [];
  private readonly ended: (() => void)[] = [];

  stop(): void {
    this.stopped = true;
  }

  clone(): FakeTrack {
    const copy = new FakeTrack();
    this.copies.push(copy);
    return copy;
  }

  addEventListener(type: string, listener: () => void): void {
    if (type === 'ended') this.ended.push(listener);
  }

  end(): void {
    for (const listener of this.ended) listener();
  }
}

function fakeStream(track = new FakeTrack()): { stream: MediaStream; track: FakeTrack } {
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] } as unknown as MediaStream;
  return { stream, track };
}

class FakeMixer {
  readonly voices = new Map<string, { stream: MediaStream; gain: number }>();
  readonly meters = new Map<string, number>();
  /** Where the voices mixed go on their way to the speakers. */
  speakers: AudioNode | null = null;
  deafened = false;
  disposed = false;

  get keys(): string[] {
    return [...this.voices.keys()];
  }

  has(key: string, stream?: MediaStream): boolean {
    const voice = this.voices.get(key);
    return voice !== undefined && (stream === undefined || voice.stream === stream);
  }

  add(key: string, stream: MediaStream, gain: number): void {
    this.voices.set(key, { stream, gain });
  }

  remove(key: string): void {
    this.voices.delete(key);
  }

  setGain(key: string, gain: number): void {
    const voice = this.voices.get(key);
    if (voice) voice.gain = gain;
  }

  setDeafened(deafened: boolean): void {
    this.deafened = deafened;
  }

  meterOf(key: string): number {
    return this.voices.has(key) ? (this.meters.get(key) ?? 0) : 0;
  }

  sourceOf(key: string): AudioNode | null {
    return this.voices.has(key) ? ({ key } as unknown as AudioNode) : null;
  }

  dispose(): void {
    this.voices.clear();
    this.disposed = true;
  }
}

class FakeTransport implements VoiceTransport {
  onRenewed: (() => void) | null = null;
  readonly sent: MediaStreamTrack[] = [];
  readonly received: [string, string][] = [];
  readonly stoppedReceiving: string[] = [];
  readonly streams = new Map<string, MediaStream>();
  stoppedSending = 0;
  closed = false;

  async send(track: MediaStreamTrack): Promise<string> {
    this.sent.push(track);
    return `ref-${this.sent.length}`;
  }

  async stopSending(): Promise<void> {
    this.stoppedSending++;
  }

  async receive(peerId: string, trackRef: string): Promise<MediaStream | null> {
    this.received.push([peerId, trackRef]);
    return this.streams.get(peerId) ?? null;
  }

  async stopReceiving(peerId: string): Promise<void> {
    this.stoppedReceiving.push(peerId);
  }

  async close(): Promise<void> {
    this.closed = true;
  }
}

/** The microphone's level, in dB below full scale, as the fake analyser hands it over. */
let microphoneDb = -90;

/** A gain node as the way out of a voice uses one: where it leads, and how loud. */
interface FakeGain {
  edges: unknown[];
  gain: { value: number; setTargetAtTime: (value: number) => void };
  connect(target: unknown): void;
  disconnect(): void;
}

/** The space the voices heard ring in, as the call hands it each plan. */
class FakeRoomStage {
  readonly input = { kind: 'room stage' };
  readonly plans: VoiceChainPlan[] = [];
  disposed = false;

  async apply(plan: VoiceChainPlan): Promise<void> {
    this.plans.push(plan);
  }

  dispose(): void {
    this.disposed = true;
  }
}

function fakeContext() {
  const gains: FakeGain[] = [];
  const processed: FakeTrack[] = [];
  const stage = new FakeRoomStage();
  return {
    gains,
    /** The tracks the chain of effects has sent out, one for each time it was built. */
    processed,
    /** The space every voice heard in this context rings in on its way to the speakers. */
    stage,
    /** Whether this reader's own voice is heard on the speakers just now. */
    heardBack: () => gains.some((gain) => gain.edges.includes(stage.input) && gain.gain.value > 0),
    createGain: vi.fn(() => {
      const gain: FakeGain = {
        edges: [],
        gain: { value: 1, setTargetAtTime: (value: number) => (gain.gain.value = value) },
        connect: (target: unknown) => gain.edges.push(target),
        disconnect: () => (gain.edges = []),
      };
      gains.push(gain);
      return gain;
    }),
    createMediaStreamDestination: vi.fn(() => {
      const track = new FakeTrack();
      processed.push(track);
      return { channelCount: 2, channelCountMode: 'max', stream: { getAudioTracks: () => [track] } };
    }),
    resume: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    createMediaStreamSource: vi.fn((stream: MediaStream) => ({
      connect: vi.fn((node: { heard?: MediaStream }) => (node.heard = stream)),
      disconnect: vi.fn(),
    })),
    createAnalyser: vi.fn(() => {
      const analyser = {
        fftSize: 2048,
        heard: undefined as MediaStream | undefined,
        getFloatTimeDomainData: (samples: Float32Array) =>
          samples.fill(analyser.heard?.getAudioTracks()[0].enabled === false ? 0 : 10 ** (microphoneDb / 20)),
      };
      return analyser;
    }),
  };
}

async function settle(): Promise<void> {
  for (let i = 0; i < 20; i++) await Promise.resolve();
}

describe('VoiceCallService', () => {
  let service: VoiceCallService;
  let transport: FakeTransport;
  let mixer: FakeMixer;
  let context: ReturnType<typeof fakeContext>;
  let contexts: ReturnType<typeof fakeContext>[];
  /** The plans each chain of effects was asked for, one list a chain. */
  let chains: VoiceChainPlan[][];
  let microphones: FakeTrack[];
  let openMicrophone: ReturnType<typeof vi.fn<(options: MicrophoneOptions) => Promise<MediaStream>>>;
  let tick: (() => void) | null;
  let stopTicking: ReturnType<typeof vi.fn<() => void>>;
  let now: number;

  function seat(peerId: string, userId: string, voice = '', role: PeerRole = PeerRole.Player): PeerCursor {
    const cursor = new PeerCursor();
    cursor.peerId = peerId;
    cursor.userId = userId;
    cursor.name = peerId;
    cursor.role = role;
    cursor.voice = voice;
    cursor.initialize();
    return cursor;
  }

  function me(): PeerCursor {
    return PeerCursor.myCursor;
  }

  /** The copy of a microphone's track the call sends, the microphones counted as they were opened. */
  function sentOf(index: number): FakeTrack {
    return microphones[index].copies[0];
  }

  /** Lets the time go by and reads the levels as the call does every 50 ms. */
  function runFor(ms: number): void {
    const end = now + ms;
    while (now < end) {
      now += 50;
      tick?.();
    }
  }

  beforeEach(() => {
    microphoneDb = -90;
    now = 1000;
    tick = null;
    microphones = [];
    transport = new FakeTransport();
    mixer = new FakeMixer();
    context = fakeContext();
    contexts = [];
    chains = [];
    stopTicking = vi.fn<() => void>();
    const makeChain: VoiceChainMaker = () => {
      const plans: VoiceChainPlan[] = [];
      chains.push(plans);
      return { apply: async (plan) => void plans.push(plan), dispose: () => undefined };
    };
    openMicrophone = vi.fn(async () => {
      const { stream, track } = fakeStream();
      microphones.push(track);
      return stream;
    });
    const devices: VoiceCallDevices = {
      makeAudioContext: () => {
        const made = contexts.length === 0 ? context : fakeContext();
        contexts.push(made);
        return made as unknown as AudioContext;
      },
      openMicrophone,
      makeRoomStage: (made) => (made as unknown as ReturnType<typeof fakeContext>).stage as unknown as VoiceRoomStage,
      makeMixer: (made, speakers) => {
        mixer.speakers = speakers;
        return mixer as unknown as VoiceMixer;
      },
      makeOutlet: (made, source, track, speakers) =>
        new VoiceOutlet(made, source, track, async () => makeChain, speakers),
      startTicking: (intervalMs, onTick) => {
        expect(intervalMs).toBe(50);
        tick = onTick;
        return stopTicking;
      },
      now: () => now,
    };
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: VOICE_CALL_DEVICES, useValue: devices }],
    });
    PeerCursor.createMyCursor();
    me().peerId = 'me-peer';
    me().userId = 'me';
    me().role = PeerRole.Player;
    service = TestBed.inject(VoiceCallService);
    service.useTransport(async () => transport);
  });

  afterEach(async () => {
    await service.leave();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    localStorage.removeItem(STORAGE_KEYS.voiceCall);
  });

  describe('joining', () => {
    it('joins a player with the microphone on, sending its track and writing where it stands', async () => {
      await service.join();

      expect(service.phase()).toBe('in');
      expect(service.microphoneOn()).toBe(true);
      expect(context.resume).toHaveBeenCalled();
      expect(openMicrophone).toHaveBeenCalledWith({
        deviceId: '',
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });
      expect(transport.sent).toEqual([sentOf(0)]);
      expect(me().voice).toBe('on');
      expect(me().voiceTrack).toBe('ref-1');
      expect(me().voiceSpeakAs).toBe('name');
    });

    it('joins a guest as a listener, without asking for the microphone', async () => {
      me().role = PeerRole.Guest;

      await service.join();

      expect(me().voice).toBe('listen');
      expect(openMicrophone).not.toHaveBeenCalled();
      expect(transport.sent).toEqual([]);
      expect(service.microphoneOn()).toBe(false);
    });

    it('joins with the microphone off where the browser refuses it, and tells why', async () => {
      openMicrophone.mockRejectedValueOnce(new MicrophoneError('denied'));

      await service.join();

      expect(service.phase()).toBe('in');
      expect(service.trouble()).toBe('denied');
      expect(me().voice).toBe('off');
      expect(transport.sent).toEqual([]);
    });

    it('does not join where the room has no way to carry voices', async () => {
      service.useTransport(null);

      await service.join();

      expect(service.phase()).toBe('out');
      expect(service.trouble()).toBe('unavailable');
      expect(me().voice).toBe('');
    });

    it('does not join where the room it is in answers that it carries no voices', async () => {
      service.useTransport(() => null);

      await service.join();

      expect(service.phase()).toBe('out');
      expect(service.trouble()).toBe('unavailable');
      expect(context.resume).not.toHaveBeenCalled();
    });

    it('does not join where the way the voices travel cannot be opened, and lets the audio go', async () => {
      service.useTransport(async () => Promise.reject(new Error('no relay')));

      await service.join();

      expect(service.phase()).toBe('out');
      expect(service.trouble()).toBe('transport');
      expect(context.close).toHaveBeenCalled();
    });

    it('gives up a join overtaken by a leave, letting go of what it had opened', async () => {
      let open!: (transport: VoiceTransport) => void;
      service.useTransport(() => new Promise((resolve) => (open = resolve)));

      const joining = service.join();
      expect(service.phase()).toBe('joining');
      await service.leave();
      open(transport);
      await joining;

      expect(service.phase()).toBe('out');
      expect(transport.closed).toBe(true);
      expect(context.close).toHaveBeenCalled();
      expect(me().voice).toBe('');
    });

    it('gives up a join overtaken by a leave and a join still under way, leaving the later one in the call', async () => {
      const opens: ((transport: VoiceTransport) => void)[] = [];
      service.useTransport(() => new Promise((resolve) => opens.push(resolve)));
      const first = new FakeTransport();
      const joiningFirst = service.join();
      await service.leave();
      const joiningSecond = service.join();

      opens[0](first);
      await joiningFirst;
      expect(service.phase()).toBe('joining');
      opens[1](transport);
      await joiningSecond;

      expect(first.closed).toBe(true);
      expect(first.sent).toEqual([]);
      expect(transport.sent).toHaveLength(1);
      expect(service.phase()).toBe('in');
      expect(me().voiceTrack).toBe('ref-1');
    });
  });

  describe('sending the voice', () => {
    it('sends only while the voice is heard above the threshold, and 0.4 seconds after', async () => {
      await service.join();
      const track = sentOf(0);
      runFor(100);
      expect(track.enabled).toBe(false);
      expect(service.sending()).toBe(false);

      microphoneDb = -30;
      runFor(50);
      expect(track.enabled).toBe(true);
      expect(service.speaking().has('me-peer')).toBe(true);
      expect(service.ownMeter()).toBe(67);

      microphoneDb = -90;
      runFor(350);
      expect(track.enabled).toBe(true);
      runFor(50);
      expect(track.enabled).toBe(false);
      expect(service.speaking().has('me-peer')).toBe(false);
    });

    it('hears the microphone while its voice is held back, the copy sent being the one turned off', async () => {
      await service.join();
      runFor(100);
      expect(sentOf(0).enabled).toBe(false);
      expect(microphones[0].enabled).toBe(true);

      microphoneDb = -30;
      runFor(50);

      expect(service.ownMeter()).toBe(67);
      expect(sentOf(0).enabled).toBe(true);
    });

    it('sends nothing with the microphone off, however loud, and writes it off', async () => {
      await service.join();
      microphoneDb = -20;

      await service.setMicrophoneOn(false);
      runFor(100);

      expect(sentOf(0).enabled).toBe(false);
      expect(service.sending()).toBe(false);
      expect(me().voice).toBe('off');
      expect(service.speaking().size).toBe(0);
    });

    it('sends only while the key is held in that way of talking', async () => {
      service.setTalkMode('push');
      await service.join();
      microphoneDb = -30;
      runFor(100);
      expect(sentOf(0).enabled).toBe(false);

      service.setPushing(true);
      expect(sentOf(0).enabled).toBe(true);
      service.setPushing(false);
      expect(sentOf(0).enabled).toBe(false);
    });

    it('asks for the microphone the first time it is turned on after joining without it', async () => {
      openMicrophone.mockRejectedValueOnce(new MicrophoneError('busy'));
      await service.join();

      await service.setMicrophoneOn(true);

      expect(openMicrophone).toHaveBeenCalledTimes(2);
      expect(transport.sent).toEqual([sentOf(0)]);
      expect(me().voice).toBe('on');
      expect(service.trouble()).toBeNull();
    });

    it('goes on with the microphone off once it is unplugged', async () => {
      await service.join();

      microphones[0].end();

      expect(service.microphoneOn()).toBe(false);
      expect(service.trouble()).toBe('missing');
      expect(me().voice).toBe('off');
      expect(microphones[0].stopped).toBe(true);
    });

    it('takes a new microphone in place of the old, sending its track', async () => {
      await service.join();

      await service.setMicrophoneSettings({ microphone: 'usb', noiseSuppression: false });

      expect(openMicrophone).toHaveBeenLastCalledWith({
        deviceId: 'usb',
        echoCancellation: true,
        noiseSuppression: false,
        autoGainControl: true,
      });
      expect(microphones[0].stopped).toBe(true);
      expect(sentOf(0).stopped).toBe(true);
      expect(transport.sent).toEqual([sentOf(0), sentOf(1)]);
      expect(me().voiceTrack).toBe('ref-2');
    });
  });

  describe('the voice as it goes out', () => {
    const robot = presetVoice('robot');

    function choose(voice = robot): void {
      TestBed.inject(VoiceChoiceService).setOwnVoice(voice);
      TestBed.tick();
    }

    it('sends the voice chosen as it joins, out of the chain of effects', async () => {
      choose();

      await service.join();

      expect(transport.sent).toEqual([context.processed[0]]);
      expect(chains[0].at(-1)).toMatchObject({ ring: 1 });
    });

    it('sends the changed voice in place of the copy as it is chosen in the call, on as the copy was', async () => {
      await service.join();
      microphoneDb = -30;
      runFor(100);
      expect(sentOf(0).enabled).toBe(true);

      choose();
      await settle();

      expect(transport.sent).toEqual([sentOf(0), context.processed[0]]);
      expect(context.processed[0].enabled).toBe(true);
      expect(me().voiceTrack).toBe('ref-2');
    });

    it('goes back to the copy for the voice as it is, letting the chain go', async () => {
      choose();
      await service.join();

      choose(presetVoice('plain'));
      await settle();

      expect(transport.sent).toEqual([context.processed[0], sentOf(0)]);
      expect(context.processed[0].stopped).toBe(true);
    });

    it('reads the level from the microphone as it is, whatever is done to the voice', async () => {
      choose();
      await service.join();

      microphoneDb = -30;
      runFor(50);

      expect(service.ownMeter()).toBe(67);
      expect(context.processed[0].enabled).toBe(true);
    });

    it('turns the changed voice on and off with the key held, as the copy was', async () => {
      choose();
      service.setTalkMode('push');
      await service.join();

      service.setPushing(true);
      expect(context.processed[0].enabled).toBe(true);
      service.setPushing(false);
      expect(context.processed[0].enabled).toBe(false);
    });

    it('lets the reader hear their own voice in the call, and stops', async () => {
      await service.join();

      await service.setHearingSelf(true);
      await settle();
      expect(context.heardBack()).toBe(true);

      await service.setHearingSelf(false);
      expect(context.heardBack()).toBe(false);
      expect(transport.sent).toEqual([sentOf(0)]);
    });

    it('stops the reader hearing their own voice as they leave the call', async () => {
      await service.join();
      await service.setHearingSelf(true);

      await service.leave();

      expect(service.hearingSelf()).toBe(false);
    });

    it('opens the microphone out of the call for the reader to hear their own voice, and lets it go', async () => {
      await service.setHearingSelf(true);
      await settle();

      expect(openMicrophone).toHaveBeenCalledTimes(1);
      expect(contexts[0].heardBack()).toBe(true);
      expect(transport.sent).toEqual([]);

      await service.setHearingSelf(false);

      expect(microphones[0].stopped).toBe(true);
      expect(contexts[0].close).toHaveBeenCalled();
    });

    it('changes the voice heard out of the call as another is chosen', async () => {
      await service.setHearingSelf(true);
      await settle();

      choose();
      await settle();

      expect(chains[0].at(-1)).toMatchObject({ ring: 1 });
    });

    it('lets the microphone opened out of the call go as the call is joined, the voice heard on in it', async () => {
      await service.setHearingSelf(true);
      await settle();

      await service.join();
      await settle();

      expect(microphones[0].stopped).toBe(true);
      expect(contexts[0].close).toHaveBeenCalled();
      expect(contexts[1].heardBack()).toBe(true);
      expect(service.hearingSelf()).toBe(true);
    });

    it('tells of a microphone that cannot be had out of the call, and stops hearing', async () => {
      openMicrophone.mockRejectedValueOnce(new MicrophoneError('busy'));

      await service.setHearingSelf(true);

      expect(service.trouble()).toBe('busy');
      expect(service.hearingSelf()).toBe(false);
      expect(contexts[0].close).toHaveBeenCalled();
    });

    it('opens the microphone anew out of the call as another is chosen', async () => {
      await service.setHearingSelf(true);
      await settle();

      await service.setMicrophoneSettings({ microphone: 'usb' });
      await settle();

      expect(microphones[0].stopped).toBe(true);
      expect(openMicrophone).toHaveBeenLastCalledWith(expect.objectContaining({ deviceId: 'usb' }));
      expect(contexts[1].heardBack()).toBe(true);
    });
  });

  describe('the space the voices ring in', () => {
    async function chooseSpace(space: Parameters<typeof voiceRoomChainOf>[0]): Promise<void> {
      Config.instance.voiceRoomSpace = space;
      await settle();
      TestBed.tick();
    }

    it('sends the others’ voices and the reader’s own heard back through the space, plain at first', async () => {
      await service.join();
      await service.setHearingSelf(true);
      await settle();

      expect(mixer.speakers).toBe(context.stage.input);
      expect(context.heardBack()).toBe(true);
      expect(context.stage.plans).toEqual([voiceRoomChainOf('none')]);
    });

    it('rings every voice in the space the GM chooses, in the call and as it is joined', async () => {
      await chooseSpace('cave');
      await service.join();

      await chooseSpace('chapel');

      expect(context.stage.plans).toEqual([voiceRoomChainOf('cave'), voiceRoomChainOf('chapel')]);
    });

    it('rings the reader’s own voice heard out of the call in the space too', async () => {
      await chooseSpace('hall');
      await service.setHearingSelf(true);
      await settle();

      await chooseSpace('echo');

      expect(contexts[0].heardBack()).toBe(true);
      expect(contexts[0].stage.plans).toEqual([voiceRoomChainOf('hall'), voiceRoomChainOf('echo')]);
    });

    it('lets the space go with the call, and with the microphone opened out of it', async () => {
      await service.setHearingSelf(true);
      await settle();
      await service.join();
      await settle();

      await service.leave();

      expect(contexts[0].stage.disposed).toBe(true);
      expect(contexts[1].stage.disposed).toBe(true);
    });
  });

  describe('offering the call back after the page is loaded again', () => {
    /** Has this seat's link open in a room, or in none given an empty id, as the network tells it. */
    function enterRoom(roomId: string): void {
      const context = beMyself('me');
      Object.assign(context, { isRoom: roomId !== '', roomId });
      localDispatch('OPEN_NETWORK', { peerId: context.peerId });
    }

    /** The call as a page loaded again makes it, in an injector of its own that can be let go. */
    function loadedAgain(): { call: VoiceCallService; injector: EnvironmentInjector } {
      const injector = createEnvironmentInjector([], TestBed.inject(EnvironmentInjector));
      const call = runInInjectionContext(injector, () => new VoiceCallService());
      call.useTransport(async () => transport);
      return { call, injector };
    }

    it('notes the room whose call it joins, and forgets it as the reader leaves', async () => {
      enterRoom('room-1');

      await service.join();
      expect(readVoiceCallRoom()).toBe('room-1');
      expect(service.returnable()).toBe(false);

      await service.leave();
      expect(readVoiceCallRoom()).toBe('');
      expect(service.returnable()).toBe(false);
    });

    it('keeps the room noted as the page goes with the call, for the page loaded after it', async () => {
      enterRoom('room-1');
      const { call, injector } = loadedAgain();
      await call.join();

      injector.destroy();
      await settle();

      expect(call.phase()).toBe('out');
      expect(readVoiceCallRoom()).toBe('room-1');
    });

    it('offers the call back in the room whose call the tab was in, and no more once it joins', async () => {
      enterRoom('room-1');
      writeVoiceCallRoom('room-1');
      const { call, injector } = loadedAgain();

      expect(call.returnable()).toBe(true);
      await call.join();
      expect(call.returnable()).toBe(false);

      await call.leave();
      injector.destroy();
    });

    it('offers nothing in another room or in none, and offers the call back once the seat is in the room noted', () => {
      enterRoom('room-2');
      writeVoiceCallRoom('room-1');
      const { call, injector } = loadedAgain();
      expect(call.returnable()).toBe(false);

      enterRoom('room-1');
      expect(call.returnable()).toBe(true);

      enterRoom('');
      expect(call.returnable()).toBe(false);
      injector.destroy();
    });
  });

  describe('whom it speaks as', () => {
    let speaker: ChatSpeakerService;
    let speaking: GameCharacter | null;

    beforeEach(() => {
      speaker = TestBed.inject(ChatSpeakerService);
      speaking = null;
      vi.spyOn(speaker, 'current').mockImplementation(() => speaking);
    });

    function speakAs(identifier: string): void {
      speaking = identifier ? ({ identifier } as GameCharacter) : null;
      speaker.set(identifier);
      TestBed.tick();
    }

    it('writes the character the chat speaks as, and its own name to transcribe under until asked for the character’s', async () => {
      speakAs('hero');
      await service.join();

      expect(me().voiceCharacter).toBe('hero');
      expect(me().voiceSpeakAs).toBe('name');

      service.setSpeakAs('character');
      TestBed.tick();
      expect(me().voiceSpeakAs).toBe('hero');
    });

    it('follows the chat as it speaks as another, and as the seat itself', async () => {
      service.setSpeakAs('character');
      await service.join();

      speakAs('hero');
      expect([me().voiceCharacter, me().voiceSpeakAs]).toEqual(['hero', 'hero']);

      speakAs('');
      expect([me().voiceCharacter, me().voiceSpeakAs]).toEqual(['', 'name']);
    });

    it('writes no character out of the call, and lets it go as it leaves', async () => {
      speakAs('hero');
      expect(me().voiceCharacter).toBe('');

      await service.join();
      await service.leave();

      expect(me().voiceCharacter).toBe('');
    });
  });

  describe('hearing the others', () => {
    it('takes in each seat with a microphone in the call, at the volume chosen for its user', async () => {
      service.setPersonVolume('user-b', 50);
      const voiceA = fakeStream().stream;
      const voiceB = fakeStream().stream;
      transport.streams.set('peer-a', voiceA);
      transport.streams.set('peer-b', voiceB);
      seat('peer-a', 'user-a', 'on');
      const b = seat('peer-b', 'user-b', 'off');
      b.voiceTrack = 'session-b/track';
      seat('peer-c', 'user-c', 'listen');
      seat('peer-d', 'user-d', '');

      await service.join();
      await settle();

      expect(transport.received).toEqual([
        ['peer-a', ''],
        ['peer-b', 'session-b/track'],
      ]);
      expect(mixer.voices.get('peer-a')).toEqual({ stream: voiceA, gain: 1 });
      expect(mixer.voices.get('peer-b')).toEqual({ stream: voiceB, gain: 0.5 });
    });

    it('takes in a seat that joins later, and lets one go that leaves the call or the room', async () => {
      transport.streams.set('peer-a', fakeStream().stream);
      transport.streams.set('peer-b', fakeStream().stream);
      await service.join();
      const a = seat('peer-a', 'user-a', '');
      const b = seat('peer-b', 'user-b', '');
      await settle();
      expect(mixer.keys).toEqual([]);

      a.voice = 'on';
      b.voice = 'on';
      await settle();
      expect(mixer.keys.sort()).toEqual(['peer-a', 'peer-b']);

      a.voice = '';
      ObjectStore.instance.remove(b);
      await settle();
      expect(mixer.keys).toEqual([]);
      expect(transport.stoppedReceiving.sort()).toEqual(['peer-a', 'peer-b']);
    });

    it('takes a seat in anew once it sends under another name', async () => {
      transport.streams.set('peer-a', fakeStream().stream);
      const a = seat('peer-a', 'user-a', 'on');
      a.voiceTrack = 's1/t';
      await service.join();
      await settle();

      a.voiceTrack = 's2/t';
      await settle();

      expect(transport.received).toEqual([
        ['peer-a', 's1/t'],
        ['peer-a', 's2/t'],
      ]);
      expect(transport.stoppedReceiving).toEqual(['peer-a']);
      expect(mixer.has('peer-a')).toBe(true);
    });

    it('asks again for a seat whose voice could not be found once its seat changes', async () => {
      const a = seat('peer-a', 'user-a', 'on');
      await service.join();
      await settle();
      expect(mixer.keys).toEqual([]);

      transport.streams.set('peer-a', fakeStream().stream);
      a.voice = 'off';
      await settle();

      expect(mixer.has('peer-a')).toBe(true);
    });

    it('tells who is speaking from the level of each voice taken in', async () => {
      transport.streams.set('peer-a', fakeStream().stream);
      seat('peer-a', 'user-a', 'on');
      await service.join();
      await settle();

      mixer.meters.set('peer-a', 40);
      runFor(50);
      expect([...service.speaking()]).toEqual(['peer-a']);

      mixer.meters.set('peer-a', 0);
      runFor(250);
      expect(service.speaking().has('peer-a')).toBe(true);
      runFor(50);
      expect(service.speaking().has('peer-a')).toBe(false);
    });

    it('hands out where each voice can be taken from, the others as they come in and this reader as they go out', async () => {
      transport.streams.set('peer-a', fakeStream().stream);
      seat('peer-a', 'user-a', 'on');
      expect(service.sources()).toBeNull();
      await service.join();
      await settle();

      const sources = service.sources();

      expect(sources?.context).toBe(context);
      expect(sources?.own).toEqual({ peerId: 'me-peer', track: sentOf(0) });
      expect(sources?.heardOf('peer-a')).toEqual({ key: 'peer-a' });
      expect(sources?.heardOf('peer-x')).toBeNull();
      await service.leave();
      expect(service.sources()).toBeNull();
    });

    it('calls back on each tick once who is speaking is read, until told to stop', async () => {
      transport.streams.set('peer-a', fakeStream().stream);
      seat('peer-a', 'user-a', 'on');
      await service.join();
      await settle();
      const heard: string[][] = [];
      const stop = service.onTick(() => heard.push([...service.speaking()]));

      mixer.meters.set('peer-a', 40);
      runFor(50);
      stop();
      runFor(50);

      expect(heard).toEqual([['peer-a']]);
    });

    it('turns one user up, down or off for this reader alone, and remembers it', async () => {
      transport.streams.set('peer-a', fakeStream().stream);
      seat('peer-a', 'user-a', 'on');
      await service.join();
      await settle();

      service.setPersonVolume('user-a', 150);
      expect(mixer.voices.get('peer-a')?.gain).toBe(1.5);
      service.setPersonMuted('user-a', true);
      expect(mixer.voices.get('peer-a')?.gain).toBe(0);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.voiceCall) ?? '{}').people).toEqual({
        'user-a': { volume: 150, muted: true },
      });
    });

    it('sends again and takes every voice in again once the link is made anew', async () => {
      const a = seat('peer-a', 'user-a', 'on');
      a.voiceTrack = 'pub-a';
      transport.streams.set('peer-a', fakeStream().stream);
      await service.join();
      await settle();
      const before = mixer.voices.get('peer-a')?.stream;
      transport.streams.set('peer-a', fakeStream().stream);

      transport.onRenewed?.();
      await settle();

      expect(transport.sent).toEqual([sentOf(0), sentOf(0)]);
      expect(me().voiceTrack).toBe('ref-2');
      expect(transport.received).toEqual([
        ['peer-a', 'pub-a'],
        ['peer-a', 'pub-a'],
      ]);
      expect(mixer.voices.get('peer-a')?.stream).not.toBe(before);
    });

    it('hears none of the others while deafened', async () => {
      await service.join();

      service.setDeafened(true);

      expect(mixer.deafened).toBe(true);
      expect(service.deafened()).toBe(true);
    });
  });

  describe('a change of role', () => {
    it('stops a player made a guest speaking, and lets it listen', async () => {
      await service.join();

      me().role = PeerRole.Guest;
      await settle();

      expect(me().voice).toBe('listen');
      expect(microphones[0].stopped).toBe(true);
      expect(transport.stoppedSending).toBe(1);
      expect(me().voiceTrack).toBe('');
      expect(service.microphoneOn()).toBe(false);
    });

    it('lets a guest made a player start with the microphone off, to turn on when it chooses', async () => {
      me().role = PeerRole.Guest;
      await service.join();

      me().role = PeerRole.Player;
      await settle();

      expect(me().voice).toBe('off');
      expect(openMicrophone).not.toHaveBeenCalled();
      await service.setMicrophoneOn(true);
      expect(me().voice).toBe('on');
    });

    it('keeps a guest from turning the microphone on', async () => {
      me().role = PeerRole.Guest;
      await service.join();

      await service.setMicrophoneOn(true);

      expect(openMicrophone).not.toHaveBeenCalled();
      expect(me().voice).toBe('listen');
    });
  });

  describe('leaving', () => {
    it('lets the microphone, every voice and the audio go, and writes the seat out of the call', async () => {
      transport.streams.set('peer-a', fakeStream().stream);
      seat('peer-a', 'user-a', 'on');
      await service.join();
      await settle();

      await service.leave();

      expect(service.phase()).toBe('out');
      expect(stopTicking).toHaveBeenCalled();
      expect(microphones[0].stopped).toBe(true);
      expect(mixer.disposed).toBe(true);
      expect(transport.closed).toBe(true);
      expect(context.close).toHaveBeenCalled();
      expect(me().voice).toBe('');
      expect(me().voiceTrack).toBe('');
      expect(service.speaking().size).toBe(0);
    });

    it('forgets what went wrong in the call', async () => {
      await service.join();
      microphones[0].end();
      expect(service.trouble()).toBe('missing');

      await service.leave();

      expect(service.trouble()).toBeNull();
    });

    it('follows the seats no more once out of the call', async () => {
      await service.join();
      await service.leave();
      transport.streams.set('peer-a', fakeStream().stream);

      seat('peer-a', 'user-a', 'on');
      await settle();

      expect(transport.received).toEqual([]);
    });

    it('leaves the call the room server’s admin takes away, telling the reader so once', async () => {
      const snackbar = TestBed.inject(SnackbarService);
      writeVoiceCallRoom('room-1');
      await service.join();

      localDispatch(VOICE_CHANGED, false);
      expect(service.phase()).toBe('in');
      localDispatch(VOICE_CHANGED, true);
      await settle();

      expect(service.phase()).toBe('out');
      expect(transport.closed).toBe(true);
      expect(me().voice).toBe('');
      expect(readVoiceCallRoom()).toBe('');
      expect(snackbar.current()?.message).toBe(TestBed.inject(TRANSLATE_FN)('voice.withdrawn'));
      snackbar.dismiss();

      localDispatch(VOICE_CHANGED, true);
      expect(snackbar.current()).toBeNull();
    });
  });
});
