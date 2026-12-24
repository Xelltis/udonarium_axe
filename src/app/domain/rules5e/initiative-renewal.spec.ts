import { rollInitiative } from '@axe/domain/rules5e/initiative';
import type { Creature, CreatureTrait } from '@axe/domain/rules5e/rules-data';
import { facing, heroOf } from '@axe/testing/rules5e-adventurers';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const RAGE = { kind: 'gives', name: 'Rage', text: '', perDay: 4 } as const;

/** One with a store of four and something that gives it back as it rolls for who acts first. */
function storing(...traits: Partial<CreatureTrait>[]): Creature {
  return dummy({
    hp: 40,
    bonus: [RAGE],
    traits: traits.map((one, at) => ({ name: `Back ${at}`, text: '', ...one })),
  });
}

function rolled(creature: Creature, used: Record<string, number>, hp = creature.hp) {
  const battle = battleOf([['me', creature, 5, 5]]);
  const me = fighterIn(battle, 'me');
  me.used = { ...used };
  me.hp = hp;
  const [{ came = [] }] = rollInitiative(battle, [me], [], rolls());
  return { me, came };
}

describe('what rolling for who acts first gives back', () => {
  it('gives back uses until there are so many, and none where there are as many left', () => {
    const trait = { onInitiative: { pool: 'Rage', upTo: 2 } };
    expect(rolled(storing(trait), { Rage: 4 }).me.used['Rage']).toBe(2);
    expect(rolled(storing(trait), { Rage: 3 }).came).toEqual([
      { is: 'regains', who: 'me', name: 'Back 0', pool: 'Rage', count: 1 },
    ]);
    const { me, came } = rolled(storing(trait), { Rage: 2 });
    expect(me.used['Rage']).toBe(2);
    expect(came).toEqual([]);
  });

  it('gives back all of them where it says no number, and only with none left where it says so', () => {
    expect(rolled(storing({ onInitiative: { pool: 'Rage' } }), { Rage: 3 }).me.used['Rage']).toBeUndefined();
    const ifNone = storing({ onInitiative: { pool: 'Rage', ifNone: true } });
    expect(rolled(ifNone, { Rage: 3 }).me.used['Rage']).toBe(3);
    expect(rolled(ifNone, { Rage: 4 }).me.used['Rage']).toBeUndefined();
  });

  it('is done but so often where it may be, by one who has spent half of its uses, with hit points besides', () => {
    const trait = { perDay: 1, onInitiative: { pool: 'Rage', heals: '5' } };
    expect(rolled(storing(trait), { Rage: 1 }).me.used).toEqual({ Rage: 1 });
    const { me } = rolled(storing(trait), { Rage: 2 }, 10);
    expect(me.used).toEqual({ 'Back 0': 1 });
    expect(me.hp).toBe(15);
    expect(rolled(storing(trait), { Rage: 4, 'Back 0': 1 }).me.used['Rage']).toBe(4);
  });

  it('gives nothing by what goes without another that was used at the same roll', () => {
    const both = storing(
      { perDay: 1, onInitiative: { pool: 'Rage' } },
      { onInitiative: { pool: 'Rage', upTo: 1, unless: 'Back 0' } }
    );
    expect(rolled(both, { Rage: 4 }).came).toHaveLength(1);
    expect(rolled(both, { Rage: 4, 'Back 0': 1 }).me.used['Rage']).toBe(3);
  });

  it.each([
    ['5.2.1', 18, 2],
    ['5.2.1', 17, 0],
    ['5.1', 20, 1],
    ['5.1', 19, 0],
  ] as const)('has a bard of %s at level %i back at %i uses of its inspiration', (edition, level, left) => {
    const { battle, me } = facing(heroOf('bard', level, edition), edition);
    const most = me.creature.bonus?.[0].perDay ?? 0;
    me.used['Bardic Inspiration'] = most;
    rollInitiative(battle, [me], [], rolls());
    expect(most - (me.used['Bardic Inspiration'] ?? 0)).toBe(left);
  });

  it('gives a druid of the newer rules at level 20 a use of its wild shape back, with none left', () => {
    const { battle, me } = facing(heroOf('druid', 20));
    me.used['Wild Shape'] = 4;
    rollInitiative(battle, [me], [], rolls());
    expect(me.used['Wild Shape']).toBe(3);
  });
});
