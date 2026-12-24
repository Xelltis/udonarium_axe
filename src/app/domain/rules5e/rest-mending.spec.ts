import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { readyAsBefore } from '@axe/domain/rules5e/readying';
import { mendAtRest } from '@axe/domain/rules5e/rest-mending';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { battleOf, casterOf, dummy, fighterIn } from '@axe/testing/rules5e-fights';

const PLATED = { wears: 'plate', ac: 20, tags: ['shield'] } satisfies Partial<Creature>;
const cantrips = (names: readonly string[], over: Partial<Creature> = {}): Creature => {
  const caster = casterOf({}, over);
  const spells = names.map((spell) => ({ spell }));
  return { ...caster, actions: caster.actions!.map((one) => (one.kind === 'spells' ? { ...one, spells } : one)) };
};
const knownOf = ({ actions = [] }: Creature): string[] =>
  actions.flatMap((one) => (one.kind === 'spells' ? one.spells.map(({ spell }) => spell) : []));

/** Somebody in plate with a shield and a club that have all corroded, beside one who may mend. */
function camp(mender: Creature, edition: RulesEdition = '5.2.1'): Battle {
  const battle = battleOf(
    [
      ['a', dummy(PLATED), 3, 3],
      ['b', mender, 4, 3],
      ['foe', cantrips(['mending']), 9, 9],
    ],
    { edition }
  );
  const [a, b] = ['a', 'b'].map((id) => fighterIn(battle, id));
  a.corroded = { armour: { of: 'plate', less: 2 }, shield: 2, weapons: { Club: 3 } };
  b.corroded = { weapons: { Club: 1 } };
  return battle;
}
const told = (beats: readonly Beat[]): string[] =>
  beats.map((beat) => (beat.is === 'mend' ? `${beat.who}>${beat.whom} ${beat.item ?? beat.what}` : beat.is));

describe('mending what has corroded at a rest', () => {
  it('has one who knows how mend all of it but what is ruined, one thing after another', () => {
    const battle = camp(cantrips(['light', 'mending']));
    expect(told(mendAtRest(battle))).toEqual(['b>a armour', 'b>a Club', 'b>b Club']);
    expect([fighterIn(battle, 'a').corroded, fighterIn(battle, 'b').corroded]).toEqual([{ shield: 2 }, undefined]);
    expect(mendAtRest(battle)).toEqual([]);
  });

  it('mends nothing by the older book, by which it corrodes for good', () => {
    const battle = camp(cantrips(['mending']), '5.1');
    expect(mendAtRest(battle, true)).toEqual([]);
    expect(fighterIn(battle, 'b').corroded).toEqual({ weapons: { Club: 1 } });
  });

  it('is done by nobody who lies fallen or does not know how, a foe who does being no help', () => {
    const down = camp(cantrips(['mending']));
    fighterIn(down, 'b').hp = 0;
    expect(mendAtRest(down)).toEqual([]);
    expect(mendAtRest(camp(cantrips(['light'])), true)).toEqual([]);
  });

  it('has the things of the dead be', () => {
    const battle = camp(cantrips(['mending']));
    fighterIn(battle, 'a').dead = true;
    expect(told(mendAtRest(battle))).toEqual(['b>b Club']);
  });
});

describe('a wizard who does not know how to mend', () => {
  const wizard = (...names: string[]): Creature => cantrips(names, { id: 'wizard' });

  it('readies it right after a long rest in place of a cantrip of no use in a fight, till the next', () => {
    const battle = camp(wizard('fire-bolt', 'mage-hand', 'light'));
    expect(mendAtRest(battle)).toEqual([]);
    const beats = mendAtRest(battle, true);
    expect(beats[0]).toEqual({ is: 'readied', who: 'b', spell: 'mending', instead: 'mage-hand' });
    expect(told(beats.slice(1))).toEqual(['b>a armour', 'b>a Club', 'b>b Club']);
    const b = fighterIn(battle, 'b');
    expect(knownOf(b.creature)).toEqual(['fire-bolt', 'mending', 'light']);
    readyAsBefore(b);
    expect(knownOf(b.creature)).toEqual(['fire-bolt', 'mage-hand', 'light']);
  });

  it('gives up none it fights with, nor one it has by something else than its calling', () => {
    expect(mendAtRest(camp(wizard('fire-bolt', 'ray-of-frost')), true)).toEqual([]);
    const born = wizard('mage-hand');
    const isOfCleric = { ...born, actions: born.actions!.map((one) => ({ ...one })) };
    for (const one of isOfCleric.actions)
      if (one.kind === 'spells') one.spells = [{ spell: 'mage-hand', of: 'cleric' }];
    expect(mendAtRest(camp(isOfCleric), true)).toEqual([]);
  });

  it('readies nothing where nothing has corroded, or it had no good of the rest', () => {
    const whole = camp(wizard('mage-hand'));
    for (const one of whole.fighters) one.corroded = undefined;
    expect(mendAtRest(whole, true)).toEqual([]);
    const ill = camp(wizard('mage-hand'));
    fighterIn(ill, 'b').effects.push({ name: 'x', from: 'foe', noRest: 'any' });
    expect(mendAtRest(ill, true)).toEqual([]);
  });
});
