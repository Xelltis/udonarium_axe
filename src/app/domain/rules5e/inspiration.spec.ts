import { type AskOption, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { giveUp, INSPIRATION, inspire, isInspired, reward, spendInspiration } from '@axe/domain/rules5e/inspiration';
import { clearAfterFight } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const INSPIRED: Partial<Creature> = { traits: [{ name: 'Heroic Inspiration', text: '', does: 'inspired' }] };

/** Three of a party, the first of which has inspiration of itself where it is told to. */
const party = (edition: RulesEdition, first: Partial<Creature> = {}): Battle =>
  battleOf(
    [
      ['a', dummy(first), 1, 1],
      ['b', dummy(), 2, 1],
      ['c', dummy(), 3, 1],
    ],
    { edition }
  );
const inspiredOf = (battle: Battle): string[] =>
  battle.fighters.filter((one) => isInspired(battle, one)).map(({ id }) => id);

describe.each(['5.1', '5.2.1'] as const)('inspiration by %s', (edition) => {
  it('is had once or not at all, till it is spent', () => {
    const battle = party(edition);
    const a = fighterIn(battle, 'a');
    expect(isInspired(battle, a)).toBe(false);
    expect([inspire(battle, a), inspire(battle, a)]).toEqual([true, false]);
    expect(a.effects.map(({ name }) => name)).toEqual([INSPIRATION[edition]]);
    spendInspiration(battle, a);
    expect([isInspired(battle, a), a.effects, a.used]).toEqual([false, [], {}]);
  });

  it('goes on after the fight it was given in', () => {
    const battle = party(edition);
    const a = fighterIn(battle, 'a');
    inspire(battle, a);
    clearAfterFight([a]);
    expect(isInspired(battle, a)).toBe(true);
  });

  it('is given to one who lacks it with nobody asked anything', () => {
    const { asked, done, battle } = askedThrough(
      () => party(edition),
      (at) => reward(at, fighterIn(at, 'b'), at.fighters)?.id,
      rolls()
    );
    expect([asked, done, inspiredOf(battle)]).toEqual([[], 'b', ['b']]);
  });
});

describe('inspiration given to one who has it already', () => {
  /** Rewards the first of the party, who has it, once whatever else is so was set. */
  const rewarded = (edition: RulesEdition, picks: string[] = [], set: (battle: Battle) => void = () => undefined) =>
    askedThrough(
      () => {
        const battle = party(edition, INSPIRED);
        if (edition === '5.1') inspire(battle, fighterIn(battle, 'a'));
        set(battle);
        return battle;
      },
      (battle) => reward(battle, fighterIn(battle, 'a'), battle.fighters)?.id,
      rolls(),
      picks
    );

  it('goes to whom of the others that lack it that one picks by the newer rules', () => {
    const { asked, done, battle } = rewarded('5.2.1', ['c']);
    expect(asked).toMatchObject([{ who: 'a', about: { is: 'gives', who: 'a', name: 'Heroic Inspiration' } }]);
    expect(asked[0].options.map(({ id, who }: AskOption) => [id, who])).toEqual([
      ['b', 'b'],
      ['c', 'c'],
    ]);
    expect([done, inspiredOf(battle)]).toEqual(['c', ['a', 'c']]);
  });

  it('goes to nobody where that one would rather not, or all have it, or lie dead', () => {
    const kept = rewarded('5.2.1', [PASS]);
    expect([kept.done, inspiredOf(kept.battle)]).toEqual([undefined, ['a']]);
    const nobody = rewarded('5.2.1', [], (battle) => {
      inspire(battle, fighterIn(battle, 'b'));
      fighterIn(battle, 'c').dead = true;
    });
    expect([nobody.asked, nobody.done]).toEqual([[], undefined]);
  });

  it('goes to the first who lacks it from one left to itself', () => {
    const battle = party('5.2.1', INSPIRED);
    expect(reward(battle, fighterIn(battle, 'a'), battle.fighters)?.id).toBe('b');
  });

  it('comes to nothing by the older ones', () => {
    const { asked, done, battle } = rewarded('5.1');
    expect([asked, done, inspiredOf(battle)]).toEqual([[], undefined, ['a']]);
  });
});

describe('inspiration one has of itself', () => {
  it('comes back by being given it, once it is spent', () => {
    const battle = party('5.2.1', INSPIRED);
    const a = fighterIn(battle, 'a');
    expect(isInspired(battle, a)).toBe(true);
    spendInspiration(battle, a);
    expect([isInspired(battle, a), a.used]).toEqual([false, { 'Heroic Inspiration': 1 }]);
    expect(reward(battle, a, battle.fighters)).toBe(a);
    expect([isInspired(battle, a), a.used, a.effects]).toEqual([true, {}, []]);
  });
});

describe('one’s own inspiration given up to another', () => {
  const handed = (
    edition: RulesEdition,
    set: (a: Fighter, b: Fighter, battle: Battle) => void
  ): [boolean, string[]] => {
    const battle = party(edition);
    const [a, b] = ['a', 'b'].map((id) => fighterIn(battle, id));
    set(a, b, battle);
    return [giveUp(battle, a, b), inspiredOf(battle)];
  };

  it('is had by that one from then on, by the older rules alone', () => {
    const given = (a: Fighter, _: Fighter, battle: Battle) => void inspire(battle, a);
    expect(handed('5.1', given)).toEqual([true, ['b']]);
    expect(handed('5.2.1', given)).toEqual([false, ['a']]);
  });

  it('is kept where there is none to give, or that one has it, or lies dead', () => {
    expect(handed('5.1', () => undefined)).toEqual([false, []]);
    expect(handed('5.1', (a, b, battle) => [a, b].forEach((one) => inspire(battle, one)))).toEqual([false, ['a', 'b']]);
    const dead = handed('5.1', (a, b, battle) => {
      inspire(battle, a);
      b.dead = true;
    });
    expect(dead).toEqual([false, ['a']]);
  });
});
