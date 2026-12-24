import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { freshTurn } from '@axe/domain/rules5e/battle';
import { mayDoAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { die } from '@axe/domain/rules5e/harm';
import { withGear } from '@axe/domain/rules5e/magic-items';
import { withPact } from '@axe/domain/rules5e/pact-arms';
import { strainPact } from '@axe/domain/rules5e/pact-bond';
import type { Creature, RulesEdition } from '@axe/domain/rules5e/rules-data';
import { type Faced, facing, handDoes, heroOf } from '@axe/testing/rules5e-adventurers';
import { askedThrough } from '@axe/testing/rules5e-asks';
import { dealtTo, rolls } from '@axe/testing/rules5e-fights';
import { blowOf } from '@axe/testing/rules5e-weapons';
import { describe, expect, it } from 'vitest';

const NEWER = '5.2.1';
const OLDER = '5.1';
const EDITIONS: readonly RulesEdition[] = [NEWER, OLDER];
const DEED = 'Pact of the Blade';
const SWORD = 'weapon-1/Longsword';
const HITS = [15, 20] as const;

/** A warlock of a pact with a weapon, taught what else is said, with something magic on them. */
function bladed(edition: RulesEdition, level = 5, picks: ClassPicks = {}, gear: readonly string[] = []): Creature {
  const pact: ClassPicks = edition === NEWER ? { 'invocation@1.1': 'pact-of-the-blade' } : { 'pact-boon': 'blade' };
  return withGear(heroOf('warlock', level, edition, { ...pact, ...picks }), gear, edition);
}

/** Their turn beside a foe, where they are the ones asked; and what came of what was done with that. */
function forged(me: Creature, edition: RulesEdition, pick: string, ready?: (faced: Faced) => void) {
  let faced!: Faced;
  const through = askedThrough(
    () => {
      faced = facing(me, edition);
      faced.battle.turn = 'me';
      ready?.(faced);
      return faced.battle;
    },
    () => handDoes(faced.battle, faced.me, DEED),
    rolls(),
    [pick]
  );
  faced.battle.asking = undefined;
  return { ...faced, beats: through.done, asked: through.asked };
}

const strikes = ({ battle, me }: { battle: Battle; me: Fighter }, name: string): Beat[] => {
  me.spent = freshTurn();
  return handDoes(battle, me, name, { targets: ['foe'] }, rolls(HITS, HITS));
};
const offers = (battle: Battle, me: Fighter, name: string): boolean =>
  handUsesOf(battle, me).some((use) => use.name === name && use.isReady);
const lies = ({ battle, me }: { battle: Battle; me: Fighter }, name: string, at: number): void => {
  me.grip = [];
  battle.dropped = [{ who: 'me', name, at }];
};

describe.each(EDITIONS)('the weapon of a pact, by the %s rules', (edition) => {
  const isNewer = edition === NEWER;
  const USUAL = isNewer ? 'Pact Longsword' : 'Pact Rapier';

  it('is one of the tables, sure in the hand of its warlock and magical', () => {
    const me = bladed(edition);
    const blade = blowOf(me, USUAL);
    expect([blade.arm, blade.magical]).toEqual([isNewer ? 'longsword' : 'rapier', true]);
    const { skill, str, dex } = me.arms!;
    expect(blade.bonus).toBe((isNewer ? str : dex) + skill);
    const { actions = [] } = heroOf('warlock', 5, edition, isNewer ? {} : { 'pact-boon': 'tome' });
    expect(actions.some(({ name }) => name === USUAL)).toBe(false);
  });

  it('is struck with by charisma, for harm of other kinds, by the newer rules alone', () => {
    const faced = facing(bladed(edition), edition);
    faced.battle.turn = 'me';
    const struck = strikes(faced, USUAL).find((beat) => beat.is === 'attack');
    const { scores, arms } = faced.me.creature;
    const by = Math.floor((scores[isNewer ? 5 : 1] - 10) / 2);
    expect(struck?.is === 'attack' && struck.roll.bonus).toBe(by + arms!.skill);
  });

  it('comes to hand in whatever form is asked for, in place of the one there was', () => {
    const { me, battle, beats, asked } = forged(bladed(edition), edition, 'greatsword');
    expect(asked[0].options.length).toBeGreaterThan(20);
    expect(asked[0].options.map(({ id }) => id)).not.toContain('longbow');
    expect(beats).toContainEqual({ is: 'bonds', who: 'me', name: 'Pact Greatsword', as: 'made' });
    expect([me.grip?.[0], me.pact]).toEqual(['Pact Greatsword', { of: 'greatsword' }]);
    expect([offers(battle, me, USUAL), blowOf(me.creature, 'Pact Greatsword').hit?.damage?.[0].dice]).toEqual([
      false,
      expect.stringMatching(/^2d6/),
    ]);
    expect(me.spent[isNewer ? 'bonus' : 'action']).toBe(true);
    const anew = withPact(bladed(edition), me.pact);
    expect(anew.actions?.map(({ name }) => name)).toEqual(me.creature.actions?.map(({ name }) => name));
  });

  it('is gone once it has been more than a step away for a minute, and may be made again', () => {
    const faced = facing(bladed(edition), edition);
    const { battle, me } = faced;
    battle.turn = 'me';
    lies(faced, USUAL, me.at + 1);
    expect([strainPact(battle, me, 20), me.pact]).toEqual([[], undefined]);
    lies(faced, USUAL, me.at + 4);
    expect([strainPact(battle, me, 9), me.pact]).toEqual([[], { apart: 9 }]);
    expect(strainPact(battle, me, 1)).toEqual([{ is: 'bonds', who: 'me', name: USUAL, as: 'gone' }]);
    expect([battle.dropped, me.pact?.gone, offers(battle, me, USUAL)]).toEqual([[], true, false]);
    handDoes(battle, me, DEED);
    expect([me.grip?.[0], me.pact]).toEqual([USUAL, { of: isNewer ? 'longsword' : 'rapier' }]);
  });

  it('is gone as its warlock dies', () => {
    const { battle, me } = facing(bladed(edition), edition);
    die(battle, me, rolls());
    expect([me.pact, me.creature.actions?.some(({ name }) => name === USUAL)]).toEqual([{ gone: true }, false]);
  });

  it('is struck with twice in one action by one taught that', () => {
    const me = bladed(edition, 5, { 'invocation@5.1': 'thirsting-blade' });
    const steps = (creature: Creature): unknown =>
      creature.actions?.flatMap((one) => (one.kind === 'multi' ? one.steps : []));
    expect(steps(me)).toEqual([{ times: 2, of: ['Pact Blade', USUAL] }]);
    const { me: now } = forged(me, edition, 'glaive');
    expect(steps(now.creature)).toEqual([{ times: 2, of: ['Pact Blade', 'Pact Glaive'] }]);
  });
});

describe('a magic weapon bound by a pact', () => {
  it('is bound with a bonus action by the newer rules, and struck with by charisma from then on', () => {
    const me = bladed(NEWER, 5, {}, [SWORD]);
    const before = blowOf(me, 'weapon-1 Longsword').bonus;
    const faced = forged(me, NEWER, SWORD);
    expect(faced.beats).toContainEqual({ is: 'bonds', who: 'me', name: 'weapon-1 Longsword', as: 'bound' });
    expect(faced.me.pact).toEqual({ item: SWORD });
    expect(offers(faced.battle, faced.me, 'Pact Longsword')).toBe(false);
    const { skill } = me.arms!;
    expect(blowOf(faced.me.creature, 'weapon-1 Longsword').bonus).toBe(before + skill);
    const struck = strikes(faced, 'weapon-1 Longsword').find((beat) => beat.is === 'attack');
    const charisma = Math.floor((me.scores[5] - 10) / 2);
    expect(struck?.is === 'attack' && struck.roll.bonus).toBe(charisma + skill + 1);
  });

  it('stays what it is as the bond with it ends, by the newer rules', () => {
    const faced = forged(bladed(NEWER, 5, {}, [SWORD]), NEWER, SWORD);
    const { battle, me } = faced;
    lies(faced, 'weapon-1 Longsword', me.at + 4);
    expect(strainPact(battle, me, 10)).toEqual([{ is: 'bonds', who: 'me', name: 'weapon-1 Longsword', as: 'broken' }]);
    expect([battle.dropped, me.pact]).toEqual([
      [{ who: 'me', name: 'weapon-1 Longsword', at: me.at + 4 }],
      { gone: true },
    ]);
  });

  it('is bound by an hour of ritual by the older rules, sent away, and back in hand as the pact weapon is made', () => {
    const { battle, me } = facing(bladed(OLDER, 5, {}, [SWORD]), OLDER);
    battle.leisure = true;
    const use = (name: string) => handUsesOf(battle, me).find((one) => one.name === name && one.isReady);
    const bind = use('Bind a Magic Weapon')!;
    expect([mayDoAside(battle, me, { key: bind.key }), secondsAside(battle, me, bind.key)]).toEqual([true, 3600]);
    handDoes(battle, me, 'Bind a Magic Weapon');
    expect(me.pact).toEqual({ item: SWORD });
    battle.leisure = undefined;
    battle.turn = 'me';
    me.spent = freshTurn();
    handDoes(battle, me, 'Dismiss Pact Weapon');
    expect([me.pact, offers(battle, me, 'weapon-1 Longsword'), me.spent.action]).toEqual([
      { item: SWORD, gone: true },
      false,
      undefined,
    ]);
    handDoes(battle, me, DEED);
    expect([me.pact, me.grip?.[0]]).toEqual([{ item: SWORD }, 'weapon-1 Longsword']);
    me.spent = freshTurn();
    expect(use('Break the Bond')).toBeUndefined();
    battle.leisure = true;
    expect(use('Break the Bond')).toBeDefined();
  });
});

it('drinks life with the weapon of its pact alone by the older rules', () => {
  const me = bladed(OLDER, 12, { 'invocation@12.1': 'lifedrinker' });
  const faced = facing(me, OLDER);
  faced.battle.turn = 'me';
  const charisma = Math.floor((me.scores[5] - 10) / 2);
  const drained = (name: string): number | undefined => dealtTo(strikes(faced, name), 'foe')['necrotic'];
  expect(drained('Pact Rapier')).toBe(charisma);
  const other = me.actions?.find((one) => one.kind === 'attack' && one.name !== 'Pact Rapier' && one.to !== 'ranged');
  if (other) expect(drained(other.name)).toBeUndefined();
});
