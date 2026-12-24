import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { type BattleGround, openGround } from '@axe/domain/rules5e/battle-ground';
import { asideUsesOf, doAside } from '@axe/domain/rules5e/casting-aside';
import { IMMERSED, isInWater, isUnderwater, swimsHard } from '@axe/domain/rules5e/immersion';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { stepsOf } from '@axe/domain/rules5e/walking';
import { battleOf, casterOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const COLS = 20;
const cell = (col: number, row: number): number => row * COLS + col;
const BOOKS = ['5.1', '5.2.1'] as const satisfies readonly RulesEdition[];

/** A board with water 10 feet deep over all but its first five columns. */
function lake(hex = false): BattleGround {
  const ground = openGround(COLS, 12);
  if (hex) ground.grid.type = 1;
  const waters = new Map<number, number>();
  for (const at of ground.cells.keys()) if (at % COLS >= 5) waters.set(at, 10);
  return { ...ground, waters };
}

/** One who may have others walk on water on the bank, a friend by it, and one deep in the water. */
function shore(edition: RulesEdition, hex = false): { battle: Battle; me: Fighter; pal: Fighter; sunk: Fighter } {
  const battle = battleOf(
    [
      ['me', casterOf({ 'water-walk': 3 }), 3, 5],
      ['pal', dummy(), 4, 5],
      ['sunk', dummy(), 7, 5],
      ['foe', dummy(), 15, 5],
    ],
    { edition, ground: lake(hex) }
  );
  settleStanding(battle, rolls());
  const [me, pal, sunk] = ['me', 'pal', 'sunk'].map((id) => fighterIn(battle, id));
  return { battle, me, pal, sunk };
}

describe('walking on water by a spell', () => {
  /** The feet a step of somebody's onto water to its right takes. */
  const stepOf = (battle: Battle, one: Fighter): number =>
    stepsOf(battle, one, { slow: new Set(), holes: new Set(), bodies: [] }).cost(one.at, one.at + 1);

  it.each(BOOKS)('goes over it as over solid ground, one under it brought up at once, by %s', (edition) => {
    for (const hex of [false, true]) {
      const { battle, me, pal, sunk } = shore(edition, hex);
      expect([stepOf(battle, pal), isUnderwater(battle, sunk)]).toEqual([10, true]);
      const use = asideUsesOf(battle, me).find(({ name, ritual }) => name === 'water-walk' && !ritual)!;
      expect(use.most).toBe(10);
      expect(doAside(battle, me, { key: use.key, targets: ['pal', 'sunk'] }, rolls())).not.toBeNull();
      settleStanding(battle, rolls());
      expect([stepOf(battle, pal), swimsHard(battle, sunk, sunk.at)]).toEqual([5, false]);
      expect([isUnderwater(battle, sunk), isInWater(battle, sunk)]).toEqual([false, false]);
      expect(sunk.effects.some(({ name }) => name === IMMERSED)).toBe(false);
      expect(stepOf(battle, me)).toBe(5);
      me.at = cell(4, 6);
      expect(stepOf(battle, me)).toBe(10);
    }
  });

  it('keeps nobody out of a wave that stands over them', () => {
    const { battle, sunk } = shore('5.2.1');
    sunk.effects.push({ name: 'water-walk', from: 'me', turns: 600, boon: { overWater: true } });
    expect(isUnderwater(battle, sunk)).toBe(false);
    battle.ground = { ...battle.ground, waves: new Map([[sunk.at, 20]]) };
    expect([isUnderwater(battle, sunk), swimsHard(battle, sunk, sunk.at)]).toEqual([true, true]);
  });
});
