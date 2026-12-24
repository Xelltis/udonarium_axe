import { CREATURE_TYPES } from '@axe/domain/rules5e/creature-types';
import { spellOfFeature } from '@axe/domain/rules5e/feature-spells';
import { waysThrough } from '@axe/domain/rules5e/many-blows';
import {
  ABILITIES,
  abilityOfBlow,
  asRulesEdition,
  CONDITION_NAMES,
  Creature,
  CREATURE_SIZES,
  CreatureAction,
  DAMAGE_KINDS,
  DEFAULT_RULES_EDITION,
  EffectArea,
  HitEffect,
  isConditionName,
  modifierOf,
  proficiencyOf,
  RULES_EDITIONS,
  RulesEdition,
  SaveAsked,
  SpellKnown,
  StaysAsked,
} from '@axe/domain/rules5e/rules-data';
import { diceOf } from '@axe/domain/rules5e/rules-dice';
import { dummy, rulesNames, rulesShelf } from '@axe/testing/rules5e-fights';

/** Everything a creature does, with which list it is out of. */
function actionsOf(creature: Creature): CreatureAction[] {
  const { actions, bonus, reactions, legendary } = creature;
  return [...(actions ?? []), ...(bonus ?? []), ...(reactions ?? []), ...(legendary ?? [])];
}

/** Every effect written anywhere in something, found by the words effects are kept under. */
function effectsIn(value: unknown): HitEffect[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, inner]) => [
    ...(['hit', 'fail', 'both', 'worse'].includes(key) ? [inner as HitEffect] : []),
    ...effectsIn(inner),
  ]);
}

function valuesOf(value: unknown, key: string): unknown[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([name, inner]) => [...(name === key ? [inner] : []), ...valuesOf(inner, key)]);
}

const COUNTS: Readonly<Record<RulesEdition, { monsters: number; spells: number }>> = {
  '5.2.1': { monsters: 330, spells: 339 },
  '5.1': { monsters: 317, spells: 319 },
};

describe.each(RULES_EDITIONS)('the data of the rules, %s', (edition) => {
  const { monsters, spells } = rulesShelf(edition);

  it('holds every monster and every spell of the book', () => {
    expect(monsters).toHaveLength(COUNTS[edition].monsters);
    expect(spells).toHaveLength(COUNTS[edition].spells);
    expect(new Set(monsters.map((one) => one.id)).size).toBe(monsters.length);
    expect(new Set(spells.map((one) => one.id)).size).toBe(spells.length);
  });

  it('gives every monster the numbers a fight cannot do without', () => {
    for (const one of monsters) {
      expect(one.ac, one.id).toBeGreaterThanOrEqual(5);
      expect(one.ac, one.id).toBeLessThanOrEqual(25);
      expect(one.hp, one.id).toBeGreaterThan(0);
      expect(one.scores, one.id).toHaveLength(6);
      expect(one.saves, one.id).toHaveLength(6);
      for (const score of one.scores) expect(score, one.id).toBeGreaterThanOrEqual(1);
      expect(one.cr, one.id).toBeGreaterThanOrEqual(0);
      expect(one.cr, one.id).toBeLessThanOrEqual(30);
      expect(typeof one.xp, one.id).toBe('number');
      expect(Math.max(...Object.values(one.speed).map(Number)), one.id).toBeGreaterThanOrEqual(0);
      expect(CREATURE_SIZES, one.id).toContain(one.size);
      expect(CREATURE_TYPES, one.id).toContain(one.type);
    }
  });

  it('writes hit points that the hit dice come to on the average', () => {
    const off = monsters.filter((one) => {
      const dice = diceOf(one.hitDice);
      if (!dice) return true;
      return Math.abs(Math.floor((dice.count * (dice.sides + 1)) / 2 + dice.plus) - one.hp) > 1;
    });
    expect(off.map((one) => `${one.id} ${one.hp} ${one.hitDice}`)).toEqual([]);
  });

  it('writes no save lower than the score it comes from', () => {
    const off = monsters.filter((one) => one.saves.some((save, at) => save < modifierOf(one.scores[at])));
    expect(off.map((one) => one.id)).toEqual([]);
  });

  it('writes dice that can be read, of kinds there are, and conditions there are', () => {
    for (const one of [...monsters, ...spells]) {
      for (const effect of effectsIn(one)) {
        for (const { dice, type } of effect.damage ?? []) {
          expect(diceOf(dice), `${one.id}: ${dice}`).not.toBeNull();
          for (const kind of Array.isArray(type) ? type : [type]) expect([...DAMAGE_KINDS, 'same']).toContain(kind);
        }
        for (const { is } of effect.conditions ?? []) expect(CONDITION_NAMES, one.id).toContain(is);
      }
    }
  });

  it('asks for saves of an ability there is, or none of a lasting area that harms with none, and spreads areas that are somewhere', () => {
    for (const one of [...monsters, ...spells]) {
      const lasting = (valuesOf(one, 'stays') as (StaysAsked | string)[]).filter((value) => typeof value === 'object');
      const rest: unknown = JSON.parse(JSON.stringify(one), (key, value) =>
        key === 'stays' && typeof value === 'object' ? { ...value, save: undefined } : value
      );
      for (const save of valuesOf(rest, 'save').filter((value) => value !== undefined)) {
        expect(ABILITIES, `${one.id}: ${JSON.stringify(save)}`).toContain(save as SaveAsked['save']);
      }
      for (const { save } of lasting) {
        if (save !== undefined) expect([...ABILITIES, 'none'], one.id).toContain(save);
      }
      for (const area of valuesOf(one, 'area') as EffectArea[]) {
        expect(['cone', 'line', 'emanation', 'sphere', 'cube', 'near', 'wave'], one.id).toContain(area.shape);
        expect(area.size, one.id).toBeGreaterThanOrEqual(5);
      }
    }
  });

  it('strikes the blows of an attack of several with actions the monster has', () => {
    const lost: string[] = [];
    for (const one of monsters) {
      const spelled = (one.traits ?? []).filter(({ kind }) => kind === 'spells');
      const names = new Set([...(one.actions ?? []), ...(one.bonus ?? []), ...spelled].map(({ name }) => name));
      for (const action of actionsOf(one)) {
        if (action.kind !== 'multi') continue;
        const { swap, follows } = action;
        const steps = [...waysThrough(action).flat(), ...(follows ? [follows.step] : [])];
        for (const name of [...steps.flatMap(({ of }) => of), ...(swap?.of ?? []), ...(swap?.from ?? [])]) {
          if (!names.has(name)) lost.push(`${one.id}: ${name}`);
        }
      }
    }
    expect(lost).toEqual([]);
  });

  it('casts only spells that are written, or that a feature is cast as', () => {
    const known = new Set(spells.map((one) => one.id));
    const lists = monsters.flatMap((one) => valuesOf(one, 'spells')).filter((value) => Array.isArray(value));
    const listed = lists.flat() as (SpellKnown | string)[];
    const cast = listed.map((one) => (typeof one === 'string' ? { spell: one } : one));
    expect(cast.length).toBeGreaterThan(100);
    const unwritten = [...new Set(cast.map((one) => one.spell))].filter((id) => !known.has(id));
    expect(unwritten).toContain('create-whirlwind');
    expect(unwritten.filter((id) => !spellOfFeature(id, edition))).toEqual([]);
  });

  it('keeps the words of every action, for what has to be judged by hand', () => {
    for (const one of monsters)
      for (const action of actionsOf(one)) expect(action.text.length, one.id).toBeGreaterThan(10);
  });

  it('gives no two things a creature has or does in one list the same name', () => {
    const twice: string[] = [];
    for (const one of monsters) {
      for (const list of [one.traits, one.actions, one.bonus, one.reactions, one.legendary]) {
        const names = (list ?? []).map((entry) => entry.name);
        twice.push(...names.filter((name, at) => names.indexOf(name) !== at).map((name) => `${one.id}: ${name}`));
      }
    }
    expect(twice).toEqual([]);
  });

  it('keeps the variants the book sets beside a stat block out of it', () => {
    const texts = monsters.flatMap((one) => [...(one.traits ?? []), ...actionsOf(one)].map((entry) => entry.text));
    expect(texts.filter((text) => text.includes('Variant:'))).toEqual([]);
  });

  it('leaves no pair of hyphens where the lines of the book were joined', () => {
    const texts = [...monsters.flatMap(actionsOf), ...spells].map((one) => one.text);
    expect(texts.filter((text) => /\w--\w/.test(text))).toEqual([]);
  });

  it('has a Japanese name for everything in it', () => {
    const names = rulesNames();
    const lost: string[] = [];
    for (const one of monsters) {
      if (!names.monsters[one.id]) lost.push(one.id);
      for (const action of actionsOf(one)) if (!names.actions[action.name]) lost.push(action.name);
      for (const trait of one.traits ?? []) if (!names.traits[trait.name]) lost.push(trait.name);
    }
    for (const one of spells) if (!names.spells[one.id]) lost.push(one.id);
    expect(lost).toEqual([]);
  });
});

describe('the numbers written the same in both books', () => {
  it.each([
    ['5.2.1', 'adult-red-dragon', { ac: 19, hp: 256, cr: 17, xp: 18000 }],
    ['5.1', 'adult-red-dragon', { ac: 19, hp: 256, cr: 17, xp: 18000 }],
    ['5.2.1', 'ghoul', { ac: 12, hp: 22, cr: 1, xp: 200 }],
    ['5.1', 'ghoul', { ac: 12, hp: 22, cr: 1, xp: 200 }],
    ['5.2.1', 'skeleton', { ac: 14, hp: 13, cr: 0.25, xp: 50 }],
    ['5.1', 'skeleton', { ac: 13, hp: 13, cr: 0.25, xp: 50 }],
    ['5.1', 'zombie', { ac: 8, hp: 22, cr: 0.25, xp: 50 }],
  ] as const)('%s %s', (edition, id, numbers) => {
    expect(rulesShelf(edition).monster(id)).toMatchObject(numbers);
  });
});

describe('the stat blocks of the 5.1 book, apart from the lore written after them', () => {
  const { monster } = rulesShelf('5.1');

  /** The words of what a creature has or does, by the list it is in and its name. */
  function wordsOf(id: string, list: 'traits' | 'actions' | 'reactions', name: string): string {
    const entries: readonly { name: string; text: string }[] = monster(id)[list] ?? [];
    const entry = entries.find((one) => one.name === name);
    if (!entry) throw new Error(`no ${name} in the ${list} of ${id}`);
    return entry.text;
  }

  it.each([
    ['worg', 'actions', 'Bite', 'or be knocked prone.'],
    ['acolyte', 'actions', 'Club', 'Hit: 2 (1d4) bludgeoning damage.'],
    ['giant-shark', 'actions', 'Bite', 'Hit: 22 (3d10 + 6) piercing damage.'],
    ['frog', 'traits', 'Standing Leap', 'with or without a running start.'],
    ['bandit-captain', 'reactions', 'Parry', 'be wielding a melee weapon.'],
    ['swarm-of-ravens', 'actions', 'Beaks', 'if the swarm has half of its hit points or fewer.'],
  ] as const)('ends the %s %s %s where its stat block does', (id, list, name, end) => {
    expect(wordsOf(id, list, name).endsWith(end)).toBe(true);
  });

  it('gives a giant rat only the bite of its own, not that of a diseased one', () => {
    const bites = (monster('giant-rat').actions ?? []).filter((one) => one.name === 'Bite');
    expect(bites).toHaveLength(1);
    expect(bites[0].text).not.toContain('disease');
  });

  it('keeps the gaze of a basilisk, though the book sets its name in bold alone', () => {
    expect(wordsOf('basilisk', 'traits', 'Petrifying Gaze')).toMatch(/^If a creature starts its turn within 30 feet/);
  });
});

describe('the spells the stat blocks cast, read whole', () => {
  /** The spells of a list of spells a creature has, each with what is said of it beside its name. */
  function castBy(edition: RulesEdition, id: string, name: string): SpellKnown[] {
    const { monster } = rulesShelf(edition);
    const all = [
      ...(monster(id).traits ?? []),
      ...[monster(id).actions, monster(id).bonus].flatMap((one) => one ?? []),
    ];
    const found = all.find((one) => one.name === name);
    if (!found || !('spells' in found) || !found.spells) throw new Error(`no ${name} for ${id}`);
    return found.spells;
  }

  it('gives an archmage of the older book its time stop, and marks what it casts before a fight', () => {
    const spells = castBy('5.1', 'archmage', 'Spellcasting');
    expect(spells).toContainEqual({ spell: 'time-stop', slot: 9 });
    expect(spells.filter(({ ahead }) => ahead).map(({ spell }) => spell)).toEqual([
      'mage-armor',
      'stoneskin',
      'mind-blank',
    ]);
  });

  it('lets a unicorn bless with either of the two spells its book names', () => {
    expect(castBy('5.2.1', 'unicorn', "Unicorn's Blessing").map(({ spell }) => spell)).toEqual([
      'cure-wounds',
      'lesser-restoration',
    ]);
  });

  it('has a pit fiend cast two fireballs, one of which it may give over to another spell', () => {
    const hellfire = (rulesShelf('5.2.1').monster('pit-fiend').actions ?? []).find(
      (one) => one.name === 'Hellfire Spellcasting'
    );
    expect(hellfire).toMatchObject({
      kind: 'spells',
      dc: 21,
      casts: 2,
      spells: [{ spell: 'fireball', level: 5 }],
      swap: [{ spell: 'hold-monster', level: 7 }, { spell: 'wall-of-fire' }],
    });
  });
});

describe('the classes the spells of each book are on', () => {
  const CLASSES = ['bard', 'cleric', 'druid', 'paladin', 'ranger', 'sorcerer', 'warlock', 'wizard'];

  it.each(RULES_EDITIONS)('puts every spell of %s on a class or more that casts spells', (edition) => {
    for (const { id, classes } of rulesShelf(edition).spells) {
      expect(classes?.length, id).toBeGreaterThan(0);
      for (const one of classes ?? []) expect(CLASSES, id).toContain(one);
    }
  });

  it('takes the lists of the older book from that book, which differ from those of the newer', () => {
    const older = rulesShelf('5.1').spellOf;
    const newer = rulesShelf('5.2.1').spellOf;
    expect(older('augury')?.classes).toEqual(['cleric']);
    expect(newer('augury')?.classes).toEqual(['cleric', 'druid', 'wizard']);
    expect(older('eldritch-blast')?.classes).toEqual(['warlock']);
  });
});

describe('what is worked out from the numbers', () => {
  it('turns a score into its modifier and a challenge into its bonus', () => {
    expect([1, 8, 10, 11, 15, 30].map(modifierOf)).toEqual([-5, -1, 0, 0, 2, 10]);
    expect([0, 0.25, 4, 5, 9, 17, 30].map(proficiencyOf)).toEqual([2, 2, 2, 3, 4, 6, 9]);
  });

  it('finds what a blow is struck with in its attack bonus, where nothing tells of it', () => {
    const creature = dummy({ cr: 1, scores: [14, 16, 10, 18, 10, 10] });
    const blow = (bonus: number, to: 'melee' | 'ranged' | 'either' = 'melee') =>
      ({ kind: 'attack', name: 'Blow', text: '', to, bonus }) as const;
    const both = (bonus: number, to?: 'melee' | 'ranged') =>
      (['5.1', '5.2.1'] as const).map((edition) => abilityOfBlow(creature, blow(bonus, to), edition));
    expect([both(4), both(5), both(6), both(6, 'ranged'), both(9, 'ranged')]).toEqual([
      ['str', 'str'],
      ['dex', 'dex'],
      ['str', 'int'],
      ['dex', 'int'],
      ['dex', 'dex'],
    ]);
    const even = dummy({ cr: 1, scores: [14, 14, 10, 10, 10, 10] });
    expect(
      [blow(4), blow(4, 'ranged'), blow(4, 'either')].map((action) => abilityOfBlow(even, action, '5.2.1'))
    ).toEqual(['str', 'dex', 'str']);
    const seasoned = dummy({ cr: 5, scores: [14, 16, 10, 10, 10, 10] });
    expect([blow(5), blow(6)].map((action) => abilityOfBlow(seasoned, action, '5.1'))).toEqual(['str', 'dex']);
    expect(abilityOfBlow(creature, { ...blow(5), by: 'str' }, '5.1')).toBe('str');
    expect(abilityOfBlow(creature, { ...blow(4), spell: true }, '5.1')).toBeUndefined();
  });

  it('takes anything but the name of an edition for the newer one', () => {
    expect(asRulesEdition('5.1')).toBe('5.1');
    for (const value of ['', undefined, null, '4', 5.1]) expect(asRulesEdition(value)).toBe(DEFAULT_RULES_EDITION);
  });

  it('tells the name of a condition from any other word', () => {
    expect(CONDITION_NAMES.every(isConditionName)).toBe(true);
    expect(['', 'bogus', 'Poisoned', 'poison'].some(isConditionName)).toBe(false);
  });
});
