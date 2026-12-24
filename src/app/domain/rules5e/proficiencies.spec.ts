import { ADVENTURER_ROLES, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import { ChoicesMade, type ClassPicks } from '@axe/domain/rules5e/class-choices';
import { isTool, Practice, skillsOf, toolBonuses, toolsOf } from '@axe/domain/rules5e/proficiencies';
import { ABILITIES, modifierOf, proficiencyOf, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { SKILLS } from '@axe/domain/rules5e/skills';
import { choicesFor, heroOf } from '@axe/testing/rules5e-adventurers';

const SEED = 'k2x9';
const EDITIONS = ['5.1', '5.2.1'] as const;

const askedOf = (role: AdventurerRole, level: number, edition: RulesEdition, sort: string, picks: ClassPicks = {}) =>
  choicesFor(role, level, edition, picks, SEED).filter(({ group }) => group === sort);

/** What an adventurer adds to a check of a skill past the modifier of its ability, in proficiency bonuses. */
function timesOf(role: AdventurerRole, level: number, edition: RulesEdition, picks: ClassPicks, skill: string): number {
  const one = heroOf(role, level, edition, picks, SEED);
  const mod = modifierOf(one.scores[ABILITIES.indexOf(SKILLS[skill as keyof typeof SKILLS])]);
  return ((one.skills?.[skill] ?? mod) - mod) / proficiencyOf(level);
}

describe('the skills of a calling', () => {
  it('are as many as its book lets it choose, out of those its book lists', () => {
    const many: Record<AdventurerRole, number> = {
      barbarian: 2,
      bard: 3,
      cleric: 2,
      druid: 2,
      fighter: 2,
      monk: 2,
      paladin: 2,
      ranger: 3,
      rogue: 4,
      sorcerer: 2,
      warlock: 2,
      wizard: 2,
    };
    for (const role of ADVENTURER_ROLES) {
      for (const edition of EDITIONS) {
        expect(askedOf(role, 1, edition, 'skills').length, `${role} ${edition}`).toBe(many[role]);
      }
    }
    const open = (role: AdventurerRole, edition: RulesEdition) => {
      const [one, other] = role === 'wizard' ? ['survival', 'sleight-of-hand'] : ['religion', 'arcana'];
      const picks = { people: 'human', 'past-skills.1': one, 'past-skills.2': other };
      return choicesFor(role, 1, edition, picks, SEED).find(({ id }) => id === 'skills.1')!.of;
    };
    expect(open('rogue', '5.1')).toContain('performance');
    expect(open('rogue', '5.2.1')).not.toContain('performance');
    expect(open('fighter', '5.2.1')).toContain('persuasion');
    expect(open('fighter', '5.1')).not.toContain('persuasion');
    expect(open('wizard', '5.2.1')).toContain('nature');
    expect(open('wizard', '5.1')).not.toContain('nature');
  });

  it('are what somebody chose, each with its bonus, and what it has already is not open to it again', () => {
    const picks = { 'skills.1': 'history', 'skills.2': 'animal-handling' };
    expect(['history', 'animal-handling'].map((one) => timesOf('fighter', 1, '5.2.1', picks, one))).toEqual([1, 1]);
    expect(timesOf('fighter', 1, '5.2.1', {}, 'history')).toBe(0);
    for (const role of ADVENTURER_ROLES) {
      for (const edition of EDITIONS) {
        const taken: string[] = [];
        for (const { of, value, are, id } of choicesFor(role, 20, edition, {}, SEED)) {
          if (are !== 'skills' || id.startsWith('expertise')) continue;
          expect(of.filter((one) => taken.includes(one))).toEqual([]);
          taken.push(value);
        }
      }
    }
  });
});

describe('expertise', () => {
  it('counts twice, for what somebody is proficient in alone, and for no one thing twice over', () => {
    const picks = { 'skills.1': 'persuasion', 'expertise@1.1': 'persuasion' };
    expect(timesOf('rogue', 1, '5.2.1', picks, 'persuasion')).toBe(2);
    const [first] = askedOf('rogue', 6, '5.2.1', 'expertise@1', picks);
    const [later] = askedOf('rogue', 6, '5.2.1', 'expertise@6', picks);
    expect(first.of).not.toContain('arcana');
    expect(first.of).toContain('persuasion');
    expect(later.of).not.toContain('persuasion');
  });

  it('may be of thieves’ tools for a rogue of the older book, and out of a scholar’s skills for a wizard of the newer', () => {
    const open = (role: AdventurerRole, level: number, edition: RulesEdition) =>
      askedOf(role, level, edition, `expertise@${level}`)[0].of;
    expect(open('rogue', 1, '5.1')).toContain('thieves-tools');
    expect(open('rogue', 1, '5.2.1')).not.toContain('thieves-tools');
    const scholar = ['arcana', 'history', 'investigation', 'medicine', 'nature', 'religion'];
    expect(open('wizard', 2, '5.2.1').filter((one) => !scholar.includes(one))).toEqual([]);
    expect(askedOf('wizard', 20, '5.1', 'expertise@2')).toEqual([]);
    const picks = { 'expertise@1.1': 'thieves-tools' };
    expect(heroOf('rogue', 1, '5.1', picks, SEED).tools!['thieves-tools']).toBe(4);
    expect(heroOf('rogue', 1, '5.1', {}, SEED).tools!['thieves-tools']).toBe(2);
  });
});

describe('the tools', () => {
  it('are those of each book', () => {
    expect(toolsOf('5.1')).toContain('land-vehicles');
    expect(toolsOf('5.1')).not.toContain('dragonchess-set');
    expect(toolsOf('5.2.1')).toContain('dragonchess-set');
    expect(toolsOf('5.2.1')).not.toContain('land-vehicles');
    expect([isTool('smiths-tools'), isTool('stealth')]).toEqual([true, false]);
  });

  it('come with a calling, a people or a past, some for its player to choose', () => {
    const toolsAt = (role: AdventurerRole, edition: RulesEdition, picks: ClassPicks = {}) =>
      Object.keys(heroOf(role, 1, edition, picks, SEED).tools ?? {});
    for (const edition of EDITIONS) {
      expect(toolsAt('druid', edition)).toContain('herbalism-kit');
      expect(toolsAt('rogue', edition)).toContain('thieves-tools');
      expect(toolsAt('bard', edition, { 'instruments.1': 'viol' })).toContain('viol');
      expect(toolsAt('monk', edition, { 'trade.1': 'smiths-tools' })).toContain('smiths-tools');
    }
    expect(toolsAt('cleric', '5.1', { 'dwarven-trade.1': 'masons-tools' })).toContain('masons-tools');
  });

  it('are learnt among the skills by one of the feat for that', () => {
    const picks = { 'grows@4': 'skilled', 'skilled@4.1': 'thieves-tools', 'skilled@4.2': 'arcana' };
    const learnt = choicesFor('fighter', 4, '5.2.1', picks, SEED).filter(({ group }) => group === 'skilled@4');
    expect(learnt).toHaveLength(3);
    expect(heroOf('fighter', 4, '5.2.1', picks, SEED).tools!['thieves-tools']).toBe(2);
    expect(timesOf('fighter', 4, '5.2.1', picks, 'arcana')).toBe(1);
  });
});

describe('what is practised', () => {
  it('is given without a word, and never less for being given again', () => {
    const made = new ChoicesMade({ 'expertise@1.1': 'stealth' });
    const practice = new Practice(made, 'rogue', '5.2.1');
    practice.begin([{ given: ['stealth', 'arcana'] }]);
    practice.reach(1, { role: 'rogue', isFirst: true, made });
    practice.give(['stealth']);
    expect(practice.all).toMatchObject({ stealth: 2, arcana: 1 });
  });

  it('adds the bonus as many times over, and what else is added where there is none', () => {
    const mod = [0, 3, 0, 1, 0, 0];
    const practised = { stealth: 2, arcana: 1, 'thieves-tools': 2 } as const;
    expect(skillsOf({ practised, mod, skill: 3 }, { arcana: 2, perception: 1 })).toEqual({
      arcana: 6,
      perception: 1,
      stealth: 9,
    });
    expect(toolBonuses(practised, 3)).toEqual({ 'thieves-tools': 6 });
  });
});
