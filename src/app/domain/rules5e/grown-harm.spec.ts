import type { Battle } from '@axe/domain/rules5e/battle';
import { openGround } from '@axe/domain/rules5e/battle-ground';
import { doByHand, handUsesOf } from '@axe/domain/rules5e/hand';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dealtTo, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const STRIKE = 'flame-strike';

/** One who calls down fire on a foe that never saves, which is dealt 4 on every die. */
function struck(edition: RulesEdition): Battle {
  const foe = dummy({ hp: 400, saves: [0, -20, 0, 0, 0, 0] });
  return battleOf(
    [
      ['me', casterOf({ [STRIKE]: 5 }), 2, 10],
      ['foe', foe, 10, 10],
    ],
    { edition, ground: openGround(20, 20) }
  );
}

const usesIn = (battle: Battle) =>
  handUsesOf(battle, fighterIn(battle, 'me')).filter(({ name, sort }) => sort === 'spell' && name === STRIKE);

/** The fire and the light a foe takes of it out of a slot, in the way named where it has several. */
function dealt(edition: RulesEdition, level: number, way?: string): Record<string, number> {
  const battle = struck(edition);
  const { key } = usesIn(battle).find((one) => one.slot === level && one.way === way)!;
  return dealtTo(doByHand(battle, fighterIn(battle, 'me'), { key, at: 10 * 20 + 10 }, rolls())!, 'foe');
}

describe('a pillar of fire out of a higher slot', () => {
  it('has both kinds of its harm grow by the newer rules, with nothing to choose', () => {
    expect([dealt('5.2.1', 5), dealt('5.2.1', 6), dealt('5.2.1', 9)]).toEqual([
      { fire: 20, radiant: 20 },
      { fire: 24, radiant: 24 },
      { fire: 36, radiant: 36 },
    ]);
  });

  it('has the one its caster chooses grow by the older rules, there being nothing to choose out of its own slot', () => {
    expect(dealt('5.1', 5)).toEqual({ fire: 16, radiant: 16 });
    expect(dealt('5.1', 7, 'more-fire')).toEqual({ fire: 24, radiant: 16 });
    expect(dealt('5.1', 7, 'more-radiant')).toEqual({ fire: 16, radiant: 24 });
    const ways = usesIn(struck('5.1')).map(({ slot, way }) => `${slot}/${way ?? ''}`);
    expect(ways.filter((one) => one.startsWith('5/'))).toEqual(['5/']);
    expect(ways.filter((one) => one.startsWith('6/'))).toEqual(['6/more-fire', '6/more-radiant']);
  });
});

describe('spells that deal two kinds of harm and more out of a higher slot', () => {
  it('have the kind grow that their words name, or both', () => {
    const both = (edition: RulesEdition): string[] =>
      [...rulesShelf(edition).spells]
        .filter(({ fail, slot }) => (fail?.damage?.length ?? 0) > 1 && slot?.dice !== undefined)
        .map(({ id, fail, slot }) => `${id}: ${slot?.grows ?? fail?.damage?.[0].type}`);
    expect(both('5.1')).toEqual(['flame-strike: fire', 'ice-storm: bludgeoning']);
    expect(both('5.2.1')).toEqual(['flame-strike: all', 'ice-storm: bludgeoning']);
  });
});
