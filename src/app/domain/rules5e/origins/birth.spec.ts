import { ADVENTURER_ROLES, type AdventurerRole } from '@axe/domain/rules5e/adventurers';
import type { ClassPicks } from '@axe/domain/rules5e/class-choices';
import { PEOPLES } from '@axe/domain/rules5e/origins/birth';
import type { People } from '@axe/domain/rules5e/origins/origin-kit';
import { FEATS } from '@axe/domain/rules5e/roles/feats';
import type { AttackAction, Creature, RulesEdition, SpellsAction } from '@axe/domain/rules5e/rules-data';
import { RULES_EDITIONS } from '@axe/domain/rules5e/rules-data';
import { choicesFor, heroOf } from '@axe/testing/rules5e-adventurers';
import { rulesNames } from '@axe/testing/rules5e-fights';

const PASTS = { '5.1': ['acolyte', 'own'], '5.2.1': ['acolyte', 'criminal', 'sage', 'soldier'] } as const;
const peoplesOf = (edition: RulesEdition): [string, People][] => Object.entries(PEOPLES[edition]);
/** The spells one casts by what it is, and not by its calling, by their ids. */
const spellsOf = ({ actions = [] }: Creature) =>
  actions
    .filter((one): one is SpellsAction => one.kind === 'spells')
    .flatMap(({ spells, ability }) => spells.map((spell) => ({ ...spell, by: spell.by ?? ability })))
    .filter(({ of }) => of === undefined);
const named = (one: Creature, name: string) => one.traits?.find((trait) => trait.name === name);

describe.each(RULES_EDITIONS)('what somebody is by its birth, %s', (edition) => {
  it('is chosen by whatever calling, and is of its calling’s own where nothing is said', () => {
    for (const role of ADVENTURER_ROLES) {
      const [people, past] = ['people', 'past'].map((id) => choicesFor(role, 1, edition).find((one) => one.id === id));
      expect(people?.of).toEqual(peoplesOf(edition).map(([id]) => id));
      expect(past?.of).toEqual(PASTS[edition]);
      const own = heroOf(role, 1, edition).origin;
      expect([people?.of, past?.of]).toEqual([
        expect.arrayContaining([own?.people]),
        expect.arrayContaining([own?.past]),
      ]);
      for (const [id] of peoplesOf(edition))
        for (const before of PASTS[edition])
          expect(heroOf(role, 1, edition, { people: id, past: before }).origin).toEqual({ people: id, past: before });
    }
  });

  it('is made with every calling at every level, all it has told of in Japanese', () => {
    const { told, traits } = rulesNames();
    const lost = new Set<string>();
    for (const role of ADVENTURER_ROLES)
      for (const [people] of peoplesOf(edition))
        for (const level of [1, 5, 20]) {
          const { traits: all = [], hp, scores } = heroOf(role, level, edition, { people }, 'a');
          expect([hp > 0, Math.max(...scores) <= 30]).toEqual([true, true]);
          expect(new Set(all.map(({ name, text }) => `${name}/${text}`)).size, `${role} ${people}`).toBe(all.length);
          for (const { name, text } of all) if (!traits[name] || !told[text]) lost.add(`${name}: ${text}`);
        }
    expect([...lost]).toEqual([]);
  });

  it('tells what comes of its people from what its calling and its past give it', () => {
    const one = heroOf('barbarian', 1, edition, { people: edition === '5.1' ? 'half-orc' : 'orc' });
    expect(named(one, 'Relentless Endurance')?.of).toBe('people');
    expect(named(one, 'Unarmored Defense')?.of).toBeUndefined();
  });
});

describe('the peoples of the older rules', () => {
  const by = (people: string, role: AdventurerRole = 'fighter', picks: ClassPicks = {}): Creature =>
    heroOf(role, 5, '5.1', { people, ...picks });

  it('are as large, as fast and as keen of sight as the book has them', () => {
    const told = peoplesOf('5.1').map(([people]) => {
      const { size, speed, senses, resists } = by(people);
      return [people, size, speed.walk, senses?.darkvision ?? 0, resists ?? []];
    });
    expect(told).toEqual([
      ['human', 'medium', 30, 0, []],
      ['hill-dwarf', 'medium', 25, 60, ['poison']],
      ['high-elf', 'medium', 30, 60, []],
      ['lightfoot-halfling', 'small', 25, 0, []],
      ['rock-gnome', 'small', 25, 60, []],
      ['dragonborn', 'medium', 30, 0, ['fire']],
      ['half-elf', 'medium', 30, 60, []],
      ['half-orc', 'medium', 30, 60, []],
      ['tiefling', 'medium', 30, 60, ['fire']],
    ]);
  });

  it('add to a calling’s own pace what that adds to any', () => {
    expect([by('human', 'monk'), by('rock-gnome', 'monk')].map(({ speed }) => speed.walk)).toEqual([40, 35]);
    expect([by('human', 'barbarian'), by('hill-dwarf', 'barbarian')].map(({ speed }) => speed.walk)).toEqual([40, 35]);
  });

  it('are proficient with what the book has them be', () => {
    const skills = (people: string) => Object.keys(by(people).skills ?? {});
    expect(skills('high-elf')).toContain('perception');
    expect(skills('half-orc')).toContain('intimidation');
    expect(by('rock-gnome').tools).toMatchObject({ 'tinkers-tools': 3 });
    expect(by('hill-dwarf', 'fighter', { 'dwarven-trade.1': 'masons-tools' }).tools).toMatchObject({
      'masons-tools': 3,
    });
    const { of } = choicesFor('fighter', 1, '5.1', { people: 'half-elf' }).find(({ id }) => id === 'versatility.1')!;
    expect(of).toHaveLength(18);
  });

  it('have the weapons of the elves and the dwarves in the hands of any calling', () => {
    const swings = (people: string) => heroOf('wizard', 1, '5.1', { people }).arms?.trained;
    expect(swings('high-elf')).toEqual(expect.arrayContaining(['longsword', 'longbow']));
    expect(swings('hill-dwarf')).toEqual(expect.arrayContaining(['battleaxe', 'warhammer']));
    expect(swings('human')).not.toContain('longsword');
  });

  it('give a dwarf a hit point more for each level', () => {
    const more = by('hill-dwarf', 'fighter').hp - by('human', 'fighter').hp;
    const [dwarf, human] = [by('hill-dwarf').scores[2], by('human').scores[2]].map((one) => Math.floor((one - 10) / 2));
    expect(more).toBe(5 + 5 * (dwarf - human));
  });

  it('teach a tiefling its spells, cast by charisma whatever its calling, the rebuke as if of the second level', () => {
    const at = (level: number) => spellsOf(heroOf('wizard', level, '5.1', { people: 'tiefling' }));
    expect([1, 3, 5].map((level) => at(level).map(({ spell }) => spell))).toEqual([
      ['thaumaturgy'],
      ['thaumaturgy', 'hellish-rebuke'],
      ['thaumaturgy', 'hellish-rebuke', 'darkness'],
    ]);
    expect(at(5).map(({ by: ability }) => ability)).toEqual(['cha', 'cha', 'cha']);
    expect(at(5).find(({ spell }) => spell === 'hellish-rebuke')).toMatchObject({ perDay: 1, level: 2 });
  });

  it('let a high elf choose a cantrip of a wizard, cast by intelligence whatever its calling', () => {
    const [cantrip, ...more] = spellsOf(
      heroOf('cleric', 1, '5.1', { people: 'high-elf', 'people-cantrip': 'fire-bolt' })
    );
    expect([cantrip.spell, cantrip.by, more]).toEqual(['fire-bolt', 'int', []]);
    const asks = (people: string) =>
      choicesFor('cleric', 1, '5.1', { people }).some(({ id }) => id === 'people-cantrip');
    expect([asks('high-elf'), asks('half-elf')]).toEqual([true, false]);
  });
});

describe('the peoples of the newer rules', () => {
  const by = (people: string, role: AdventurerRole = 'fighter', level = 5, picks: ClassPicks = {}): Creature =>
    heroOf(role, level, '5.2.1', { people, ...picks });

  it('are as large, as fast and as keen of sight as the book has them', () => {
    const told = Object.fromEntries(
      peoplesOf('5.2.1').map(([people]) => {
        const { size, speed, senses, resists } = by(people);
        return [people, [size, speed.walk, senses?.darkvision ?? 0, ...(resists ?? [])]];
      })
    );
    expect(told).toEqual({
      human: ['medium', 30, 0],
      dwarf: ['medium', 30, 120, 'poison'],
      drow: ['medium', 30, 120],
      'high-elf': ['medium', 30, 60],
      'wood-elf': ['medium', 35, 60],
      halfling: ['small', 30, 0],
      'forest-gnome': ['small', 30, 60],
      'rock-gnome': ['small', 30, 60],
      dragonborn: ['medium', 30, 60, 'fire'],
      ...Object.fromEntries(
        ['cloud', 'fire', 'frost', 'hill', 'stone', 'storm'].map((giant) => [`goliath-${giant}`, ['medium', 35, 0]])
      ),
      orc: ['medium', 30, 120],
      'tiefling-abyssal': ['medium', 30, 60, 'poison'],
      'tiefling-chthonic': ['medium', 30, 60, 'necrotic'],
      'tiefling-infernal': ['medium', 30, 60, 'fire'],
    });
  });

  it('are small where a human or a tiefling chose to be, and nobody else is asked', () => {
    for (const [people] of peoplesOf('5.2.1')) {
      const asks = choicesFor('fighter', 1, '5.2.1', { people }).some(({ id }) => id === 'size');
      expect([people, asks]).toEqual([people, people === 'human' || people.startsWith('tiefling')]);
      expect(by(people, 'fighter', 1, { size: 'small' }).size).toBe(asks ? 'small' : by(people).size);
    }
  });

  it('come by their spells as they grow, cast without a slot once a day', () => {
    const LEGACIES = {
      drow: ['dancing-lights', 'faerie-fire', 'darkness'],
      'high-elf': ['prestidigitation', 'detect-magic', 'misty-step'],
      'wood-elf': ['druidcraft', 'longstrider', 'pass-without-trace'],
      'tiefling-abyssal': ['poison-spray', 'ray-of-sickness', 'hold-person'],
      'tiefling-chthonic': ['chill-touch', 'false-life', 'ray-of-enfeeblement'],
      'tiefling-infernal': ['fire-bolt', 'hellish-rebuke', 'darkness'],
    };
    for (const [people, [cantrip, third, fifth]] of Object.entries(LEGACIES)) {
      const at = (level: number) => {
        const all = spellsOf(by(people, 'fighter', level)).filter(
          ({ spell, slot }) => spell !== 'thaumaturgy' && slot === undefined
        );
        return [...new Set(all.map(({ spell, perDay }) => `${spell}${perDay ? ` ${perDay}` : ''}`))];
      };
      expect([1, 3, 5].map((level) => [people, at(level)])).toEqual([
        [people, [cantrip]],
        [people, [cantrip, `${third} 1`]],
        [people, [cantrip, `${third} 1`, `${fifth} 1`]],
      ]);
      const presence = spellsOf(by(people)).some(({ spell }) => spell === 'thaumaturgy');
      expect(presence).toBe(people.startsWith('tiefling'));
    }
    const talks = (level: number) =>
      spellsOf(by('forest-gnome', 'fighter', level)).find(({ spell }) => spell === 'speak-with-animals')?.perDay;
    expect([1, 5, 9].map(talks)).toEqual([2, 3, 4]);
  });

  it('are cast by the one of three abilities each chose, the best of them where nothing is said', () => {
    const casts = (picks: ClassPicks, role: AdventurerRole = 'fighter') =>
      new Set(spellsOf(by('drow', role, 5, picks)).map((one) => one.by));
    expect(choicesFor('fighter', 1, '5.2.1', { people: 'drow' }).find(({ id }) => id === 'people-by')?.of).toEqual([
      'int',
      'wis',
      'cha',
    ]);
    expect([casts({}), casts({ 'people-by': 'int' })]).toEqual([new Set(['wis']), new Set(['int'])]);
    expect(choicesFor('fighter', 1, '5.2.1', { people: 'halfling' }).some(({ id }) => id === 'people-by')).toBe(false);
  });

  it('let a human have a skill and a feat of a past more, other than its own past’s unless it may be had twice', () => {
    const asked = (past: string, id: string) =>
      choicesFor('fighter', 1, '5.2.1', { people: 'human', past }).find((one) => one.id === id)?.of;
    const origins = FEATS['5.2.1'].filter(({ kind }) => kind === 'origin').map(({ id }) => id);
    expect(asked('criminal', 'versatile-feat')).toEqual(origins.filter((id) => id !== 'alert'));
    expect(asked('sage', 'versatile-feat')).toEqual(origins);
    expect(asked('sage', 'skillful.1')).toHaveLength(16);
    const one = by('human', 'fighter', 1, { past: 'soldier', 'versatile-feat': 'alert' });
    expect([named(one, 'Alert'), named(one, 'Savage Attacker')].every(Boolean)).toBe(true);
    expect(one.initiative).toBe(Math.floor((one.scores[1] - 10) / 2) + 2);
    expect(choicesFor('fighter', 1, '5.2.1', { people: 'orc' }).some(({ id }) => id === 'versatile-feat')).toBe(false);
  });

  it('may be initiated twice, once by a past and once for being human, out of another list each time', () => {
    const picks = { people: 'human', past: 'acolyte', 'versatile-feat': 'magic-initiate' };
    const asks = choicesFor('fighter', 1, '5.2.1', picks);
    const list = asks.find(({ id }) => id === 'initiate-list@1~versatile');
    expect(list?.of).toEqual(['druid', 'wizard']);
    expect(asks.filter(({ id }) => id.startsWith('initiate-cantrip'))).toHaveLength(4);
  });

  it('strike with the weapons their calling trains them with, whatever they are', () => {
    const swung = (people: string) =>
      by(people, 'wizard')
        .actions?.filter((one): one is AttackAction => one.kind === 'attack')
        .map(({ name }) => name);
    expect(swung('high-elf')).toEqual(swung('orc'));
  });
});

describe('the pasts', () => {
  const by = (past: string, edition: RulesEdition) => heroOf('fighter', 1, edition, { past });
  const adept = (one: Creature) => [...Object.keys(one.skills ?? {}), ...Object.keys(one.tools ?? {})];

  it('are proficient with what the books tell', () => {
    const TOLD = {
      acolyte: ['insight', 'religion', 'calligraphers-supplies'],
      criminal: ['sleight-of-hand', 'stealth', 'thieves-tools'],
      sage: ['arcana', 'history', 'calligraphers-supplies'],
      soldier: ['athletics', 'intimidation', 'dice-set'],
    };
    for (const [past, all] of Object.entries(TOLD))
      expect(adept(by(past, '5.2.1')), past).toEqual(expect.arrayContaining(all));
    expect(adept(by('acolyte', '5.1'))).toEqual(expect.arrayContaining(['insight', 'religion']));
    expect(choicesFor('fighter', 1, '5.2.1', { past: 'soldier' }).find(({ id }) => id === 'gaming-set.1')?.of).toEqual([
      'dice-set',
      'playing-cards',
      'dragonchess-set',
      'three-dragon-ante-set',
    ]);
  });

  it('come with a feat each by the newer rules, and with the regard of a temple for one of the older', () => {
    const FEAT = {
      acolyte: 'Magic Initiate',
      criminal: 'Alert',
      sage: 'Magic Initiate',
      soldier: 'Savage Attacker',
    };
    for (const [past, feat] of Object.entries(FEAT)) expect(named(by(past, '5.2.1'), feat), past).toBeDefined();
    const lists = (past: string) =>
      new Set(
        choicesFor('fighter', 1, '5.2.1', { past, people: 'orc' })
          .filter(({ id }) => id.startsWith('initiate-cantrip'))
          .flatMap(({ of }) => of.filter((one) => one === 'sacred-flame' || one === 'fire-bolt'))
      );
    expect([lists('acolyte'), lists('sage'), lists('soldier')]).toEqual([
      new Set(['sacred-flame']),
      new Set(['fire-bolt']),
      new Set(),
    ]);
    expect(
      [by('acolyte', '5.1'), by('own', '5.1')].map((one) => named(one, 'Shelter of the Faithful') !== undefined)
    ).toEqual([true, false]);
  });
});

describe('what somebody is proficient with by more than one thing', () => {
  const learnt = (role: AdventurerRole, edition: RulesEdition, picks: ClassPicks) =>
    choicesFor(role, 1, edition, picks).filter(({ id }) => id.startsWith('skills.'));

  it('is any other of its kind for its calling’s choice by the older rules, one for each it has already', () => {
    const [first, second] = learnt('fighter', '5.1', { people: 'half-orc', past: 'acolyte' });
    expect(first.of).toEqual(expect.arrayContaining(['arcana', 'stealth']));
    expect(first.of).not.toContain('insight');
    expect(second.of).toEqual(first.of.filter((one) => one !== first.value));
    const outside = { 'past-skills.1': 'nature', 'past-skills.2': 'medicine' };
    const [plain] = learnt('fighter', '5.1', { people: 'human', past: 'own', ...outside });
    expect(plain.of).not.toContain('arcana');
    const once = learnt('fighter', '5.1', { people: 'human', past: 'own', ...outside, 'past-skills.1': 'athletics' });
    expect(once.map(({ of }) => of.includes('arcana'))).toEqual([true, false]);
  });

  it('gives way where it is drawn to what was said of another choice', () => {
    const drawn = (picks: ClassPicks = {}) =>
      choicesFor('fighter', 1, '5.1', { people: 'human', past: 'own', ...picks }).filter(({ are }) => are === 'skills');
    const [ofPast] = drawn();
    expect(ofPast.id).toBe('past-skills.1');
    const wanted = drawn({ 'skills.1': ofPast.value });
    expect(wanted.find(({ id }) => id === 'skills.1')?.value).toBe(ofPast.value);
    expect(wanted[0].value).not.toBe(ofPast.value);
  });

  it('is none it has already, and no other either, by the newer', () => {
    for (const { of } of learnt('fighter', '5.2.1', { people: 'orc', past: 'soldier' })) {
      expect(of).not.toContain('athletics');
      expect(of).not.toContain('arcana');
    }
  });
});
