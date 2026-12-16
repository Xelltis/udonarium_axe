import { TestBed } from '@angular/core/testing';
import {
  AdventureBeginService,
  foesOf,
  heroesOf,
  type RunWish,
} from '@axe/application/adventure/adventure-begin.service';
import { RulesLibraryService, type RulesShelf } from '@axe/application/adventure/rules-library.service';
import { RulesWords } from '@axe/application/adventure/rules-words';
import { SCENE_IMAGE_EXPORTER } from '@axe/application/file/scene-image-exporter';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { selectGameTable$ } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { AWAY_LOCATION } from '@axe/domain/adventure/away-things';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { DEFAULT_RUN_OPTIONS, readMarks, readRunBands } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataSummarySetting } from '@axe/domain/data/data-summary-setting';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { VisionType } from '@axe/domain/tabletop/vision-types';
import { rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { provideTranslocoTesting } from '@axe/testing/transloco-testing';

describe('AdventureBeginService', () => {
  let begins: AdventureBeginService;
  let store: ObjectStore;
  let home: GameTable;
  const shown: string[] = [];
  let off: () => void;

  const WISH: RunWish = {
    zone: 'cathedral',
    floor: 1,
    seed: 4,
    edition: '5.2.1',
    grade: 'moderate',
    options: DEFAULT_RUN_OPTIONS,
    heroes: (['fighter', 'cleric', 'rogue', 'wizard'] as const).map((role) => ({ role, level: 1 })),
  };

  beforeEach(() => {
    const shelf: RulesShelf = {
      edition: '5.2.1',
      monsters: rulesShelf('5.2.1').monsters,
      creatureOf: (key) =>
        'monster' in key ? rulesShelf('5.2.1').monster(key.monster) : adventurerOf(key.role, key.level, key.edition),
      spellOf: rulesShelf('5.2.1').spellOf,
    };
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        ...provideTranslocoTesting(),
        { provide: SCENE_IMAGE_EXPORTER, useValue: () => Promise.reject(new Error('nothing to draw on')) },
        { provide: BundledModelIntakeService, useValue: { identifiersOf: () => Promise.resolve(new Map()) } },
        {
          provide: RulesLibraryService,
          useValue: {
            shelf: () => Promise.resolve(shelf),
            words: () => Promise.resolve(new RulesWords(TestBed.inject(TRANSLATE_FN), rulesNames(), shelf.spellOf)),
          },
        },
      ],
    });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    store = TestBed.inject(ObjectStore);
    home = new GameTable();
    home.name = '酒場';
    home.initialize();
    TableSelecter.instance.viewTableIdentifier = home.identifier;
    begins = TestBed.inject(AdventureBeginService);
    shown.length = 0;
    off = selectGameTable$.subscribe(({ identifier }) => shown.push(identifier));
  });

  afterEach(() => {
    off();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  function pieces(marks: readonly string[]): GameCharacter[] {
    const named = piecesByKey(store.getObjects<GameCharacter>(GameCharacter));
    return marks.map((mark) => named.get(mark)!);
  }

  it('builds the floor, stands the party at its way in and its foes out of sight, and shows it to everybody', async () => {
    const run = await begins.begin(WISH);

    expect(DungeonRun.current()).toBe(run);
    expect([run.table?.name, run.home, run.table?.fogEnabled]).toEqual(['大聖堂 地下1階', home, true]);
    expect(shown).toEqual([run.tableIdentifier]);

    const heroes = pieces(readMarks(run.heroes));
    expect(heroes.map(({ name }) => name)).toEqual(['戦士', '僧侶', '盗賊', '魔術師']);
    expect(new Set(heroes.map(({ location }) => `${location.name} ${location.x} ${location.y}`)).size).toBe(4);
    expect(heroes.every(({ partyIdentifier }) => partyIdentifier === heroesOf(run))).toBe(true);
    expect(heroes.filter(({ lightEnabled }) => lightEnabled)).toHaveLength(1);

    const bands = readRunBands(run.bands);
    expect(bands.filter(({ boss }) => boss)).toHaveLength(1);
    const foes = bands.flatMap((band) => pieces(band.pieces));
    expect(foes.length).toBeGreaterThan(3);
    expect(foes.every((foe) => foe.isNpc && foe.hideInventory && foe.partyIdentifier === foesOf(run))).toBe(true);
    expect(foes.every(({ visionType }) => visionType === VisionType.BLIND)).toBe(true);
    expect(new Set(foes.map(({ name }) => name)).size).toBe(foes.length);
    expect(TestBed.inject(TurnOrderService).orderedCharacters()).toHaveLength(4);
  });

  it('leaves no door of the floor locked while there are no keys to find', async () => {
    const run = await begins.begin(WISH);
    const doors = run.table!.children.filter((child): child is Terrain => child instanceof Terrain && child.isDoor);
    expect(doors.length).toBeGreaterThan(0);
    expect(doors.filter((door) => door.isDoorLocked)).toEqual([]);
  });

  it('sets out the same floor from the same seed', async () => {
    const places = (run: DungeonRun) =>
      readRunBands(run.bands).flatMap((band) => pieces(band.pieces).map(({ name, location }) => [name, location]));
    const first = places(await begins.begin(WISH));
    expect(places(await begins.begin(WISH))).toEqual(first);
    expect(places(await begins.begin({ ...WISH, seed: 5 }))).not.toEqual(first);
  });

  it('puts away what stood about the tables, and gives the room back as it was', async () => {
    const guest = GameCharacter.create('旅人', 1, '');
    guest.location = { name: 'table', x: 150, y: 200 };
    const die = DiceSymbol.create('ダイス', DiceType.D6, 1);
    die.location = { name: 'table', x: 300, y: 0 };
    const shared = GameCharacter.create('控え', 1, '');
    shared.setLocation('common');
    DataSummarySetting.instance.sortTag = '敏捷度';
    const parties = store.getObjects<Party>(Party).length;

    const run = await begins.begin(WISH);
    expect([guest, die, shared].map(({ location }) => location.name)).toEqual([AWAY_LOCATION, AWAY_LOCATION, 'common']);
    expect(DataSummarySetting.instance.sortTag).toBe('イニシアチブ');
    const floor = run.tableIdentifier;

    begins.end(run);

    expect([guest, die, shared].map(({ location }) => [location.name, location.x, location.y])).toEqual([
      ['table', 150, 200],
      ['table', 300, 0],
      ['common', shared.location.x, shared.location.y],
    ]);
    expect(DataSummarySetting.instance.sortTag).toBe('敏捷度');
    expect(DungeonRun.current()).toBeNull();
    expect(store.get(floor)).toBeNull();
    expect(store.getObjects<GameCharacter>(GameCharacter)).toHaveLength(2);
    expect(store.getObjects<Party>(Party)).toHaveLength(parties);
    expect(shown).toEqual([floor, home.identifier]);
  });

  it('ends the adventure the room is on as another begins, going back to the table before both', async () => {
    const first = await begins.begin(WISH);
    const floor = first.tableIdentifier;
    TableSelecter.instance.viewTableIdentifier = floor;

    const second = await begins.begin({ ...WISH, floor: 2 });

    expect(store.getObjects<DungeonRun>(DungeonRun)).toEqual([second]);
    expect(store.get(floor)).toBeNull();
    expect(second.home).toBe(home);
  });

  it('leaves the room as it was where the rules cannot be read', async () => {
    const library = TestBed.inject(RulesLibraryService);
    vi.spyOn(library, 'shelf').mockRejectedValue(new Error('offline'));
    const guest = GameCharacter.create('旅人', 1, '');

    await expect(begins.begin(WISH)).rejects.toThrow('offline');

    expect(guest.location.name).toBe('table');
    expect(store.getObjects<GameTable>(GameTable)).toEqual([home]);
    expect(DungeonRun.current()).toBeNull();
  });
});
