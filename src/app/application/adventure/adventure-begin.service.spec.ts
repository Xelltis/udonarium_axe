import { TestBed } from '@angular/core/testing';
import { AdventureBeginService } from '@axe/application/adventure/adventure-begin.service';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureFloorService } from '@axe/application/adventure/adventure-floor.service';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DUNGEON_GRID_SIZE } from '@axe/application/tabletop/dungeon-build.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { selectGameTable$ } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { SIGHT_FEET } from '@axe/domain/adventure/adventure-bands';
import { adventureZoneOf, LAST_FLOOR } from '@axe/domain/adventure/adventure-zone';
import { AWAY_LOCATION } from '@axe/domain/adventure/away-things';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { goldSetOutWith, goodsSetOutWith } from '@axe/domain/adventure/goods-at-first';
import { typeOwnNumber } from '@axe/domain/adventure/own-hero';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { type BookKey, readRulesKey } from '@axe/domain/adventure/rules-key';
import { readRunBegan } from '@axe/domain/adventure/run-began';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunCamp } from '@axe/domain/adventure/run-camp';
import { readRunPouch, wornBy } from '@axe/domain/adventure/run-pouch';
import { DEFAULT_RUN_OPTIONS, readFightersKept, readMarks, readRunBands } from '@axe/domain/adventure/run-records';
import { foesOf, heroesOf } from '@axe/domain/adventure/run-sides';
import { readRunSnares } from '@axe/domain/adventure/run-snares';
import { blockOf, readRunThings, stairsOf } from '@axe/domain/adventure/run-things';
import { kitGained } from '@axe/domain/adventure/starting-kit';
import { groundOfTable } from '@axe/domain/adventure/table-ground';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { DataSummarySetting } from '@axe/domain/data/data-summary-setting';
import { DiceSymbol, DiceType } from '@axe/domain/dice/dice-symbol';
import { DEFAULT_GAME_CLOCK } from '@axe/domain/game-clock/game-clock';
import { Party } from '@axe/domain/party/party';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { adventurerOf } from '@axe/domain/rules5e/adventurers';
import { feetBetween, footprintOf, hasLine, hasRoom, reachOf } from '@axe/domain/rules5e/battle-ground';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { cellCenterOf, cellGridOf, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainCovers } from '@axe/domain/tabletop/terrain-box';
import { VisionType } from '@axe/domain/tabletop/vision-types';
import { adventureFloor } from '@axe/testing/adventure-floors';
import { A_WISH, ADVENTURE_PROVIDERS, foesIn, guestOf, heroesIn, piecesOf } from '@axe/testing/adventure-room';
import { rulesShelf } from '@axe/testing/rules5e-fights';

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

  it('has the one that keeps the floor be in its lair in the room it is set out in, and no other foe in one', async () => {
    const heroes = (['fighter', 'cleric', 'rogue', 'wizard'] as const).map((role) => ({ role, level: 14 }));
    const library = TestBed.inject(RulesLibraryService);
    const shelf = await library.shelf('5.2.1');
    const met = ['mummy-lord', 'vampire', 'ghoul'];
    const monsters = shelf.monsters.filter(({ id }) => met.includes(id));
    vi.spyOn(library, 'shelf').mockResolvedValue({ ...shelf, monsters });
    const run = await begins.begin({ ...A_WISH, heroes });
    vi.restoreAllMocks();
    const kept = readFightersKept(run.fighters);
    const cols = run.table!.width;
    const homes = readRunBands(run.bands).flatMap(({ boss, pieces }) =>
      piecesOf(pieces).map((piece) => {
        const key = readRulesKey(piece.rulesKey) as { monster: string };
        const { x, y } = piece.location;
        const at = (y / DUNGEON_GRID_SIZE) * cols + x / DUNGEON_GRID_SIZE;
        const { lair } = kept[piece.sceneKey] ?? {};
        const isHome = Array.isArray(lair) && lair.some(([from, many]) => at >= from && at < from + many);
        return { boss, isLegend: key.monster !== 'ghoul', isHome, isTold: lair !== undefined };
      })
    );
    expect(homes.some(({ boss, isLegend }) => boss && isLegend)).toBe(true);
    for (const { boss, isLegend, isHome, isTold } of homes)
      expect([isHome, isTold]).toEqual([boss && isLegend, isLegend]);
  });

  it('numbers those of the party who are of one kind, and lays the mist of the zone over the floor', async () => {
    const heroes = (['fighter', 'fighter', 'wizard'] as const).map((role) => ({ role, level: 1 }));
    const run = await begins.begin({ ...A_WISH, heroes: [...heroes, { role: 'fighter', level: 1, name: 'ガルド' }] });
    expect(heroesIn(run).map(({ name }) => name)).toEqual(['戦士 1', '戦士 2', '魔術師', 'ガルド']);
    expect(run.table!.fogColor).toBe(adventureZoneOf(A_WISH.zone).fog);
  });

  it('has those of the party be what they chose by their callings', async () => {
    const heroes = [
      { role: 'cleric', level: 1 },
      { role: 'cleric', level: 1, picks: { 'divine-order': 'thaumaturge' } },
    ] as const;
    const run = await begins.begin({ ...A_WISH, heroes });
    const shelf = await TestBed.inject(RulesLibraryService).shelf('5.2.1');
    const orders = heroesIn(run).map(({ rulesKey }) => {
      const { traits = [] } = shelf.creatureOf(readRulesKey(rulesKey) as BookKey)!;
      return traits.map(({ name }) => name).filter((name) => name.startsWith('Divine Order'));
    });
    expect(orders).toEqual([['Divine Order: Protector'], ['Divine Order: Thaumaturge']]);
  });

  it('has the party set out from a night of rest, and nothing else of them otherwise than usual', async () => {
    const run = await begins.begin(A_WISH);
    const kept = readFightersKept(run.fighters);
    const marks = readMarks(run.heroes);
    expect(marks.length).toBeGreaterThan(0);
    for (const mark of marks) {
      const { lamp: _, ...others } = kept[mark];
      expect(others).toEqual({ afresh: { after: 'longRest' } });
    }
  });

  it('has the party begin with the experience of the level they begin at, that of the lowest of them', async () => {
    const run = await begins.begin({ ...A_WISH, heroes: A_WISH.heroes.map((hero) => ({ ...hero, level: 3 })) });
    expect(run.xp).toBe(900);
    const [first, ...others] = A_WISH.heroes;
    const heroes = [{ ...first, level: 2 }, ...others.map((hero) => ({ ...hero, level: 4 }))];
    expect((await begins.begin({ ...A_WISH, heroes })).xp).toBe(300);
  });

  it('has the party set out with what their callings and their pasts lay out, and with the gold beside that', async () => {
    const run = await begins.begin(A_WISH);
    const shelf = await TestBed.inject(RulesLibraryService).shelf('5.2.1');
    const party = heroesIn(run).map(({ rulesKey }) => {
      const key = readRulesKey(rulesKey) as BookKey;
      return { key, creature: shelf.creatureOf(key) };
    });
    const { gold, goods } = readRunPouch(run.pouch);
    expect(party.length).toBeGreaterThan(0);
    const all = goodsSetOutWith(party, '5.2.1');
    expect(goods).toEqual({ ...all, torch: all['torch'] - 1 });
    expect(goods?.backpack).toBeGreaterThanOrEqual(party.length);
    expect(gold).toBe(goldSetOutWith(party, '5.2.1'));
    expect(gold).toBeGreaterThan(0);
  });

  it('has those who begin above the first level begin with what their level brings them that is magic', async () => {
    const { items, worn: on, attuned } = readRunPouch((await begins.begin(A_WISH)).pouch);
    expect([items, on, attuned]).toEqual([{}, {}, {}]);

    const run = await begins.begin({ ...A_WISH, heroes: A_WISH.heroes.map((hero) => ({ ...hero, level: 11 })) });
    const pouch = readRunPouch(run.pouch);
    const worn = heroesIn(run).map(({ sceneKey }) => wornBy(pouch, sceneKey));
    const carried = Object.values(pouch.items).reduce((sum, count) => sum + count, 0);
    expect(worn.flat().length + carried).toBe(4 * 6);
    expect(worn.every((on) => on.length > 0)).toBe(true);
    expect(pouch.gold).toBeGreaterThanOrEqual(4 * 5250);

    const boards = TestBed.inject(AdventureBoardService);
    await boards.prepare(run);
    const shelf = await TestBed.inject(RulesLibraryService).shelf('5.2.1');
    for (const { piece, mark, fighter } of boards.read(run)!.cast.filter(({ band }) => !band)) {
      const bare = shelf.creatureOf(readRulesKey(piece.rulesKey) as BookKey)!;
      expect(fighter.creature).toEqual(withGear(bare, wornBy(pouch, mark), '5.2.1'));
      expect(Number(rulesFieldOf(piece, 'ac')!.value)).toBe(fighter.creature.ac);
    }
  });

  it('has what they set out with that is found with only some of its charges have those', async () => {
    const { spells } = rulesShelf('5.2.1');
    const kitBy = (seed: string): ReturnType<typeof kitGained> => {
      const creature = adventurerOf('fighter', 20, '5.2.1', { spells, seed });
      return kitGained({ creature, seed, worn: [] }, [0, 20], '5.2.1', spells);
    };
    const seed = Array.from({ length: 200 }, (_, at) => `s${at}`).find((one) => kitBy(one).stands)!;
    const kit = kitBy(seed);
    const run = await begins.begin({ ...A_WISH, heroes: [{ role: 'fighter', level: 20, name: 'ガルド', seed }] });
    const [[id, state]] = Object.entries(kit.stands!);
    const [hero] = heroesIn(run);
    expect(wornBy(readRunPouch(run.pouch), hero.sceneKey)).toContain(id);
    expect(readFightersKept(run.fighters)[hero.sceneKey]).toMatchObject({
      afresh: { after: 'longRest' },
      used: { [id]: state[id].used },
    });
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

  it('locks no door of the floor but those its lever opens, and has nobody wait behind them', async () => {
    const run = await begins.begin(A_WISH);
    const table = run.table!;
    const doors = table.terrains.filter(({ isDoor }) => isDoor);
    const lever = readRunThings(run.things).find(({ kind }) => kind === 'lever')!;
    const grid = cellGridOf(table.width, table.height, DUNGEON_GRID_SIZE, table.gridType);
    const held = lever.opens!.map((cell) => {
      const { x, y } = cellCenterOf(grid, cell);
      return doors.find((door) => terrainCovers(door, DUNGEON_GRID_SIZE, x, y))!;
    });
    expect(doors.filter(({ isDoorLocked }) => isDoorLocked)).toEqual(doors.filter((door) => held.includes(door)));
    expect(held.every(({ isDoorLocked }) => isDoorLocked)).toBe(true);
    expect(doors.length).toBeGreaterThan(held.length);
    expect(blockOf(table.terrains, lever, DUNGEON_GRID_SIZE)?.name).toBe('レバー');

    const at = ({ location }: GameCharacter): number => cellIndexAt(grid, location.x + 1, location.y + 1);
    const [hero] = heroesIn(run);
    const { feet } = reachOf(groundOfTable(grid, table.terrains), { at: at(hero), span: 1, opens: true }, Infinity);
    const foes = foesIn(run).flat();
    expect(foes.length).toBeGreaterThan(0);
    expect(foes.filter((foe) => feet[at(foe)] === Infinity)).toEqual([]);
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
    const clock = { ...DEFAULT_GAME_CLOCK, day: 5, period: 2, periods: ['朝', '夜'] };
    Config.instance.gameClock = clock;
    const parties = store.getObjects<Party>(Party).length;

    const run = await begins.begin(A_WISH);
    expect([guest, die, shared].map(({ location }) => location.name)).toEqual([AWAY_LOCATION, AWAY_LOCATION, 'common']);
    expect(DataSummarySetting.instance.sortTag).toBe('行動順');
    expect(Config.instance.gameClock).toEqual({ ...clock, mode: 'hours', day: 1, minutes: 8 * 60 });
    const floor = run.tableIdentifier;

    begins.end(run);

    expect([guest, die, shared].map(({ location }) => [location.name, location.x, location.y])).toEqual([
      ['table', 150, 200],
      ['table', 300, 0],
      ['common', shared.location.x, shared.location.y],
    ]);
    expect(DataSummarySetting.instance.sortTag).toBe('敏捷度');
    expect(Config.instance.gameClock).toEqual(clock);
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

  describe('with characters of somebody’s own', () => {
    const sectionsOf = (piece: GameCharacter) =>
      piece.detailDataElement!.children.map((child) => (child as DataElement).name);

    it('stands them with the party, played by their sheets and writing nothing over them', async () => {
      const guest = guestOf('勇者');
      const run = await begins.begin({ ...A_WISH, heroes: A_WISH.heroes.slice(0, 2), own: [guest.identifier] });

      expect(heroesIn(run).map(({ name }) => name)).toEqual(['勇者', '戦士', '僧侶']);
      expect([guest.partyIdentifier, guest.visionRange, guest.posZ]).toEqual([heroesOf(run), 1, 0]);
      const boards = TestBed.inject(AdventureBoardService);
      await boards.prepare(run);
      const [{ piece, fighter }] = boards.read(run)!.cast;
      expect(piece).toBe(guest);
      expect(fighter).toMatchObject({ hp: 17, maxHp: 20, side: 'party' });
      expect(fighter.creature).toMatchObject({ id: 'own', ac: 16, initiative: 4 });

      const fights = TestBed.inject(AdventureFightService);
      fights.draw = () => 0.99;
      fights.begin(run, ['0']);
      expect([named(guest, '行動順').value, named(guest, 'イニシアチブ').value]).toEqual([24, '+4']);
      expect(TestBed.inject(TurnOrderService).orderedCharacters()[0]).toBe(guest);
    });

    it('sends them back as they stood, but for the hit points they came out with', async () => {
      const guest = guestOf('勇者');
      guest.partyIdentifier = 'らいおん隊';
      guest.autoPlay = '';
      const before = guest.toContext().syncData;
      const sections = sectionsOf(guest);
      const run = await begins.begin({ ...A_WISH, heroes: [], own: [guest.identifier] });
      expect(guest.lightEnabled).toBe(true);
      expect(sectionsOf(guest)).toContain('ダンジョン探索');
      guest.autoPlay = '1';
      guest.downed = '1';
      guest.prone = '1';
      named(guest, 'HP').currentValue = 2;
      guest.addBuffDataElement();
      guest.buffs.addRound('士気', '', 3);
      guest.buffs.addRound('毒', '', 0);
      guest.buffs.find('毒')!.setAttribute('cs-rules-field', 'effect');

      begins.end(run);

      const after = guest.toContext().syncData;
      const settled = { sceneKey: guest.sceneKey, rulesOwn: guest.rulesOwn };
      expect(after).toEqual({ ...before, attributes: { ...(before['attributes'] as object), ...settled } });
      expect(sectionsOf(guest)).toEqual(sections);
      expect(guest.buffs.list().map(({ name }) => name)).toEqual(['士気']);
      expect(named(guest, 'HP').currentValue).toBe(2);
      expect(store.getObjects<GameCharacter>(GameCharacter)).toEqual([guest]);
    });

    it('brings one who waits off the table, and sends them back there', async () => {
      const guest = guestOf('勇者');
      guest.setLocation('common');
      const run = await begins.begin({ ...A_WISH, own: [guest.identifier] });
      expect(guest.location.name).toBe('table');
      begins.end(run);
      expect(guest.location.name).toBe('common');
    });

    it('takes them along from one adventure to the next, and home from where they first came', async () => {
      const guest = guestOf('勇者');
      const wish = { ...A_WISH, own: [guest.identifier] };
      await begins.begin(wish);
      const second = await begins.begin(wish);
      expect(heroesIn(second)[0]).toBe(guest);
      expect(guest.detailDataElement!.getElementsByName('行動順')).toHaveLength(1);
      begins.end(second);
      expect([guest.location.x, guest.location.y, guest.rulesKey]).toEqual([350, 100, '']);
      expect(guest.detailDataElement!.getElementsByName('行動順')).toHaveLength(0);
    });

    it('stands a big one where there is room for all of it, and nobody in its way', async () => {
      const guest = guestOf('巨人');
      guest.size = 2;
      const run = await begins.begin({ ...A_WISH, own: [guest.identifier] });
      const boards = TestBed.inject(AdventureBoardService);
      await boards.prepare(run);
      const { battle, cast } = boards.read(run)!;
      const party = cast.filter(({ band }) => !band).map(({ fighter }) => fighter);
      expect(party.find(({ span }) => span === 2)).toBeDefined();
      for (const one of party) expect(hasRoom(battle.ground, one)).toBe(true);
      const stoodOn = party.flatMap((one) => footprintOf(battle.ground.grid, one));
      expect(new Set(stoodOn).size).toBe(4 + 4);
    });

    it('keeps the foes out of sight of all of a big one, not of one corner of it', async () => {
      const guest = guestOf('巨人');
      guest.size = 3;
      const run = await begins.begin({ ...A_WISH, seed: 1, heroes: [], own: [guest.identifier] });
      const boards = TestBed.inject(AdventureBoardService);
      await boards.prepare(run);
      const { battle, cast } = boards.read(run)!;
      const stoodOn = footprintOf(battle.ground.grid, cast.find(({ piece }) => piece === guest)!.fighter);
      const awake = cast.filter(({ band }) => band && band.mood !== 'asleep');
      expect(awake.length).toBeGreaterThan(0);
      const isSeen = ({ fighter }: RunCast) =>
        stoodOn.some((at) => {
          const [here, there] = [at, fighter.at].map((cell) => ({ at: cell, span: 1 }));
          return feetBetween(battle.ground.grid, here, there) <= SIGHT_FEET && hasLine(battle.ground, here, there);
        });
      expect(awake.filter(isSeen)).toEqual([]);
    });

    it('counts their level with the rest for how hard its fights are, and gives them no experience of their own', async () => {
      const guest = guestOf('勇者');
      typeOwnNumber(guest, 'level', 9);
      const worth = (run: DungeonRun) =>
        foesIn(run)
          .flat()
          .reduce((sum, foe) => sum + Number(rulesFieldOf(foe, 'hp')!.value), 0);
      const alone = await begins.begin({ ...A_WISH, heroes: A_WISH.heroes.slice(0, 1) });
      const few = worth(alone);
      const run = await begins.begin({ ...A_WISH, heroes: [], own: [guest.identifier] });
      expect(run.xp).toBe(0);
      expect(worth(run)).toBeGreaterThan(few * 3);
    });

    it('goes nowhere where there is nobody left to go', async () => {
      const guest = guestOf('勇者');
      const beginning = begins.begin({ ...A_WISH, heroes: [], own: [guest.identifier] });
      guest.destroy();
      await expect(beginning).rejects.toThrow('nobody left');
      expect(store.getObjects<GameTable>(GameTable)).toEqual([home]);
      expect(DungeonRun.current()).toBeNull();
    });

    const named = (piece: GameCharacter, name: string) => piece.detailDataElement!.getFirstElementByName(name)!;
  });

  it('has stairs down on the floor, and none of them on the deepest there is', async () => {
    const blocksOf = (run: DungeonRun) =>
      run.table!.children.filter((child): child is Terrain => child instanceof Terrain);
    const run = await begins.begin(A_WISH);
    const stairs = stairsOf(run.things)!;
    expect(blockOf(blocksOf(run), stairs, 50)!.name).toBe('出口');

    const deepest = await begins.begin({ ...A_WISH, floor: LAST_FLOOR });
    expect(stairsOf(deepest.things)).toBeNull();
    const { layout } = adventureFloor(A_WISH.seed + LAST_FLOOR * 7919, 'cathedral', DEFAULT_RUN_OPTIONS.rooms);
    expect(blockOf(blocksOf(deepest), { ...layout.exit, w: 1, h: 1 }, 50)).toBeNull();
  });

  it('sets as many traps as were asked for, the foes standing where they would without any', async () => {
    const run = await begins.begin({ ...A_WISH, options: { ...DEFAULT_RUN_OPTIONS, traps: 3 } });
    const trapsOf = ({ snares }: DungeonRun) =>
      readRunSnares(snares).filter(({ kind }) => kind !== 'keg' && kind !== 'filth');
    const spots = () => foesIn(DungeonRun.current()!).map((band) => band.map(({ location: { x, y } }) => [x, y]));
    const [snares, before] = [trapsOf(run), spots()];
    expect(snares).toHaveLength(3);
    expect(snares.every(({ known, look }) => !known && look?.length === 2)).toBe(true);

    const other = await begins.begin({ ...A_WISH, options: { ...DEFAULT_RUN_OPTIONS, traps: 0 } });
    expect([trapsOf(other), spots()]).toEqual([[], before]);
  });

  it('keeps every keg of powder there is on the floor, however many traps were asked for', async () => {
    const run = await begins.begin({ ...A_WISH, options: { ...DEFAULT_RUN_OPTIONS, traps: 0 } });
    const { furnishings = [], width } = adventureFloor(
      A_WISH.seed + 7919,
      'cathedral',
      DEFAULT_RUN_OPTIONS.rooms
    ).layout;
    const stood = furnishings.flatMap(({ piece, x, y }) => (piece === 'powderKeg' ? [y * width + x] : []));
    expect(stood.length).toBeGreaterThan(0);
    const kegs = readRunSnares(run.snares).filter(({ kind }) => kind === 'keg');
    expect(kegs.map(({ from }) => from)).toEqual(stood);
  });

  it('has filth lie about a foul place and some of its vermin carry the plague, unless there are no sicknesses', async () => {
    const lying = async (ailments: boolean): Promise<[boolean, boolean]> => {
      const run = await begins.begin({ ...A_WISH, options: { ...DEFAULT_RUN_OPTIONS, traps: 0, ailments } });
      const filth = readRunSnares(run.snares).some(({ kind }) => kind === 'filth');
      const kept = Object.values(readFightersKept(run.fighters));
      return [
        filth,
        kept.some(({ carries, effects = [] }) => carries !== undefined || effects.some(({ sick }) => sick)),
      ];
    };

    expect((await lying(true))[0]).toBe(true);
    expect(await lying(false)).toEqual([false, false]);
  });

  describe('beginning again', () => {
    const told: string[] = [];
    beforeEach(() => {
      told.length = 0;
      vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
        told.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)).split('\n')[0]);
        return null;
      });
    });
    afterEach(() => vi.restoreAllMocks());

    const lost = (run: DungeonRun): void => {
      run.floor = 3;
      run.xp = 5000;
      run.over = 'lost';
    };

    it('is the same floor with the same people as they set out, those brought along whole again', async () => {
      const guest = guestOf('勇者');
      const heroes = [{ role: 'fighter', level: 2, name: 'ガルド' } as const, { role: 'cleric', level: 2 } as const];
      const run = await begins.begin({ ...A_WISH, grade: 'high', heroes, own: [guest.identifier] });
      const places = (one: DungeonRun) => foesIn(one).map((band) => band.map(({ name, location }) => [name, location]));
      const before = places(run);
      lost(run);
      rulesFieldOf(guest, 'hp')!.currentValue = 0;
      guest.downed = '1';
      told.length = 0;

      const next = await begins.beginAgain(run, run.seed);

      expect(store.getObjects(DungeonRun)).toEqual([next]);
      expect([next.floor, next.seed, next.grade, next.xp, next.end]).toEqual([1, A_WISH.seed, 'high', 300, null]);
      expect(heroesIn(next).map(({ name }) => name)).toEqual(['勇者', 'ガルド', '僧侶']);
      expect(heroesIn(next)[0]).toBe(guest);
      expect([rulesFieldOf(guest, 'hp')!.currentValue, guest.downed]).toEqual([20, '']);
      expect(places(next)).toEqual(before);
      expect(told).toEqual(['大聖堂の地下1階に降りました']);
      expect(readRunBegan(next.began)).toEqual(
        readRunBegan(JSON.stringify({ zone: 'cathedral', floor: 1, heroes, own: [guest.sceneKey] }))
      );
    });

    it('is another dungeon by another seed, and leaves everything as it was where it cannot be built', async () => {
      const run = await begins.begin(A_WISH);
      lost(run);
      vi.spyOn(TestBed.inject(AdventureFloorService), 'build').mockRejectedValueOnce(new Error('too much'));
      await expect(begins.beginAgain(run, 5)).rejects.toThrow('too much');
      expect([DungeonRun.current(), run.end, heroesIn(run).length]).toEqual([run, 'lost', 4]);

      const first = foesIn(run)
        .flat()
        .map(({ location }) => location);
      const next = await begins.beginAgain(run, 5);
      expect(next.seed).toBe(5);
      expect(
        foesIn(next)
          .flat()
          .map(({ location }) => location)
      ).not.toEqual(first);
    });

    it('tells the room what came of an adventure left before it was over, and nothing twice', async () => {
      const left = await begins.begin(A_WISH);
      told.length = 0;
      begins.end(left);
      expect(told).toEqual(['大聖堂 地下1階で、ダンジョン探索を終えました']);

      const over = await begins.begin(A_WISH);
      lost(over);
      told.length = 0;
      begins.end(over);
      expect(told).toEqual([]);
    });
  });

  it('gives the party a light where none of them would have carried one', async () => {
    const heroes = (['fighter', 'wizard'] as const).map((role) => ({ role, level: 1 }));
    const run = await begins.begin({ ...A_WISH, heroes });
    expect(heroesIn(run).map(({ lightEnabled }) => lightEnabled)).toEqual([false, true]);
  });

  it('has the party set out with the goods of their callings, one torch or candle of them burning', async () => {
    const run = await begins.begin(A_WISH);
    const { goods } = readRunPouch(run.pouch);
    expect(Object.keys(goods!)).toEqual(expect.arrayContaining(['rations', 'waterskin', 'tinderbox']));
    const kept = Object.values(readFightersKept(run.fighters)).flatMap(({ lamp }) => (lamp ? [lamp] : []));
    expect(kept).toHaveLength(1);
    expect(readRunCamp(run.camp)).toEqual({ watches: {}, larder: { opened: 0 }, lights: { lying: [], begun: {} } });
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
