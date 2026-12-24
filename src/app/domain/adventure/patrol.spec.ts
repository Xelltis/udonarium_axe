import { BEAT_FEET, planRound, ROUND_FEET } from '@axe/domain/adventure/patrol';
import { FEET_A_CELL, GROUND, openGround, reachOf } from '@axe/domain/rules5e/battle-ground';
import { seededDraw } from '@axe/testing/rules5e-fights';

describe('planRound', () => {
  const COLS = 24;
  const at = (col: number, row: number) => row * COLS + col;
  const none: ReadonlySet<number> = new Set();

  it('walks within one go, worth setting out for, and within the beat about the post, time after time', () => {
    const ground = openGround(COLS, 16);
    const post = at(12, 8);
    const beat = reachOf(ground, { at: post, span: 1 }, Infinity).feet;
    const draw = seededDraw(5);
    let stands = post;
    for (let go = 0; go < 60; go++) {
      const [way] = planRound(ground, [{ at: stands, span: 1 }], none, post, draw);
      expect(way[0]).toBe(stands);
      expect((way.length - 1) * FEET_A_CELL).toBeLessThanOrEqual(ROUND_FEET);
      expect(way.length).toBeGreaterThan(2);
      stands = way.at(-1)!;
      expect(beat[stands]).toBeLessThanOrEqual(BEAT_FEET);
    }
  });

  it('has the rest of a band gather about the first, each on ground of its own and none on another’s', () => {
    const ground = openGround(COLS, 16);
    const members = [
      { at: at(4, 4), span: 1 },
      { at: at(5, 4), span: 1 },
      { at: at(4, 5), span: 2 },
    ];
    for (let seed = 1; seed < 20; seed++) {
      const other = at(6, 6);
      const ways = planRound(ground, members, new Set([other]), at(4, 4), seededDraw(seed));
      const [a, b, c] = ways.map((way) => way.at(-1)!);
      const big = [c, c + 1, c + COLS, c + COLS + 1];
      expect(new Set([a, b, other, ...big]).size).toBe(7);
      for (const end of [b, c]) {
        expect(Math.abs((end % COLS) - (a % COLS))).toBeLessThanOrEqual(2);
      }
    }
  });

  it('keeps the rest of a band within the beat as well, however far out the first has stopped', () => {
    const ground = openGround(40, 1);
    const members = [
      { at: 14, span: 1 },
      { at: 13, span: 1 },
      { at: 12, span: 1 },
    ];
    const ends = planRound(ground, members, none, 10, () => 0.999).map((way) => way.at(-1));
    expect(ends).toEqual([18, 17, 16]);
  });

  it('has nobody go over the cells they shun, each their own', () => {
    const ground = openGround(COLS, 1);
    const members = [
      { at: 10, span: 1 },
      { at: 9, span: 1 },
    ];
    const shunned = [new Set([12]), new Set([10])];
    for (let seed = 1; seed < 20; seed++) {
      const [first, second] = planRound(ground, members, none, 10, seededDraw(seed), shunned);
      expect(Math.max(...first)).toBeLessThan(12);
      expect(Math.max(...second)).toBeLessThan(10);
    }
  });

  it('opens no shut door, and stays where there is nowhere to go', () => {
    const ground = openGround(COLS, 16);
    for (let row = 0; row < 16; row++) for (const col of [3, 5]) ground.cells[at(col, row)] |= GROUND.solid;
    ground.cells[at(5, 4)] = GROUND.door | GROUND.opaque;
    for (let seed = 1; seed < 20; seed++) {
      const [way] = planRound(ground, [{ at: at(4, 4), span: 1 }], none, at(4, 4), seededDraw(seed));
      expect(way.every((cell) => cell % COLS === 4)).toBe(true);
    }
    for (const row of [3, 5]) ground.cells[at(4, row)] |= GROUND.solid;
    const pair = [
      { at: at(4, 4), span: 1 },
      { at: at(4, 8), span: 1 },
    ];
    expect(planRound(ground, pair, none, at(4, 4), () => 0)).toEqual([[], []]);
    expect(planRound(ground, [], none, at(4, 4), () => 0)).toEqual([]);
  });
});
