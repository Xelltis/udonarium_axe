import { TestBed } from '@angular/core/testing';
import { AdventureBeginService, foesOf, heroesOf } from '@axe/application/adventure/adventure-begin.service';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { selectGameTable$ } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import { AWAY_LOCATION } from '@axe/domain/adventure/away-things';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readRunBands } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataSummarySetting } from '@axe/domain/data/data-summary-setting';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { Party } from '@axe/domain/party/party';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { VisionType } from '@axe/domain/tabletop/vision-types';
import { A_WISH, ADVENTURE_PROVIDERS, foesIn, heroesIn } from '@axe/testing/adventure-room';

describe('AdventureBeginService', () => {
  let begins: AdventureBeginService;
  let store: ObjectStore;
  let home: GameTable;
  const shown: string[] = [];
  let off: () => void;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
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

  it('builds the floor, stands the party at its way in and its foes out of sight, and shows it to everybody', async () => {
    const run = await begins.begin(A_WISH);

    expect(DungeonRun.current()).toBe(run);
    expect([run.table?.name, run.home, run.table?.fogEnabled]).toEqual(['大聖堂 地下1階', home, true]);
    expect(shown).toEqual([run.tableIdentifier]);

    const heroes = heroesIn(run);
    expect(heroes.map(({ name }) => name)).toEqual(['戦士', '僧侶', '盗賊', '魔術師']);
    expect(new Set(heroes.map(({ location }) => `${location.name} ${location.x} ${location.y}`)).size).toBe(4);
    expect(heroes.every(({ partyIdentifier }) => partyIdentifier === heroesOf(run))).toBe(true);
    expect(heroes.filter(({ lightEnabled }) => lightEnabled)).toHaveLength(1);

    const bands = readRunBands(run.bands);
    expect(bands.filter(({ boss }) => boss)).toHaveLength(1);
    const foes = foesIn(run).flat();
    expect(foes.length).toBeGreaterThan(3);
    expect(foes.every((foe) => foe.isNpc && foe.hideInventory && foe.partyIdentifier === foesOf(run))).toBe(true);
    expect(foes.every(({ visionType }) => visionType === VisionType.BLIND)).toBe(true);
    expect(new Set(foes.map(({ name }) => name)).size).toBe(foes.length);
    expect(TestBed.inject(TurnOrderService).orderedCharacters()).toHaveLength(4);
  });

  it('numbers those of the party who are of one kind, and lays the mist of the zone over the floor', async () => {
    const heroes = (['fighter', 'fighter', 'wizard'] as const).map((role) => ({ role, level: 1 }));
    const run = await begins.begin({ ...A_WISH, heroes: [...heroes, { role: 'fighter', level: 1, name: 'ガルド' }] });
    expect(heroesIn(run).map(({ name }) => name)).toEqual(['戦士 1', '戦士 2', '魔術師', 'ガルド']);
    expect(run.table!.fogColor).toBe(adventureZoneOf(A_WISH.zone).fog);
  });

  it('has the party begin with the experience of the level they begin at, that of the lowest of them', async () => {
    const run = await begins.begin({ ...A_WISH, heroes: A_WISH.heroes.map((hero) => ({ ...hero, level: 3 })) });
    expect(run.xp).toBe(900);
    const [first, ...others] = A_WISH.heroes;
    const heroes = [{ ...first, level: 2 }, ...others.map((hero) => ({ ...hero, level: 4 }))];
    expect((await begins.begin({ ...A_WISH, heroes })).xp).toBe(300);
  });

  it('goes on the adventure another seat began while this one was still building, and leaves no floor of its own', async () => {
    const beginning = begins.begin(A_WISH);
    const theirs = new DungeonRun();
    theirs.initialize();
    const tables = store.getObjects(GameTable).length;

    expect(await beginning).toBe(theirs);
    expect(store.getObjects(GameTable)).toHaveLength(tables);
    expect(store.getObjects(DungeonRun)).toEqual([theirs]);
    expect(shown).toEqual([]);
  });

  it('says nothing of the rounds in a room that has none, and puts an end to those going on', async () => {
    const turns = TestBed.inject(TurnOrderService);
    const reset = vi.spyOn(turns, 'reset');
    const run = await begins.begin(A_WISH);
    expect(reset).not.toHaveBeenCalled();

    turns.next();
    expect(turns.phase).not.toBe('idle');
    begins.end(run);
    expect(reset).toHaveBeenCalledOnce();
    expect(turns.phase).toBe('idle');
    reset.mockRestore();
  });

  it('leaves no door of the floor locked while there are no keys to find', async () => {
    const run = await begins.begin(A_WISH);
    const doors = run.table!.children.filter((child): child is Terrain => child instanceof Terrain && child.isDoor);
    expect(doors.length).toBeGreaterThan(0);
    expect(doors.filter((door) => door.isDoorLocked)).toEqual([]);
  });

  it('sets out the same floor from the same seed', async () => {
    const places = (run: DungeonRun) =>
      foesIn(run).flatMap((band) => band.map(({ name, location }) => [name, location]));
    const first = places(await begins.begin(A_WISH));
    expect(places(await begins.begin(A_WISH))).toEqual(first);
    expect(places(await begins.begin({ ...A_WISH, seed: 5 }))).not.toEqual(first);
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

    const run = await begins.begin(A_WISH);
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
    const first = await begins.begin(A_WISH);
    const floor = first.tableIdentifier;
    TableSelecter.instance.viewTableIdentifier = floor;

    const second = await begins.begin({ ...A_WISH, floor: 2 });

    expect(store.getObjects<DungeonRun>(DungeonRun)).toEqual([second]);
    expect(store.get(floor)).toBeNull();
    expect(second.home).toBe(home);
  });

  it('leaves the room as it was where the rules cannot be read', async () => {
    const library = TestBed.inject(RulesLibraryService);
    vi.spyOn(library, 'shelf').mockRejectedValue(new Error('offline'));
    const guest = GameCharacter.create('旅人', 1, '');

    await expect(begins.begin(A_WISH)).rejects.toThrow('offline');

    expect(guest.location.name).toBe('table');
    expect(store.getObjects<GameTable>(GameTable)).toEqual([home]);
    expect(DungeonRun.current()).toBeNull();
  });
});
