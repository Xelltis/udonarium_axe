import { TestBed } from '@angular/core/testing';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureWardenService } from '@axe/application/adventure/adventure-warden.service';
import { RulesLibraryService } from '@axe/application/adventure/rules-library.service';
import { Logger } from '@axe/core/logging/logger';
import { ObjectStore } from '@axe/core/sync/object-store';
import { HOUR_S, readRunTime, writeRunTime } from '@axe/domain/adventure/run-time';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { isUnderwater } from '@axe/domain/rules5e/immersion';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableAmbience } from '@axe/domain/tabletop/table-ambience';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';
import { mapModelOf } from '@axe/testing/map-models';

describe('AdventureBoardService', () => {
  let boards: AdventureBoardService;
  let store: ObjectStore;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
    boards = TestBed.inject(AdventureBoardService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** A floor in the dark, with a light that reaches some three cells about the piece given. */
  async function inTheDark(rows: string[], bearer: string): Promise<LittleFloor> {
    const floor = littleFloor(rows);
    floor.table.darknessEnabled = true;
    floor.table.globalIllumination = 0;
    const piece = floor.piece(bearer);
    piece.lightBrightRadius = 1;
    piece.lightDimRadius = 3;
    piece.lightEnabled = true;
    await boards.prepare(floor.run);
    return floor;
  }

  const darkAt = (floor: LittleFloor, cell: number) =>
    groundIs(boards.read(floor.run)!.battle.ground, cell, GROUND.dark);

  it('answers nothing until the rules are read, nor once the floor is gone', async () => {
    const floor = littleFloor(['a..']);
    expect(boards.read(floor.run)).toBeNull();
    await boards.prepare(floor.run);
    expect(boards.read(floor.run)?.cast).toHaveLength(1);
    floor.table.destroy();
    expect(boards.read(floor.run)).toBeNull();
  });

  it('answers whether the rules could be read for whatever only looks on, and says so in the log where not', async () => {
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
    const floor = littleFloor(['a..']);
    const shelf = vi.spyOn(TestBed.inject(RulesLibraryService), 'shelf').mockRejectedValueOnce(new Error('offline'));
    await expect(boards.ready(floor.run)).resolves.toBe(false);
    expect(warn).toHaveBeenCalledWith('[Adventure] the rules could not be read', expect.any(Error));
    expect(boards.read(floor.run)).toBeNull();

    shelf.mockRestore();
    await expect(boards.ready(floor.run)).resolves.toBe(true);
    expect(boards.read(floor.run)).not.toBeNull();
  });

  it('finds dark what no light reaches, where somebody stands, while the table is in view', async () => {
    const floor = await inTheDark(['a.b......c'], 'a');
    expect([darkAt(floor, 0), darkAt(floor, 2), darkAt(floor, 9)]).toEqual([false, false, true]);

    const other = new GameTable();
    other.initialize();
    TableSelecter.instance.viewTableIdentifier = other.identifier;
    expect(darkAt(floor, 9)).toBe(false);
  });

  it('finds dim what a light only just reaches, and neither dark nor bright ground so', async () => {
    const floor = await inTheDark(['a.b......c'], 'a');
    const isDim = (cell: number) => groundIs(boards.read(floor.run)!.battle.ground, cell, GROUND.dim);
    expect([isDim(0), isDim(2), isDim(9)]).toEqual([false, true, false]);
  });

  it('puts those under the water laid on the table under it', async () => {
    const floor = littleFloor(['a..b']);
    const water = TableAmbience.create('水', 'water', 2, 1);
    water.location = { name: 'table', x: 0, y: 0 };
    water.surfaceHeight = 2;
    floor.table.appendChild(water);
    await boards.prepare(floor.run);
    const { battle } = boards.read(floor.run)!;
    expect(battle.fighters.map((one) => isUnderwater(battle, one))).toEqual([true, false]);
  });

  it('has the ground out of doors beneath the sky of its table, and in the storm laid on that', async () => {
    const floor = littleFloor(['a..b']);
    await boards.prepare(floor.run);
    const over = () => {
      const { outdoors, stormy } = boards.read(floor.run)!.battle.ground;
      return [outdoors, stormy];
    };
    expect(over()).toEqual([undefined, undefined]);
    floor.table.skyKind = 'clock';
    expect(over()).toEqual([true, undefined]);
    floor.table.weatherKind = 'storm';
    expect(over()).toEqual([true, true]);
  });

  it('has a ceiling as high as its walls over the rooms of a table, and none over one out of doors', async () => {
    const floor = littleFloor(['####.', '#a.#.', '####.']);
    await boards.prepare(floor.run);
    const over = () => {
      const { ceiling } = boards.read(floor.run)!.battle.ground;
      return ceiling && [ceiling.high, ceiling.cells.get(6), ceiling.cells.get(4)];
    };
    expect(over()).toEqual([10, true, false]);
    floor.table.skyKind = 'clock';
    expect(over()).toBeUndefined();
  });

  it('asks after the light on the ground all about one that light troubles, and only beneath the others', async () => {
    const floor = await inTheDark(['a........c'], 'a');
    expect(darkAt(floor, 7)).toBe(false);
    floor.piece('c').rulesKey = '5.2.1/cloaker';
    await boards.prepare(floor.run);
    expect(darkAt(floor, 7)).toBe(true);
  });

  it('has what is left of the dead about, the things that stand loose, and whether it is night', async () => {
    const floor = littleFloor(['a.%.G'], 'bandit');
    const heap = Terrain.create('骨', 1, 1, 1, '', '');
    heap.location = { name: 'table', x: 150, y: 0 };
    heap.modelIdentifier = mapModelOf('prop_boneHeap');
    floor.table.terrains[0].modelIdentifier = mapModelOf('prop_barrel');
    floor.table.appendChild(heap);
    const slain = floor.piece('G');
    slain.setLocation('graveyard');
    floor.run.fighters = JSON.stringify({ [slain.sceneKey]: { dead: true } });
    await boards.prepare(floor.run);
    const battleAt = (now: number) => {
      floor.run.storyTime = writeRunTime({ ...readRunTime(floor.run.storyTime), now });
      return boards.read(floor.run)!.battle;
    };
    const { remains, objects, isNight } = battleAt(12 * HOUR_S);
    expect(remains!.map(({ of, at }) => [of, at])).toEqual([
      ['corpse', 4],
      ['bones', 3],
    ]);
    expect(objects!.map(({ kind, at }) => [kind, at])).toEqual([['barrel', 2]]);
    expect([isNight, battleAt(23 * HOUR_S).isNight]).toEqual([false, true]);
  });

  it('knows of those the party see, or saw as the board was read, and of no others', async () => {
    const floor = littleFloor(['aG.#H..']);
    await boards.prepare(floor.run);
    const board = boards.read(floor.run)!;
    const [, near, far] = board.cast;
    expect([near, far].map(({ mark }) => boards.isKnown(board, mark))).toEqual([true, false]);
    expect([near, far].map(({ mark }) => boards.saidName(board, mark))).toEqual(['G', '？？？']);
    [near.fighter.at, far.fighter.at] = [far.fighter.at, near.fighter.at];
    expect([near, far].map(({ mark }) => boards.isKnown(board, mark))).toEqual([true, true]);
    expect(boards.isKnown(board, 'nobody')).toBe(false);
  });

  it('puts down one who walks under an arch on the floor, and not on top of it', async () => {
    const floor = littleFloor(['a..G']);
    const arch = Terrain.create('アーチ', 1, 1, 1.4, '', '');
    arch.location = { name: 'table', x: 100, y: 0 };
    arch.altitude = 1.1;
    floor.table.appendChild(arch);
    await boards.prepare(floor.run);
    const foe = floor.piece('G');
    boards.stand(boards.read(floor.run)!, foe, 2);
    expect([foe.location.x, foe.posZ]).toEqual([100, 0]);
  });

  it('finds nothing dark on a table the room plays without darkness', async () => {
    const floor = littleFloor(['a........c']);
    await boards.prepare(floor.run);
    expect(darkAt(floor, 9)).toBe(false);
  });

  it('lets one of the party by in the dark who carries no light, and not one who does', async () => {
    const floor = await inTheDark(['a.b.......', '..#######.', '..#B......'], 'b');
    floor.run.bands = floor.run.bands.replace('goblin', 'bandit');
    const warden = TestBed.inject(AdventureWardenService);
    const carried = (letter: string) => {
      const piece = floor.piece(letter);
      warden.lifted(piece);
      piece.location = { ...piece.location, x: 9 * 50, y: 2 * 50 };
      warden.setDown([piece]);
      warden.released();
      return floor.standing(piece);
    };
    floor.piece('B').rulesKey = '5.2.1/bandit';
    expect(carried('a')).toEqual([9, 2]);
    floor.piece('a').location = { ...floor.piece('a').location, x: 0, y: 0 };
    expect(carried('b')).toEqual([9, 1]);
  });
});
