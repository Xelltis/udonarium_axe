import { type BattleGround, GROUND, hasLine, hasRoom, hasSight, openGround } from '@axe/domain/rules5e/battle-ground';
import { groundPast, heightBy, roomUnder, slabOf, tallestUnder, topUnder } from '@axe/domain/rules5e/wall-heights';

const COLS = 20;
const at = (col: number, row: number): number => row * COLS + col;
const WALL = GROUND.solid | GROUND.opaque;

/** Ground with a wall twenty feet high across it that a spell left, down the tenth column. */
function walled(over: { roofed?: true; gap?: true } = {}): BattleGround {
  const ground = openGround(COLS, COLS);
  const cells = Array.from({ length: COLS }, (_, row) => at(10, row));
  for (const cell of cells) ground.cells[cell] = WALL | (over.gap ? GROUND.gap : 0);
  const roof = over.roofed ? { roof: new Set(cells.flatMap((cell) => [cell, cell + 1, cell + 2])) } : {};
  return { ...ground, raised: [{ high: 20, marks: new Map(cells.map((cell) => [cell, WALL])), ...roof }] };
}

const spot = (col: number, up?: number, span = 1) => ({ at: at(col, 10), span, up });

/** Ground with a wall hung over it, its foot and its top so many feet up, down the tenth column or flat over three. */
function hung(low: number, high: number): BattleGround {
  const ground = openGround(COLS, COLS);
  const isFlat = low === high;
  const cells = Array.from({ length: COLS * 3 }, (_, nth) => at(10 + (nth % 3), Math.floor(nth / 3)));
  const marked = isFlat ? cells : cells.filter((cell) => cell % COLS === 10);
  const roof = isFlat ? { roof: new Set(cells) } : {};
  return { ...ground, raised: [{ high, low, marks: new Map(marked.map((cell) => [cell, WALL])), ...roof }] };
}

describe('how high up something is by a wall', () => {
  it('is over it from the top of it on, under it all below the ground, and level with it between', () => {
    expect([0, 19, 20, 25].map((up) => heightBy({ span: 1, up }, 20))).toEqual(['level', 'level', 'over', 'over']);
    expect([-4, -5, -20].map((up) => heightBy({ span: 1, up }, 20))).toEqual(['level', 'under', 'under']);
    expect(heightBy({ span: 2, up: -5 }, 20)).toBe('level');
    expect(heightBy({ span: 1 }, 20)).toBe('level');
  });
});

describe('the ground about a wall to what is up in the air', () => {
  it('has no wall between two over the top of it, and the wall between two on the ground', () => {
    const ground = walled();
    expect(hasLine(ground, spot(8), spot(12))).toBe(false);
    expect(hasLine(ground, spot(8, 20), spot(12, 20))).toBe(true);
    expect(hasSight(ground, spot(8, 20), spot(12, 25))).toBe(true);
    expect(hasLine(ground, spot(8, 15), spot(12, 15))).toBe(false);
  });

  it('has none where the line from one to another goes over the top of it, and one where it does not', () => {
    const ground = walled();
    expect(hasLine(ground, spot(9), spot(11, 80))).toBe(true);
    expect(hasLine(ground, spot(9), spot(17, 45))).toBe(false);
    expect(hasLine(ground, spot(4), spot(11, 30))).toBe(true);
    expect(hasLine(ground, spot(11, 30), spot(4))).toBe(true);
    expect(hasLine(ground, spot(9), spot(12, 15))).toBe(false);
  });

  it('has one closed on top in the way of what goes up out of it or down into it, and of nothing beside it', () => {
    const ground = walled({ roofed: true });
    expect(hasLine(ground, spot(11), spot(11, 80))).toBe(false);
    expect(hasLine(ground, spot(12, 25), spot(11))).toBe(false);
    expect(hasLine(ground, spot(9), spot(11, 80))).toBe(true);
    expect(hasLine(ground, spot(8, 25), spot(12, 25))).toBe(true);
    expect(hasSight(walled(), spot(11), spot(11, 80))).toBe(true);
  });

  it('has none over those down in a drop it stands across, where they get by under it', () => {
    const across = walled({ gap: true });
    expect(hasLine(across, spot(9, -15), spot(11, -15))).toBe(true);
    expect(hasLine(walled(), spot(9, -15), spot(11, -15))).toBe(false);
    expect(hasLine(across, spot(9, -20), spot(12))).toBe(true);
  });

  it('has room over it for what is up there', () => {
    const ground = walled();
    expect([undefined, 15, 20].map((up) => hasRoom(ground, spot(10, up), true))).toEqual([false, false, true]);
  });

  it('is the same ground every time for the same walls left out, and the ground itself where none is', () => {
    const ground = walled();
    expect(groundPast(ground, spot(8), spot(12))).toBe(ground);
    expect(groundPast(ground, spot(8, 5), spot(12, 5))).toBe(ground);
    expect(groundPast(ground, spot(2), spot(4, 25))).toBe(ground);
    expect(groundPast(ground, spot(8, 20), spot(12, 20))).toBe(groundPast(ground, spot(3, 30)));
  });
});

describe('a wall hung up off the ground', () => {
  it('is over what comes no higher than its foot, and level with what is as high as any of it', () => {
    expect([0, 5, 10, 19, 20].map((up) => heightBy({ span: 1, up }, 20, 10))).toEqual([
      'under',
      'under',
      'level',
      'level',
      'over',
    ]);
    expect(heightBy({ span: 3 }, 20, 10)).toBe('level');
    expect([0, 5, 10].map((up) => heightBy({ span: 2, up }, 10, 10))).toEqual(['under', 'level', 'over']);
  });

  it('is in the way of nothing under it or over it, and of all that is as high up as it hangs', () => {
    const ground = hung(10, 20);
    expect([undefined, 10, 15, 20].map((up) => hasLine(ground, spot(8, up), spot(12, up)))).toEqual([
      true,
      false,
      false,
      true,
    ]);
    expect(hasSight(ground, spot(9), spot(11, 25))).toBe(false);
    expect(hasSight(ground, spot(5), spot(16, 5))).toBe(true);
    expect(hasLine(ground, spot(8, undefined, 3), spot(12, undefined, 3))).toBe(false);
  });

  it('leaves room under it for what fits there, and none for what does not', () => {
    const ground = hung(10, 20);
    expect([1, 2, 3].map((span) => hasRoom(ground, spot(10, undefined, span)))).toEqual([true, true, false]);
    expect([5, 10, 20].map((up) => hasRoom(ground, spot(10, up), true))).toEqual([true, false, true]);
  });

  it('has a slab keep apart what is over it and what is under it, but not two who are both on the one side', () => {
    const slab = hung(10, 10);
    expect(hasLine(slab, spot(11), spot(11, 10))).toBe(false);
    expect(hasLine(slab, spot(11), spot(11, 5))).toBe(true);
    expect(hasLine(slab, spot(10, 10), spot(12, 10))).toBe(true);
    expect(hasLine(slab, spot(7), spot(14, 20))).toBe(false);
    expect(hasLine(slab, spot(13), spot(14, 20))).toBe(true);
    expect(hasRoom(slab, spot(10, 5, 2), true)).toBe(false);
    expect(hasLine(slab, spot(7, 5, 2), spot(14, 5, 2))).toBe(true);
  });

  it('is the highest thing under one over it, a slab to rest on and one closed on top to slide off', () => {
    const slab = hung(10, 10);
    expect([undefined, 5, 10, 25].map((up) => topUnder(slab, spot(11, up)))).toEqual([
      undefined,
      undefined,
      { high: 10 },
      { high: 10 },
    ]);
    expect([5, 10, 25].map((up) => slabOf(slab, spot(11, up)))).toEqual([undefined, 10, undefined]);
    expect(topUnder(slab, spot(13, 10))).toBeUndefined();
    expect(slabOf(slab, spot(9, 10, 2))).toBe(10);
    const both = { ...slab, raised: [...hung(20, 20).raised!, ...slab.raised!] };
    expect([10, 15, 20].map((up) => topUnder(both, spot(11, up))?.high)).toEqual([10, 10, 20]);
    const [dome] = walled({ roofed: true }).raised!;
    expect(topUnder(walled({ roofed: true }), spot(11, 25))).toEqual({ high: 20, roof: dome.roof });
    expect(slabOf(walled({ roofed: true }), spot(11, 20))).toBeUndefined();
  });

  it('lets what is under it come up as far as it, and what is under one closed on top as far as that', () => {
    expect([1, 2].map((span) => roomUnder(hung(10, 20), spot(10, undefined, span)))).toEqual([5, 0]);
    expect(roomUnder(hung(10, 10), spot(12))).toBe(5);
    expect(roomUnder(hung(10, 10), spot(13))).toBe(Infinity);
    expect(roomUnder(hung(10, 10), spot(12, 10))).toBe(Infinity);
    expect(roomUnder(walled({ roofed: true }), spot(11))).toBe(15);
    expect(roomUnder(walled(), spot(11))).toBe(Infinity);
  });
});

describe('what stands on the ground of a board itself, by how high up it comes', () => {
  /** Ground with a house ten feet high over two cells of the row, and a tower thirty feet high beside it. */
  function built(): BattleGround {
    const ground = openGround(COLS, COLS);
    const house = [at(10, 10), at(11, 10)];
    for (const cell of [...house, at(12, 10)]) ground.cells[cell] = WALL;
    const blocks = [
      { high: 30, marks: new Map([[at(12, 10), WALL]]) },
      { high: 10, marks: new Map(house.map((cell) => [cell, WALL])) },
    ];
    return { ...ground, blocks };
  }

  it('is in the way of whoever is on the ground, and of nobody as high up as the top of it', () => {
    const ground = built();
    expect(groundPast(ground, spot(9), spot(10))).toBe(ground);
    const over = groundPast(ground, spot(9, 10), spot(11, 10));
    expect([at(10, 10), at(11, 10), at(12, 10)].map((cell) => over.cells[cell])).toEqual([0, 0, WALL]);
    expect(over.blocks?.map(({ high }) => high)).toEqual([30]);
    expect(groundPast(ground, spot(9, 5), spot(10, 5)).cells[at(10, 10)]).toBe(WALL);
  });

  it('is come no lower on to than the top of it by what is over it', () => {
    const ground = built();
    expect([spot(10, 40), spot(12, 40), spot(12, 20), spot(8, 40)].map((one) => tallestUnder(ground, one))).toEqual([
      10, 30, 0, 0,
    ]);
    expect(tallestUnder(ground, spot(11, 40, 2))).toBe(30);
  });
});
