import { modeOfBlow } from '@axe/domain/rules5e/battle-rolls';
import { inflict } from '@axe/domain/rules5e/harm';
import type { AttackAction, ConditionName, RulesEdition } from '@axe/domain/rules5e/rules-data';
import type { RollMode } from '@axe/domain/rules5e/rules-dice';
import { choicesFor, type Faced, facing, heroOf } from '@axe/testing/rules5e-adventurers';
import { rolls } from '@axe/testing/rules5e-fights';

describe('Feral Senses by the older rules', () => {
  /** How a ranger of a level strikes from near at a foe under something, the ranger itself being under more. */
  function strikesAt(level: number, foes: ConditionName, own: readonly ConditionName[] = []): RollMode {
    const at: Faced = facing(heroOf('ranger', level, '5.1'), '5.1');
    const lay = (on: 'me' | 'foe', conditions: readonly ConditionName[]) =>
      inflict(
        at.battle,
        at.friend,
        at[on],
        { conditions: conditions.map((is) => ({ is })) },
        { name: 'Haze', by: 'friend' },
        {},
        rolls()
      );
    lay('foe', [foes]);
    lay('me', own);
    return modeOfBlow(at.battle, at.me, at.foe, { far: false, long: false });
  }

  it('strikes at what it cannot see as at anybody from level 18', () => {
    expect([strikesAt(17, 'invisible'), strikesAt(18, 'invisible')]).toEqual(['disadvantage', 'plain']);
  });

  it('strikes the worse all the same while it is blinded', () => {
    expect(strikesAt(18, 'invisible', ['blinded'])).toBe('disadvantage');
  });
});

describe('the style of fighting of a ranger', () => {
  const stylesOf = (edition: RulesEdition, level = 2) =>
    choicesFor('ranger', level, edition).find(({ id }) => id === 'fighting-style')?.of;
  const styled = (style: string, edition: RulesEdition = '5.2.1') =>
    heroOf('ranger', 5, edition, { 'fighting-style': style });
  const blowOf = (style: string, name: string): AttackAction =>
    styled(style).actions!.find((one): one is AttackAction => one.kind === 'attack' && one.name === name)!;

  it('is chosen at the second level, out of four by the older rules, and any or two cantrips by the newer', () => {
    expect(stylesOf('5.1', 1)).toBeUndefined();
    expect(stylesOf('5.1')).toEqual(['archery', 'defense', 'dueling', 'two-weapon']);
    expect(stylesOf('5.2.1')).toEqual(['archery', 'defense', 'great-weapon', 'two-weapon', 'druidic-warrior']);
  });

  it('makes its shots the surer, its hide the harder to pierce, or its second blow the harder', () => {
    expect(blowOf('archery', 'Longbow').bonus - blowOf('defense', 'Longbow').bonus).toBe(2);
    expect(styled('defense').ac - styled('archery').ac).toBe(1);
    expect(styled('archery').scores).toEqual(styled('defense').scores);
    for (const edition of ['5.1', '5.2.1'] as const)
      expect(styled('two-weapon', edition).traits?.map(({ name }) => name)).toContain('Two-Weapon Fighting');
  });

  it('is two cantrips of a druid cast by its wisdom, one of which it may put aside for another at each level', () => {
    const picks = {
      'fighting-style': 'druidic-warrior',
      'style-cantrip@2.1': 'guidance',
      'style-cantrip@2.2': 'shillelagh',
      'style-cantrip-out@4': 'guidance',
      'style-cantrip-in@4': 'starry-wisp',
    };
    const cantrips = (level: number) => {
      const cast = heroOf('ranger', level, '5.2.1', picks).actions!.find((one) => one.kind === 'spells')!;
      return cast.kind === 'spells' ? cast.spells.filter(({ slot }) => !slot).map(({ spell }) => spell) : [];
    };
    expect(cantrips(3)).toEqual(expect.arrayContaining(['guidance', 'shillelagh']));
    expect(cantrips(4)).toEqual(expect.arrayContaining(['starry-wisp', 'shillelagh']));
    expect(cantrips(4)).not.toContain('guidance');
    expect(choicesFor('ranger', 4, '5.2.1').some(({ id }) => id.startsWith('style-cantrip'))).toBe(false);
  });
});
