import { PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { bring, die } from '@axe/domain/rules5e/harm';
import { endHaunting, freeSouls, hauntSleepers } from '@axe/domain/rules5e/haunting';
import { raises } from '@axe/domain/rules5e/raising';
import { restLong } from '@axe/domain/rules5e/resting';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { battleOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const EDITIONS = ['5.1', '5.2.1'] as const;
const NAME = 'Nightmare Haunting';

type Placed = Parameters<typeof battleOf>[0][number];

const hagOf = (edition: RulesEdition): Creature => rulesShelf(edition).monster('night-hag')!;
const asleep = (over: Partial<Creature> = {}, id = 'one'): Placed => [id, dummy({ hp: 20, ...over }), 9, 9];
const about = (battle: Battle): Fighter[] => battle.fighters.filter(({ id }) => id.startsWith('hag'));
const slept = (battle: Battle): Fighter[] => battle.fighters.filter(({ id }) => !id.startsWith('hag'));
const named = (beats: readonly Beat[], is: Beat['is']): Beat[] => beats.filter((beat) => beat.is === is);
const haunted = (beats: readonly Beat[]): string[] =>
  beats.flatMap((beat) => (beat.is === 'haunted' ? [beat.who] : []));

/** A night with one hag about, and those who lie down to it. */
function nightOf(edition: RulesEdition, others: readonly Placed[], hag = hagOf(edition)): Battle {
  return battleOf([['hag', hag, 4, 5], ...others], { edition });
}

/** What the hags about do as those lie down, with a save against it failed where the newer rules ask for one. */
const haunt = (battle: Battle, draw: Draw = rolls([2, 20], [7, 10])): Beat[] =>
  hauntSleepers(battle, slept(battle), about(battle), draw);

const wake = (battle: Battle, draw: Draw = rolls([4, 6], [4, 6], [4, 6])): Beat[] =>
  endHaunting(battle, slept(battle), about(battle), draw);

describe('a night hag haunting those who sleep', () => {
  it('takes some of the most hit points of one by the older rules, which only magic gives back', () => {
    const battle = nightOf('5.1', [asleep()]);
    const one = fighterIn(battle, 'one');
    expect(haunt(battle, rolls([7, 10]))).toEqual([
      { is: 'haunted', who: 'one', by: 'hag', name: NAME },
      expect.objectContaining({ is: 'sapped', who: 'one', amount: 7, maxHp: 13 }),
    ]);
    one.hp = 5;
    restLong(one, '5.1');
    expect(one.hp).toBe(5);
    expect(wake(battle)).toEqual([]);
    restLong(one, '5.1');
    expect([one.hp, one.maxHp]).toEqual([13, 13]);
  });

  it('has one dream by the newer rules that fails a save, and hurts it as it wakes', () => {
    const battle = nightOf('5.2.1', [asleep()]);
    const one = fighterIn(battle, 'one');
    const [save, dreams, ...more] = haunt(battle);
    expect([save, dreams, more]).toMatchObject([
      { is: 'save', who: 'one', ability: 'wis', dc: 14, made: false },
      { is: 'haunted', who: 'one', by: 'hag', name: NAME },
      [],
    ]);
    expect([one.hp, one.maxHp]).toEqual([20, 20]);
    one.hp = 18;
    restLong(one, '5.2.1');
    expect(one.hp).toBe(18);
    expect(named(wake(battle), 'hurt')).toMatchObject([{ who: 'one', amount: 12, parts: [{ type: 'psychic' }] }]);
    expect([one.hp, one.maxHp, one.effects.some(({ noRest }) => noRest !== undefined)]).toEqual([6, 8, false]);
    expect(wake(battle)).toEqual([]);
    restLong(one, '5.2.1');
    expect(one.hp).toBe(20);
  });

  it('does nothing by the newer rules to one that makes the save', () => {
    const battle = nightOf('5.2.1', [asleep()]);
    expect(haunt(battle, rolls([20, 20])).map(({ is }) => is)).toEqual(['save']);
    expect([fighterIn(battle, 'one').effects, wake(battle)]).toEqual([[], []]);
  });

  it('comes at humanoids alone by the older rules, and at any that sleep by the newer', () => {
    const comesAt = (edition: RulesEdition, over: Partial<Creature>): number =>
      haunted(haunt(nightOf(edition, [asleep(over)]))).length;
    const trance = { traits: [{ name: 'Trance', text: 'Does not sleep.' }] };
    expect(
      EDITIONS.map((edition) => [{}, { type: 'beast' as const }, trance].map((over) => comesAt(edition, over)))
    ).toEqual([
      [1, 0, 0],
      [1, 1, 0],
    ]);
    expect(haunt(nightOf('5.1', [asleep()], rulesShelf('5.1').monster('green-hag')!))).toEqual([]);
  });

  it.each(EDITIONS)('is kept off by what wards from fiends or from what would have the soul (%s)', (edition) => {
    for (const boon of [{ wardedFrom: ['fiend' as const] }, { wardedFrom: ['undead' as const] }]) {
      const battle = nightOf(edition, [asleep()]);
      fighterIn(battle, 'one').effects.push({ name: 'x', from: 'one', boon });
      expect([boon, haunted(haunt(battle)).length]).toEqual([boon, boon.wardedFrom[0] === 'fiend' ? 0 : 1]);
    }
    const spelled = nightOf(edition, [asleep()]);
    fighterIn(spelled, 'one').effects.push({ name: 'protection-from-evil-and-good', from: 'one', boon: {} });
    expect(haunted(haunt(spelled))).toEqual([]);
  });

  it.each(EDITIONS)(
    'is done by each hag to another where there is another, and by none that can do nothing (%s)',
    (edition) => {
      const draw = (): Draw =>
        rolls(
          ...(edition === '5.1'
            ? ([
                [1, 10],
                [1, 10],
              ] as const)
            : ([
                [2, 20],
                [2, 20],
              ] as const))
        );
      const troubled = (...others: Placed[]): string[] =>
        haunted(haunt(nightOf(edition, [['hag2', hagOf(edition), 1, 1], ...others]), draw()));
      expect(troubled(asleep(), asleep({ hp: 15 }, 'two'))).toEqual(['two', 'one']);
      expect(troubled(asleep())).toEqual(['one', 'one']);
      const battle = nightOf(edition, [asleep()]);
      bring(battle, fighterIn(battle, 'hag'), { is: 'stunned' }, { name: 'x', by: 'one' });
      expect(haunt(battle)).toEqual([]);
    }
  );

  it.each(EDITIONS)('takes a way to the ethereal plane (%s)', (edition) => {
    const hag = hagOf(edition);
    const stays = {
      ...hag,
      actions: hag.actions?.filter(({ name }) => name === NAME),
      traits: hag.traits?.filter(({ kind }) => kind !== 'spells'),
    };
    expect(haunt(nightOf(edition, [asleep()], stays))).toEqual([]);
  });

  it('is not done by the newer rules once its soul bag is broken', () => {
    const battle = nightOf('5.2.1', [asleep()]);
    fighterIn(battle, 'hag').things = { 'Soul Bag': [0] };
    expect(haunt(battle)).toEqual([]);
  });

  it('lets a seat that has the hag pick whom it comes at, or nobody', () => {
    const make = (): Battle => {
      const battle = nightOf('5.1', [asleep(), asleep({ hp: 15 }, 'two')]);
      fighterIn(battle, 'hag').side = 'party';
      return battle;
    };
    const picked = (pick: string) => askedThrough(make, haunt, rolls([1, 10]), [pick]);
    const { asked, done } = picked('one');
    expect(asked).toMatchObject([
      { about: { is: 'haunts', who: 'hag' }, who: 'hag', options: [{ id: 'two' }, { id: 'one' }] },
    ]);
    expect([haunted(done), haunted(picked(PASS).done)]).toEqual([['one'], []]);
  });
});

describe('a soul a night hag keeps', () => {
  const revivify = (edition: RulesEdition) => rulesShelf(edition).spellOf('raise-dead')!;
  /** A night one of so few hit points does not live through. */
  const lastNight = (
    edition: RulesEdition,
    over: Partial<Creature> = {}
  ): { battle: Battle; one: Fighter; beats: Beat[] } => {
    const battle = nightOf(edition, [asleep({ hp: 6, ...over })]);
    const beats = [...haunt(battle, rolls(...(edition === '5.1' ? ([[7, 10]] as const) : ([[2, 20]] as const))))];
    beats.push(...wake(battle));
    const one = fighterIn(battle, 'one');
    if (!one.dead) beats.push(...die(battle, one, rolls()));
    return { battle, one, beats };
  };

  it('is that of an evil one alone by the older rules', () => {
    const kept = (alignment: string) => lastNight('5.1', { alignment }).one;
    expect(kept('neutral evil').soulKept).toEqual({ by: 'hag', in: 'Soul Bag' });
    expect([kept('neutral good').dead, kept('neutral good').soulKept]).toEqual([true, undefined]);
  });

  it('is that of any one that dies of it by the newer rules', () => {
    const { one, beats } = lastNight('5.2.1', { alignment: 'neutral good' });
    expect([one.dead, one.soulKept]).toEqual([true, { by: 'hag', in: 'Soul Bag' }]);
    expect(named(beats, 'soulKept')).toEqual([{ is: 'soulKept', who: 'one', by: 'hag', name: 'Soul Bag', on: true }]);
  });

  it.each(EDITIONS)('keeps that one from being raised till it is let go by the hag dying (%s)', (edition) => {
    const { battle, one } = lastNight(edition, { alignment: 'chaotic evil' });
    expect(raises(battle, revivify(edition), one)).toBe(false);
    expect(freeSouls(battle)).toEqual([]);
    die(battle, fighterIn(battle, 'hag'), rolls());
    expect(named(settleStanding(battle, rolls()), 'soulKept')).toMatchObject([{ who: 'one', on: false }]);
    expect([one.soulKept, raises(battle, revivify(edition), one)]).toEqual([undefined, true]);
  });

  it('is let go as the bag is broken', () => {
    const { battle, one } = lastNight('5.2.1');
    fighterIn(battle, 'hag').things = { 'Soul Bag': [0] };
    expect(freeSouls(battle)).toMatchObject([{ is: 'soulKept', who: 'one', on: false }]);
    expect(one.soulKept).toBeUndefined();
  });
});
