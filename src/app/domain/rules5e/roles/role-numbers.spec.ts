import { adventurerOf, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import {
  type Creature,
  type CreatureAction,
  type CreatureTrait,
  modifierOf,
  type RulesEdition,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';
import { choicesFor } from '@axe/testing/rules5e-adventurers';
import { rulesShelf } from '@axe/testing/rules5e-fights';

const NEWER: RulesEdition = '5.2.1';
const OLDER: RulesEdition = '5.1';
const LEVELS = Array.from({ length: 20 }, (_, at) => at + 1);
const SEEDS = Array.from({ length: 30 }, (_, at) => `${at}`);
/** The ability each skill named here goes by, by where it stands among the scores. */
const ABILITY_OF: Readonly<Record<string, number>> = {
  acrobatics: 1,
  'animal-handling': 4,
  arcana: 3,
  athletics: 0,
  deception: 5,
  history: 3,
  insight: 4,
  intimidation: 5,
  investigation: 3,
  nature: 3,
  perception: 4,
  performance: 5,
  persuasion: 5,
  religion: 3,
  'sleight-of-hand': 1,
  stealth: 1,
  survival: 4,
};

/** An adventurer of a calling with the books of its edition to choose its spells out of. */
function made(role: AdventurerRole, level: number, edition: RulesEdition, seed?: string): Creature {
  return adventurerOf(role, level, edition, { spells: rulesShelf(edition).spells, ...(seed ? { seed } : {}) });
}

/** Something read off a calling at each of its twenty levels. */
function byLevel<T>(role: AdventurerRole, edition: RulesEdition, read: (one: Creature, level: number) => T): T[] {
  return LEVELS.map((level) => read(made(role, level, edition), level));
}

/** Twenty levels of something that changes at the levels given, and is the same between them. */
function steps<T>(...changes: readonly (readonly [from: number, value: T])[]): T[] {
  return LEVELS.map((level) => changes.filter(([from]) => level >= from).at(-1)![1]);
}

const deeds = (one: Creature): CreatureAction[] => [...(one.actions ?? []), ...(one.bonus ?? [])];
const deed = (one: Creature, name: string): CreatureAction | undefined => deeds(one).find((it) => it.name === name);
const trait = (one: Creature, name: string): CreatureTrait | undefined =>
  (one.traits ?? []).find((it) => it.name === name);
const proficiencyAt = (level: number): number => 2 + Math.floor((level - 1) / 4);

/** The skills one is proficient in, those it is an expert in marked, however its scores grew. */
function skillsAt(role: AdventurerRole, level: number, edition: RulesEdition, seed?: string): string[] {
  const one = made(role, level, edition, seed);
  return Object.entries(one.skills ?? {})
    .map(([name, bonus]) => [name, (bonus - modifierOf(one.scores[ABILITY_OF[name]])) / proficiencyAt(level)] as const)
    .filter(([, times]) => times >= 1)
    .map(([name, times]) => (times === 2 ? `${name}*` : name))
    .sort();
}

/** What the first of the damage of a blow of a name is. */
function firstRoll(one: Creature, name: string) {
  const found = deed(one, name);
  return found?.kind === 'attack' ? found.hit?.damage?.[0] : undefined;
}

describe('the skills of a calling', () => {
  it('has a bard learn three more at the third level, and be expert twice, a level later by the older rules', () => {
    const born = ['insight', 'perception', 'performance', 'persuasion', 'religion', 'stealth'];
    expect(skillsAt('bard', 1, NEWER)).toEqual(born);
    expect(skillsAt('bard', 2, NEWER)).toEqual([
      'insight',
      'perception',
      'performance*',
      'persuasion*',
      'religion',
      'stealth',
    ]);
    expect(skillsAt('bard', 3, NEWER)).toHaveLength(born.length + 3);
    expect([skillsAt('bard', 8, NEWER), skillsAt('bard', 9, NEWER)].map((all) => all.filter((it) => it.endsWith('*')))) //
      .toEqual([
        ['performance*', 'persuasion*'],
        ['perception*', 'performance*', 'persuasion*', 'stealth*'],
      ]);
    expect(skillsAt('bard', 2, OLDER)).toEqual([
      'acrobatics',
      'deception',
      'insight',
      'perception',
      'performance',
      'persuasion',
      'stealth',
    ]);
    expect(skillsAt('bard', 3, OLDER)).toEqual([
      'acrobatics',
      'arcana',
      'athletics',
      'deception',
      'insight',
      'investigation',
      'perception',
      'performance*',
      'persuasion*',
      'stealth',
    ]);
    expect([skillsAt('bard', 9, OLDER), skillsAt('bard', 10, OLDER)].map((all) => all.filter((it) => it.endsWith('*')))) //
      .toEqual([
        ['performance*', 'persuasion*'],
        ['perception*', 'performance*', 'persuasion*', 'stealth*'],
      ]);
  });

  it('has a rogue be expert in two more from the sixth level by either edition', () => {
    for (const edition of [NEWER, OLDER]) {
      expect(
        [5, 6].map((level) => skillsAt('rogue', level, edition).filter((it) => it.endsWith('*'))),
        edition
      ).toEqual([
        ['sleight-of-hand*', 'stealth*'],
        ['investigation*', 'perception*', 'sleight-of-hand*', 'stealth*'],
      ]);
    }
  });

  it('gives a barbarian one skill more at the third level by the newer rules, and all of its own from the first by the older', () => {
    const four = ['athletics', 'intimidation', 'perception', 'survival'];
    expect([1, 2, 3].map((level) => skillsAt('barbarian', level, NEWER))).toEqual([
      four,
      four,
      ['animal-handling', ...four],
    ]);
    expect(skillsAt('barbarian', 1, OLDER)).toEqual(['animal-handling', ...four]);
  });

  it('gives the rest as many as the book does', () => {
    expect(skillsAt('druid', 1, NEWER)).toEqual(['arcana', 'history', 'perception', 'survival']);
    expect(skillsAt('druid', 1, OLDER)).toEqual(['animal-handling', 'nature', 'perception', 'survival']);
    expect(skillsAt('ranger', 1, OLDER)).toEqual([
      'athletics',
      'insight',
      'nature',
      'perception',
      'stealth',
      'survival',
    ]);
    expect(skillsAt('sorcerer', 1, NEWER)).toEqual(['arcana', 'insight', 'perception', 'persuasion', 'religion']);
    expect(skillsAt('sorcerer', 1, OLDER)).toEqual(['arcana', 'insight', 'intimidation', 'persuasion']);
  });

  it('has a warlock of the older rules proficient in persuasion only where it was taught to beguile', () => {
    const seen = SEEDS.map((seed) => {
      const beguiles = !!trait(made('warlock', 5, OLDER, seed), 'Beguiling Influence');
      expect(skillsAt('warlock', 5, OLDER, seed).includes('persuasion'), seed).toBe(beguiles);
      return beguiles;
    });
    expect(new Set(seen)).toEqual(new Set([true, false]));
  });
});

describe('what a calling does, by its level and its edition', () => {
  it('has a bard heard but not only heard by the newer rules, and heeded for as long as each edition has it', () => {
    expect([NEWER, OLDER].map((edition) => deed(made('bard', 1, edition), 'Bardic Inspiration'))).toEqual([
      expect.objectContaining({ heeds: 'seeOrHear', lasts: 600 }),
      expect.objectContaining({ heeds: 'hear', lasts: 100 }),
    ]);
  });

  it('has the spark of a cleric grow by a die at the seventh, thirteenth and eighteenth levels', () => {
    const dice = (name: string) =>
      byLevel('cleric', NEWER, (one) => {
        const found = deed(one, name);
        const rolled = found?.kind === 'heal' ? found.dice : found?.kind === 'save' ? found.fail?.damage?.[0].dice : '';
        return rolled?.replace(/\+\d+$/, '');
      });
    const grown = steps<string | undefined>([1, ''], [2, '1d8'], [7, '2d8'], [13, '3d8'], [18, '4d8']);
    expect(dice('Divine Spark (Healing)')).toEqual(grown);
    expect(dice('Divine Spark (Harm)')).toEqual(grown);
  });

  it('has the god of a cleric roll for its help by the older rules alone, and no more at the last level', () => {
    const told = (edition: RulesEdition) =>
      byLevel('cleric', edition, (one) => {
        const found = (one.traits ?? []).filter(({ name }) => name === 'Divine Intervention');
        expect(found.length).toBeLessThanOrEqual(1);
        return found[0] && found[0].text.includes('d100');
      });
    expect(told(NEWER)).toEqual(steps<boolean | undefined>([1, undefined], [10, false]));
    expect(told(OLDER)).toEqual(steps<boolean | undefined>([1, undefined], [10, true], [20, false]));
  });

  it('has a gnome speak with animals as often as its proficiency bonus, and a druid of the older rules cast unheard at last', () => {
    const casting = (one: Creature) => deed(one, 'Spellcasting') as SpellsAction;
    expect(
      byLevel(
        'druid',
        NEWER,
        (one) => casting(one).spells.find(({ spell, perDay }) => spell === 'speak-with-animals' && perDay)?.perDay
      )
    ).toEqual(LEVELS.map(proficiencyAt));
    expect(byLevel('druid', OLDER, (one) => casting(one).without)).toEqual(
      steps<string[] | undefined>([1, undefined], [20, ['verbal', 'somatic', 'material']])
    );
    expect(byLevel('druid', NEWER, (one) => casting(one).without)).toEqual(steps([1, undefined]));
  });

  it('has a dragonborn breathe two ways out of one store by the newer rules, in place of a blow once it strikes twice', () => {
    const breaths = (level: number, edition: RulesEdition) =>
      deeds(made('paladin', level, edition)).filter(({ name }) => name.startsWith('Breath Weapon'));
    expect(breaths(4, NEWER)).toEqual([
      expect.objectContaining({ name: 'Breath Weapon (Cone)', pool: 'Breath Weapon', perDay: 2 }),
      expect.objectContaining({ name: 'Breath Weapon (Line)', pool: 'Breath Weapon', perDay: 2 }),
    ]);
    expect([4, 5].map((level) => breaths(level, NEWER).map(({ stepOnly }) => stepOnly))).toEqual([
      [undefined, undefined],
      [true, true],
    ]);
    expect(breaths(5, NEWER).map((one) => (one.kind === 'save' ? one.area : undefined))).toEqual([
      { shape: 'cone', size: 15 },
      { shape: 'line', size: 30, width: 5 },
    ]);
    expect([NEWER, OLDER].map((edition) => deed(made('paladin', 5, edition), 'Extra Attack'))).toEqual([
      expect.objectContaining({ swap: { of: ['Breath Weapon (Cone)', 'Breath Weapon (Line)'], each: true } }),
      expect.not.objectContaining({ swap: expect.anything() }),
    ]);
    expect(breaths(20, OLDER)).toEqual([
      expect.objectContaining({ name: 'Breath Weapon', perDay: 1, shortRest: 'all' }),
    ]);
  });

  it('has the fists of a monk deal force from the sixth level by the newer rules, and count as magic by the older', () => {
    const fist = (level: number, edition: RulesEdition) => {
      const one = made('monk', level, edition);
      const blow = deed(one, 'Unarmed Strike');
      return [firstRoll(one, 'Unarmed Strike')?.type, blow?.kind === 'attack' && blow.magical === true];
    };
    expect([fist(5, NEWER), fist(6, NEWER)]).toEqual([
      ['bludgeoning', false],
      [['bludgeoning', 'force'], false],
    ]);
    expect([fist(5, OLDER), fist(6, OLDER)]).toEqual([
      ['bludgeoning', false],
      ['bludgeoning', true],
    ]);
  });

  it('gives the dart of a monk no mastery, which its calling does not have', () => {
    const dart = deed(made('monk', 5, NEWER), 'Dart');
    expect(dart?.kind === 'attack' && dart.hit?.gives).toBeUndefined();
  });

  it('has the pact blade of a warlock deal other kinds of damage by the newer rules', () => {
    const blade = (edition: RulesEdition) =>
      SEEDS.map((seed) => firstRoll(made('warlock', 5, edition, seed), 'Pact Blade')?.type).filter(Boolean);
    expect(new Set(blade(NEWER).map(String))).toEqual(new Set(['slashing,necrotic,psychic,radiant']));
  });

  it('gives a warlock what each of what it was taught does', () => {
    const taught = (name: string, level: number, edition: RulesEdition) =>
      SEEDS.map((seed) => made('warlock', level, edition, seed)).filter((one) => trait(one, name));
    const deep = taught('Gift of the Depths', 9, NEWER);
    expect(deep.length).toBeGreaterThan(0);
    for (const one of deep) {
      expect(one.speed).toEqual({ walk: 30, swim: 30 });
      expect(trait(one, 'Gift of the Depths')?.does).toBe('amphibious');
      expect((deed(one, 'Spellcasting') as SpellsAction).spells).toContainEqual({
        spell: 'water-breathing',
        perDay: 1,
      });
    }
    const sees = (edition: RulesEdition) => taught('Witch Sight', 18, edition).map((one) => one.senses?.truesight);
    expect(new Set(sees(NEWER))).toEqual(new Set([30]));
    expect(new Set(sees(OLDER))).toEqual(new Set([undefined]));
  });

  it('has a tiefling of the older rules cast its rebuke once and above its level, and one of the newer with its slots as well', () => {
    const rebukes = (level: number, edition: RulesEdition) =>
      (deed(made('warlock', level, edition), 'Spellcasting') as SpellsAction).spells.filter(
        ({ spell }) => spell === 'hellish-rebuke'
      );
    expect(rebukes(2, OLDER).filter(({ perDay }) => perDay)).toEqual([]);
    expect(rebukes(3, OLDER)).toEqual([{ spell: 'hellish-rebuke', perDay: 1, level: 2 }]);
    expect(rebukes(3, NEWER)).toEqual([
      { spell: 'hellish-rebuke', perDay: 1 },
      { spell: 'hellish-rebuke', slot: 1 },
    ]);
  });

  it('has a wizard of the newer rules master only spells that take an action, and one of the older any', () => {
    const { spells } = rulesShelf(NEWER);
    const open = (edition: RulesEdition) =>
      SEEDS.flatMap((seed) => choicesFor('wizard', 18, edition, {}, seed))
        .filter(({ id }) => id.startsWith('mastery-'))
        .map(({ id, of }) => ({ id, of: of.map((one) => rulesShelf(edition).spellOf(one)!) }));
    expect(spells.some(({ cast, level }) => level === 1 && cast === 'reaction')).toBe(true);
    expect(open(NEWER)).toHaveLength(SEEDS.length * 2);
    expect(new Set(open(NEWER).flatMap(({ of }) => of.map(({ cast }) => cast)))).toEqual(new Set(['action']));
    expect(new Set(open(OLDER).flatMap(({ of }) => of.map(({ cast }) => cast))).size).toBeGreaterThan(1);
    for (const { id, of } of [...open(NEWER), ...open(OLDER)])
      expect(new Set(of.map(({ level }) => level))).toEqual(new Set([id.startsWith('mastery-first') ? 1 : 2]));
  });

  it('bends a spell of a sorcerer to a second creature, or a slot higher, as its own edition has it', () => {
    const twins = (edition: RulesEdition) =>
      new Set(
        SEEDS.map((seed) => trait(made('sorcerer', 17, edition, seed), 'Twinned Spell')?.text).filter(
          (text) => text !== undefined
        )
      );
    const [newer, older] = [twins(NEWER), twins(OLDER)];
    expect([newer.size, older.size]).toEqual([1, 1]);
    expect([...newer][0]).toContain('It costs 1 sorcery point.');
    expect([...older][0]).toContain('as many sorcery points as the level of the spell');
  });
});
