import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, canSnap } from '@axe/domain/rules5e/battle';
import { LOSES_TURN } from '@axe/domain/rules5e/conditions';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { beginTurn } from '@axe/domain/rules5e/turn-bounds';
import { walk } from '@axe/domain/rules5e/walking';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];

/** A monster of the books at (8, 5), and one it is against with a great many hit points beside it. */
function against(edition: RulesEdition, creature: Creature) {
  const battle = battleOf(
    [
      ['foe', creature, 8, 5],
      ['a', dummy({ hp: 500 }), 7, 5],
    ],
    { edition }
  );
  battle.turn = 'a';
  return { battle, foe: fighterIn(battle, 'foe'), a: fighterIn(battle, 'a') };
}

/** Whether somebody going off from beside another to out of its reach, put there again as it was, is struck for it. */
function isSnappedAt(battle: Battle, one: Fighter): boolean {
  one.at = 5 * 20 + 7;
  one.effects = [];
  const way = [7, 6, 5, 4].map((col) => 5 * 20 + col);
  return walk(battle, one, way, 30, rolls()).some((beat) => beat.is === 'attack' && beat.target === one.id);
}

const times = (many: number, does: () => boolean): boolean[] => Array.from({ length: many }, does);

describe('the reactions of a creature with several heads', () => {
  it('are one for each head beyond the first besides its own, for opportunity attacks alone', () => {
    for (const edition of EDITIONS) {
      const { battle, foe, a } = against(edition, rulesShelf(edition).monster('hydra'));
      expect(times(4, () => isSnappedAt(battle, a))).toEqual([true, true, true, true]);
      expect(canReact(foe)).toBe(true);
      expect(times(2, () => isSnappedAt(battle, a))).toEqual([true, false]);
      expect([canReact(foe), canSnap(foe)]).toEqual([false, false]);
      beginTurn(battle, a, rolls());
      expect(isSnappedAt(battle, a)).toBe(false);
      beginTurn(battle, foe, rolls());
      expect(times(6, () => isSnappedAt(battle, a))).toEqual([true, true, true, true, true, false]);
    }
  });

  it('are as many fewer as it lost heads, and none while nothing lets it react', () => {
    const { battle, foe, a } = against('5.2.1', rulesShelf('5.2.1').monster('hydra'));
    foe.heads = { of: 'hydra', left: 2, lost: 3 } as Fighter['heads'];
    expect(times(3, () => isSnappedAt(battle, a))).toEqual([true, true, false]);
    beginTurn(battle, foe, rolls());
    foe.effects.push({ name: 'x', from: 'a', boon: { noReactions: true } });
    expect(isSnappedAt(battle, a)).toBe(false);
  });

  it('are all its own again once the fight is over', () => {
    const { battle, foe, a } = against('5.2.1', rulesShelf('5.2.1').monster('hydra'));
    times(5, () => isSnappedAt(battle, a));
    clearAfterFight([foe]);
    expect([foe.snapped, canReact(foe)]).toEqual([undefined, true]);
  });
});

describe('a creature that reacts on every turn', () => {
  it('has its reaction again as anybody’s turn begins, but not before it is over a surprise', () => {
    for (const edition of EDITIONS) {
      const { battle, foe, a } = against(edition, rulesShelf(edition).monster('marilith'));
      expect(times(2, () => isSnappedAt(battle, a))).toEqual([true, false]);
      beginTurn(battle, a, rolls());
      expect(times(2, () => isSnappedAt(battle, a))).toEqual([true, false]);
      foe.effects.push({ name: LOSES_TURN, from: 'foe', until: 'targetEnd' });
      beginTurn(battle, a, rolls());
      expect(isSnappedAt(battle, a)).toBe(false);
    }
    const { battle, a } = against('5.2.1', dummy());
    expect(isSnappedAt(battle, a)).toBe(true);
    beginTurn(battle, a, rolls());
    expect(isSnappedAt(battle, a)).toBe(false);
  });
});

describe('an agile creature', () => {
  it('draws no opportunity attack as it goes off', () => {
    for (const one of ['deer', 'rat']) {
      const { battle, a } = against('5.2.1', dummy());
      expect(isSnappedAt(battle, a)).toBe(true);
      const agile = against('5.2.1', dummy());
      agile.a.creature = rulesShelf('5.2.1').monster(one);
      expect(isSnappedAt(agile.battle, agile.a)).toBe(false);
    }
  });
});
