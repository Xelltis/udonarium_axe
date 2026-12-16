import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import {
  REPLAY_VOICE_DEVICES,
  REPLAY_VOICE_STORE,
  type ReplayVoiceDevices,
} from '@axe/application/voice/replay-voice-devices';
import { VoiceCallService, type VoiceCallSources } from '@axe/application/voice/voice-call.service';
import { VoiceReplayRecorderService } from '@axe/application/voice/voice-replay-recorder.service';
import { VoiceRoomSpaceService } from '@axe/application/voice/voice-room-space.service';
import { Logger } from '@axe/core/logging/logger';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { ReplayVoicePieceInput } from '@axe/core/voice/replay-voice-store';
import type { VoiceTakePiece } from '@axe/core/voice/voice-take';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import type { VoiceRoomSpace } from '@axe/domain/voice/voice-room-space';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** A voice being taken down, as the service drives it. */
class FakeTake {
  readonly updates: [boolean, number][] = [];
  readonly sources: unknown[];
  disposedAt: number | null = null;

  constructor(
    readonly context: unknown,
    source: unknown,
    readonly onPiece: (piece: VoiceTakePiece) => void
  ) {
    this.sources = [source];
  }

  useSource(source: AudioNode): void {
    this.sources.push(source);
  }

  update(speaking: boolean, now: number): void {
    this.updates.push([speaking, now]);
  }

  dispose(now: number): void {
    this.disposedAt = now;
  }

  /** Hands over a piece, as one is whole. */
  hand(startedAt: number, endedAt: number): void {
    this.onPiece({ startedAt, endedAt, blob: new Blob(['voice'], { type: 'audio/webm' }) });
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 5; i++) await Promise.resolve();
}

describe('VoiceReplayRecorderService', () => {
  const context = { kind: 'context' } as unknown as AudioContext;
  let phase: ReturnType<typeof signal<'out' | 'joining' | 'in'>>;
  let speaking: ReturnType<typeof signal<ReadonlySet<string>>>;
  let space: ReturnType<typeof signal<VoiceRoomSpace>>;
  let listeners: Set<() => void>;
  let own: { peerId: string; track: MediaStreamTrack } | null;
  let heard: Map<string, AudioNode>;
  let takes: FakeTake[];
  let added: ReplayVoicePieceInput[];
  let now: number;
  let canTake: boolean;
  let service: VoiceReplayRecorderService;

  function seat(peerId: string, userId: string, name: string): PeerCursor {
    const cursor = new PeerCursor();
    cursor.peerId = peerId;
    cursor.userId = userId;
    cursor.name = name;
    cursor.initialize();
    return cursor;
  }

  function startRecording(id: number): void {
    TestBed.inject(ReplayStateService).recordingLogSignal().set(id);
    TestBed.tick();
  }

  function tick(at: number, voices: string[]): void {
    now = at;
    speaking.set(new Set(voices));
    for (const listener of [...listeners]) listener();
  }

  function takeOf(source: unknown): FakeTake {
    const take = takes.find((candidate) => candidate.sources[0] === source);
    if (!take) throw new Error('no take from that source');
    return take;
  }

  beforeEach(() => {
    phase = signal<'out' | 'joining' | 'in'>('in');
    speaking = signal<ReadonlySet<string>>(new Set());
    space = signal<VoiceRoomSpace>('none');
    listeners = new Set();
    own = null;
    heard = new Map();
    takes = [];
    added = [];
    now = 0;
    canTake = true;
    const call = {
      phase,
      speaking,
      onTick: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      sources: (): VoiceCallSources | null =>
        phase() === 'in' ? { context, own, heardOf: (peerId) => heard.get(peerId) ?? null } : null,
    };
    const devices: ReplayVoiceDevices = {
      canTake: () => canTake,
      makeTake: (made, source, onPiece) => {
        const take = new FakeTake(made, source, onPiece);
        takes.push(take);
        return take;
      },
      sourceOfTrack: (_made, track) => ({ track, disconnect: vi.fn() }) as unknown as AudioNode,
      now: () => now,
    };
    const store = {
      isAvailable: () => true,
      add: vi.fn(async (input: ReplayVoicePieceInput) => {
        added.push(input);
        return added.length;
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: VoiceCallService, useValue: call },
        { provide: VoiceRoomSpaceService, useValue: { space } },
        { provide: REPLAY_VOICE_DEVICES, useValue: devices },
        { provide: REPLAY_VOICE_STORE, useValue: store },
      ],
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.peerId = 'me-peer';
    PeerCursor.myCursor.userId = 'me';
    PeerCursor.myCursor.name = 'GM';
    service = TestBed.inject(VoiceReplayRecorderService);
  });

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('takes nothing down and says nothing while no recording is made', () => {
    heard.set('peer-a', { kind: 'a' } as unknown as AudioNode);
    seat('peer-a', 'user-a', 'ねこ');
    TestBed.tick();

    tick(1_000, ['peer-a']);

    expect(service.isTaking()).toBe(false);
    expect(takes).toHaveLength(0);
    expect(PeerCursor.myCursor.voiceRecording).toBe(false);
  });

  it('says on this reader’s cursor that they take the voices down while recording in the call', () => {
    startRecording(7);
    expect(PeerCursor.myCursor.voiceRecording).toBe(true);

    phase.set('out');
    TestBed.tick();
    expect(PeerCursor.myCursor.voiceRecording).toBe(false);
  });

  it('says nothing where the browser cannot take a voice down', () => {
    canTake = false;
    startRecording(7);

    expect(service.isTaking()).toBe(false);
    expect(PeerCursor.myCursor.voiceRecording).toBe(false);
  });

  it('takes each seat that speaks down apart, from the voice as it comes in, telling it the time', () => {
    const voiceA = { kind: 'a' } as unknown as AudioNode;
    const voiceB = { kind: 'b' } as unknown as AudioNode;
    heard.set('peer-a', voiceA);
    heard.set('peer-b', voiceB);
    seat('peer-a', 'user-a', 'ねこ');
    seat('peer-b', 'user-b', 'たぬき');
    startRecording(7);

    tick(1_000, ['peer-a']);
    tick(1_050, ['peer-a', 'peer-b']);
    tick(1_100, ['peer-b']);

    expect(takes).toHaveLength(2);
    expect(takeOf(voiceA).context).toBe(context);
    expect(takeOf(voiceA).updates).toEqual([
      [true, 1_000],
      [true, 1_050],
      [false, 1_100],
    ]);
    expect(takeOf(voiceB).updates).toEqual([
      [true, 1_050],
      [true, 1_100],
    ]);
  });

  it('takes this reader’s voice from the track it goes out on, anew as the track changes', () => {
    const first = { id: 'first' } as unknown as MediaStreamTrack;
    const second = { id: 'second' } as unknown as MediaStreamTrack;
    own = { peerId: 'me-peer', track: first };
    startRecording(7);

    tick(1_000, ['me-peer']);
    own = { peerId: 'me-peer', track: second };
    tick(1_050, ['me-peer']);

    expect(takes).toHaveLength(1);
    expect(takes[0].sources.map((source) => (source as { track: unknown }).track)).toEqual([first, second]);
  });

  it('keeps each piece under the recording, with who spoke and the space the call rang in', async () => {
    const voiceA = { kind: 'a' } as unknown as AudioNode;
    heard.set('peer-a', voiceA);
    seat('peer-a', 'user-a', 'ねこ');
    space.set('cave');
    startRecording(7);
    tick(1_000, ['peer-a']);

    takeOf(voiceA).hand(700, 2_400);
    await service.settled();

    expect(added).toEqual([
      {
        recordingId: 7,
        userId: 'user-a',
        name: 'ねこ',
        startedAt: 700,
        endedAt: 2_400,
        space: 'cave',
        blob: expect.any(Blob),
      },
    ]);
  });

  it('keeps no space for a call that rings in none', async () => {
    own = { peerId: 'me-peer', track: { id: 't' } as unknown as MediaStreamTrack };
    startRecording(7);
    tick(1_000, ['me-peer']);

    takes[0].hand(700, 1_500);
    await service.settled();

    expect(added[0]).toMatchObject({ userId: 'me', name: 'GM', space: '' });
  });

  it('ends every piece under way as the recording stops or this reader leaves the call', () => {
    const voiceA = { kind: 'a' } as unknown as AudioNode;
    heard.set('peer-a', voiceA);
    seat('peer-a', 'user-a', 'ねこ');
    startRecording(7);
    tick(1_000, ['peer-a']);

    now = 1_500;
    TestBed.inject(ReplayStateService).recordingLogSignal().set(null);
    TestBed.tick();

    expect(takeOf(voiceA).disposedAt).toBe(1_500);
  });

  it('starts afresh under a new recording, the pieces under way going to the one they began with', async () => {
    const voiceA = { kind: 'a' } as unknown as AudioNode;
    heard.set('peer-a', voiceA);
    seat('peer-a', 'user-a', 'ねこ');
    startRecording(7);
    tick(1_000, ['peer-a']);
    const first = takes[0];

    TestBed.inject(ReplayStateService).recordingLogSignal().set(8);
    tick(2_000, ['peer-a']);
    first.hand(700, 1_900);
    await service.settled();

    expect(first.disposedAt).toBe(2_000);
    expect(takes).toHaveLength(2);
    expect(added[0].recordingId).toBe(7);
  });

  it('takes down no voice of a seat without a user id, which the voices are told apart by', () => {
    const voiceA = { kind: 'a' } as unknown as AudioNode;
    const voiceB = { kind: 'b' } as unknown as AudioNode;
    heard.set('peer-a', voiceA);
    heard.set('peer-b', voiceB);
    seat('peer-a', '', 'ねこ');
    seat('peer-b', 'user-b', 'たぬき');
    startRecording(7);

    tick(1_000, ['peer-a', 'peer-b']);

    expect(takes).toHaveLength(1);
    expect(takeOf(voiceB).updates).toEqual([[true, 1_000]]);
  });

  it('lets go of a seat whose voice is no longer heard', () => {
    const voiceA = { kind: 'a' } as unknown as AudioNode;
    heard.set('peer-a', voiceA);
    seat('peer-a', 'user-a', 'ねこ');
    startRecording(7);
    tick(1_000, ['peer-a']);

    heard.delete('peer-a');
    tick(1_050, []);

    expect(takeOf(voiceA).disposedAt).toBe(1_050);
  });

  it('tells of a piece it could not keep', async () => {
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const store = TestBed.inject(REPLAY_VOICE_STORE) as unknown as { add: ReturnType<typeof vi.fn> };
    store.add.mockResolvedValueOnce(null);
    own = { peerId: 'me-peer', track: { id: 't' } as unknown as MediaStreamTrack };
    startRecording(7);
    tick(1_000, ['me-peer']);

    takes[0].hand(700, 1_500);
    await settle();
    await service.settled();

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('VoiceReplayRecorder'), 7);
    warn.mockRestore();
  });
});
