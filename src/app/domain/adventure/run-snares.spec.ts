import {
  kegsOfLayout,
  placeSnares,
  readRunSnares,
  stepsToKnownSnare,
  stepsToSnare,
} from '@axe/domain/adventure/run-snares';
import type { Battle } from '@axe/domain/rules5e/battle';
import { GROUND, hasLine, reachOf } from '@axe/domain/rules5e/battle-ground';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { kegAt, noticesSnare, type Snare } from '@axe/domain/rules5e/snares';
import type { DungeonFurnishing } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { adventureFloor } from '@axe/testing/adventure-floors';
import { battleOf, dummy, fighterIn, seededDraw } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const SEEDS = Array.from({ length: 28 }, (_, at) => at + 1);

describe('the traps of a floor', () => {
  const set = (seed: number, over: Partial<Parameters<typeof placeSnares>[0]> = {}) => {
    const floor = adventureFloor(seed);
    const snares = placeSnares({ ...floor, count: 4, level: 5, edition: '5.2.1', draw: seededDraw(seed), ...over });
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
      const { layout } = adventureFloor(seed);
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
    const battle = battleOf([
      ['a', dummy({ passivePerception: sharp.a ?? 10 }), 1, 1],
      ['b', dummy({ passivePerception: sharp.b ?? 10 }), 1, 3],
    ]);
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
    ];
    expect(readRunSnares(JSON.stringify(snares))).toEqual(snares);
    expect(readRunSnares(JSON.stringify([{ id: 'x', kind: 'whirlpool', cells: [1] }, { kind: 'pit' }]))).toEqual([]);
    expect(['', undefined, '{', '{}', null].map(readRunSnares)).toEqual([[], [], [], [], []]);
  });

  it('read a cell that makes no sense as none', () => {
    const odd = { id: 't', kind: 'pit', cells: ['', -1, 4, 1.5], from: '', tier: '', sprung: '', known: 'yes' };
    expect(readRunSnares(JSON.stringify([odd]))).toEqual([{ id: 't', kind: 'pit', cells: [4], tier: 0 }]);
  });
});
