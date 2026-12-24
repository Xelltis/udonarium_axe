import type { StandingSpell } from '@axe/domain/rules5e/battle';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

const PLACE = { cells: [45, 46], centre: 45 };

/** What a hand may do with a spell of its own that is still going on, by the use of each. */
function goesOn(spell: string, slot: number, left: Partial<StandingSpell>, edition: RulesEdition = '5.2.1'): string[] {
  const battle = battleOf(
    [
      ['a', casterOf({ [spell]: slot }), 2, 2],
      ['foe', dummy(), 5, 2],
    ],
    { edition }
  );
  battle.round = 3;
  battle.standing = [{ spell, from: 'a', level: slot || 1, dc: 13, bonus: 5, plus: 3, turns: 50, round: 1, ...left }];
  fighterIn(battle, 'a').holding = spell;
  return handUsesOf(battle, fighterIn(battle, 'a'))
    .filter((use) => use.name === spell && use.again !== undefined)
    .map((use) => use.again!);
}

describe('againOf', () => {
  it.each([
    ['moonbeam', 2, PLACE, 'moves'],
    ['flaming-sphere', 2, PLACE, 'moves'],
    ['gust-of-wind', 2, { toward: { x: 1, y: 0 } }, 'turns'],
    ['call-lightning', 3, { centre: 45 }, 'calls'],
    ['spiritual-weapon', 2, { at: 45 }, 'strikes'],
    ['vampiric-touch', 3, {}, 'strikes'],
    ['produce-flame', 0, {}, 'hurls'],
    ['alter-self', 2, { way: 'claws' }, 'changes'],
    ['sunbeam', 6, {}, 'again'],
  ] as const)('tells what is done with %s going on', (spell, slot, left, again) => {
    const found = goesOn(spell, slot, left);
    expect(found.length).toBeGreaterThan(0);
    expect(new Set(found)).toEqual(new Set([again]));
  });

  it('has whoever a spell holds aloft moved', () => {
    const battle = battleOf([
      ['a', casterOf({ levitate: 2 }), 2, 2],
      ['foe', dummy(), 5, 2],
    ]);
    const [caster, foe] = [fighterIn(battle, 'a'), fighterIn(battle, 'foe')];
    battle.standing = [{ spell: 'levitate', from: 'a', level: 2, dc: 13, bonus: 5, plus: 3, turns: 50, round: 1 }];
    caster.holding = 'levitate';
    foe.effects = [{ name: 'levitate', from: 'a', level: 2, boon: { lofted: 20 } }];
    battle.round = 3;
    const uses = handUsesOf(battle, caster).filter(({ name, again }) => name === 'levitate' && again);
    expect(uses.map(({ again }) => again)).toEqual(['moves']);
  });

  it('tells it of either edition alike', () => {
    expect(goesOn('moonbeam', 2, PLACE, '5.1')).toEqual(['moves']);
    expect(goesOn('spiritual-weapon', 2, { at: 45 }, '5.1')).toEqual(['strikes']);
  });

  it('says nothing of a spell as it is cast', () => {
    const battle = battleOf([
      ['a', casterOf({ moonbeam: 2 }), 2, 2],
      ['foe', dummy(), 5, 2],
    ]);
    const uses = handUsesOf(battle, fighterIn(battle, 'a')).filter(({ name }) => name === 'moonbeam');
    expect(uses.length).toBeGreaterThan(0);
    expect(uses.every(({ again }) => again === undefined)).toBe(true);
  });
});
