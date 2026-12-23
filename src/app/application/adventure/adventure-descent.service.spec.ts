import { TestBed } from '@angular/core/testing';
import { AdventureBeginService } from '@axe/application/adventure/adventure-begin.service';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDescentService } from '@axe/application/adventure/adventure-descent.service';
import { AdventureFloorService, type BuiltFloor } from '@axe/application/adventure/adventure-floor.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { decodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { selectGameTable$ } from '@axe/core/event/domain-events';
import { Network } from '@axe/core/network/network';
import { ObjectStore } from '@axe/core/sync/object-store';
import { LAST_FLOOR } from '@axe/domain/adventure/adventure-zone';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { rulesFieldOf } from '@axe/domain/adventure/rules-fields';
import { changeRunOptions, readFightersKept, readRunBands, readRunStanding } from '@axe/domain/adventure/run-records';
import { readRunTally } from '@axe/domain/adventure/run-tally';
import { stairsOf } from '@axe/domain/adventure/run-things';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { markProtocols } from '@axe/domain/peer/protocol-marks';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { adventureFloor } from '@axe/testing/adventure-floors';
import {
  A_WISH,
  ADVENTURE_PROVIDERS,
  foesIn,
  heroesIn,
  type LittleFloor,
  littleFloor,
} from '@axe/testing/adventure-room';

describe('AdventureDescentService', () => {
  let descent: AdventureDescentService;
  let boards: AdventureBoardService;
  let floors: AdventureFloorService;
  let store: ObjectStore;
  let said: string[];
  let seen: string[];
  let off: () => void;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    markProtocols(PeerCursor.myCursor);
    store = TestBed.inject(ObjectStore);
    descent = TestBed.inject(AdventureDescentService);
    boards = TestBed.inject(AdventureBoardService);
    floors = TestBed.inject(AdventureFloorService);
    said = [];
    seen = [];
    off = selectGameTable$.subscribe(({ identifier }) => seen.push(identifier));
    vi.spyOn(Network.instance, 'send').mockImplementation((sent) => {
      if ((sent as { eventName: string }).eventName === 'SCENE_FADE') seen.push('fade');
    });
    vi.spyOn(TestBed.inject(ChatMessageService), 'sendSystemNotice').mockImplementation((_, text) => {
      said.push(decodeI18nMessage(text, TestBed.inject(TRANSLATE_FN)));
      return null;
    });
  });

  afterEach(() => {
    off();
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** Has a seat run an adventure with its rules read, as it does in a room once it has begun. */
  async function ready(run: DungeonRun): Promise<void> {
    TestBed.inject(AdventureSeatService).claim(run);
    TestBed.tick();
    await boards.prepare(run);
  }

  const STAIRS = { id: 'stairs', kind: 'stairs', x: 7, y: 0, w: 1, h: 1, done: false };

  /** A little floor with stairs down at its far end, whose next floor is laid out but not painted. */
  async function little(...rows: string[]): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    floor.run.things = JSON.stringify([STAIRS]);
    await ready(floor.run);
    vi.spyOn(floors, 'build').mockImplementation(() => Promise.resolve(laidOut()));
    return floor;
  }

  function laidOut(): BuiltFloor {
    const { layout } = adventureFloor(5);
    const table = new GameTable();
    table.name = '大聖堂 地下2階';
    Object.assign(table, { width: layout.width, height: layout.height, gridSize: 50 });
    table.initialize();
    return { map: { table, floorImage: '', summary: '' }, layout };
  }

  it('has the party on the next floor as they are, and all of the last one gone', async () => {
    const home = new GameTable();
    home.initialize();
    TableSelecter.instance.viewTableIdentifier = home.identifier;
    const run = await TestBed.inject(AdventureBeginService).begin(A_WISH);
    await ready(run);
    const [first, ...others] = heroesIn(run);
    const foes = foesIn(run).flat();
    const left = run.table!;
    rulesFieldOf(first, 'hp')!.currentValue = 4;
    rulesFieldOf(foes[0], 'hp')!.currentValue = 0;
    const marks = [first, foes[0], foes[1]].map(({ sceneKey }) => sceneKey);
    run.fighters = JSON.stringify(Object.fromEntries(marks.map((mark) => [mark, { used: { hitDice: 1 } }])));
    const lying = { from: marks[0], level: 3, dc: 13, bonus: 0, plus: 0, turns: 90 };
    const about = { ...lying, spell: 'spirit-guardians' };
    run.standing = JSON.stringify([about, { ...lying, spell: 'fog-cloud', cells: [1, 2] }]);
    run.worn = JSON.stringify({ 'fix:door:3': 4 });
    run.clock = Date.now() - 60_000;
    seen.length = 0;
    said.length = 0;

    expect(await descent.descend(run)).toBe(true);

    expect([run.floor, run.zone, run.table?.name]).toEqual([2, 'cathedral', '大聖堂 地下2階']);
    expect(store.get(left.identifier)).toBeNull();
    expect(foes.every(({ identifier }) => store.get(identifier) === null)).toBe(true);
    expect(heroesIn(run)).toEqual([first, ...others]);
    expect(rulesFieldOf(first, 'hp')!.currentValue).toBe(4);
    expect(readFightersKept(run.fighters)).toEqual({ [first.sceneKey]: { used: { hitDice: 1 } } });
    expect(readRunStanding(run.standing)).toEqual([about]);
    expect(run.worn).toBe('');
    expect(readRunTally(run.tally)).toMatchObject({ foes: 1, floors: 1 });
    expect(readRunTally(run.tally).ms).toBeGreaterThanOrEqual(60_000);

    expect(foesIn(run).flat().length).toBeGreaterThan(3);
    expect(readRunBands(run.bands).filter(({ boss }) => boss)).toHaveLength(1);
    expect(stairsOf(run.things)).not.toBeNull();
    expect(new Set(heroesIn(run).map(({ location }) => `${location.x} ${location.y}`)).size).toBe(4);
    expect(seen).toEqual(['fade', run.tableIdentifier]);
    expect(said).toEqual(['階段を降りています…', '大聖堂の地下2階に降りました']);
  });

  it('keeps the floor left behind on an adventure told to keep them', async () => {
    const { run, table } = await little('ab......', '.......G');
    run.options = changeRunOptions('', { keepsFloors: true });
    expect(await descent.descend(run)).toBe(true);
    expect([store.get(table.identifier), run.table === table]).toEqual([table, false]);
    expect(store.getObjects(GameCharacter).some(({ name }) => name === 'G')).toBe(false);
  });

  it('takes the fallen along, and leaves those buried where they lie', async () => {
    const floor = await little('abc.....');
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
    floor.piece('c').location = { name: 'graveyard', x: 100, y: 0 };
    expect(await descent.descend(floor.run)).toBe(true);
    const [, fallen, buried] = heroesIn(floor.run);
    expect([fallen.location.name, buried.location]).toEqual(['table', { name: 'graveyard', x: 100, y: 0 }]);
  });

  it('builds one floor however often it is asked to', async () => {
    const { run } = await little('a.......');
    const went = await Promise.all([descent.descend(run), descent.descend(run)]);
    expect([went, vi.mocked(floors.build).mock.calls.length, run.floor]).toEqual([[true, false], 1, 2]);
  });

  it('stays where it is if a fight begins while the floor is being built, and leaves none behind', async () => {
    const floor = await little('a......G');
    const tables = store.getObjects(GameTable).length;
    vi.mocked(floors.build).mockImplementation(() => {
      floor.run.fight = JSON.stringify({ bands: ['G'], order: ['a'] });
      return Promise.resolve(laidOut());
    });
    expect(await descent.descend(floor.run)).toBe(false);
    expect([floor.run.floor, floor.run.table, store.getObjects(GameTable).length]).toEqual([1, floor.table, tables]);
    expect(seen).toEqual([]);
    expect(floor.piece('G').location.name).toBe('table');
  });

  it('says so where the floor cannot be built, and may be asked again', async () => {
    const { run } = await little('a.......');
    vi.mocked(floors.build).mockRejectedValueOnce(new Error('too much'));
    expect([await descent.descend(run), run.floor]).toEqual([false, 1]);
    expect(said.at(-1)).toBe('次の階を作れませんでした。もう一度、階段を降りてください。');
    expect(await descent.descend(run)).toBe(true);
  });

  it('goes nowhere from a floor without stairs, after a party that fell, with nobody up, or from another seat', async () => {
    const floor = await little('a.......');
    const { run } = floor;
    run.things = '';
    expect(await descent.descend(run)).toBe(false);
    run.things = JSON.stringify([STAIRS]);
    run.over = 'lost';
    expect(await descent.descend(run)).toBe(false);
    run.over = '';
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 0;
    expect(await descent.descend(run)).toBe(false);
    rulesFieldOf(floor.piece('a'), 'hp')!.currentValue = 5;
    const runs = vi.spyOn(TestBed.inject(AdventureSeatService), 'runs').mockReturnValue(false);
    expect(await descent.descend(run)).toBe(false);
    runs.mockRestore();
    expect([said, floors.build]).toEqual([[], expect.anything()]);
    expect(floors.build).not.toHaveBeenCalled();
    expect(await descent.descend(run)).toBe(true);
  });

  it('is for whoever leads at any time, and for a player once everybody who can walk is by the stairs', async () => {
    const floor = await little('b..a....');
    const player = new PeerCursor();
    Object.assign(player, { userId: 'player', role: PeerRole.Player });
    vi.spyOn(PeerCursor, 'linkedCursors').mockReturnValue([PeerCursor.myCursor, player]);
    const mayAsk = (seat: PeerCursor) => descent.mayAsk(boards.read(floor.run)!, seat);
    expect([mayAsk(PeerCursor.myCursor), mayAsk(player)]).toEqual([true, false]);

    floor.piece('a').location = { name: 'table', x: 200, y: 0 };
    expect(mayAsk(player)).toBe(false);
    const effects = [{ name: 'Gaze', from: 'x', condition: 'petrified', until: 'cured' }];
    floor.run.fighters = JSON.stringify({ [floor.piece('b').sceneKey]: { effects } });
    expect(mayAsk(player)).toBe(true);
    floor.run.fighters = '';
    expect(mayAsk(player)).toBe(false);
    rulesFieldOf(floor.piece('b'), 'hp')!.currentValue = 0;
    expect(mayAsk(player)).toBe(true);
    player.role = PeerRole.Guest;
    expect(mayAsk(player)).toBe(false);
  });

  it('has no stairs on the deepest floor there is, neither to go down nor to look at', async () => {
    const { run } = await little('a.......');
    run.floor = LAST_FLOOR - 1;
    expect(await descent.descend(run)).toBe(true);
    expect([run.floor, stairsOf(run.things)]).toEqual([LAST_FLOOR, null]);
    expect(await descent.descend(run)).toBe(false);
  });
});
