import { TestBed } from '@angular/core/testing';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureLootService } from '@axe/application/adventure/adventure-loot.service';
import { AdventureMarchService } from '@axe/application/adventure/adventure-march.service';
import { AdventureSnareService } from '@axe/application/adventure/adventure-snare.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { ETHEREAL, isEthereal } from '@axe/domain/rules5e/battle-ground';
import { shutBySnares } from '@axe/domain/rules5e/snares';
import { ADVENTURE_PROVIDERS, type LittleFloor, littleFloor } from '@axe/testing/adventure-room';

const AWAY: Partial<Fighter> = {
  within: ETHEREAL,
  effects: [{ name: 'etherealness', from: 'x', boon: { ethereal: { shunted: true } } }],
};
const IN_THE_AIR: Partial<Fighter> = { effects: [{ name: 'fly', from: 'x', boon: { fly: 60 } }] };

describe('going about a floor on the ethereal plane', () => {
  let store: ObjectStore;
  let boards: AdventureBoardService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: ADVENTURE_PROVIDERS });
    store = TestBed.inject(ObjectStore);
    boards = TestBed.inject(AdventureBoardService);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.Player;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    PeerCursor.myCursor = null!;
    for (const object of store.getObjects()) store.remove(object);
    store.clearDeleteHistory();
  });

  /** A floor with some of its party as they are given, and what the board then reads of it. */
  async function floorWith(
    rows: readonly string[],
    states: Readonly<Record<string, Partial<Fighter>>>,
    snares: object[] = []
  ): Promise<{ floor: LittleFloor; board: AdventureBoard }> {
    const floor = littleFloor(rows);
    await boards.prepare(floor.run);
    floor.run.snares = JSON.stringify(snares.map((one, nth) => ({ id: `t${nth}`, kind: 'pit', tier: 0, ...one })));
    floor.run.fighters = JSON.stringify(
      Object.fromEntries(Object.entries(states).map(([letter, state]) => [floor.piece(letter).sceneKey, state]))
    );
    return { floor, board: boards.read(floor.run)! };
  }

  const oneOf = ({ floor, board }: { floor: LittleFloor; board: AdventureBoard }, letter: string) =>
    board.cast.find(({ piece }) => piece === floor.piece(letter))!;
  const foreseen = (at: { floor: LittleFloor; board: AdventureBoard }, to: number) => {
    const one = oneOf(at, 'a');
    return TestBed.inject(AdventureLookoutService).foresee(at.board, one, one.fighter.at)(to)!;
  };

  it('is kept from one time the floor is read to the next', async () => {
    const at = await floorWith(['a.b...'], { a: AWAY });

    expect(isEthereal(oneOf(at, 'a').fighter)).toBe(true);
    expect(isEthereal(oneOf(at, 'b').fighter)).toBe(false);
  });

  it('goes through walls and shut doors, which stay shut, and on into what nobody has seen yet', async () => {
    const rows = ['a.#..', '..#..', '..+..'];
    vi.spyOn(TestBed.inject(VisionService), 'isCellShown').mockImplementation((_, cell) => cell % 5 < 3);
    const away = await floorWith(rows, { a: AWAY });
    const here = await floorWith(rows, {});

    expect(foreseen(away, 4)).toMatchObject({ stop: null, door: null, steps: 4 });
    expect(foreseen(here, 4)).toMatchObject({ stop: 'door' });
    TestBed.inject(AdventureLookoutService).setDown(away.board, [{ ...oneOf(away, 'a'), from: 10 }]);
    expect(away.floor.doors[0].isDoorOpen).toBe(false);
  });

  it('goes straight through a shut door in its way', async () => {
    const rows = ['a.+..'];
    expect(foreseen(await floorWith(rows, { a: AWAY }), 4)).toMatchObject({ stop: null, door: null, steps: 4 });
    expect(foreseen(await floorWith(rows, {}), 4)).toMatchObject({ stop: 'door', steps: 1 });
  });

  it('stops where others stand on the ground, and not where one stands there too', async () => {
    const apart = async (states: Readonly<Record<string, Partial<Fighter>>>) => {
      const { floor } = await floorWith(['a...b.'], states);
      floor.run.options = JSON.stringify({ marchesTogether: false });
      return foreseen({ floor, board: boards.read(floor.run)! }, 4);
    };
    expect(await apart({ a: AWAY })).toMatchObject({ stop: null, steps: 4 });
    expect(await apart({ a: AWAY, b: AWAY })).toMatchObject({ stop: 'crowded', steps: 3 });
    expect(await apart({})).toMatchObject({ stop: 'crowded', steps: 3 });
  });

  it('goes over traps it knows of, sets none off, and has nobody make it out', async () => {
    const trap = { cells: [2], known: true, look: [1, 1] };
    const foe = ['a..................B'];
    const away = await floorWith(['a.....'], { a: AWAY }, [trap]);

    expect(foreseen(away, 5)).toMatchObject({ stop: null, steps: 5 });
    expect(foreseen(await floorWith(['a.....'], {}, [trap]), 5)).toMatchObject({ stop: 'noWay' });
    expect(foreseen(await floorWith(foe, { a: AWAY }), 15)).toMatchObject({ stop: null, isNoticed: false });
    expect(foreseen(await floorWith(foe, {}), 15)).toMatchObject({ stop: 'noticed', isNoticed: true });
  });

  it('lets one in the air over a trap it knows of just as well', async () => {
    const trap = { cells: [2], known: true, look: [1, 1] };
    const aloft = await floorWith(['a.....'], { a: IN_THE_AIR }, [trap]);

    expect(shutBySnares(aloft.board.battle, oneOf(aloft, 'a').fighter).size).toBe(0);
    expect(foreseen(aloft, 5)).toMatchObject({ stop: null, steps: 5 });
  });

  it('puts a hand to nothing there', async () => {
    const rows = ['ab$...'];
    const trap = { cells: [2], known: true, look: [1, 1] };
    const loot = TestBed.inject(AdventureLootService);
    const traps = TestBed.inject(AdventureSnareService);
    const at = await floorWith(
      rows.map((row) => row.replace('a', '.')),
      { b: AWAY },
      [trap]
    );
    const here = await floorWith(
      rows.map((row) => row.replace('a', '.')),
      {},
      [trap]
    );
    const reach = (one: { floor: LittleFloor; board: AdventureBoard }): boolean[] => {
      const who = oneOf(one, 'b');
      const [chest] = loot.untouched(one.board);
      return [
        loot.reaches(one.board, chest, who.fighter),
        traps.waysTo(one.board, one.board.battle.snares![0], who).length > 0,
      ];
    };

    expect(reach(here)).toEqual([true, true]);
    expect(reach(at)).toEqual([false, false]);
  });

  it('has nobody go along who is not there too', async () => {
    const at = await floorWith(['abcd..'], { a: AWAY, c: AWAY });
    const march = TestBed.inject(AdventureMarchService);
    const alongWith = (letter: string): string[] =>
      march.companions(at.board, oneOf(at, letter)).map(({ piece }) => piece.name);

    expect(alongWith('a')).toEqual([at.floor.piece('c').name]);
    expect(alongWith('b')).toEqual([at.floor.piece('d').name]);
  });
});
