import { type Battle, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { dropEffects, hasCondition } from '@axe/domain/rules5e/conditions';
import { doByHand } from '@axe/domain/rules5e/hand';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { endTurn } from '@axe/domain/rules5e/turn-bounds';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const FAILS = [1, 20] as const;
const MAKES = [20, 20] as const;

/** A foe that has failed its save against the fears somebody has raised before it. */
function haunted(edition: RulesEdition, over: Partial<Creature> = {}): { battle: Battle; me: Fighter; foe: Fighter } {
  const battle = battleOf(
    [
      ['me', casterOf({ 'phantasmal-killer': 4 }, { hp: 200 }), 5, 5],
      ['foe', dummy({ hp: 300, ...over }), 9, 5],
    ],
    { edition }
  );
  const [me, foe] = [fighterIn(battle, 'me'), fighterIn(battle, 'foe')];
  me.spent = freshTurn();
  const dice = edition === '5.1' ? [FAILS] : [...Array.from({ length: 4 }, () => [5, 10] as const), FAILS];
  doByHand(battle, me, { key: 'action/spell/phantasmal-killer/4', targets: ['foe'] }, rolls(...dice));
  return { battle, me, foe };
}

/** The psychic damage the end of a turn of the foe deals it, its save rolled so. */
function suffers(battle: Battle, foe: Fighter, die: readonly [number, number]): number {
  return dealtTo(endTurn(battle, foe, rolls(die)), 'foe')['psychic'] ?? 0;
}

describe('the fears of somebody, raised before them by the older rules', () => {
  it('frighten them, and harm them as each of their turns ends until they make the save', () => {
    const { battle, me, foe } = haunted('5.1');
    expect(hasCondition(foe, 'frightened')).toBe(true);
    expect(suffers(battle, foe, FAILS)).toBeGreaterThan(0);
    expect(suffers(battle, foe, FAILS)).toBeGreaterThan(0);
    expect(suffers(battle, foe, MAKES)).toBe(0);
    expect([foe.effects, me.holding]).toEqual([[], undefined]);
  });

  it('harm one nothing frightens all the same', () => {
    const { battle, foe } = haunted('5.1', { conditionImmune: ['frightened'] });
    expect(hasCondition(foe, 'frightened')).toBe(false);
    expect(suffers(battle, foe, FAILS)).toBeGreaterThan(0);
    expect(suffers(battle, foe, MAKES)).toBe(0);
    expect(foe.effects).toEqual([]);
  });

  it('harm one who has been cured of the fright', () => {
    const { battle, foe } = haunted('5.1');
    dropEffects(foe, ({ condition }) => condition === 'frightened');
    expect(suffers(battle, foe, FAILS)).toBeGreaterThan(0);
  });
});

describe('the fears of somebody by the newer rules', () => {
  it('put them off their blows and frighten nobody', () => {
    const { battle, foe } = haunted('5.2.1');
    expect([hasCondition(foe, 'frightened'), foe.effects.some(({ boon }) => boon?.attacksBadly)]).toEqual([
      false,
      true,
    ]);
    expect(foe.effects.some(({ boon }) => boon?.haunted)).toBe(false);
    expect(suffers(battle, foe, FAILS)).toBeGreaterThan(0);
  });

  it('are not raised so by what frightens many at once', () => {
    for (const edition of ['5.1', '5.2.1'] as const)
      expect(rulesShelf(edition).spellOf('weird')?.fail?.gives?.haunted).toBeUndefined();
  });
});
