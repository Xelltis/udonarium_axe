import {
  kegsOfLayout,
  placeFilth,
  placeSnares,
  readRunSnares,
  stepsToKnownSnare,
  stepsToSnare,
} from '@axe/domain/adventure/run-snares';
import type { Battle } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND, hasLine, reachOf, wayTo } from '@axe/domain/rules5e/battle-ground';
import { hasRoomForStone } from '@axe/domain/rules5e/rolling-stones';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { kegAt, noticesSnare, type Snare } from '@axe/domain/rules5e/snares';
import { type DungeonFurnishing, roomCenter } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { type AdventureFloor, adventureFloor } from '@axe/testing/adventure-floors';
import { battleOf, dummy, fighterIn, seededDraw } from '@axe/testing/rules5e-fights';
import { afterAll, describe, expect, it } from 'vitest';

const SEEDS = Array.from({ length: 28 }, (_, at) => at + 1);

/** The floors laid out so far, which the traps are laid on over and over rather than on one laid out anew each time. */
const floors = new Map<number, AdventureFloor>();

afterAll(() => floors.clear());

function floorFrom(seed: number): AdventureFloor {
  const floor = floors.get(seed) ?? adventureFloor(seed);
  floors.set(seed, floor);
  return floor;
}

describe('the traps of a floor', () => {
  const set = (seed: number, over: Partial<Parameters<typeof placeSnares>[0]> = {}) => {
    const floor = floorFrom(seed);
    const asked = { count: 4, level: 5, grade: 'moderate' as const, edition: '5.2.1' as const };
    const snares = placeSnares({ ...floor, ...asked, draw: seededDraw(seed), ...over });
    return { ...floor, snares };
  };

  it('are as many as were asked for, as a rule, and the same for the same draws', () => {
    const counts = SEEDS.map((seed) => set(seed).snares.length);
    expect(Math.max(...counts)).toBe(4);
    expect(counts.reduce((sum, count) => sum + count, 0) / counts.length).toBeGreaterThan(3);
    expect(set(3).snares).toEqual(set(3).snares);
    expect(set(3, { count: 0 }).snares).toEqual([]);
  });

  it('leave a way to every cell there was a way to, with all of them walked round', () => {
    for (const seed of SEEDS) {
      const { ground, start, snares } = set(seed, { count: 8 });
      const shut = new Set(snares.flatMap(({ cells }) => cells));
      const walker = { at: start[0], span: 1, opens: true };
      const before = reachOf(ground, walker, Infinity).feet;
      const after = reachOf(ground, walker, Infinity, { shut }).feet;
      const lost = [...before.keys()].filter(
        (cell) => before[cell] < Infinity && !shut.has(cell) && after[cell] === Infinity
      );
      expect(lost, `seed ${seed}`).toEqual([]);
    }
  });

  it('lie on floor, off the doors, clear of the way in and the stairs, and apart from one another', () => {
    for (const seed of SEEDS) {
      const { ground, layout, start, snares } = set(seed, { count: 8 });
      const { cols } = ground.grid;
      const apart = (a: number, b: number): number =>
        Math.max(Math.abs((a % cols) - (b % cols)), Math.abs(Math.floor(a / cols) - Math.floor(b / cols)));
      const stairs = layout.exit.y * cols + layout.exit.x;
      for (const { id, cells } of snares) {
        for (const cell of cells) {
          expect(ground.cells[cell] & (GROUND.solid | GROUND.door), `seed ${seed}`).toBe(0);
          expect(Math.min(...start.map((from) => apart(from, cell))), `seed ${seed}`).toBeGreaterThanOrEqual(5);
          expect(apart(stairs, cell), `seed ${seed}`).toBeGreaterThanOrEqual(3);
        }
        for (const other of snares) if (other.id !== id) expect(apart(cells[0], other.cells[0])).toBeGreaterThan(5);
      }
    }
  });

  it('keep what may kill at a stroke from a party that has seen little', () => {
    const kindsAt = (level: number, edition: (typeof RULES_EDITIONS)[number]) =>
      new Set(SEEDS.flatMap((seed) => set(seed, { level, edition, count: 8 }).snares.map(({ kind }) => kind)));
    expect([...kindsAt(2, '5.2.1')].sort()).toEqual(['darts', 'net', 'pit']);
    expect([...kindsAt(2, '5.1')].sort()).toEqual(['net', 'pit']);
    expect([...kindsAt(3, '5.2.1')].sort()).toEqual(['darts', 'net', 'pit', 'roof', 'spikes', 'statue']);
  });

  it.each([
    [1, '5.2.1', true, ['terrors']],
    [10, '5.2.1', true, ['terrors']],
    [11, '5.2.1', true, ['terrors', 'rift']],
    [11, '5.1', true, []],
    [11, '5.2.1', false, []],
  ] as const)(
    'are some of them signs that fray the mind, at level %i, by %s, where those are asked for: %s',
    (level, edition, dreads, signs) => {
      const kinds = SEEDS.flatMap((seed) =>
        set(seed, { level, edition, dreads, count: 8 }).snares.map(({ kind }) => kind)
      );
      expect((['terrors', 'rift'] as const).filter((one) => kinds.includes(one))).toEqual(signs);
    }
  );

  it('let a stone go at a party by the levels of the books, down a way it has room to roll', () => {
    const stonesAt = (level: number, edition: (typeof RULES_EDITIONS)[number]) =>
      SEEDS.flatMap((seed) => {
        const { ground, snares } = set(seed, { level, edition, count: 8 });
        return snares.filter(({ kind }) => kind === 'stone').map((snare) => ({ ground, snare }));
      });
    expect([stonesAt(2, '5.1'), stonesAt(10, '5.2.1')]).toEqual([[], []]);
    const [older, newer] = [stonesAt(3, '5.1'), stonesAt(11, '5.2.1')];
    expect(Math.min(older.length, newer.length)).toBeGreaterThan(0);
    for (const { ground, snare } of [...older, ...newer]) expect(hasRoomForStone(ground, snare.from!)).toBe(true);
  });

  it('are as grave by the older book as the adventure is meant to be, their pits as deep as that makes them', () => {
    const pitsAt = (grade: 'low' | 'moderate' | 'high'): Snare[] =>
      SEEDS.flatMap((seed) => set(seed, { edition: '5.1', count: 8, grade }).snares).filter(
        ({ kind }) => kind === 'pit' || kind === 'spikes'
      );
    const depths = (snares: Snare[], cloth: boolean) =>
      [...new Set(snares.filter(({ cover }) => (cover === 'cloth') === cloth).map(({ deep }) => deep))].sort();
    const [low, some, high] = (['low', 'moderate', 'high'] as const).map(pitsAt);

    expect([low, some, high].map((pits) => [...new Set(pits.map(({ danger }) => danger))])).toEqual([
      ['setback'],
      ['dangerous'],
      ['deadly'],
    ]);
    expect([low, some, high].map((pits) => depths(pits, false))).toEqual([[10], [10, 20], [20, 30]]);
    expect(depths([...low, ...some, ...high], true)).toEqual([10]);
    expect(new Set(high.map(({ cover }) => cover))).toEqual(new Set(['cloth', 'lid', 'sprung']));
    const spiked = high.filter(({ kind }) => kind === 'spikes');
    const poisoned = spiked.filter((snare) => snare.poisoned);
    expect(poisoned.length).toBeGreaterThan(0);
    expect(poisoned.length).toBeLessThan(spiked.length);
    expect(high.some(({ kind, poisoned: isPoisoned }) => kind === 'pit' && isPoisoned)).toBe(false);
    expect(set(3, { count: 8 }).snares.some(({ danger, cover, deep }) => danger || cover || deep)).toBe(false);
  });

  const mouthsAt = (over: Partial<Parameters<typeof placeSnares>[0]>) =>
    SEEDS.flatMap((seed) => {
      const { ground, snares } = set(seed, { edition: '5.1', count: 8, level: 11, grade: 'high', ...over });
      return snares.filter(({ kind }) => kind === 'maw').map((snare) => ({ ground, snare }));
    });

  it('have a mouth of nothing in a wall by the older book, that draws a party tried hard and far on', () => {
    const drawing = mouthsAt({});

    expect(drawing.length).toBeGreaterThan(0);
    for (const { ground, snare } of drawing) {
      expect(ground.cells[snare.from!] & GROUND.solid).toBe(GROUND.solid);
      expect(Math.abs(snare.from! - snare.cells[0])).toBeOneOf([1, ground.grid.cols]);
      expect(snare.draws).toBe(true);
    }
  });

  it.each([{ level: 10 }, { grade: 'moderate' as const }])('have a mouth that draws nobody for %o', (over) => {
    const calm = mouthsAt(over);
    expect(calm.length).toBeGreaterThan(0);
    expect(calm.some(({ snare }) => snare.draws)).toBe(false);
  });

  it.each([{ edition: '5.2.1' as const }, { level: 2 }])('have no mouth at all for %o', (over) => {
    expect(mouthsAt(over)).toEqual([]);
  });

  it('have a statue look straight at the plate that sets it off', () => {
    const statues = SEEDS.flatMap((seed) => {
      const { ground, snares } = set(seed, { count: 8 });
      return snares.filter(({ kind }) => kind === 'statue').map((snare) => ({ ground, snare }));
    });
    expect(statues.length).toBeGreaterThan(0);
    for (const { ground, snare } of statues)
      expect(hasLine(ground, { at: snare.from!, span: 1 }, { at: snare.cells[0], span: 1 })).toBe(true);
  });
});

describe('the filth of a floor', () => {
  const lying = (seed: number, isAbout = true) => {
    const floor = floorFrom(seed);
    const asked = { count: 8, level: 5, grade: 'moderate' as const, edition: '5.2.1' as const };
    const snares = placeSnares({ ...floor, ...asked, draw: seededDraw(seed) });
    const seeded = seededDraw(seed + 100);
    let drawn = 0;
    const draw = (): number => (drawn++ === 0 ? (isAbout ? 0.49 : 0.5) : seeded());
    return { ...floor, snares, filth: placeFilth({ ...floor, draw }, snares) };
  };

  it('is on every other of them, in plain sight, and off the traps', () => {
    const found = SEEDS.map((seed) => lying(seed));
    expect(found.filter(({ filth }) => filth.length > 0).length).toBeGreaterThan(SEEDS.length / 2);
    for (const { filth, snares } of found) {
      for (const one of filth) expect(one).toMatchObject({ id: 'filth', kind: 'filth', known: true, tier: 0 });
      const trapped = new Set(snares.flatMap(({ cells }) => cells));
      expect(filth.flatMap(({ cells }) => cells).filter((cell) => trapped.has(cell))).toEqual([]);
    }
    expect(SEEDS.flatMap((seed) => lying(seed, false).filth)).toEqual([]);
  });

  it('lies off the ways to the rooms and the stairs, and a cell and more from any trap', () => {
    for (const seed of SEEDS) {
      const { layout, ground, start, snares, filth } = lying(seed);
      const open = reachOf(ground, { at: start[0], span: 1, opens: true }, Infinity);
      const ends = [...layout.rooms.map(roomCenter), layout.exit].map(
        ({ x, y }) => Math.floor(y) * layout.width + Math.floor(x)
      );
      const walked = new Set(ends.flatMap((end) => (open.feet[end] < Infinity ? wayTo(open, end) : [])));
      const cells = filth.flatMap((one) => one.cells);
      expect(
        cells.filter((cell) => walked.has(cell)),
        `seed ${seed}`
      ).toEqual([]);
      for (const cell of cells) {
        for (const at of snares.flatMap((one) => one.cells)) {
          expect(feetBetween(ground.grid, { at, span: 1 }, { at: cell, span: 1 })).toBeGreaterThanOrEqual(10);
        }
      }
    }
  });

  it('is on no floor nobody has come in on', () => {
    expect(placeFilth({ ...adventureFloor(3), start: [], draw: () => 0 }, [])).toEqual([]);
  });

  it('leaves a way to every cell there was a way to, with it and all the traps walked round', () => {
    for (const seed of SEEDS) {
      const { ground, start, snares, filth } = lying(seed);
      const shut = new Set([...snares, ...filth].flatMap(({ cells }) => cells));
      const walker = { at: start[0], span: 1, opens: true };
      const before = reachOf(ground, walker, Infinity).feet;
      const after = reachOf(ground, walker, Infinity, { shut }).feet;
      const lost = [...before.keys()].filter(
        (cell) => before[cell] < Infinity && !shut.has(cell) && after[cell] === Infinity
      );
      expect(lost, `seed ${seed}`).toEqual([]);
    }
  });
});

describe('the kegs of powder of a floor', () => {
  it('stand where the furniture has them, as strong as the party is, but for one that holds something up', () => {
    const at = { x: 3, y: 2, w: 1, h: 1, spin: 0 } as const;
    const furnishings: DungeonFurnishing[] = [
      { ...at, piece: 'barrel' },
      { ...at, piece: 'powderKeg' },
      { ...at, piece: 'powderKeg', stack: ['crate'] },
    ];
    expect(kegsOfLayout({ width: 10, furnishings }, 7)).toEqual([kegAt('k1', 23, 1)]);
    expect(kegsOfLayout({ width: 10 }, 1)).toEqual([]);
  });

  it('are on about every floor of the cathedral, each where there is a way round it', () => {
    const counts = SEEDS.map((seed) => {
      const { layout } = floorFrom(seed);
      return kegsOfLayout(layout, 1).length;
    });
    expect(counts.filter((count) => count > 0).length).toBeGreaterThan(SEEDS.length * 0.8);
    expect(Math.max(...counts)).toBeLessThan(12);
  });
});

describe('a party on its way over a trap', () => {
  const at = (col: number): number => 20 + col;
  const way = Array.from({ length: 12 }, (_, col) => at(col + 1));
  const trap = (over: Partial<Snare> = {}): Snare => ({ id: 't', kind: 'pit', cells: [at(8)], tier: 0, ...over });
  function party(snare: Snare, sharp: { a?: number; b?: number } = {}): Battle {
    const battle = battleOf(
      [
        ['a', dummy({ passivePerception: sharp.a ?? 10 }), 1, 1],
        ['b', dummy({ passivePerception: sharp.b ?? 10 }), 1, 3],
      ],
      { edition: '5.1' }
    );
    battle.snares = [snare];
    return battle;
  }
  const steps = (battle: Battle): number | null => stepsToSnare(battle, fighterIn(battle, 'a'), way, battle.fighters);

  it('walks onto one that nobody makes out, and stops there', () => {
    expect(steps(party(trap()))).toBe(7);
    expect(steps(party(trap({ off: true })))).toBeNull();
    expect(steps(party(trap({ sprung: 1 })))).toBeNull();
  });

  it('stops short of one that whoever walks makes out on the way, or that is known of', () => {
    expect(steps(party(trap(), { a: 15 }))).toBe(6);
    expect(steps(party(trap({ known: true })))).toBe(6);
  });

  it('is warned of one by another who sees it from where they stand', () => {
    expect(steps(party(trap(), { b: 15 }))).toBe(7);
    const battle = party(trap(), { b: 15 });
    fighterIn(battle, 'b').at = 64;
    expect(steps(battle)).toBe(6);
  });

  it('makes one out within thirty feet, with nothing in between', () => {
    const battle = party(trap(), { a: 15 });
    const sees = (col: number): boolean => noticesSnare(battle, battle.snares![0], fighterIn(battle, 'a'), at(col));
    expect([sees(1), sees(2)]).toEqual([false, true]);
    for (let row = 0; row < 20; row++) battle.ground.cells[row * 20 + 5] |= GROUND.solid | GROUND.opaque;
    battle.ground = { grid: battle.ground.grid, cells: battle.ground.cells.slice() };
    expect([sees(2), sees(6)]).toEqual([false, true]);
  });

  describe('as it is told before it is walked', () => {
    const told = (battle: Battle): number | null => stepsToKnownSnare(battle, fighterIn(battle, 'a'), way);

    it('stops short of one the party knows of', () => {
      expect(told(party(trap({ known: true })))).toBe(6);
    });

    it('passes over one nobody knows of yet, whoever would make it out on the way', () => {
      expect(told(party(trap()))).toBeNull();
      expect(told(party(trap(), { a: 15, b: 15 }))).toBeNull();
    });

    it('passes over one that is off or has gone off', () => {
      expect(told(party(trap({ known: true, off: true })))).toBeNull();
      expect(told(party(trap({ known: true, sprung: 1 })))).toBeNull();
    });
  });
});

describe('the traps as a run keeps them', () => {
  it('come back as they were written, with whatever a later version wrote left out', () => {
    const snares: Snare[] = [
      { id: 't0', kind: 'statue', cells: [5], from: 3, tier: 2, known: true, sprung: 2, last: '3/a' },
      { id: 't1', kind: 'roof', cells: [8, 9], over: [8, 9, 10], tier: 0, off: true },
      kegAt('k4', 0, 3),
      { id: 'filth', kind: 'filth', cells: [40, 41], tier: 0, known: true, trod: ['a', 'b'] },
    ];
    expect(readRunSnares(JSON.stringify(snares))).toEqual(snares);
    expect(readRunSnares(JSON.stringify([{ id: 'x', kind: 'whirlpool', cells: [1] }, { kind: 'pit' }]))).toEqual([]);
    expect(['', undefined, '{', '{}', null].map(readRunSnares)).toEqual([[], [], [], [], []]);
  });

  it('come back with all that is told of them besides, and no word there is no sense in', () => {
    const full: Snare = {
      id: 't2',
      kind: 'spikes',
      cells: [4],
      tier: 1,
      look: [3, 18],
      pored: [7, 9],
      danger: 'deadly',
      cover: 'sprung',
      poisoned: true,
      deep: 30,
      shut: true,
      known: true,
      found: ['lid'],
      roped: true,
    };
    const stone: Snare = {
      id: 't3',
      kind: 'stone',
      cells: [9],
      from: 7,
      tier: 0,
      rolling: { at: 8, step: [1, 0], feet: 45, initiative: 12, lost: 30 },
    };
    const mouth: Snare = { id: 't4', kind: 'maw', cells: [2], from: 1, tier: 2, draws: true };
    expect(readRunSnares(JSON.stringify([full, stone, mouth]))).toEqual([full, stone, mouth]);
    const odd = { ...full, danger: 'dire', cover: 'rug', found: ['lid', 'smell'], deep: -3, shut: 'yes' };
    const { danger: _, cover: __, deep: ___, shut: ____, ...plain } = full;
    expect(readRunSnares(JSON.stringify([odd]))).toEqual([plain]);
    expect(readRunSnares(JSON.stringify([{ ...stone, rolling: { at: 8, step: [2, 2] } }]))[0].rolling).toBeUndefined();
  });

  it('of an older seat are pored over by the dice everybody looks over the ground by', () => {
    const older = { id: 't0', kind: 'pit', cells: [5], tier: 0, look: [14, 3] };
    expect(readRunSnares(JSON.stringify([older]))).toEqual([{ ...older, pored: [14, 3] }]);
  });

  it('read a cell that makes no sense as none', () => {
    const odd = { id: 't', kind: 'pit', cells: ['', -1, 4, 1.5], from: '', tier: '', sprung: '', known: 'yes' };
    expect(readRunSnares(JSON.stringify([odd]))).toEqual([{ id: 't', kind: 'pit', cells: [4], tier: 0 }]);
  });
});
