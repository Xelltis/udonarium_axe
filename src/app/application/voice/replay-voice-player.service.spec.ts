import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReplayPlaybackService } from '@axe/application/replay/replay-playback.service';
import {
  REPLAY_VOICE_PLAYER_DEVICES,
  type ReplayVoicePlayerDevices,
} from '@axe/application/voice/replay-voice-devices';
import { ReplayVoiceLibraryService } from '@axe/application/voice/replay-voice-library.service';
import { REPLAY_VOICE_PAUSE_MS, ReplayVoicePlayerService } from '@axe/application/voice/replay-voice-player.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import type { ReplayVoicePiece } from '@axe/core/voice/replay-voice-store';
import { voiceRoomChainOf } from '@axe/domain/voice/voice-room-space';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** A piece of voice set to play, as the service drives it. */
class FakeSource {
  buffer: { pieceId: number } | null = null;
  readonly starts: [number, number, number][] = [];
  to: unknown = null;
  stopped = false;
  onended: (() => void) | null = null;

  connect(node: unknown): void {
    this.to = node;
  }

  disconnect(): void {
    this.to = null;
  }

  start(when: number, offset: number, duration: number): void {
    this.starts.push([when, offset, duration]);
  }

  stop(): void {
    this.stopped = true;
  }
}

/** One person's volume on the way to the space the voices ring in. */
class FakeGain {
  readonly gain = {
    value: 1,
    setTargetAtTime: (value: number) => {
      this.gain.value = value;
    },
  };
  to: unknown = null;

  connect(node: unknown): void {
    this.to = node;
  }
}

async function settle(): Promise<void> {
  for (let i = 0; i < 3; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

/**
 * The day the recordings here were made, as `Date.now()` gives it: events are stamped `at` with it,
 * and the voices are timed on it, while an event's `t` counts from the recording's start.
 */
const DAY = 1_765_000_000_000;

/** Rounds what a source was started with, so sums of seconds compare as written. */
function rounded(values: [number, number, number]): [number, number, number] {
  return values.map((value) => Math.round(value * 1_000_000) / 1_000_000) as [number, number, number];
}

describe('ReplayVoicePlayerService', () => {
  let recordingId: ReturnType<typeof signal<number | null>>;
  let events: ReturnType<typeof signal<{ at: number; t: number }[]>>;
  let cursor: ReturnType<typeof signal<number>>;
  let board: ReturnType<typeof signal<boolean>>;
  let hidden: Set<number>;
  let hold: ((index: number) => number) | null;
  let pieces: ReplayVoicePiece[];
  let sources: FakeSource[];
  let gains: FakeGain[];
  let contexts: number;
  let now: number;
  let context: {
    currentTime: number;
    resume(): Promise<void>;
    close(): Promise<void>;
    createBufferSource(): FakeSource;
    createGain(): FakeGain;
  };
  let stage: { input: { kind: string }; apply: ReturnType<typeof vi.fn>; dispose: ReturnType<typeof vi.fn> };
  let service: ReplayVoicePlayerService;

  function piece(id: number, userId: string, startedAt: number, endedAt: number, space = ''): ReplayVoicePiece {
    return {
      id,
      recordingId: 7,
      userId,
      name: userId,
      startedAt: DAY + startedAt,
      endedAt: DAY + endedAt,
      space,
      type: 'audio/webm',
      byteSize: 1,
    };
  }

  async function open(id: number, stops: number[]): Promise<void> {
    events.set(stops.map((t) => ({ at: DAY + t, t })));
    cursor.set(0);
    recordingId.set(id);
    TestBed.tick();
    await settle();
    TestBed.tick();
    await settle();
  }

  async function goTo(index: number): Promise<void> {
    cursor.set(index);
    TestBed.tick();
    await settle();
  }

  function startsOf(pieceId: number): [number, number, number][] {
    return sources
      .filter((source) => source.buffer?.pieceId === pieceId)
      .flatMap((source) => source.starts.map(rounded));
  }

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.replayVoiceMix);
    recordingId = signal<number | null>(null);
    events = signal<{ at: number; t: number }[]>([]);
    cursor = signal(-1);
    board = signal(true);
    hidden = new Set();
    hold = null;
    pieces = [];
    sources = [];
    gains = [];
    contexts = 0;
    now = 0;
    context = {
      currentTime: 10,
      resume: async () => undefined,
      close: async () => undefined,
      createBufferSource: () => {
        const source = new FakeSource();
        sources.push(source);
        return source;
      },
      createGain: () => {
        const gain = new FakeGain();
        gains.push(gain);
        return gain;
      },
    };
    stage = { input: { kind: 'input' }, apply: vi.fn(async () => undefined), dispose: vi.fn() };
    const playback = {
      recordingId,
      events,
      cursor,
      isBoardMode: board,
      holdAutoPlay: (given: ((index: number) => number) | null) => {
        hold = given;
      },
      nextStopAfter: (index: number) => {
        const last = events().length - 1;
        let next = index + 1;
        while (next < last && hidden.has(next)) next++;
        return Math.min(next, Math.max(0, last));
      },
    };
    const library = {
      pieces: async (id: number) => (id === 7 ? pieces : []),
      read: async (pieceId: number) => ({ pieceId }) as unknown as Blob,
    };
    const devices: ReplayVoicePlayerDevices = {
      makeContext: () => {
        contexts++;
        return context as unknown as AudioContext;
      },
      makeStage: () => stage as never,
      decode: async (_context, blob) =>
        ({ pieceId: (blob as unknown as { pieceId: number }).pieceId, length: 48_000, numberOfChannels: 1 }) as never,
      now: () => now,
    };
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: ReplayPlaybackService, useValue: playback },
        { provide: ReplayVoiceLibraryService, useValue: library },
        { provide: REPLAY_VOICE_PLAYER_DEVICES, useValue: devices },
      ],
    });
    service = TestBed.inject(ReplayVoicePlayerService);
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.replayVoiceMix);
  });

  it('lists the people whose voices the recording open holds', async () => {
    pieces = [piece(1, 'cat', 1_000, 3_000), piece(2, 'fox', 2_000, 2_500), piece(3, 'cat', 4_000, 5_000)];
    await open(7, [0, 10_000]);

    expect(service.speakers().map((speaker) => [speaker.userId, speaker.heardMs])).toEqual([
      ['cat', 3_000],
      ['fox', 500],
    ]);
  });

  it('plays the voices from the event the board comes to up to the next stop, as they fell', async () => {
    pieces = [piece(1, 'cat', 1_200, 2_000), piece(2, 'fox', 1_500, 2_500), piece(3, 'cat', 6_000, 7_000)];
    await open(7, [1_000, 5_000, 9_000]);

    expect(contexts).toBe(1);
    expect(startsOf(1)).toEqual([[10.25, 0, 0.8]]);
    expect(startsOf(2)).toEqual([[10.55, 0, 1]]);
    expect(startsOf(3)).toEqual([]);
    expect(sources.every((source) => gains.includes(source.to as FakeGain))).toBe(true);
    expect(gains.every((gain) => gain.to === stage.input)).toBe(true);
  });

  it('holds each pause in which no one speaks to a second', async () => {
    pieces = [piece(1, 'cat', 1_000, 2_000), piece(2, 'cat', 6_000, 7_000)];
    await open(7, [0, 9_000]);

    expect(REPLAY_VOICE_PAUSE_MS).toBe(1_000);
    expect(startsOf(1)).toEqual([[11.05, 0, 1]]);
    expect(startsOf(2)).toEqual([[13.05, 0, 1]]);
  });

  it('plays nothing while the recording is read through, apart from its board', async () => {
    board.set(false);
    pieces = [piece(1, 'cat', 1_000, 2_000)];
    await open(7, [1_000, 5_000]);

    expect(sources).toHaveLength(0);
    expect(contexts).toBe(0);
    expect(hold?.(0)).toBe(0);
  });

  it('lets the voices under way finish on a step forward, playing the next step’s after them', async () => {
    pieces = [piece(1, 'cat', 1_000, 3_000), piece(2, 'fox', 5_000, 6_000)];
    await open(7, [1_000, 5_000, 9_000]);
    now = 500;
    context.currentTime = 10.5;

    await goTo(1);

    expect(sources[0].stopped).toBe(false);
    expect(startsOf(2)).toEqual([[12.05, 0, 1]]);
  });

  it('stops the voices under way as the recording jumps, and plays where it lands afresh', async () => {
    pieces = [piece(1, 'cat', 1_000, 3_000), piece(2, 'fox', 5_000, 6_000), piece(3, 'cat', 9_500, 10_000)];
    await open(7, [1_000, 5_000, 9_000, 12_000]);

    await goTo(2);

    expect(sources[0].stopped).toBe(true);
    expect(startsOf(2)).toEqual([]);
    expect(startsOf(3)).toEqual([[10.55, 0, 0.5]]);
  });

  it('plays no voice twice as a step passes over events this reader is not shown', async () => {
    hidden.add(1);
    pieces = [piece(1, 'cat', 1_000, 3_000), piece(2, 'fox', 4_000, 4_500), piece(3, 'cat', 5_500, 6_000)];
    await open(7, [1_000, 3_500, 5_000, 9_000]);
    expect(startsOf(2)).toEqual([[13.05, 0, 0.5]]);

    await goTo(1);
    await goTo(2);

    expect(startsOf(1)).toHaveLength(1);
    expect(startsOf(2)).toHaveLength(1);
    expect(startsOf(3)).toHaveLength(1);
  });

  it('keeps the automatic play waiting until the voices of the step end', async () => {
    pieces = [piece(1, 'cat', 1_000, 3_000), piece(2, 'fox', 6_000, 8_000)];
    await open(7, [1_000, 5_000, 9_000]);
    now = 1_000;

    expect(hold?.(0)).toBeCloseTo(1_050);
    expect(hold?.(1)).toBe(3_000);
  });

  it('rings the voices in the space their call rang in', async () => {
    pieces = [piece(1, 'cat', 1_000, 2_000, 'cave')];
    await open(7, [1_000, 5_000]);

    expect(stage.apply).toHaveBeenCalledWith(voiceRoomChainOf('cave'));
  });

  it('plays a muted person’s voice no more, and lets the automatic play take the next step without it', async () => {
    pieces = [piece(1, 'cat', 1_000, 2_000), piece(2, 'fox', 1_000, 4_000)];
    service.setPersonMuted('fox', true);
    await open(7, [1_000, 5_000]);

    expect(startsOf(1)).toHaveLength(1);
    expect(startsOf(2)).toEqual([]);
    expect(hold?.(0)).toBeCloseTo(1_050);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.replayVoiceMix) ?? '{}').people.fox.muted).toBe(true);
  });

  it('turns each person and all the voices down as the volumes are changed, keeping them in this browser', async () => {
    pieces = [piece(1, 'cat', 1_000, 2_000)];
    await open(7, [1_000, 5_000]);

    service.setLevel(50);
    service.setPersonVolume('cat', 50);
    TestBed.tick();

    expect(gains[0].gain.value).toBeCloseTo(0.25);
    expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.replayVoiceMix) ?? '{}').level).toBe(50);
  });

  it('stops the voices and lets go of the recording’s pieces as it is closed', async () => {
    pieces = [piece(1, 'cat', 1_000, 3_000)];
    await open(7, [1_000, 5_000]);

    recordingId.set(null);
    TestBed.tick();
    await settle();

    expect(sources[0].stopped).toBe(true);
    expect(service.pieces()).toEqual([]);
  });
});
