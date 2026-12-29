import { TestBed } from '@angular/core/testing';
import { CharacterImportService } from '@axe/application/character/character-import.service';
import { ScheduleService } from '@axe/application/schedule/schedule.service';
import { Logger } from '@axe/core/logging/logger';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { HandoutRole } from '@axe/domain/handout/handout-role';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { YokiSession } from '@axe/domain/yoki/yoki-session';
import { type YokiChoice, YokiPrepareService } from '@axe/features/yoki/yoki-prepare.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

const SHEET = 'https://charasheet.vampire-blood.net/123';

const session: YokiSession = {
  groupName: '金曜の卓',
  groupUrl: 'https://yoki.example/g/1',
  id: 'S012',
  name: '霧の館',
  system: '',
  at: Date.UTC(2027, 0, 10, 12),
  end: '24:00',
  members: ['あかり', 'れん'],
  slots: [
    { pos: 1, label: '探偵', summary: '館に招かれた。', secret: '依頼人は姉だ。', assigned: 'あかり' },
    { pos: 2, label: '', summary: '記者', secret: '', assigned: '' },
  ],
  sheets: [
    { member: 'あかり', pc: '三島', url: SHEET },
    { member: 'れん', pc: '東', url: 'https://sheets.example/7' },
  ],
};
const everything: YokiChoice = { room: true, date: true, handouts: true, pieces: true, onto: null };

describe('YokiPrepareService', () => {
  let service: YokiPrepareService;
  const importFromText = vi.fn<CharacterImportService['importFromText']>();
  const load = vi.fn();

  beforeEach(() => {
    importFromText.mockReset();
    load.mockReset();
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: CharacterImportService, useValue: { importFromText } },
        { provide: FileArchiver, useValue: { load } },
      ],
    });
    PeerCursor.createMyCursor();
    service = TestBed.inject(YokiPrepareService);
    importFromText.mockImplementation(async () => {
      const character = GameCharacter.create('三島', 1, '');
      character.owner = PeerCursor.myUserId;
      return { character, error: null, imageResolved: true, service: 'charasheet', systemUnknown: false };
    });
  });

  const sheets = () => {
    const state = service.state();
    return state.at === 'done' ? state.sheets.map(({ came }) => came) : state.at;
  };

  it('lays everything out with the reader as its game master', async () => {
    await service.prepare(session, everything, '1月10日');

    expect(PeerCursor.myRole).toBe(PeerRole.GameMaster);
    const [detective, writer] = HandoutRole.all();
    expect(detective).toMatchObject({ name: '探偵', front: '館に招かれた。', hasBack: true, seat: '' });
    expect(detective.kept).toMatchObject({ back: '依頼人は姉だ。', planned: 'あかり', things: [{ name: '三島' }] });
    expect(writer).toMatchObject({ name: 'HO2', hasBack: false });
    const poll = TestBed.inject(ScheduleService).poll();
    expect(poll).toMatchObject({ title: 'S012 霧の館', settledDate: { at: session.at } });
    expect(Config.instance.yokiLink).toMatchObject({ id: 'S012', room: '霧の館', url: 'https://yoki.example/g/1' });
    expect(sheets()).toEqual(['made', 'unsupported']);
    expect(importFromText).toHaveBeenCalledTimes(1);
  });

  it('keeps nothing of a secret where everybody is sent it', async () => {
    await service.prepare(session, everything, '1月10日');
    for (const object of TestBed.inject(ObjectStore).getObjects()) {
      expect(JSON.stringify(object.toContext().syncData)).not.toContain('依頼人は姉だ');
    }
  });

  it('leaves the pieces to their players, for everybody to see until then', async () => {
    await service.prepare(session, everything, '');
    const [made] = TestBed.inject(ObjectStore).getObjects(GameCharacter);
    expect(made).toMatchObject({ owner: '', disclosureMode: 'all', location: { name: 'table' } });
  });

  it('lays out no more than was chosen', async () => {
    await service.prepare(session, { ...everything, room: false, date: false, handouts: false, pieces: false }, '');
    expect(HandoutRole.all()).toEqual([]);
    expect(TestBed.inject(ScheduleService).poll()).toBeNull();
    expect(importFromText).not.toHaveBeenCalled();
    expect(Config.instance.yokiLink?.room).toBe('');
  });

  it('adds to a saved room only what it lacks', async () => {
    await service.prepare(session, everything, '');
    load.mockResolvedValue({ dataRead: true });
    const next = { ...session, slots: [...session.slots, { ...session.slots[0], pos: 3, label: '医師' }] };
    await service.prepare(next, { ...everything, onto: new File([], 'room.zip') }, '');

    expect(HandoutRole.all().map(({ name }) => name)).toEqual(['探偵', 'HO2', '医師']);
    expect(sheets()).toEqual(['kept', 'unsupported']);
    expect(TestBed.inject(ObjectStore).getObjects(GameCharacter)).toHaveLength(1);
  });

  it('goes back to choosing, the reader in the role they had, where the saved room cannot be read', async () => {
    const before = PeerCursor.myRole;
    load.mockResolvedValue({ dataRead: false });
    await service.prepare(session, { ...everything, onto: new File([], 'photo.zip') }, '');
    expect(service.state()).toEqual({ at: 'choosing', isUnread: true });
    expect(PeerCursor.myRole).toBe(before);
    expect(HandoutRole.all()).toEqual([]);
  });

  it('is through even where what reads the sheets could not be fetched', async () => {
    vi.spyOn(Logger, 'warn').mockReturnValue(undefined);
    importFromText.mockRejectedValueOnce(new TypeError('Failed to fetch dynamically imported module'));
    await service.prepare(session, everything, '');
    expect(sheets()).toEqual(['failed', 'unsupported']);
    vi.restoreAllMocks();
  });

  it('reads a sheet again that could not be read, and gives its piece to the role planned for it', async () => {
    importFromText.mockResolvedValueOnce({
      character: null,
      error: 'fetch-failed',
      imageResolved: false,
      service: 'charasheet',
      systemUnknown: false,
    });
    await service.prepare(session, everything, '');
    expect(sheets()).toEqual(['fetch-failed', 'unsupported']);
    await service.readAgain(session.sheets[0]);
    expect(sheets()).toEqual(['made', 'unsupported']);
    expect(HandoutRole.all()[0].kept?.things).toMatchObject([{ name: '三島' }]);
  });
});
