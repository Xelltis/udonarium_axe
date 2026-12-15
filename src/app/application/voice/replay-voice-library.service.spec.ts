import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ReplayRecorderService } from '@axe/application/replay/replay-recorder.service';
import { REPLAY_VOICE_STORE } from '@axe/application/voice/replay-voice-devices';
import { ReplayVoiceLibraryService } from '@axe/application/voice/replay-voice-library.service';
import type { ReplayRecordingMeta } from '@axe/core/storage/replay-log-store';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function meta(id: number): ReplayRecordingMeta {
  return { id, roomName: 'room', startedAt: id * 1_000, endedAt: null, eventCount: 0, byteSize: 0 };
}

describe('ReplayVoiceLibraryService', () => {
  let recordings: ReturnType<typeof signal<readonly ReplayRecordingMeta[]>>;
  let kept: Set<number>;
  let removed: number[];
  let service: ReplayVoiceLibraryService;

  function list(...ids: number[]): void {
    recordings.set(ids.map(meta));
    TestBed.tick();
  }

  beforeEach(() => {
    recordings = signal<readonly ReplayRecordingMeta[]>([]);
    kept = new Set();
    removed = [];
    const store = {
      isAvailable: () => true,
      recordingIds: async () => [...kept].sort((a, b) => a - b),
      removeRecording: async (id: number) => {
        removed.push(id);
        kept.delete(id);
      },
      list: vi.fn(async () => []),
      read: vi.fn(async () => null),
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
});
