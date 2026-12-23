import { checkOddsOf, contestOdds, rollCastingCheck } from '@axe/domain/rules5e/ability-checks';
import { halfSkillOf } from '@axe/domain/rules5e/half-skill';
import { rollInitiative } from '@axe/domain/rules5e/initiative';
import type { Ability, CreatureTrait } from '@axe/domain/rules5e/rules-data';
import { proficiencyOf } from '@axe/domain/rules5e/rules-data';
import { facing, heroOf } from '@axe/testing/rules5e-adventurers';
import { dummy, rolls } from '@axe/testing/rules5e-fights';

const JACK: CreatureTrait = { name: 'Jack', text: '', halfSkill: { round: 'down' } };

describe('half a proficiency bonus on what one is not proficient in', () => {
  it.each([
    [1, 1, 1],
    [5, 1, 2],
    [9, 2, 2],
    [13, 2, 3],
    [20, 3, 3],
  ])('is rounded down or up as it says, at level %i', (cr, down, up) => {
    const made = (round: 'down' | 'up') => halfSkillOf({ cr, traits: [{ ...JACK, halfSkill: { round } }] }, 'int');
    expect([made('down'), made('up')]).toEqual([down, up]);
  });

  it('is added to no skill it is proficient in, nor to an ability or a check without a skill it leaves out', () => {
    const creature = { cr: 9, skills: { arcana: 5 }, traits: [JACK] };
    expect(['arcana', 'history', undefined].map((skill) => halfSkillOf(creature, 'int', skill))).toEqual([0, 2, 2]);
    const some = (halfSkill: CreatureTrait['halfSkill']) => ({ cr: 9, traits: [{ ...JACK, halfSkill }] });
    const strong = some({ round: 'up', abilities: ['str'] });
    expect([halfSkillOf(strong, 'str'), halfSkillOf(strong, 'int')]).toEqual([2, 0]);
    const skilled = some({ round: 'down', onlySkills: true });
    expect([halfSkillOf(skilled, 'dex', 'acrobatics'), halfSkillOf(skilled, 'dex')]).toEqual([2, 0]);
  });

  it('is given to a bard by either book, on checks without a skill by the older alone', () => {
    for (const [edition, plain] of [
      ['5.1', 1],
      ['5.2.1', 0],
    ] as const) {
      const { battle, me } = facing(heroOf('bard', 5, edition), edition);
      const bonusOf = (ability: Ability, skill?: string) => checkOddsOf(battle, me, { ability, skill }).bonus;
      const own = Math.floor((me.creature.scores[3] - 10) / 2);
      expect([bonusOf('int', 'nature') - own, bonusOf('int') - own]).toEqual([1, plain]);
      const bare = checkOddsOf(battle, me, { ability: 'cha', plus: 4, isBare: true }).bonus;
      expect(bare - checkOddsOf(battle, me, { ability: 'cha', plus: 4 }).bonus).toBe(plain);
    }
  });

  it('is on the check a caster ends a spell by, and on the one it forces a contest with', () => {
    const { battle, me, foe } = facing(heroOf('bard', 9, '5.1'), '5.1');
    const cast = rollCastingCheck(battle, me, 4, 10, 'dispel-magic', rolls([4, 20]));
    expect(cast.beat).toMatchObject({ roll: { total: 10 }, made: true });
    const odds = (by: string) => contestOdds(battle, foe, 'str', { name: 'telekinesis', by, spell: true }, 4);
    expect(odds('me')).toBeLessThan(odds('friend'));
  });

  it('is on the initiative of a bard and a champion of the older rules once, and shown on their sheets', () => {
    for (const [role, level, half] of [
      ['bard', 5, 1],
      ['fighter', 7, 2],
      ['fighter', 6, 0],
    ] as const) {
      const { battle, me } = facing(heroOf(role, level, '5.1'), '5.1');
      const dex = Math.floor((me.creature.scores[1] - 10) / 2);
      expect(me.creature.initiative, role).toBe(dex + half);
      expect(rollInitiative(battle, [me], [], rolls([10, 20]))[0].bonus, role).toBe(dex + half);
    }
    const newer = heroOf('bard', 5);
    expect(newer.initiative).toBe(Math.floor((newer.scores[1] - 10) / 2) + proficiencyOf(5));
  });

  it('leaves everybody else as they were', () => {
    const { battle, friend } = facing(dummy());
    expect(checkOddsOf(battle, friend, { ability: 'str', skill: 'athletics' }).bonus).toBe(0);
  });
});
