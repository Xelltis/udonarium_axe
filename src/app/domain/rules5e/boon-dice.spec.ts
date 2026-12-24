import { chanceOfCheck, rollCheck } from '@axe/domain/rules5e/ability-checks';
import { chanceToHit, chanceToSave, rollSave } from '@axe/domain/rules5e/battle-rolls';
import type { AttackAction, BoonGiven } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

/** One under a boon beside a foe, and what each kind of test comes to for it with a 10 on the die and a 3 on the boon's. */
function under(boon: BoonGiven) {
  const battle = battleOf([
    ['me', dummy(), 5, 5],
    ['foe', dummy({ hp: 100 }), 6, 5],
  ]);
  const [me, foe] = ['me', 'foe'].map((id) => fighterIn(battle, id));
  me.effects.push({ name: 'x', from: 'foe', boon });
  const [club] = me.creature.actions as AttackAction[];
  const dice = () => rolls([10, 20], [3, 4]);
  const tests = {
    attack: () => {
      const beats = perform(battle, me, usesOf(battle, me, 'action')[0], { targets: ['foe'], at: foe.at }, dice());
      return beats.flatMap((beat) => (beat.is === 'attack' ? [beat.roll.total - club.bonus] : []))[0];
    },
    check: () => rollCheck(battle, me, { ability: 'str' }, dice()).total,
    save: () => {
      const { beat } = rollSave(battle, me, 'dex', 10, { name: 'x', by: 'foe' }, dice());
      return beat.is === 'save' ? beat.roll.total : 0;
    },
  };
  const chances = {
    attack: () => chanceToHit(battle, me, club.bonus, 14, 'plain'),
    check: () => chanceOfCheck(battle, me, { ability: 'str' }, 10),
    save: () => chanceToSave(battle, me, 'dex', 10, { name: 'x', by: 'foe' }),
  };
  return { me, tests, chances };
}

describe('the dice of a boon', () => {
  it.each<[string, Partial<BoonGiven>, number[]]>([
    ['the attack rolls and the saves', {}, [13, 10, 13]],
    ['the checks', { rollsFor: ['check'] }, [10, 13, 10]],
    ['the attack rolls and the checks', { rollsFor: ['attack', 'check'] }, [13, 13, 10]],
  ])('are added to %s, where it says so, and to nothing else', (_, more, totals) => {
    const { tests } = under({ rolls: '1d4', ...more });
    expect([tests.attack(), tests.check(), tests.save()]).toEqual(totals);
  });

  it('count for as much on the average in the chance of what they bear on', () => {
    const shifts = (boon: BoonGiven) => {
      const [with_, without] = [under(boon).chances, under({}).chances];
      return (['attack', 'check', 'save'] as const).map((test) => with_[test]() - without[test]());
    };
    const [attack, check, save] = shifts({ rolls: '1d4' });
    expect([attack > 0, check, save > 0]).toEqual([true, 0, true]);
    const [struck, tried, saved] = shifts({ rolls: '-1d4', rollsFor: ['check'] });
    expect([struck, tried < 0, saved]).toEqual([0, true, 0]);
  });

  it.each(['attack', 'check', 'save'] as const)(
    'for one roll are used up by the first %s they bear on alone',
    (test) => {
      const others = (['attack', 'check', 'save'] as const).filter((one) => one !== test);
      const { me, tests } = under({ rolls: '1d4', rollsFor: [test], once: true });
      for (const other of others) tests[other]();
      expect(me.effects).toHaveLength(1);
      me.spent = { feet: 0, dashed: 0, walks: 0 };
      tests[test]();
      expect(me.effects).toHaveLength(0);
    }
  );
});
