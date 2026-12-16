import { TestBed } from '@angular/core/testing';
import { ReplayVoiceArchiveService } from '@axe/application/voice/replay-voice-archive.service';
import { REPLAY_VOICE_STORE } from '@axe/application/voice/replay-voice-devices';
import type { ReplayVoicePiece, ReplayVoicePieceInput } from '@axe/core/voice/replay-voice-store';
import type { ReplayArchiveEntry } from '@axe/domain/replay/replay-archive';
import { readReplayVoiceIndex } from '@axe/domain/voice/replay-voice-archive';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

function piece(id: number, userId: string, startedAt: number, endedAt: number, space = ''): ReplayVoicePiece {
  return {
    id,
    recordingId: 7,
    userId,
    name: userId === 'cat' ? 'ねこ' : 'GM',
    startedAt,
    endedAt,
    space,
    type: 'audio/webm;codecs=opus',
    byteSize: 4,
  };
}

describe('ReplayVoiceArchiveService', () => {
  let pieces: ReplayVoicePiece[];
  let files: Map<number, Blob>;
  let added: ReplayVoicePieceInput[];
  let service: ReplayVoiceArchiveService;

  beforeEach(() => {
    pieces = [];
    files = new Map();
    added = [];
    const store = {
      list: async (recordingId: number) => (recordingId === 7 ? pieces : []),
      read: async (id: number) => files.get(id) ?? null,
      add: async (input: ReplayVoicePieceInput) => {
        added.push(input);
        return added.length;
      },
    };
    TestBed.configureTestingModule({
      providers: [...TEST_PROVIDERS, { provide: REPLAY_VOICE_STORE, useValue: store }],
    });
    service = TestBed.inject(ReplayVoiceArchiveService);
  });

  it('packs nothing for a recording without voices', async () => {
    expect(await service.filesFor(8)).toEqual([]);
  });

  it('packs each piece under voices/, listed beside the manifest, leaving out one that cannot be read', async () => {
    pieces = [piece(3, 'gm', 1_000, 2_000, 'cave'), piece(4, 'cat', 1_500, 4_000), piece(5, 'gm', 6_000, 7_000)];
    files.set(3, new Blob(['one']));
    files.set(5, new Blob(['three']));

    const packed = await service.filesFor(7);

    expect(packed.map((file) => file.name)).toEqual(['voices.json', 'voices/000000.webm', 'voices/000001.webm']);
    expect(await packed[2].text()).toBe('three');
    expect(readReplayVoiceIndex(await packed[0].text())).toEqual([
      {
        file: '000000.webm',
        userId: 'gm',
        name: 'GM',
        startedAt: 1_000,
        endedAt: 2_000,
        space: 'cave',
        type: 'audio/webm;codecs=opus',
      },
      {
        file: '000001.webm',
        userId: 'gm',
        name: 'GM',
        startedAt: 6_000,
        endedAt: 7_000,
        space: '',
        type: 'audio/webm;codecs=opus',
      },
    ]);
  });

  it('takes back what it packed for the recording made from the archive', async () => {
    pieces = [piece(3, 'gm', 1_000, 2_000, 'cave'), piece(4, 'cat', 1_500, 4_000)];
    files.set(3, new Blob(['one']));
    files.set(4, new Blob(['two']));
    const entries: ReplayArchiveEntry[] = (await service.filesFor(7)).map((file) => ({ name: file.name, blob: file }));

    expect(await service.restore(12, entries)).toBe(2);

    expect(added.map(({ blob: _blob, ...rest }) => rest)).toEqual([
      { recordingId: 12, userId: 'gm', name: 'GM', startedAt: 1_000, endedAt: 2_000, space: 'cave' },
      { recordingId: 12, userId: 'cat', name: 'ねこ', startedAt: 1_500, endedAt: 4_000, space: '' },
    ]);
    expect(await added[1].blob.text()).toBe('two');
    expect(added[1].blob.type).toBe('audio/webm;codecs=opus');
  });

  it('takes nothing back from an archive without voices, and passes over a piece listed without its file', async () => {
    expect(await service.restore(12, [{ name: 'voices/000000.webm', blob: new Blob(['one']) }])).toBe(0);

    pieces = [piece(3, 'gm', 1_000, 2_000)];
    files.set(3, new Blob(['one']));
    const [index] = await service.filesFor(7);
    expect(await service.restore(12, [{ name: index.name, blob: index }])).toBe(0);
    expect(added).toEqual([]);
  });
});
