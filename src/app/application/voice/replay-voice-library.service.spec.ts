import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReplayRecorderService } from '@axe/application/replay/replay-recorder.service';
import { REPLAY_VOICE_STORE } from '@axe/application/voice/replay-voice-devices';
import { ReplayVoiceLibraryService } from '@axe/application/voice/replay-voice-library.service';
import type { ReplayRecordingMeta } from '@axe/core/storage/replay-log-store';
import type { ReplayVoicePiece, ReplayVoicePieceInput } from '@axe/core/voice/replay-voice-store';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function meta(id: number): ReplayRecordingMeta {
  return { id, roomName: 'room', startedAt: id * 1_000, endedAt: null, eventCount: 0, byteSize: 0 };
}

describe('ReplayVoiceLibraryService', () => {
  let recordings: ReturnType<typeof signal<readonly ReplayRecordingMeta[]>>;
  let kept: Set<number>;
  let removed: number[];
  let pieces: ReplayVoicePiece[];
  let files: Map<number, Blob>;
  let added: ReplayVoicePieceInput[];
  let service: ReplayVoiceLibraryService;

  function list(...ids: number[]): void {
    recordings.set(ids.map(meta));
    TestBed.tick();
  }

  beforeEach(() => {
    recordings = signal<readonly ReplayRecordingMeta[]>([]);
    kept = new Set();
    removed = [];
    pieces = [];
    files = new Map();
    added = [];
    const store = {
      isAvailable: () => true,
      recordingIds: async () => [...kept].sort((a, b) => a - b),
      removeRecording: async (id: number) => {
        removed.push(id);
        kept.delete(id);
      },
      list: vi.fn(async (id: number) => pieces.filter((piece) => piece.recordingId === id)),
      read: vi.fn(async (id: number) => files.get(id) ?? null),
      add: vi.fn(async (input: ReplayVoicePieceInput) => {
        added.push(input);
        return 100 + added.length;
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: ReplayRecorderService, useValue: { recordings } },
        { provide: REPLAY_VOICE_STORE, useValue: store },
      ],
    });
    service = TestBed.inject(ReplayVoiceLibraryService);
  });

  it('throws away the voices of a recording taken out of the list', async () => {
    kept = new Set([1, 2, 3]);
    list(1, 2, 3);
    await service.settled();
    expect(removed).toEqual([]);

    list(1, 3);
    await service.settled();

    expect(removed).toEqual([2]);
  });

  it('throws away the newest recording’s voices too once it is taken out', async () => {
    kept = new Set([1, 2]);
    list(1, 2);
    await service.settled();

    list(1);
    await service.settled();

    expect(removed).toEqual([2]);
  });

  it('throws away voices whose recording went while this build was not loaded, older than the newest listed', async () => {
    kept = new Set([1, 2, 5, 9]);

    list(3, 5, 7);
    await service.settled();

    expect(removed.sort()).toEqual([1, 2]);
    expect([...kept]).toEqual([5, 9]);
  });

  it('throws nothing away on a list that comes back empty, as one that could not be read does', async () => {
    kept = new Set([1, 2]);
    list(1, 2);
    await service.settled();

    list();
    await service.settled();

    expect(removed).toEqual([]);
    expect([...kept]).toEqual([1, 2]);
  });

  describe('carry', () => {
    const rows = [
      { seq: 1, at: 1_000 },
      { seq: 2, at: 5_000 },
      { seq: 3, at: 9_000 },
    ];

    function keep(id: number, startedAt: number, endedAt: number, recordingId = 7): void {
      const piece = { id, recordingId, userId: `u${id}`, name: `name${id}`, startedAt, endedAt, space: 'cave' };
      pieces.push({ ...piece, type: 'audio/webm', byteSize: 3 });
      files.set(id, new Blob([`voice${id}`], { type: 'audio/webm' }));
    }

    it('copies the voices the rows kept hold to the recording saved from the edits, each as it was heard', async () => {
      keep(1, 2_000, 3_000);
      keep(2, 5_500, 8_500);
      keep(3, 9_500, 10_000);
      keep(4, 2_000, 3_000, 8);

      const carried = await service.carry(7, 12, rows, new Set([1, 3]));

      expect(carried).toBe(2);
      expect(added.map(({ blob: _blob, ...rest }) => rest)).toEqual([
        { recordingId: 12, userId: 'u1', name: 'name1', startedAt: 2_000, endedAt: 3_000, space: 'cave' },
        { recordingId: 12, userId: 'u3', name: 'name3', startedAt: 9_500, endedAt: 10_000, space: 'cave' },
      ]);
      expect(added[0].blob).toBe(files.get(1));
    });

    it('leaves behind a piece whose file could not be read', async () => {
      keep(1, 2_000, 3_000);
      keep(3, 9_500, 10_000);
      files.delete(1);

      expect(await service.carry(7, 12, rows, new Set([1, 2, 3]))).toBe(1);
      expect(added.map((input) => input.userId)).toEqual(['u3']);
    });
  });
});
