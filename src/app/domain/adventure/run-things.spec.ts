import {
  blockOf,
  isBy,
  isOpenable,
  isPartyAtStairs,
  isTouched,
  isWonder,
  purifiedAt,
  readRunThings,
  type RunThing,
  stairsOf,
  thingsOfLayout,
} from '@axe/domain/adventure/run-things';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';
import type { DungeonFurnishing } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { Terrain } from '@axe/domain/tabletop/terrain';

describe('run-things', () => {
  const stairs: RunThing = { id: 'stairs', kind: 'stairs', x: 5, y: 1, w: 1, h: 1, done: false };

  it('counts the way down among the things of a floor, unless the way in is the only way there is', () => {
    const floor = { doorLeaves: [], width: 8 };
    expect(thingsOfLayout({ ...floor, entrance: { x: 0, y: 1 }, exit: { x: 5, y: 1 } })).toEqual([stairs]);
    expect(thingsOfLayout({ ...floor, entrance: { x: 5, y: 1 }, exit: { x: 5, y: 1 } })).toEqual([]);
  });

  it('counts what may be opened among them, with the springs and the shrines, and not what holds something else up', () => {
    const way = { entrance: { x: 0, y: 1 }, exit: { x: 0, y: 1 }, doorLeaves: [], width: 8 };
    const piece = (of: Partial<DungeonFurnishing>): DungeonFurnishing => ({
      piece: 'barrel',
      x: 3,
      y: 4,
      w: 1,
      h: 1,
      spin: 0,
      ...of,
    });
    const things = thingsOfLayout({
      ...way,
      furnishings: [
        piece({ piece: 'candelabra' }),
        piece({ piece: 'sarcophagus', h: 2 }),
        piece({ piece: 'crate', stack: ['barrel'] }),
        piece({}),
        piece({ piece: 'shrine' }),
        piece({ piece: 'holyFountain', w: 2, h: 2 }),
      ],
    });
    expect(things).toEqual([
      { id: 'f1', kind: 'sarcophagus', x: 3, y: 4, w: 1, h: 2, done: false },
      { id: 'f3', kind: 'barrel', x: 3, y: 4, w: 1, h: 1, done: false },
      { id: 'f4', kind: 'shrine', x: 3, y: 4, w: 1, h: 1, done: false },
      { id: 'f5', kind: 'holyFountain', x: 3, y: 4, w: 2, h: 2, done: false },
    ]);
    expect([...things, stairs].map(isOpenable)).toEqual([true, true, false, false, false]);
    expect([...things, stairs].map(isWonder)).toEqual([false, false, true, true, false]);
    expect(readRunThings(JSON.stringify(things))).toEqual(things);
  });

  it('writes down which doors a lever opens, all of them that are locked, and reads them again', () => {
    const leaf = { w: 1, h: 2, across: 'x' as const, rooms: [1], mirrored: false };
    const lever = { piece: 'lever' as const, x: 1, y: 1, w: 1, h: 1, spin: 0 };
    const things = thingsOfLayout({
      entrance: { x: 0, y: 0 },
      exit: { x: 0, y: 0 },
      furnishings: [lever],
      doorLeaves: [
        { ...leaf, x: 3, y: 1, locked: true },
        { ...leaf, x: 5, y: 1, locked: false },
      ],
      width: 8,
    });
    expect(things).toEqual([{ id: 'f0', kind: 'lever', x: 1, y: 1, w: 1, h: 1, done: false, opens: [11, 19] }]);
    expect(things.map((one) => [isTouched(one), isOpenable(one), isWonder(one)])).toEqual([[true, false, false]]);
    expect(readRunThings(JSON.stringify(things))).toEqual(things);
    expect(readRunThings(JSON.stringify([{ ...things[0], opens: [-1, 'x', 2.5, 4] }]))[0].opens).toEqual([4]);
  });

  it('reads the things written down, and leaves out what it cannot make anything of', () => {
    expect(readRunThings(JSON.stringify([stairs, { ...stairs, id: 'two', done: true }]))).toEqual([
      stairs,
      { ...stairs, id: 'two', done: true },
    ]);
    expect(readRunThings(JSON.stringify([{ ...stairs, kind: 'portal' }, { kind: 'stairs' }, null, 3]))).toEqual([]);
    expect(readRunThings(JSON.stringify([{ id: 'stairs', kind: 'stairs', x: -4, w: 0, h: 'tall', done: 1 }]))).toEqual([
      { ...stairs, x: 0, y: 0 },
    ]);
    expect(['', undefined, null, '{"id":"stairs"}', '[oh'].map((raw) => readRunThings(raw))).toEqual([
      [],
      [],
      [],
      [],
      [],
    ]);
    expect(stairsOf('')).toBeNull();
  });

  it('reads which water is tainted, and that of an older seat as clean', () => {
    const spring = { ...stairs, id: 'f1', kind: 'holyFountain' };
    const read = readRunThings(JSON.stringify([{ ...spring, foul: true }, { ...spring, foul: 'yes' }, spring]));
    expect(read.map((one) => 'foul' in one && one.foul)).toEqual([true, false, false]);
  });

  it('has the tainted water by a cell pure, and none any further', () => {
    const spring: RunThing = { id: 'f1', kind: 'holyFountain', x: 5, y: 5, w: 2, h: 2, done: false, foul: true };
    const { foul: _, ...pure } = spring;
    const far = { ...spring, id: 'f2', x: 9 };
    expect(purifiedAt([stairs, spring, far], { col: 7, row: 4 })).toEqual([stairs, pure, far]);
    for (const [col, row] of [
      [3, 5],
      [5, 3],
      [8, 5],
      [5, 8],
    ])
      expect(purifiedAt([spring], { col, row })).toBeNull();
    expect(purifiedAt([pure], { col: 5, row: 5 })).toBeNull();
  });

  it('finds the block a thing stands as by where it stands, the lowest of those piled up there', () => {
    const set = (x: number, y: number, width: number, depth: number, altitude = 0): Terrain => {
      const block = Terrain.create('物', width, depth, 1, '', '');
      block.location = { name: 'table', x, y };
      block.altitude = altitude;
      return block;
    };
    const lamp = set(250, 50, 1, 1, 2);
    const steps = set(250, 50, 1, 1);
    const beside = set(300, 50, 1, 1);
    const chest = set(105, 60, 1.8, 0.6);
    const blocks = [lamp, steps, beside, chest];
    expect(blockOf(blocks, stairs, 50)).toBe(steps);
    expect(blockOf(blocks, { x: 2, y: 1, w: 2, h: 1 }, 50)).toBe(chest);
    expect(blockOf(blocks, { x: 0, y: 0, w: 1, h: 1 }, 50)).toBeNull();
    for (const block of blocks) block.destroy();
  });

  describe('standing by one', () => {
    const ground = openGround(9, 5);
    const at = (col: number, row: number, span = 1) => ({ at: row * 9 + col, span });

    it('goes by the cells between the two, however many either takes', () => {
      expect([at(2, 1), at(1, 1), at(8, 4), at(5, 1)].map((who) => isBy(ground, stairs, who, 3))).toEqual([
        true,
        false,
        true,
        true,
      ]);
      expect(isBy(ground, stairs, at(1, 0, 2), 3)).toBe(true);
      expect(isBy(ground, { ...stairs, w: 2 }, at(8, 1), 2)).toBe(true);
      expect(isBy(ground, stairs, at(8, 1), 2)).toBe(false);
    });

    it('is nothing with a wall between them', () => {
      const walled = openGround(9, 5);
      for (let row = 0; row < 5; row++) walled.cells[row * 9 + 4] |= GROUND.solid | GROUND.opaque;
      expect(isBy(walled, stairs, at(3, 1), 3)).toBe(false);
      expect(isBy(walled, stairs, at(6, 1), 3)).toBe(true);
    });

    it('has a party at the stairs once every one of them is there, and a floor without stairs never', () => {
      const things = JSON.stringify([stairs]);
      expect(isPartyAtStairs(ground, things, [at(4, 1), at(6, 2)])).toBe(true);
      expect(isPartyAtStairs(ground, things, [at(4, 1), at(0, 0)])).toBe(false);
      expect(isPartyAtStairs(ground, things, [])).toBe(false);
      expect(isPartyAtStairs(ground, '', [at(4, 1)])).toBe(false);
    });
  });
});
