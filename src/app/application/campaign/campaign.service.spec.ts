import { TestBed } from '@angular/core/testing';
import { CampaignService } from '@axe/application/campaign/campaign.service';
import { packCampaign, readCampaign } from '@axe/application/campaign/campaign-archive';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { RoomSnapshotService } from '@axe/application/file/room-snapshot.service';
import { SaveDataService } from '@axe/application/file/save-data.service';
import { ReplayLibraryService } from '@axe/application/replay/replay-library.service';
import { ReplayRecorderService } from '@axe/application/replay/replay-recorder.service';
import { isCampaignArchive } from '@axe/core/storage/campaign-file';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import * as persistent from '@axe/core/storage/persistent-storage';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { MemoryDatabases } from '@axe/testing/memory-database';
import { beMyself } from '@axe/testing/peer-context-stub';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const NOON = Date.UTC(2026, 11, 29, 3);
const TOLD = { title: '灯台の下で', playedAt: NOON, members: ['アキラ'], recap: '日誌を見つけた', memo: '黒幕は町長' };

describe('CampaignService', () => {
  let campaigns: CampaignService;
  let packed: File[];

  beforeEach(async () => {
    vi.stubGlobal('indexedDB', new MemoryDatabases());
    localStorage.removeItem(STORAGE_KEYS.campaignOpen);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    beMyself('me');
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.name = 'GMさん';
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    vi.spyOn(TestBed.inject(SaveDataService), 'roomFilesAsync').mockImplementation(async () => [
      new File(['<room></room>'], 'data.xml', { type: 'text/xml' }),
      new File([new Uint8Array([1, 2, 3])], 'port.webp', { type: 'image/webp' }),
    ]);
    vi.spyOn(TestBed.inject(FileArchiver), 'createZipBlobAsync').mockImplementation(async (files) => {
      packed = [...files];
      return new Blob(['zip']);
    });
    vi.spyOn(TestBed.inject(ReplayRecorderService), 'keepSoFar').mockResolvedValue();
    vi.spyOn(TestBed.inject(ReplayRecorderService), 'refresh').mockResolvedValue([]);
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    campaigns = TestBed.inject(CampaignService);
    await campaigns.load();
    await campaigns.create('霧の港');
  });

  afterEach(() => {
    for (const piece of ObjectStore.instance.getObjects(GameCharacter)) piece.destroy();
    for (const cursor of ObjectStore.instance.getObjects<PeerCursor>(PeerCursor)) cursor.destroy();
    PeerCursor.myCursor = null!;
    localStorage.removeItem(STORAGE_KEYS.campaignOpen);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const book = () => campaigns.book()!;
  const zipped = (files: readonly File[]): ZipEntry[] =>
    files.map((file) => ({ name: file.name, type: file.type, blob: file }) as unknown as ZipEntry);

  it('turns to a book as it is made, and to it again when the page is opened anew', async () => {
    expect(book().name).toBe('霧の港');
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    const again = TestBed.inject(CampaignService);
    await again.load();

    expect(again.book()?.name).toBe('霧の港');
    again.close();
    expect(again.book()).toBeNull();
    expect(again.books()).toHaveLength(1);
  });

  it('closes a session with its room and the sheets of the players’ pieces, and goes on from it', async () => {
    const hero = GameCharacter.create('アキラ', 1, '');
    hero.detailDataElement!.appendChild(DataElement.create('STR', 12, {}, 'campaign-str'));
    const foe = GameCharacter.create('ゴブリン', 1, '');
    foe.isNpc = true;

    expect(await campaigns.closeSession(book(), TOLD, true)).toBeNull();

    const [session] = book().sessions;
    expect(session).toMatchObject(TOLD);
    expect(session.sheets.map(({ name }) => name)).toEqual(['アキラ']);
    const opened = vi
      .spyOn(TestBed.inject(RoomSnapshotService), 'openArchive')
      .mockImplementation(async (read) => (await read()) !== null);
    expect(await campaigns.goOnFrom(session)).toBe(true);
    expect(opened).toHaveBeenCalledOnce();
    expect(packed.map(({ name }) => name)).toEqual(['data.xml', 'port.webp']);
  });

  it('closes nothing where the browser has no room for it, and says so', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      storage: { estimate: async () => ({ usage: 99_000_000, quota: 100_000_000 }) },
    });
    expect(await persistent.storageRoom()).not.toBeNull();

    expect(await campaigns.closeSession(book(), TOLD, true)).toBe('noSpace');
    expect(book().sessions).toEqual([]);
    expect(await campaigns.closeSession(book(), TOLD, false)).toBeNull();
    expect(book().sessions).toHaveLength(1);
  });

  it('keeps what is written of a session as its room is let go of', async () => {
    await campaigns.closeSession(book(), TOLD, true);
    await campaigns.letGoOfRoom(book(), book().sessions[0]);

    expect(book().sessions[0]).toMatchObject({ recap: '日誌を見つけた', room: null });
    expect(await campaigns.goOnFrom(book().sessions[0])).toBe(false);
  });

  it('drafts from the recording begun since the last session, and from none older', async () => {
    const recorder = TestBed.inject(ReplayRecorderService);
    const recording = { id: 7, roomName: '', startedAt: NOON, endedAt: null, eventCount: 1, byteSize: 1 };
    vi.mocked(recorder.refresh).mockResolvedValue([recording]);
    const loaded = vi
      .spyOn(TestBed.inject(ReplayLibraryService), 'load')
      .mockResolvedValue({ manifest: { startedAt: NOON, endedAt: null, targets: [] } as never, events: [] });

    const hand = await campaigns.atHand(book(), NOON + 3_600_000);
    expect(hand).toMatchObject({ playedAt: NOON, members: ['GMさん'] });
    expect(hand.recap?.elapsedMs).toBe(3_600_000);

    await campaigns.closeSession(book(), TOLD, false);
    expect((await campaigns.atHand(book(), NOON + 7_200_000)).recap).toBeNull();
    expect(loaded).toHaveBeenCalledOnce();
  });

  it('writes a piece into the open book once, however often it is asked', async () => {
    const piece = GameCharacter.create('ヨハン', 1, '');

    expect(await campaigns.notePiece(piece)).toBe('霧の港');
    await campaigns.notePiece(piece);

    expect(book().notes.map(({ name, kind }) => [name, kind])).toEqual([['ヨハン', 'person']]);
  });

  it('says a recap under the name given for it, and nothing where there is none', async () => {
    const said = vi.spyOn(TestBed.inject(ChatMessageService), 'sendVerbatim').mockReturnValue({} as never);
    vi.spyOn(TestBed.inject(ChatMessageService), 'chatTabs', 'get').mockReturnValue([{ isSystemTab: false } as never]);
    await campaigns.closeSession(book(), TOLD, false);

    expect(campaigns.tellRecap(book().sessions[0], '前回のあらすじ')).toBe(true);
    expect(said).toHaveBeenCalledWith(expect.anything(), '日誌を見つけた', { kind: 'named', name: '前回のあらすじ' });
    expect(campaigns.tellRecap({ ...book().sessions[0], recap: ' ' }, '前回のあらすじ')).toBe(false);
  });

  it('goes out as a zip with its rooms and comes back as a book of its own', async () => {
    await campaigns.closeSession(book(), TOLD, true);
    await campaigns.writeOut(book(), false);
    const entries = zipped(packed);

    expect(await isCampaignArchive(entries)).toBe(true);
    expect(await campaigns.readIn(entries)).toBe('霧の港');
    expect(campaigns.books()).toHaveLength(2);
    const [mine, other] = campaigns.books();
    expect(mine.id).not.toBe(other.id);
    expect(mine.sessions[0].room).not.toBe(other.sessions[0].room);
    await campaigns.remove(other);
    vi.spyOn(TestBed.inject(RoomSnapshotService), 'openArchive').mockImplementation(async (read) => !!(await read()));
    expect(await campaigns.goOnFrom(book().sessions[0])).toBe(true);
  });

  it('hands round a zip without the keeper’s own words or any room', async () => {
    await campaigns.closeSession(book(), TOLD, true);
    await campaigns.writeOut(book(), true);

    expect(packed.map(({ name }) => name)).toEqual(['campaign.json']);
    expect(await packed[0].text()).not.toContain('黒幕');
  });

  it('takes no zip of anything else for a book', async () => {
    expect(await readCampaign(zipped([new File(['{}'], 'campaign.json')]))).toBeNull();
    expect(await readCampaign(zipped(await packCampaign({ ...book(), name: '' }, [])))).toBeNull();
    expect(await campaigns.readIn([])).toBeNull();
  });
});
