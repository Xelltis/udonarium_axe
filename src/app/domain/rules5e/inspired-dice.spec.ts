import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { AskAbout } from '@axe/domain/rules5e/asking';
import type { Battle, Beat } from '@axe/domain/rules5e/battle';
import { rollDeathSave, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { strike } from '@axe/domain/rules5e/blows';
import type { DamageThrown } from '@axe/domain/rules5e/harm';
import { bring } from '@axe/domain/rules5e/harm';
import { INSPIRATION, inspire, isInspired } from '@axe/domain/rules5e/inspiration';
import { rolledInspired, throwFor } from '@axe/domain/rules5e/inspired-dice';
import type { AttackAction, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { NOT_AGAIN } from '@axe/domain/rules5e/standing-answers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dealtTo, dummy, fighterIn, rolls } from '@axe/testing/rules5e-fights';

const HIT: [number, number] = [15, 20];
const club = (dummy().actions ?? [])[0] as AttackAction;

/** One of the party with inspiration, or with none, beside a foe. */
function fight(edition: RulesEdition, isGiven = true, set: (battle: Battle) => void = () => undefined): Battle {
  const battle = battleOf(
    [
      ['a', dummy(), 1, 1],
      ['foe', dummy({ hp: 200 }), 2, 1],
    ],
    { edition }
  );
  if (isGiven) inspire(battle, fighterIn(battle, 'a'));
  set(battle);
  return battle;
}
const has = (battle: Battle): boolean => isInspired(battle, fighterIn(battle, 'a'));
const strikes = (battle: Battle, draw: Draw): Beat[] =>
  strike(battle, fighterIn(battle, 'a'), club, fighterIn(battle, 'foe'), draw);
const thrown = (sides: number, ...faces: number[]): DamageThrown => ({
  faces,
  sides,
  plus: 0,
  total: faces.reduce((sum, one) => sum + one, 0),
});

describe('a die one has come up rolled again by the newer rules', () => {
  const by = INSPIRATION['5.2.1'];

  it('is one of the damage it deals, asked about as they have come up', () => {
    const { asked, done, battle } = askedThrough(() => fight('5.2.1'), strikes, rolls(HIT, [2, 6], [6, 6]), ['d6/2']);
    const about = { is: 'damage', who: 'a', at: 'foe', name: 'Club', faces: [2] };
    expect(asked).toMatchObject([{ about, options: [{ id: 'd6/2', name: by, dice: 'd6', face: 2 }, NOT_AGAIN] }]);
    expect(dealtTo(done, 'foe')).toEqual({ bludgeoning: 8 });
    expect(done).toContainEqual({ is: 'rerolls', who: 'a', by, sides: 6, from: 2, to: 6 });
    expect(has(battle)).toBe(false);
  });

  it('stands as it came up where that is as they would have it', () => {
    const { done, battle } = askedThrough(() => fight('5.2.1'), strikes, rolls(HIT, [2, 6], [6, 6]));
    expect([dealtTo(done, 'foe'), has(battle)]).toEqual([{ bludgeoning: 4 }, true]);
  });

  it.each([
    ['of one who has none', '5.2.1', false, [2, 6]],
    ['that cannot come up better', '5.2.1', true, [6, 6]],
    ['by the older rules', '5.1', true, [2, 6]],
  ] as const)('is nothing to ask about %s', (_, edition, isGiven, face) => {
    const { asked } = askedThrough(() => fight(edition, isGiven), strikes, rolls(HIT, [...face]));
    expect(asked.filter(({ about }) => about.is === 'damage')).toEqual([]);
  });

  it('is asked about no more in the fight once they say so', () => {
    const twice = (battle: Battle, draw: Draw) => [strikes(battle, draw), strikes(battle, draw)];
    const dice = rolls(HIT, [2, 6], HIT, [2, 6]);
    expect(askedThrough(() => fight('5.2.1'), twice, dice).asked).toHaveLength(2);
    const told = askedThrough(() => fight('5.2.1'), twice, rolls(HIT, [2, 6], HIT, [2, 6]), [NOT_AGAIN.id]);
    expect([told.asked.length, has(told.battle)]).toEqual([1, true]);
  });

  it('is kept by one left to itself', () => {
    const battle = fight('5.2.1');
    strikes(battle, rolls(HIT, [1, 6], [6, 6]));
    expect(has(battle)).toBe(true);
  });

  /** What there is to pick of some dice, and what they come to with the first of that picked. */
  function first(throws: readonly DamageThrown[], low = false) {
    const through = (picks: string[]) =>
      askedThrough(
        () => fight('5.2.1'),
        (battle, draw) => rolledInspired(battle, fighterIn(battle, 'a'), throws, { is: 'dice', low }, draw).throws,
        rolls([4, 8]),
        picks
      );
    const ids = through([]).asked[0].options.map(({ id }) => id);
    return { ids, done: through([ids[0]]).done };
  }

  it('is the one furthest from its best to begin with, one of each kind that show the same', () => {
    const { ids, done } = first([thrown(6, 2, 2, 6, 5), thrown(8, 1, 8)]);
    expect(ids).toEqual(['d8/1', 'd6/2', 'd6/5', NOT_AGAIN.id]);
    expect(done).toEqual([thrown(6, 2, 2, 6, 5), thrown(8, 4, 8)]);
  });

  it('is one that came up high where they are the better off for less', () => {
    const { ids, done } = first([thrown(8, 1, 7, 3)], true);
    expect(ids).toEqual(['d8/7', 'd8/3', NOT_AGAIN.id]);
    expect(done).toEqual([thrown(8, 1, 4, 3)]);
  });

  it('is told by what the dice are for, where they are no damage', () => {
    const beats: Beat[] = [];
    const { asked, done } = askedThrough(
      () => fight('5.2.1'),
      (battle, draw) => throwFor(battle, fighterIn(battle, 'a'), '2d4', 'potion', draw, (beat) => beats.push(beat)),
      rolls([1, 4], [2, 4], [4, 4]),
      ['d4/1']
    );
    expect(asked[0].about).toEqual({ is: 'dice', who: 'a', name: 'potion', faces: [1, 2], total: 3 });
    expect([done.faces, done.total, beats.at(-1)]).toEqual([
      [4, 2],
      6,
      { is: 'rerolls', who: 'a', by, sides: 4, from: 1, to: 4 },
    ]);
  });
});

describe('advantage one spends its inspiration on by the older rules', () => {
  const by = INSPIRATION['5.1'];
  const rollOf = (beats: readonly Beat[]) => beats.flatMap((one) => (one.is === 'attack' ? [one.roll] : []))[0];

  it('is asked about before an attack is rolled, and told with it', () => {
    const { asked, done, battle } = askedThrough(() => fight('5.1'), strikes, rolls([3, 20], [15, 20]), [by]);
    const about: AskAbout = { is: 'attack', who: 'a', at: 'foe', name: 'Club' };
    expect(asked[0]).toMatchObject({ who: 'a', about, options: [{ id: by, name: by, eases: true }, NOT_AGAIN] });
    expect(asked[0].about.faces).toBeUndefined();
    expect(rollOf(done)).toMatchObject({ mode: 'advantage', faces: [3, 15], aids: [{ by, eased: true }] });
    expect(has(battle)).toBe(false);
  });

  it('leaves the roll be where they would rather keep it', () => {
    const { done, battle } = askedThrough(() => fight('5.1'), strikes, rolls([3, 20], [15, 20]));
    expect(rollOf(done)).toMatchObject({ mode: 'plain', faces: [3] });
    expect([rollOf(done)?.aids, has(battle)]).toEqual([undefined, true]);
  });

  const down = (battle: Battle): void =>
    void bring(battle, fighterIn(battle, 'foe'), { is: 'prone' }, { name: 'x', by: 'a' });
  const poisoned = (battle: Battle): void =>
    void bring(battle, fighterIn(battle, 'a'), { is: 'poisoned' }, { name: 'x', by: 'foe' });

  it('is not asked about where the roll has a reason for that already, and only makes up for a disadvantage', () => {
    expect(askedThrough(() => fight('5.1', true, down), strikes, rolls(HIT, HIT)).asked).toEqual([]);
    const made = askedThrough(() => fight('5.1', true, poisoned), strikes, rolls(HIT), [by]);
    expect(rollOf(made.done)).toMatchObject({ mode: 'plain', aids: [{ by }] });
    const both = (battle: Battle): void => [down, poisoned].forEach((lay) => lay(battle));
    expect(askedThrough(() => fight('5.1', true, both), strikes, rolls(HIT)).asked).toEqual([]);
  });

  it('is asked about by nobody of the newer rules, nor who has none', () => {
    for (const make of [() => fight('5.2.1'), () => fight('5.1', false)])
      expect(askedThrough(make, strikes, rolls(HIT, [6, 6])).asked).toEqual([]);
  });

  const saves = (battle: Battle, draw: Draw, more: object = {}) =>
    rollSave(battle, fighterIn(battle, 'a'), 'dex', 12, { name: 'fireball', by: 'foe', ...more }, draw);

  it('is asked about before a save, and spent by one left to itself on a grave one alone', () => {
    const { asked, done } = askedThrough(() => fight('5.1'), saves, rolls([3, 20], [15, 20]), [by]);
    expect(asked[0].about).toEqual({ is: 'save', who: 'a', at: 'foe', name: 'fireball', ability: 'dex' });
    expect(done).toMatchObject({ made: true, beat: { roll: { mode: 'advantage', aids: [{ by }] } } });
    const [light, grave] = [fight('5.1'), fight('5.1')];
    saves(light, rolls([3, 20]));
    saves(grave, rolls([3, 20], [15, 20]), { grave: true });
    expect([has(light), has(grave)]).toEqual([true, false]);
  });

  it('is not asked about for a save that is made or lost whatever comes up', () => {
    expect(
      askedThrough(
        () => fight('5.1'),
        (at, draw) => saves(at, draw, { sureFor: 'medium' }),
        rolls()
      ).asked
    ).toEqual([]);
    const stunned = (battle: Battle): void =>
      void bring(battle, fighterIn(battle, 'a'), { is: 'stunned' }, { name: 'x', by: 'foe' });
    expect(askedThrough(() => fight('5.1', true, stunned), saves, rolls()).asked).toEqual([]);
  });

  it('is asked about before a check, and before a save against dying, on which one left to itself spends it', () => {
    const checks = (battle: Battle, draw: Draw) =>
      rollCheck(battle, fighterIn(battle, 'a'), { ability: 'wis', skill: 'perception', dc: 15 }, draw);
    const checked = askedThrough(() => fight('5.1'), checks, rolls([3, 20], [15, 20]), [by]);
    expect(checked.asked[0].about).toEqual({ is: 'check', who: 'a', ability: 'wis', skill: 'perception' });
    expect(checked.done).toMatchObject({ mode: 'advantage', total: 15, aids: [{ by }] });

    const dying = (battle: Battle, draw: Draw) => rollDeathSave(battle, fighterIn(battle, 'a'), draw);
    const died = askedThrough(() => fight('5.1'), dying, rolls([3, 20], [15, 20]), [by]);
    expect(died.asked[0].about).toEqual({ is: 'death', who: 'a' });
    expect(died.done.roll).toMatchObject({ mode: 'advantage', aids: [{ by }] });
    const alone = fight('5.1');
    expect(dying(alone, rolls([3, 20], [15, 20])).roll.mode).toBe('advantage');
    expect(has(alone)).toBe(false);
  });
});
