import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { hitDieOf } from '@axe/domain/rules5e/adventurers';
import { callingsOpen, slotsTogether } from '@axe/domain/rules5e/multiclass';
import {
  type Creature,
  type CreatureAction,
  modifierOf,
  type RulesEdition,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { choicesFor, followerOf, FOLLOWERS_SEED, followersPicks, heroOf } from '@axe/testing/rules5e-adventurers';
import { rulesShelf } from '@axe/testing/rules5e-fights';
import { describe, expect, it } from 'vitest';

const EDITIONS: readonly RulesEdition[] = ['5.1', '5.2.1'];
const ALL = ['fighter', 'cleric', 'wizard', 'monk'] as const;

const castings = ({ actions = [] }: Creature): SpellsAction[] =>
  actions.filter((one): one is SpellsAction => one.kind === 'spells' && one.name === 'Spellcasting');
const named = (one: Creature, name: string): CreatureAction | undefined =>
  [...(one.actions ?? []), ...(one.bonus ?? [])].find((each) => each.name === name);
const spellsOf = (one: SpellsAction | undefined): string[] => one?.spells.map(({ spell }) => spell) ?? [];

describe('the callings somebody may go on in', () => {
  it('are those it follows, and any other whose scores it has as well as those of its own', () => {
    expect(callingsOpen(ALL, ['fighter'], [13, 8, 8, 13, 8, 8])).toEqual(['fighter', 'wizard']);
    expect(callingsOpen(ALL, ['fighter'], [8, 13, 8, 8, 13, 8])).toEqual(['fighter', 'cleric', 'monk']);
    expect(callingsOpen(ALL, ['fighter'], [12, 12, 8, 18, 18, 8])).toEqual(['fighter']);
    expect(callingsOpen(ALL, ['fighter', 'wizard', 'wizard'], [8, 8, 8, 8, 8, 8])).toEqual(['wizard', 'fighter']);
  });

  it('are passed over where somebody was said to go on in one it has not the scores for', () => {
    const plain = heroOf('fighter', 3, '5.2.1', {}, FOLLOWERS_SEED);
    const asked = heroOf('fighter', 3, '5.2.1', { 'calling@2': 'wizard' }, FOLLOWERS_SEED);
    expect(asked).toEqual(plain);
    const choice = choicesFor('fighter', 3, '5.2.1', { 'calling@2': 'wizard' }, FOLLOWERS_SEED).find(
      ({ id }) => id === 'calling@2'
    );
    expect(choice).toMatchObject({ value: 'fighter', isSaid: false, from: 2 });
  });
});

describe('the spell slots of several callings', () => {
  it('are those of all their levels together, half of those of a paladin and a ranger', () => {
    const both = [
      { role: 'ranger', level: 4 },
      { role: 'wizard', level: 3 },
    ] as const;
    expect(slotsTogether(both, '5.1').own).toEqual({ 1: 4, 2: 3, 3: 2 });
    const odd = [
      { role: 'paladin', level: 3 },
      { role: 'cleric', level: 2 },
    ] as const;
    expect(slotsTogether(odd, '5.1').own).toEqual({ 1: 4, 2: 2 });
    expect(slotsTogether(odd, '5.2.1').own).toEqual({ 1: 4, 2: 3 });
  });

  it('are those of the one alone that has any, with those of a pact beside them', () => {
    const bound = { role: 'warlock', level: 5 } as const;
    expect(slotsTogether([{ role: 'paladin', level: 1 }, bound], '5.1')).toEqual({ own: {}, pact: { 3: 2 } });
    expect(slotsTogether([{ role: 'paladin', level: 5 }, bound], '5.1')).toEqual({
      own: { 1: 4, 2: 2 },
      pact: { 3: 2 },
    });
  });
});

describe.each(EDITIONS)('an adventurer of several callings, by the %s rules', (edition) => {
  it('has the hit points, the hit dice and the proficiency bonus of all its levels', () => {
    const both = followerOf(edition, 'fighter', 5, { 4: 'cleric' });
    const con = modifierOf(both.scores[2]);
    expect(both.callings).toEqual({ fighter: 3, cleric: 2 });
    expect([both.id, both.cr]).toEqual(['fighter', 5]);
    expect(both.hp).toBe(10 + con + 2 * (6 + con) + 2 * (5 + con));
    expect(both.hitDice).toMatch(/^3d10\+2d8/);
    expect(both.saves[0]).toBe(modifierOf(both.scores[0]) + 3);
    expect(both.saves[4]).toBe(modifierOf(both.scores[4]));
  });

  it('is no luckier with its hit die for the calling it goes on in', () => {
    const rolled = { hp: 'rolled' };
    const [plain, other] = [
      followerOf(edition, 'fighter', 2, {}, rolled),
      followerOf(edition, 'fighter', 2, { 2: 'cleric' }, rolled),
    ];
    const face = (role?: AdventurerRole): number =>
      hitDieOf({ role: 'fighter', edition, seed: FOLLOWERS_SEED }, 2, role);
    expect(plain.hp - other.hp).toBe(face() - face('cleric'));
    expect(Math.ceil((face() / 10) * 8)).toBeGreaterThanOrEqual(face('cleric'));
  });

  it('raises its scores at the levels of each calling and not at those of all of them', () => {
    const levelsOf = (others: Readonly<Record<number, AdventurerRole>>): number[] =>
      choicesFor('fighter', 8, edition, followersPicks(others), FOLLOWERS_SEED).flatMap(({ id, from }) =>
        id.startsWith('grows@') ? [from] : []
      );
    expect(levelsOf({})).toEqual([4, 6, 8]);
    expect(levelsOf({ 4: 'cleric' })).toEqual([7]);
    expect(levelsOf({ 4: 'cleric', 5: 'fighter' })).toEqual([5, 7]);
  });

  it('is trained by a calling it takes up in no more than that brings', () => {
    const caster = followerOf(edition, 'wizard', 2, { 2: 'fighter' });
    expect(caster.trainedIn).toEqual({ armour: 'medium', shield: true });
    expect(caster.arms?.trained).toBe('all');
    expect(caster.saves[0]).toBe(modifierOf(caster.scores[0]));
    const light = followerOf(edition, 'fighter', 2, { 2: 'rogue' });
    expect(light.trainedIn).toEqual({ armour: 'heavy', shield: true });
    expect(light.tools).toMatchObject({ 'thieves-tools': expect.any(Number) });
    const skills = choicesFor('fighter', 2, edition, followersPicks({ 2: 'rogue' }), FOLLOWERS_SEED).filter(
      ({ id, calling }) => id.startsWith('skills') && calling === 'rogue'
    );
    expect(skills.map(({ id, from }) => [id, from])).toEqual([['skills.1~rogue', 2]]);
  });

  it('carries what the calling it set out in gave it, and none of what others begin with', () => {
    const plain = followerOf(edition, 'wizard', 2, {});
    const both = followerOf(edition, 'wizard', 2, { 2: 'fighter' });
    expect(both.arms?.pack).toEqual(plain.arms?.pack);
    const asked = choicesFor('wizard', 2, edition, followersPicks({ 2: 'fighter' }), FOLLOWERS_SEED).map(
      ({ id }) => id
    );
    expect(asked).toContain('fighting-style~fighter');
    expect(asked.filter((id) => /^(arms|second-arms|third-arms|clad-in|pack)~/.test(id))).toEqual([]);
  });

  it('attacks as often with one action as the best of its callings has it, none of them adding to another', () => {
    const timesOf = (one: Creature): number[] =>
      (one.actions ?? []).flatMap((each) =>
        each.kind === 'multi' && each.attackAction && /Extra Attack/.test(each.name) ? [each.steps[0].times] : []
      );
    expect(timesOf(followerOf(edition, 'fighter', 10, { 6: 'ranger' }))).toEqual([2]);
    expect(timesOf(followerOf(edition, 'fighter', 16, { 12: 'ranger' }))).toEqual([3]);
    expect(timesOf(followerOf(edition, 'fighter', 8, { 5: 'ranger' }))).toEqual([]);
  });

  it('strikes with its fists among those attacks as the monk it is besides', () => {
    const both = followerOf(edition, 'monk', 6, { 2: 'fighter' });
    const several = both.actions?.find((one) => one.kind === 'multi' && one.attackAction);
    expect(several?.kind === 'multi' && several.steps[0].of).toContain('Unarmed Strike');
  });

  it('shares one store of what two callings channel, of as many uses as the better gives', () => {
    const both = followerOf(edition, 'cleric', 9, { 7: 'paladin' });
    const uses = [...(both.actions ?? []), ...(both.bonus ?? [])].flatMap(({ pool, perDay }) =>
      pool === 'Channel Divinity' ? [perDay] : []
    );
    expect(new Set(uses)).toEqual(new Set([edition === '5.1' ? 2 : 3]));
    expect(named(both, 'Turn Undead')).toBeDefined();
    expect(named(both, 'Sacred Weapon')).toBeDefined();
  });

  it('learns the spells of each calling as one of its level in that alone, and casts them by its ability', () => {
    const both = followerOf(edition, 'ranger', 7, { 5: 'wizard' });
    const [ranger, wizard] = castings(both);
    expect([ranger.calling, ranger.ability, wizard.calling, wizard.ability]).toEqual([
      'ranger',
      'wis',
      'wizard',
      'int',
    ]);
    expect(ranger.slots).toEqual({ 1: 4, 2: 3, 3: 2 });
    expect(wizard.slots).toEqual(ranger.slots);
    const levelOf = new Map(rulesShelf(edition).spells.map(({ id, level }) => [id, level]));
    const highest = (one: SpellsAction): number => Math.max(...spellsOf(one).map((id) => levelOf.get(id) ?? 0));
    expect([highest(ranger), highest(wizard)]).toEqual([1, 2]);
    expect(spellsOf(wizard).filter((id) => levelOf.get(id) === 0).length).toBeGreaterThanOrEqual(3);
  });

  it('casts whatever takes a slot out of those of its pact as well as out of the others', () => {
    const both = followerOf(edition, 'warlock', 6, { 4: 'cleric' });
    const all = castings(both);
    expect(all.map(({ calling, apart, slots }) => [calling, apart, slots])).toEqual([
      ['warlock', 'pact', { 2: 2 }],
      ['warlock', undefined, { 1: 4, 2: 2 }],
      ['cleric', undefined, { 1: 4, 2: 2 }],
      ['cleric', 'pact', { 2: 2 }],
    ]);
    const [bound, , , through] = all;
    expect(spellsOf(bound).length).toBeGreaterThan(0);
    expect(through.spells.every(({ slot }) => slot !== undefined)).toBe(true);
  });

  it('goes without armour in the one way that guards it best', () => {
    const both = followerOf(edition, 'barbarian', 2, { 2: 'monk' });
    const mods = both.scores.map(modifierOf);
    const ways = edition === '5.1' ? [mods[2]] : [mods[2], mods[4]];
    expect(both.ac).toBe(10 + mods[1] + Math.max(...ways));
    const names = both.traits?.filter(({ name }) => name === 'Unarmored Defense') ?? [];
    expect(names).toHaveLength(edition === '5.1' ? 1 : 2);
  });

  it('chooses what each calling brings by itself, though both ask the same of it', () => {
    const picks = followersPicks(
      { 2: 'ranger' },
      { 'fighting-style': 'defense', 'fighting-style~ranger': 'two-weapon', 'calling@3': 'ranger' }
    );
    const both = heroOf('fighter', 3, edition, picks, FOLLOWERS_SEED);
    const names = both.traits?.map(({ name }) => name) ?? [];
    expect(names).toEqual(expect.arrayContaining(['Defense', 'Two-Weapon Fighting']));
    const style = choicesFor('fighter', 3, edition, picks, FOLLOWERS_SEED).find(
      ({ id }) => id === 'fighting-style~ranger'
    );
    expect(style).toMatchObject({ from: 3, calling: 'ranger', value: 'two-weapon', isSaid: true });
    expect(style?.of).not.toContain('defense');
  });
});
