import { TestBed } from '@angular/core/testing';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { ReplayArchiveVoicesService } from '@axe/application/replay/replay-archive-voices';
import {
  REPLAY_READ_BACK_BUDGET_MS,
  REPLAY_READ_BACK_SLICE,
  ReplayLibraryService,
} from '@axe/application/replay/replay-library.service';
import { AudioStorage } from '@axe/core/storage/audio-storage';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { ImageStorage } from '@axe/core/storage/image-storage';
import {
  type ReplayChunkInput,
  type ReplayChunkRecord,
  type ReplayKeyframeInput,
  type ReplayKeyframeRecord,
  ReplayLogStore,
  type ReplayRecordingInput,
  type ReplayRecordingMeta,
  type ReplayRecordingUpdate,
} from '@axe/core/storage/replay-log-store';
import { setZeroTimeout } from '@axe/core/util/zero-timeout';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { encodeReplayEvents, encodeReplayManifest } from '@axe/domain/replay/replay-codec';
import {
  GM_ONLY_VISIBILITY,
  PUBLIC_VISIBILITY,
  REPLAY_FORMAT_VERSION,
  ReplayDetailLevel,
  type ReplayEvent,
  ReplayEventKind,
  type ReplayManifest,
} from '@axe/domain/replay/replay-event';
import { REPLAY_CAUGHT_UP_FLAG } from '@axe/domain/replay/replay-event-category';
import { REPLAY_PASSING_NAMES_SINCE_FORMAT } from '@axe/domain/replay/replay-event-category';
import { decodeReplayKeyframe, encodeReplayKeyframe } from '@axe/domain/replay/replay-keyframe';
import { mayNameReplayThing, ReplayReadBack } from '@axe/domain/replay/replay-read-back';
import { buildLongReplayFixture, SHORT_SESSION } from '@axe/testing/replay-fixtures';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const manifest: ReplayManifest = {
  formatVersion: REPLAY_FORMAT_VERSION,
  roomName: '第一夜',
  startedAt: new Date(2026, 0, 2, 20, 5).getTime(),
  endedAt: new Date(2026, 0, 2, 23, 40).getTime(),
  recordedBy: {
    userId: 'gm',
    peerId: 'p1',
    name: 'GM',
    role: PeerRole.GameMaster,
    imageIdentifier: '',
    sinceSeq: 0,
  },
  detailLevel: ReplayDetailLevel.Notable,
  actors: [],
  targets: [],
  keyframes: [],
  chunks: [],
};

function event(seq: number): ReplayEvent {
  return {
    seq,
    at: seq * 1000,
    t: seq * 1000,
    kind: ReplayEventKind.ChatMessage,
    actorId: 'gm',
    detail: { text: `発言 ${seq}` },
    visibility: PUBLIC_VISIBILITY,
  };
}

function soundEvent(seq: number): ReplayEvent {
  return {
    ...event(seq),
    kind: ReplayEventKind.MediaSoundEffect,
    detail: { identifier: 'se-used' },
    signal: { name: 'SOUND_EFFECT', data: 'se-used' },
  };
}

function keyframeBlob(identifier: string, imageIdentifier: string): Blob {
  const bytes = encodeReplayKeyframe([
    { identifier, aliasName: 'character', syncData: { attributes: { imageIdentifier } } },
  ]);
  return new Blob([bytes as BlobPart]);
}

async function firstIdentifierOf(blob: Blob | undefined): Promise<string | undefined> {
  if (!blob) return undefined;
  return decodeReplayKeyframe(new Uint8Array(await blob.arrayBuffer()))[0]?.identifier;
}

class FakeStore extends ReplayLogStore {
  private nextId = 1;
  readonly recordings = new Map<number, ReplayRecordingMeta & { manifest?: Uint8Array }>();
  readonly chunks: ReplayChunkInput[] = [];
  readonly keyframes: ReplayKeyframeInput[] = [];

  isAvailable(): boolean {
    return true;
  }
  async createRecording(input: ReplayRecordingInput): Promise<number | null> {
    const id = this.nextId++;
    this.recordings.set(id, { id, ...input, endedAt: null, eventCount: 0, byteSize: 0 });
    return id;
  }
  async updateRecording(id: number, update: ReplayRecordingUpdate): Promise<void> {
    const row = this.recordings.get(id);
    if (row) Object.assign(row, update);
  }
  async listRecordings(): Promise<ReplayRecordingMeta[]> {
    return [...this.recordings.values()];
  }
  async getRecording(id: number): Promise<ReplayRecordingMeta | null> {
    return this.recordings.get(id) ?? null;
  }
  async getManifest(id: number): Promise<Uint8Array | null> {
    return this.recordings.get(id)?.manifest ?? null;
  }
  async appendChunk(input: ReplayChunkInput): Promise<boolean> {
    this.chunks.push(input);
    return true;
  }
  async listChunks(recordingId: number): Promise<ReplayChunkRecord[]> {
    return this.chunks.filter((c) => c.recordingId === recordingId).map((c, index) => ({ ...c, id: index + 1 }));
  }
  async putKeyframe(input: ReplayKeyframeInput): Promise<boolean> {
    this.keyframes.push(input);
    return true;
  }
  async listKeyframes(recordingId: number): Promise<ReplayKeyframeRecord[]> {
    return this.keyframes
      .filter((k) => k.recordingId === recordingId)
      .map((k, index) => ({ ...k, id: index + 1, byteSize: k.blob.size }));
  }
  async removeRecording(id: number): Promise<void> {
    this.recordings.delete(id);
  }
  async clear(): Promise<void> {
    this.recordings.clear();
  }
}

describe('ReplayLibraryService', () => {
  let service: ReplayLibraryService;
  let wantedAssets: { images: ReadonlySet<string>; audios: ReadonlySet<string> } | null = null;
  let store: FakeStore;
  let archiver: FileArchiver;

  async function seedRecording(): Promise<ReplayRecordingMeta> {
    const id = (await store.createRecording({ roomName: manifest.roomName, startedAt: manifest.startedAt }))!;
    await store.appendChunk({
      recordingId: id,
      index: 0,
      seqStart: 1,
      seqEnd: 2,
      eventCount: 2,
      bytes: encodeReplayEvents([event(1), event(2)]),
    });
    await store.appendChunk({
      recordingId: id,
      index: 1,
      seqStart: 3,
      seqEnd: 3,
      eventCount: 1,
      bytes: encodeReplayEvents([soundEvent(4)]),
    });
    await store.putKeyframe({ recordingId: id, seq: 0, at: manifest.startedAt, blob: keyframeBlob('a', 'img-used') });
    await store.putKeyframe({ recordingId: id, seq: 2, at: manifest.startedAt, blob: keyframeBlob('b', 'img-used') });
    await store.updateRecording(id, { manifest: encodeReplayManifest(manifest) });
    return (await store.getRecording(id))!;
  }

  beforeEach(() => {
    wantedAssets = null;
    store = new FakeStore();
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: ReplayLogStore, useValue: store },
        {
          provide: SaveDataService,
          useValue: {
            buildAssetFiles: (wanted: { images: ReadonlySet<string>; audios: ReadonlySet<string> }) => {
              wantedAssets = wanted;
              return [...wanted.images].map((identifier) => new File(['png'], `${identifier}.png`));
            },
          },
        },
      ],
    });
    archiver = TestBed.inject(FileArchiver);
    service = TestBed.inject(ReplayLibraryService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads the chunks back in order', async () => {
    const meta = await seedRecording();
    const loaded = await service.load(meta.id);
    expect(loaded.events.map((e) => e.seq)).toEqual([1, 2, 4]);
    expect(loaded.manifest?.roomName).toBe('第一夜');
  });

  it('hides the values of a hidden piece in a recording written before parts followed their piece', async () => {
    const fixture = buildLongReplayFixture(SHORT_SESSION);
    const id = (await store.createRecording({ roomName: 'fixture', startedAt: fixture.manifest.startedAt }))!;
    await store.appendChunk({
      recordingId: id,
      index: 0,
      seqStart: 1,
      seqEnd: fixture.events.length,
      eventCount: fixture.events.length,
      bytes: encodeReplayEvents(fixture.events),
    });
    for (const keyframe of fixture.keyframes) {
      const blob = new Blob([encodeReplayKeyframe(keyframe.objects) as BlobPart]);
      await store.putKeyframe({ recordingId: id, seq: keyframe.seq, at: keyframe.at, blob });
    }
    await store.updateRecording(id, { manifest: encodeReplayManifest(fixture.manifest) });

    const { events } = await service.load(id);

    const hiddenValues = events.filter((e) => e.targetId?.startsWith('pc-0-'));
    expect(hiddenValues.length).toBeGreaterThan(0);
    expect(hiddenValues.every((e) => e.visibility.kind === 'gm-only')).toBe(true);
  });

  it('trusts a recording written by the current recorder to have flagged its parts itself', async () => {
    const id = (await store.createRecording({ roomName: '第一夜', startedAt: manifest.startedAt }))!;
    const removal: ReplayEvent = {
      ...event(1),
      kind: ReplayEventKind.ObjectRemove,
      targetId: 'hp',
      detail: {},
    };
    await store.appendChunk({
      recordingId: id,
      index: 0,
      seqStart: 1,
      seqEnd: 1,
      eventCount: 1,
      bytes: encodeReplayEvents([removal]),
    });
    const board = encodeReplayKeyframe([
      { identifier: 'hero', aliasName: 'character', syncData: {} },
      { identifier: 'hp', aliasName: 'data', syncData: { parentIdentifier: 'hero' } },
    ]);
    await store.putKeyframe({ recordingId: id, seq: 0, at: manifest.startedAt, blob: new Blob([board as BlobPart]) });
    await store.updateRecording(id, { manifest: encodeReplayManifest(manifest) });

    const { events } = await service.load(id);

    expect(events[0].detail).toEqual({});
  });

  it.each([
    ['keeps a line to those who could read its tab, in a recording written before tabs were minded', 3, 'gm-only'],
    ['trusts a recording written by the current recorder to have kept its lines to their tabs', 4, 'public'],
  ])('%s', async (_name, formatVersion, kind) => {
    const id = (await store.createRecording({ roomName: '第一夜', startedAt: manifest.startedAt }))!;
    const line: ReplayEvent = { ...event(1), detail: { text: 'GMのメモ', tabIdentifier: 'gm-tab' } };
    await store.appendChunk({
      recordingId: id,
      index: 0,
      seqStart: 1,
      seqEnd: 1,
      eventCount: 1,
      bytes: encodeReplayEvents([line]),
    });
    const board = encodeReplayKeyframe([
      { identifier: 'gm-tab', aliasName: 'chat-tab', syncData: { plCanView: false, guestCanView: false } },
    ]);
    await store.putKeyframe({ recordingId: id, seq: 0, at: manifest.startedAt, blob: new Blob([board as BlobPart]) });
    await store.updateRecording(id, { manifest: encodeReplayManifest({ ...manifest, formatVersion }) });

    const { events } = await service.load(id);

    expect(events[0].visibility.kind).toBe(kind);
  });

  it('keeps what happened to a piece in stealth to those who see through it, however the recording kept it', async () => {
    const id = (await store.createRecording({ roomName: '第一夜', startedAt: manifest.startedAt }))!;
    const move: ReplayEvent = {
      ...event(1),
      kind: ReplayEventKind.ObjectMove,
      targetId: 'scout',
      detail: { from: { name: 'table', x: 0, y: 0 }, to: { name: 'table', x: 50, y: 0 } },
    };
    await store.appendChunk({
      recordingId: id,
      index: 0,
      seqStart: 1,
      seqEnd: 1,
      eventCount: 1,
      bytes: encodeReplayEvents([move]),
    });
    const board = encodeReplayKeyframe([
      {
        identifier: 'scout',
        aliasName: 'character',
        syncData: { attributes: { owner: 'bob', stealth: '1', location: { name: 'table', x: 0, y: 0 } } },
      },
    ]);
    await store.putKeyframe({ recordingId: id, seq: 0, at: manifest.startedAt, blob: new Blob([board as BlobPart]) });
    await store.updateRecording(id, { manifest: encodeReplayManifest(manifest) });

    const { events } = await service.load(id);

    expect(events[0].visibility).toEqual({ kind: 'direct', to: ['bob'] });
  });

  /** A recording of the events given, on a board of the snapshots given, written in a format. */
  async function seedOf(
    events: readonly ReplayEvent[],
    board: Parameters<typeof encodeReplayKeyframe>[0] = [],
    written: Partial<ReplayManifest> = {}
  ): Promise<number> {
    const id = (await store.createRecording({ roomName: '第一夜', startedAt: manifest.startedAt }))!;
    await store.appendChunk({
      recordingId: id,
      index: 0,
      seqStart: events[0]?.seq ?? 0,
      seqEnd: events.at(-1)?.seq ?? 0,
      eventCount: events.length,
      bytes: encodeReplayEvents(events),
    });
    const bytes = encodeReplayKeyframe(board);
    await store.putKeyframe({ recordingId: id, seq: 0, at: manifest.startedAt, blob: new Blob([bytes as BlobPart]) });
    await store.updateRecording(id, { manifest: encodeReplayManifest({ ...manifest, ...written }) });
    return id;
  }

  describe('reading a long recording back', () => {
    const lines = Array.from({ length: REPLAY_READ_BACK_SLICE * 2 + 1 }, (_, at) => event(at + 1));

    it('reads a stretch at a time, giving the page back between, and tells how far it has got', async () => {
      const id = await seedOf(lines);
      const told: number[] = [];
      const pageHadItsTurn: boolean[] = [];
      let turned = false;

      const { events } = await service.load(id, {
        progress: (fraction) => {
          told.push(fraction);
          pageHadItsTurn.push(turned);
          turned = false;
          setZeroTimeout(() => (turned = true));
        },
      });

      expect(events).toHaveLength(lines.length);
      expect(told.length).toBeGreaterThanOrEqual(3);
      expect(told.at(-1)).toBe(1);
      const stretches = told.map((fraction, at) => Math.round((fraction - (told[at - 1] ?? 0)) * lines.length));
      expect(stretches.every((read) => read >= 1 && read <= REPLAY_READ_BACK_SLICE)).toBe(true);
      expect(pageHadItsTurn.slice(1).every((turnedSince) => turnedSince)).toBe(true);
    });

    it('gives the page back sooner where reading the events takes long', async () => {
      const id = await seedOf(lines);
      let clock = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => (clock += REPLAY_READ_BACK_BUDGET_MS / 4));
      const told: number[] = [];

      await service.load(id, { progress: (fraction) => told.push(fraction) });

      const longest = Math.max(...told.map((fraction, at) => (fraction - (told[at - 1] ?? 0)) * lines.length));
      expect(Math.round(longest)).toBeLessThanOrEqual(4);
    });

    it('works out ahead what an event asks of the board a piece at a time, giving the page back between', async () => {
      const id = await seedOf(lines);
      let clock = 0;
      vi.spyOn(performance, 'now').mockImplementation(() => (clock += REPLAY_READ_BACK_BUDGET_MS));
      let left = 3;
      const ahead = vi.spyOn(ReplayReadBack.prototype, 'readAhead').mockImplementation(() => left-- > 0);
      const told: number[] = [];

      const { events } = await service.load(id, { progress: (fraction) => told.push(fraction) });

      expect(events).toHaveLength(lines.length);
      expect(told.slice(0, 3)).toEqual([0, 0, 0]);
      expect(told[3]).toBeGreaterThan(0);
      expect(ahead.mock.calls.length).toBeGreaterThan(lines.length);
    });

    it('goes no further once it is stopped, failing with why it was', async () => {
      const id = await seedOf(lines);
      const stop = new AbortController();
      const told: number[] = [];

      const loading = service.load(id, {
        signal: stop.signal,
        progress: (fraction) => {
          told.push(fraction);
          stop.abort('another was opened');
        },
      });

      await expect(loading).rejects.toBe('another was opened');
      expect(told).toHaveLength(1);
      expect(told[0]).toBeLessThan(1);
    });
  });

  describe('a line naming a piece in passing, as whose turn it is', () => {
    const turn: ReplayEvent = {
      ...event(1),
      kind: ReplayEventKind.TurnChange,
      targetId: 'lurker',
      detail: { round: 2, phase: 'turn' },
      visibility: GM_ONLY_VISIBILITY,
    };
    const lurker = { identifier: 'lurker', aliasName: 'character', name: '潜む者', sinceSeq: 0 };
    const board = [
      {
        identifier: 'lurker',
        aliasName: 'character',
        syncData: { attributes: { disclosureMode: 'gm', location: { name: 'table', x: 0, y: 0 } } },
      },
    ];
    const player = { userId: 'alice', role: PeerRole.Player };
    const master = { userId: 'gm', role: PeerRole.GameMaster };

    it('is told to the room in a recording written before such lines were, its name kept to those it was', async () => {
      const id = await seedOf([turn], board, {
        formatVersion: REPLAY_PASSING_NAMES_SINCE_FORMAT - 1,
        targets: [lurker],
      });

      const [read] = (await service.load(id)).events;

      expect(read.visibility).toEqual(PUBLIC_VISIBILITY);
      expect(mayNameReplayThing(read, 'lurker', player)).toBe(false);
      expect(mayNameReplayThing(read, 'lurker', master)).toBe(true);
    });

    it('keeps its name to those it was kept to, though the board says nothing of it any more', async () => {
      const id = await seedOf([turn], [], {
        formatVersion: REPLAY_PASSING_NAMES_SINCE_FORMAT - 1,
        targets: [lurker],
      });

      const [read] = (await service.load(id)).events;

      expect(read.visibility).toEqual(PUBLIC_VISIBILITY);
      expect(mayNameReplayThing(read, 'lurker', player)).toBe(false);
    });

    it('is left as it was recorded where the current recorder wrote it', async () => {
      const id = await seedOf([turn], board, { formatVersion: REPLAY_PASSING_NAMES_SINCE_FORMAT, targets: [lurker] });

      const [read] = (await service.load(id)).events;

      expect(read.visibility).toEqual(GM_ONLY_VISIBILITY);
    });

    it('leaves a line about anything else as it was kept, in a recording written before', async () => {
      const cutIn: ReplayEvent = { ...turn, kind: ReplayEventKind.MediaCutIn, targetId: 'cut', detail: {} };
      const id = await seedOf([cutIn], [], {
        formatVersion: REPLAY_PASSING_NAMES_SINCE_FORMAT - 1,
        targets: [{ identifier: 'cut', aliasName: 'cut-in', name: '秘密の演出', sinceSeq: 0 }],
      });

      const [read] = (await service.load(id)).events;

      expect(read.visibility).toEqual(GM_ONLY_VISIBILITY);
    });
  });

  it('returns the nearest keyframe at or before a point', async () => {
    const meta = await seedRecording();
    expect(await firstIdentifierOf((await service.keyframeBefore(meta.id, 1))?.blob)).toBe('a');
    expect((await service.keyframeBefore(meta.id, 1))?.seq).toBe(0);
    expect(await firstIdentifierOf((await service.keyframeBefore(meta.id, 5))?.blob)).toBe('b');
    expect((await service.keyframeBefore(meta.id, 5))?.seq).toBe(2);
  });

  it('returns the first keyframe when asked for something before it', async () => {
    const meta = await seedRecording();
    expect(await firstIdentifierOf((await service.keyframeBefore(meta.id, -1))?.blob)).toBe('a');
  });

  it('reads an exported bundle back into the same recording', async () => {
    const meta = await seedRecording();
    const zipSpy = vi.spyOn(archiver, 'createZipBlobAsync').mockResolvedValue(new Blob(['zip']));
    vi.spyOn(archiver, 'load').mockResolvedValue({ dataRead: true, images: [], audios: [], models: [] });

    expect(await service.export(meta, false)).toBe(true);
    const files = zipSpy.mock.calls[0][0] as File[];
    const entries = files.map((file) => ({ name: file.name, type: file.type, blob: file as Blob }));
    vi.spyOn(archiver, 'readZipEntriesAsync').mockResolvedValue(entries);

    const importedId = await service.import(new File(['zip'], 'replay.zip'));
    expect(importedId).not.toBeNull();

    const loaded = await service.load(importedId!);
    expect(loaded.events.map((e) => e.seq)).toEqual([1, 2, 4]);
    expect(loaded.manifest?.roomName).toBe('第一夜');
    expect((await store.listKeyframes(importedId!)).map((k) => k.seq)).toEqual([0, 2]);
  });

  it('packs the voices of the call in where the call packs them and they are chosen, and takes them back', async () => {
    const meta = await seedRecording();
    const archiveVoices = TestBed.inject(ReplayArchiveVoicesService);
    const restore = vi.fn(async () => 1);
    archiveVoices.voices.set({
      filesFor: async (id) => [new File(['[]'], 'voices.json'), new File(['opus'], `voices/${id}.webm`)],
      restore,
    });
    const zipSpy = vi.spyOn(archiver, 'createZipBlobAsync').mockResolvedValue(new Blob(['zip']));

    await service.export(meta, false);
    const files = zipSpy.mock.calls[0][0] as File[];
    expect(files.map((file) => file.name)).toEqual(expect.arrayContaining(['voices.json', `voices/${meta.id}.webm`]));

    archiveVoices.included.set(false);
    await service.export(meta, false);
    expect((zipSpy.mock.calls[1][0] as File[]).some((file) => file.name.startsWith('voices'))).toBe(false);

    const entries = files.map((file) => ({ name: file.name, type: file.type, blob: file as Blob }));
    vi.spyOn(archiver, 'readZipEntriesAsync').mockResolvedValue(entries);
    const importedId = await service.import(new File(['zip'], 'replay.zip'));

    expect(importedId).not.toBeNull();
    expect(restore).toHaveBeenCalledTimes(1);
    const [restoredId, others] = restore.mock.calls[0] as unknown as [number, { name: string }[]];
    expect(restoredId).toBe(importedId);
    expect(others.map((entry) => entry.name)).toEqual(['voices.json', `voices/${meta.id}.webm`]);
  });

  it('takes a recording in whole though its voices cannot be taken back', async () => {
    const meta = await seedRecording();
    TestBed.inject(ReplayArchiveVoicesService).voices.set({
      filesFor: async () => [new File(['[]'], 'voices.json')],
      restore: async () => {
        throw new Error('壊れている');
      },
    });
    const zipSpy = vi.spyOn(archiver, 'createZipBlobAsync').mockResolvedValue(new Blob(['zip']));
    await service.export(meta, false);
    const entries = (zipSpy.mock.calls[0][0] as File[]).map((file) => ({
      name: file.name,
      type: file.type,
      blob: file,
    }));
    vi.spyOn(archiver, 'readZipEntriesAsync').mockResolvedValue(entries);

    const importedId = await service.import(new File(['zip'], 'replay.zip'));

    expect(importedId).not.toBeNull();
    expect((await service.load(importedId!)).events.map((e) => e.seq)).toEqual([1, 2, 4]);
  });

  it('counts in a recording it takes in only the lines told, not the changes kept for the board alone', async () => {
    const id = (await store.createRecording({ roomName: manifest.roomName, startedAt: manifest.startedAt }))!;
    const caughtUp: ReplayEvent = {
      ...event(2),
      kind: ReplayEventKind.ObjectUpdate,
      detail: { [REPLAY_CAUGHT_UP_FLAG]: true },
    };
    const bytes = encodeReplayEvents([event(1), caughtUp]);
    await store.appendChunk({ recordingId: id, index: 0, seqStart: 1, seqEnd: 2, eventCount: 1, bytes });
    await store.updateRecording(id, { manifest: encodeReplayManifest(manifest) });
    const zipSpy = vi.spyOn(archiver, 'createZipBlobAsync').mockResolvedValue(new Blob(['zip']));
    vi.spyOn(archiver, 'load').mockResolvedValue({ dataRead: true, images: [], audios: [], models: [] });
    await service.export((await store.getRecording(id))!, false);
    const files = zipSpy.mock.calls[0][0] as File[];
    const entries = files.map((file) => ({ name: file.name, type: file.type, blob: file as Blob }));
    vi.spyOn(archiver, 'readZipEntriesAsync').mockResolvedValue(entries);

    const importedId = await service.import(new File(['zip'], 'replay.zip'));

    const counts = (await store.listChunks(importedId!)).map((chunk) => chunk.eventCount);
    expect(counts.reduce((sum, count) => sum + count, 0)).toBe(1);
  });

  it('bundles only the assets the recording uses', async () => {
    const meta = await seedRecording();
    const zipSpy = vi.spyOn(archiver, 'createZipBlobAsync').mockResolvedValue(new Blob(['zip']));

    await service.export(meta, true);

    expect([...(wantedAssets?.images ?? [])]).toEqual(['img-used']);
    expect([...(wantedAssets?.audios ?? [])]).toEqual(['se-used']);
    const files = zipSpy.mock.calls[0][0] as File[];
    expect(files.some((file) => file.name === 'assets/img-used.png')).toBe(true);
  });

  it('keeps exporting past a keyframe it cannot read', async () => {
    const id = (await store.createRecording({ roomName: '', startedAt: 0 }))!;
    await store.putKeyframe({ recordingId: id, seq: 0, at: 0, blob: new Blob(['壊れている']) });
    await store.updateRecording(id, { manifest: encodeReplayManifest(manifest) });
    vi.spyOn(archiver, 'createZipBlobAsync').mockResolvedValue(new Blob(['zip']));

    expect(await service.export((await store.getRecording(id))!, true)).toBe(true);
  });

  it('takes in nothing that is neither image nor sound', async () => {
    const entries = [
      { name: 'manifest.json', type: 'application/json', blob: new Blob([JSON.stringify(manifest)]) },
      { name: 'events/000.msgpack', type: '', blob: new Blob([encodeReplayEvents([event(1)]) as BlobPart]) },
      { name: 'x/assets/data.xml', type: 'text/xml', blob: new Blob(['<room/>']) },
    ];
    vi.spyOn(archiver, 'readZipEntriesAsync').mockResolvedValue(entries);
    const load = vi.spyOn(archiver, 'load').mockResolvedValue({ dataRead: true, images: [], audios: [], models: [] });
    const addImage = vi.spyOn(TestBed.inject(ImageStorage), 'addAsync');

    expect(await service.import(new File(['zip'], 'replay.zip'))).not.toBeNull();
    expect(load).not.toHaveBeenCalled();
    expect(addImage).not.toHaveBeenCalled();
  });

  it('takes a sound in under the name it was packed with', async () => {
    const entries = [
      { name: 'manifest.json', type: 'application/json', blob: new Blob([JSON.stringify(manifest)]) },
      { name: 'events/000.msgpack', type: '', blob: new Blob([encodeReplayEvents([event(1)]) as BlobPart]) },
      { name: 'assets/戦闘曲.mp3', type: 'audio/mp3', blob: new Blob(['mp3'], { type: 'audio/mp3' }) },
    ];
    vi.spyOn(archiver, 'readZipEntriesAsync').mockResolvedValue(entries);
    const addAudio = vi.spyOn(TestBed.inject(AudioStorage), 'addAsync').mockResolvedValue(null as never);

    expect(await service.import(new File(['zip'], 'replay.zip'))).not.toBeNull();
    expect((addAudio.mock.calls[0][0] as File).name).toBe('戦闘曲.mp3');
  });

  it('exports nothing without a manifest', async () => {
    const id = (await store.createRecording({ roomName: '', startedAt: 0 }))!;
    const meta = (await store.getRecording(id))!;
    expect(await service.export(meta, false)).toBe(false);
  });

  it('refuses an archive that is not a recording', async () => {
    vi.spyOn(archiver, 'readZipEntriesAsync').mockResolvedValue([
      { name: 'data.xml', type: 'text/plain', blob: new Blob(['<room/>']) },
    ]);
    expect(await service.import(new File(['zip'], 'room.zip'))).toBeNull();
  });
});
