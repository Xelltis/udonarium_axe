import { freshTurn } from '@axe/domain/rules5e/battle';
import { GROUND, reachOf } from '@axe/domain/rules5e/battle-ground';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { moverOf } from '@axe/domain/rules5e/gait';
import { doByHand, HAND_WALK } from '@axe/domain/rules5e/hand';
import { gearRefusal, suitsWearer, withGear } from '@axe/domain/rules5e/magic-items';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { groundAfter, isOffFloor } from '@axe/domain/rules5e/snares';
import { FIRE_DREAD, harmOfTreading, isHeldUp, isOffGround } from '@axe/domain/rules5e/trodden-ground';
import { reachFor } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const BOTH = ['5.1', '5.2.1'] as const;
const COLS = 20;
const SPEED = 'horseshoes-of-speed';
const ZEPHYR = 'horseshoes-of-a-zephyr';

const horseOf = (edition: RulesEdition, ...worn: string[]): Creature =>
  withGear(rulesShelf(edition).monster('riding-horse'), worn, edition);

/** A horse in some shoes at the end of a field that a band of something runs across from top to bottom. */
function before(edition: RulesEdition, kind: number, isFire: boolean, ...worn: string[]) {
  const battle = battleOf(
    [
      ['horse', horseOf(edition, ...worn), 2, 5],
      ['foe', dummy(), 17, 15],
    ],
    { edition }
  );
  const across = Array.from({ length: 6 }, (_, nth) => nth + 6);
  const cells = Array.from({ length: COLS }, (_, row) => across.map((col) => row * COLS + col)).flat();
  const kinds = [...battle.ground.cells];
  for (const cell of cells) kinds[cell] = kind;
  battle.ground = {
    ...battle.ground,
    cells: kinds as unknown as typeof battle.ground.cells,
    ...(isFire ? { fires: new Set(cells) } : {}),
  };
  const horse = fighterIn(battle, 'horse');
  horse.spent = freshTurn();
  return { battle, horse, over: 5 * COLS + 13 };
}

describe.each(BOTH)('horseshoes, by the rules of %s', (edition) => {
  it('go on what has hooves for them, and on nobody else, who wears nothing of theirs either', () => {
    const suits = (id: string, item: string): boolean =>
      suitsWearer(id === 'me' ? dummy() : rulesShelf(edition).monster(id), item, edition);
    expect(['riding-horse', 'pegasus', 'mule', 'unicorn'].map((id) => suits(id, SPEED))).toEqual(Array(4).fill(true));
    expect(['me', 'wolf', 'camel', 'elephant'].map((id) => suits(id, ZEPHYR))).toEqual(Array(4).fill(false));
    expect(gearRefusal(rulesShelf(edition).monster('riding-horse'), [], 'boots-of-elvenkind', edition)).toBe(
      'unsuited'
    );
    expect(withGear(dummy(), [ZEPHYR], edition).traits ?? []).toEqual(dummy().traits ?? []);
  });

  it('of speed have it go thirty feet further, one pair of sets at a time', () => {
    const speed = (...worn: string[]): number => {
      const battle = battleOf([['horse', horseOf(edition, ...worn), 2, 5]], { edition });
      return speedOf(battle, fighterIn(battle, 'horse'));
    };
    expect(speed(SPEED) - speed()).toBe(30);
    expect(speed(ZEPHYR)).toBe(speed());
  });

  it('of a zephyr have it go over hard ground as over any, and a hand’s breadth off it', () => {
    const feetTo = (...worn: string[]): number | undefined => {
      const { battle, horse, over } = before(edition, GROUND.rough, false, ...worn);
      return reachFor(battle, horse, 500, 0).feet[over];
    };
    expect(feetTo(ZEPHYR)! < feetTo()!).toBe(true);
    const { horse } = before(edition, 0, false, ZEPHYR);
    expect([isOffGround(horse), isHeldUp(horse), isOffFloor(horse)]).toEqual([true, false, true]);
  });

  it('of a zephyr have it cross water and burning ground, which nobody else on its feet does', () => {
    const crosses = (isFire: boolean, ...worn: string[]): boolean => {
      const { battle, horse, over } = before(edition, GROUND.gap, isFire, ...worn);
      return reachOf(battle.ground, moverOf(horse), 500).feet[over] < Infinity;
    };
    expect([crosses(true), crosses(true, ZEPHYR)]).toEqual([false, true]);
    expect([crosses(false), crosses(false, ZEPHYR)]).toEqual([false, false]);
  });

  it('of a zephyr leave it the heat of what burns, which it goes round where it can', () => {
    const { battle, horse } = before(edition, GROUND.gap, true, ZEPHYR);
    const harm = harmOfTreading(battle, horse);
    expect([harm?.(5 * COLS + 6), harm?.(5 * COLS + 2)]).toEqual([FIRE_DREAD, 0]);
    const bare = before(edition, GROUND.gap, true);
    expect(harmOfTreading(bare.battle, bare.horse)).toBeUndefined();
  });

  it('of a zephyr have it go over the lid of a pit nobody knows of, which opens under anybody else', () => {
    const goesOver = (...worn: string[]): [sprung: boolean, downTo: number] => {
      const { battle, horse, over } = before(edition, 0, false, ...worn);
      const cells = Array.from({ length: COLS }, (_, row) => row * COLS + 8);
      battle.snares = [{ id: 'p', kind: 'pit', cells, tier: 1 }];
      battle.ground = groundAfter(battle.ground, battle.snares);
      battle.asking = undefined;
      doByHand(battle, horse, { key: HAND_WALK, to: over }, rolls([1, 20], [1, 20], [1, 20]));
      return [battle.snares[0].sprung !== undefined, horse.up ?? 0];
    };
    expect(goesOver(ZEPHYR)).toEqual([false, 0]);
    expect(goesOver()).toEqual([true, -30]);
  });

  it('of a zephyr bear it over an open pit no more than anybody else', () => {
    const crosses = (...worn: string[]): boolean => {
      const { battle, horse, over } = before(edition, 0, false, ...worn);
      const cells = Array.from({ length: COLS * 6 }, (_, nth) => Math.floor(nth / 6) * COLS + (nth % 6) + 6);
      battle.snares = [{ id: 'p', kind: 'pit', cells, tier: 1, sprung: 1, known: true }];
      battle.ground = groundAfter(battle.ground, battle.snares);
      return reachOf(battle.ground, moverOf(horse), 500).feet[over] < Infinity;
    };
    expect([crosses(ZEPHYR), crosses()]).toEqual([false, false]);
  });
});
