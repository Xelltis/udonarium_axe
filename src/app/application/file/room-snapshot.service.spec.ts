import { TestBed } from '@angular/core/testing';
import { RoomSnapshotService } from '@axe/application/file/room-snapshot.service';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { StartRoomService } from '@axe/application/file/start-room.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { setNetworkIsolated } from '@axe/core/network/network-isolation';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import {
  RoomSnapshotInput,
  RoomSnapshotMeta,
  RoomSnapshotRecord,
  RoomSnapshotStore,
  sortSnapshotsByNewest,
} from '@axe/core/storage/room-snapshot-store';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

class FakeRoomSnapshotStore extends RoomSnapshotStore {
  available = true;
  records: RoomSnapshotRecord[] = [];
  private nextId = 1;

  isAvailable(): boolean {
    return this.available;
  }

  async put(input: RoomSnapshotInput): Promise<number> {
    const id = this.nextId++;
    this.records.push({
      id,
      roomName: input.roomName,
      savedAt: input.savedAt,
      byteSize: input.blob.size,
      blob: input.blob,
    });
    return id;
  }

  async list(): Promise<RoomSnapshotMeta[]> {
    return sortSnapshotsByNewest(
      this.records.map((record) => ({
        id: record.id,
        roomName: record.roomName,
        savedAt: record.savedAt,
        byteSize: record.byteSize,
      }))
    );
  }

  async get(id: number): Promise<RoomSnapshotRecord | null> {
    return this.records.find((record) => record.id === id) ?? null;
  }

  async remove(id: number): Promise<void> {
    this.records = this.records.filter((record) => record.id !== id);
  }

  async clear(): Promise<void> {
    this.records = [];
  }
}

describe('RoomSnapshotService', () => {
  let store: FakeRoomSnapshotStore;
  let load: ReturnType<typeof vi.fn>;
  let service: RoomSnapshotService;

  beforeEach(() => {
    store = new FakeRoomSnapshotStore();
    load = vi.fn().mockResolvedValue({ dataRead: true, images: [], audios: [] });

    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: RoomSnapshotStore, useValue: store },
        { provide: SaveDataService, useValue: { createRoomArchiveAsync: () => Promise.resolve(new Blob(['abc'])) } },
        { provide: FileArchiver, useValue: { load } },
        RoomSnapshotService,
      ],
    });
    service = TestBed.inject(RoomSnapshotService);
  });

  it('lists a snapshot once it is saved', async () => {
    const meta = await service.capture();

    expect(meta).not.toBeNull();
    expect(service.snapshots()).toHaveLength(1);
    expect(service.latest?.byteSize).toBe(3);
  });

  it('takes nothing while a replay’s board is on the table, cut off from the room, however it is asked for', async () => {
    setNetworkIsolated(true);
    try {
      expect(await service.capture()).toBeNull();
      expect(await service.capture({ background: true })).toBeNull();
    } finally {
      setNetworkIsolated(false);
    }

    expect(store.records).toHaveLength(0);
  });

  it('tells the save whether it is taken in the background, which asks for no reload', async () => {
    const build = vi.spyOn(TestBed.inject(SaveDataService), 'createRoomArchiveAsync');

    await service.capture({ background: true });
    await service.capture();

    expect(build.mock.calls).toEqual([[{ background: true }], [{}]]);
  });

  it('lets whoever asks wait for the snapshot being taken, and answers at once when none is', async () => {
    let finish!: (blob: Blob) => void;
    vi.spyOn(TestBed.inject(SaveDataService), 'createRoomArchiveAsync').mockReturnValue(
      new Promise<Blob>((resolve) => (finish = resolve))
    );
    await service.whenCaptured();
    const taking = service.capture();
    let waited = false;
    void service.whenCaptured().then(() => (waited = true));
    await Promise.resolve();
    expect(waited).toBe(false);

    finish(new Blob(['abc']));
    await taking;
    await Promise.resolve();

    expect(waited).toBe(true);
  });

  it('drops the oldest snapshots past the limit', async () => {
    for (let i = 0; i < 7; i++) {
      await service.capture();
    }

    expect(service.snapshots()).toHaveLength(5);
    expect(store.records).toHaveLength(5);
  });

  it('restores by handing the saved archive to the file archiver', async () => {
    const meta = await service.capture();

    await expect(service.restore(meta!.id)).resolves.toBe(true);
    expect(load).toHaveBeenCalledOnce();
    const files = load.mock.calls[0][0] as File[];
    expect(files[0].name).toBe('room-snapshot.zip');
  });

  it('reports failure restoring a snapshot whose room cannot be read, and says so', async () => {
    const meta = await service.capture();
    const shown = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => {});
    load.mockResolvedValue({ dataRead: false, images: [], audios: [] });

    await expect(service.restore(meta!.id)).resolves.toBe(false);
    expect(shown).toHaveBeenCalledWith('このスナップショットの部屋は読み込めませんでした。');
  });

  it('asks nothing again for a restore the reader agreed to before it began, and asks about any other', async () => {
    const meta = await service.capture();

    await expect(service.restore(meta!.id, { agreed: true })).resolves.toBe(true);
    await service.restore(meta!.id);

    expect(load.mock.calls.map((args) => (args[2] as { check?: string } | undefined)?.check)).toEqual([
      'agreed',
      'ask',
    ]);
  });

  it('tells why a snapshot the reader asked for was not taken, and says nothing of one taken in the background', async () => {
    const shown = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => {});
    vi.spyOn(TestBed.inject(SaveDataService), 'createRoomArchiveAsync').mockRejectedValue(new Error('no room left'));

    await expect(service.capture({ background: true })).resolves.toBeNull();
    expect(shown).not.toHaveBeenCalled();
    await expect(service.capture()).resolves.toBeNull();
    expect(shown.mock.calls[0][0]).toContain('スナップショットを保存できませんでした');

    setNetworkIsolated(true);
    try {
      await service.capture({ background: true });
      expect(shown).toHaveBeenCalledTimes(1);
      await service.capture();
      expect(shown.mock.calls[1][0]).toContain('部屋を保存できません');
    } finally {
      setNetworkIsolated(false);
    }
  });

  it('says so where loading a snapshot breaks off', async () => {
    const meta = await service.capture();
    const shown = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => {});
    load.mockRejectedValue(new Error('broken'));

    await expect(service.restore(meta!.id)).resolves.toBe(false);
    expect(shown).toHaveBeenCalledWith('このスナップショットの部屋は読み込めませんでした。');
  });

  it('stays quiet where the reader declined to overwrite the room with the snapshot', async () => {
    const meta = await service.capture();
    const shown = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => {});
    load.mockResolvedValue({ dataRead: false, images: [], audios: [], declined: true });

    await expect(service.restore(meta!.id)).resolves.toBe(false);
    expect(shown).not.toHaveBeenCalled();
  });

  it('lets a room to start on still being set out at launch finish before the snapshot goes in', async () => {
    const meta = await service.capture();
    let finish!: () => void;
    vi.spyOn(TestBed.inject(StartRoomService), 'whenSettled').mockReturnValue(
      new Promise<void>((resolve) => (finish = resolve))
    );

    const restoring = service.restore(meta!.id);
    await Promise.resolve();
    await Promise.resolve();
    expect(load).not.toHaveBeenCalled();

    finish();
    await expect(restoring).resolves.toBe(true);
    expect(load).toHaveBeenCalledOnce();
  });

  it('restores nothing while a replay’s board is shown in place of the table, and says so', async () => {
    const meta = await service.capture();
    const shown = vi.spyOn(TestBed.inject(SnackbarService), 'show').mockImplementation(() => {});
    setNetworkIsolated(true);
    try {
      await expect(service.restore(meta!.id)).resolves.toBe(false);

      expect(load).not.toHaveBeenCalled();
      expect(shown).toHaveBeenCalledTimes(1);
    } finally {
      setNetworkIsolated(false);
    }
  });

  it('reports failure restoring an id that is not there', async () => {
    await expect(service.restore(999)).resolves.toBe(false);
    expect(load).not.toHaveBeenCalled();
  });

  it('reflects a delete and a clear in the list', async () => {
    const first = await service.capture();
    await service.capture();

    await service.remove(first!.id);
    expect(service.snapshots()).toHaveLength(1);

    await service.clear();
    expect(service.snapshots()).toHaveLength(0);
  });

  it('neither saves nor restores where there is no storage', async () => {
    store.available = false;

    await expect(service.capture()).resolves.toBeNull();
    await expect(service.restore(1)).resolves.toBe(false);
    expect(store.records).toHaveLength(0);
  });
});
