import { checkOddsOf } from '@axe/domain/rules5e/ability-checks';
import type { AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import type { VersedAbout } from '@axe/domain/rules5e/rules-data';
import { type VersedCheck, versedChecksOf } from '@axe/domain/rules5e/versed';
import { facing, heroOf } from '@axe/testing/rules5e-adventurers';
import { dummy } from '@axe/testing/rules5e-fights';

const told = ({ ability, skill, bonus, better }: VersedCheck): string =>
  `${skill ?? ability} ${bonus}${better ? ' better' : ''}`;

const checksOf = (role: AdventurerRole, level: number, about: VersedAbout): string[] =>
  versedChecksOf(heroOf(role, level, '5.1'))
    .filter((one) => one.about === about)
    .map(told);

describe('what somebody is versed in', () => {
  const having = (versed: NonNullable<Parameters<typeof versedChecksOf>[0]['traits']>[number]['versed']) =>
    versedChecksOf(
      dummy({
        cr: 5,
        scores: [10, 10, 10, 14, 12, 16],
        skills: { persuasion: 6, survival: 4 },
        traits: [{ name: 'Lore', text: '', versed }],
      })
    ).map(told);

  it('adds twice the proficiency bonus with a skill whether or not one is trained in it', () => {
    expect(having([{ about: 'stonework', skills: ['history'], doubled: true }])).toEqual(['history 8']);
  });

  it('doubles the bonus of the skills of an ability one is trained in, and of no others', () => {
    expect(having([{ about: 'dragons', abilities: ['cha'], doubled: true }])).toEqual(['persuasion 9']);
  });

  it('rolls at an advantage with the bonus one has, trained or not', () => {
    expect(having([{ about: 'favoredEnemy', skills: ['survival'], abilities: ['int'], better: true }])).toEqual([
      'int 2 better',
      'survival 4 better',
    ]);
  });

  it('leaves out what comes to no more than any other check', () => {
    const creature = dummy({
      cr: 5,
      scores: [10, 10, 10, 10, 10, 16],
      skills: { persuasion: 9 },
      traits: [{ name: 'Lore', text: '', versed: [{ about: 'dragons', abilities: ['cha'], doubled: true }] }],
    });
    expect(versedChecksOf(creature)).toEqual([]);
  });
});

describe('the ready adventurers of the older rules', () => {
  it('know their stonework as dwarves, trained in history or not', () => {
    expect(checksOf('cleric', 1, 'stonework')).toHaveLength(1);
    expect(checksOf('cleric', 1, 'stonework')[0]).toMatch(/^history /);
  });

  it('know their devices as gnomes of the rocks', () => {
    expect(checksOf('druid', 1, 'devices')[0]).toMatch(/^history /);
  });

  it('deal with dragons as sorcerers of their blood', () => {
    expect(checksOf('sorcerer', 1, 'dragons').length).toBeGreaterThan(0);
  });

  it('track their favored enemies and know their favored land as rangers', () => {
    expect(checksOf('ranger', 1, 'favoredEnemy')).toContainEqual(expect.stringMatching(/^survival .* better$/));
    expect(checksOf('ranger', 1, 'favoredTerrain').length).toBeGreaterThan(0);
  });
});

describe('the blood of dragons', () => {
  it('has a sorcerer add its proficiency twice as it wins a dragon over by what it is trained in, and nobody else', () => {
    const past = { past: 'own', 'past-skills.1': 'nature', 'past-skills.2': 'medicine' };
    const me = heroOf('sorcerer', 5, '5.1', { ...past, 'skills.1': 'persuasion', 'skills.2': 'arcana' });
    const bonus = (type: CreatureType, skill: string, at = 'foe') => {
      const { battle, me: one } = facing(me, '5.1', { type });
      return checkOddsOf(battle, one, { ability: 'cha', skill, at }).bonus;
    };
    const plain = bonus('humanoid', 'persuasion');
    expect(bonus('dragon', 'persuasion')).toBe(plain + 3);
    expect(bonus('dragon', 'persuasion', 'friend')).toBe(plain);
    expect(bonus('dragon', 'intimidation')).toBe(bonus('humanoid', 'intimidation'));
  });
});
