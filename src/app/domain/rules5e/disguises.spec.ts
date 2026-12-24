import { type Battle, type Beat, type EffectOn, type Fighter, freshTurn } from '@axe/domain/rules5e/battle';
import { takesHoldOf } from '@axe/domain/rules5e/blows';
import { seesTrueForm } from '@axe/domain/rules5e/conditions';
import { handUsesOf } from '@axe/domain/rules5e/hand';
import { grant } from '@axe/domain/rules5e/harm';
import { isTakenForAnother, study, toStudy } from '@axe/domain/rules5e/mere-images';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { perform, usesOf } from '@axe/domain/rules5e/uses';
import { battleOf, casterOf, dummy, fighterIn, rolls, rulesShelf } from '@axe/testing/rules5e-fights';

const monster = (edition: RulesEdition, id: string) => rulesShelf(edition).monster(id);
const EDITIONS = ['5.1', '5.2.1'] as const;

/** Somebody disguised three cells from one that may look into it, with a friend of that one beside it. */
function met(edition: RulesEdition, id: string) {
  const battle: Battle = battleOf(
    [
      ['foe', monster(edition, id), 5, 5],
      ['hero', dummy({ type: 'humanoid', scores: [10, 10, 10, 14, 10, 10] }), 8, 5],
      ['friend', dummy({ type: 'humanoid' }), 9, 5],
    ],
    { edition }
  );
  const [hag, hero, friend] = ['foe', 'hero', 'friend'].map((one) => fighterIn(battle, one));
  return { battle, hag, hero, friend };
}

/** Has one cast the spell it looks like another by, or do as much without one. */
function disguise(battle: Battle, who: Fighter): Beat[] {
  const use = usesOf(battle, who, 'action').find(
    ({ action, cast }) => cast?.spell.id === 'disguise-self' || action.name === 'Illusory Appearance'
  )!;
  return perform(battle, who, use, {}, rolls());
}
const maskOf = ({ effects }: Fighter): EffectOn | undefined => effects.find(({ boon }) => boon?.disguised);

describe('looking like somebody else', () => {
  it.each([
    ['5.1', 'sea-hag', 16, undefined],
    ['5.1', 'green-hag', 20, undefined],
    ['5.2.1', 'sea-hag', 13, 14400],
    ['5.2.1', 'green-hag', 12, 14400],
    ['5.2.1', 'rakshasa', 18, 600],
    ['5.2.1', 'lamia', 13, 600],
  ] as const)('is so hard to see through and lasts so long, by %s for a %s', (edition, id, dc, turns) => {
    const { battle, hag } = met(edition, id);
    disguise(battle, hag);
    expect(maskOf(hag)?.boon?.disguised).toEqual({ dc });
    expect(maskOf(hag)?.turns).toBe(turns);
  });

  it.each(EDITIONS)('is as hard to see through as the save of whoever casts it, by %s', (edition) => {
    const battle = battleOf([['a', casterOf({ 'disguise-self': 1 }), 5, 5]], { edition });
    const a = fighterIn(battle, 'a');
    const [use] = usesOf(battle, a, 'action').filter(({ cast }) => cast?.spell.id === 'disguise-self');
    perform(battle, a, use, {}, rolls());
    expect(maskOf(a)?.boon?.disguised).toEqual({ dc: 13 });
  });

  it.each(EDITIONS)('keeps the true form of a sea hag from those that would dread it, by %s', (edition) => {
    const { battle, hag, hero } = met(edition, 'sea-hag');
    const dread = hag.creature.traits!.find(({ name }) => /Appearance/.test(name))!;
    expect(takesHoldOf(battle, hag, hero, dread)).toBe(true);
    disguise(battle, hag);
    expect(takesHoldOf(battle, hag, hero, dread)).toBe(false);
  });
});

describe('looking into one that is disguised', () => {
  const FAILS = 1;
  const MAKES = 20;

  it.each(EDITIONS)('has whoever does so with an action see through it, and nobody else, by %s', (edition) => {
    const { battle, hag, hero, friend } = met(edition, 'sea-hag');
    expect(toStudy(battle, hero)).toBeUndefined();
    disguise(battle, hag);
    const { name } = maskOf(hag)!;
    const { dc } = maskOf(hag)!.boon!.disguised as { dc: number };
    expect(toStudy(battle, hero)).toMatchObject({ feet: 15, name, dc });
    expect(handUsesOf(battle, hero).some(({ key }) => key.endsWith('plain/study'))).toBe(true);

    expect(study(battle, hero, rolls([FAILS, 20]))).toMatchObject([{ is: 'save', ability: 'int', dc, made: false }]);
    expect(seesTrueForm(battle, hero, hag)).toBe(false);
    const beats = study(battle, hero, rolls([MAKES, 20]));
    expect(beats[1]).toEqual({ is: 'seenThrough', who: 'hero', whom: 'foe', name });
    expect([hero, friend].map((one) => seesTrueForm(battle, one, hag))).toEqual([true, false]);
    expect([toStudy(battle, hero), toStudy(battle, friend)?.dc]).toEqual([undefined, dc]);
    expect(isTakenForAnother(battle, hag)).toBe(false);
  });

  it('is no matter to those of its own side, nor to those who do not see it, nor of one that truly looks so', () => {
    const { battle, hag, hero, friend } = met('5.2.1', 'sea-hag');
    disguise(battle, hag);
    friend.side = 'foes';
    expect(toStudy(battle, friend)).toBeUndefined();
    hero.effects = [{ name: 'x', from: 'foe', condition: 'blinded' }];
    expect(toStudy(battle, hero)).toBeUndefined();
    hero.effects = [];
    hag.effects = [];
    grant(battle, hag, { disguised: { real: true } }, { name: 'alter-self', by: 'foe' }, rolls());
    expect([toStudy(battle, hero), seesTrueForm(battle, hero, hag)]).toEqual([undefined, false]);
  });

  it('is of the nearest of all that is not what it seems', () => {
    const battle = battleOf(
      [
        ['foe', casterOf({ 'silent-image': 1, 'disguise-self': 1 }), 5, 5],
        ['hero', dummy(), 8, 5],
      ],
      { edition: '5.2.1' }
    );
    const [foe, hero] = ['foe', 'hero'].map((one) => fighterIn(battle, one));
    const cast = (id: string, at?: number) => {
      foe.spent = freshTurn();
      const [use] = usesOf(battle, foe, 'action').filter(({ cast: one }) => one?.spell.id === id);
      return perform(battle, foe, use, at === undefined ? {} : { at }, rolls());
    };
    cast('disguise-self');
    expect(toStudy(battle, hero)?.name).toBe('disguise-self');
    cast('silent-image', 8 * 20 + 10);
    expect(toStudy(battle, hero)?.name).toBe('silent-image');
    foe.at = 5 * 20 + 7;
    expect(toStudy(battle, hero)?.name).toBe('disguise-self');
  });
});

describe('being taken for another', () => {
  it('is so till anybody of the others sees through it, be it by truesight', () => {
    const { battle, hag, friend } = met('5.2.1', 'sea-hag');
    expect(isTakenForAnother(battle, hag)).toBe(false);
    disguise(battle, hag);
    expect(isTakenForAnother(battle, hag)).toBe(true);
    friend.creature = { ...friend.creature, senses: { truesight: 60 } };
    expect(isTakenForAnother(battle, hag)).toBe(false);
    friend.dead = true;
    expect(isTakenForAnother(battle, hag)).toBe(true);
  });
});

describe('a green hag that casts invisibility on herself', () => {
  it('leaves no tracks meanwhile by the newer rules', () => {
    const { battle, hag } = met('5.2.1', 'green-hag');
    const [use] = usesOf(battle, hag, 'action').filter(({ cast }) => cast?.spell.id === 'invisibility');
    perform(battle, hag, use, {}, rolls());
    expect(hag.effects.map(({ boon }) => boon?.trackless)).toEqual([true]);
  });
});
