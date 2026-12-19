import {
  abilityOfSkill,
  ARMOURED,
  blowNamed,
  castsOfOwn,
  DRAGON_KINDS,
  type GearBook,
  guarded,
  IN_CHAIN,
  IN_PLATE,
  IN_SCALE,
  IN_STUDDED,
  isCaster,
  isKnownAs,
  isOwn,
  isTagged,
  proficiencyOf,
  sharpened,
  SHIELD_TRAINED,
  SOFT_FOOTED,
  withAction,
  withBlow,
  withResists,
  withScore,
  withTag,
  withTrait,
} from '@axe/domain/rules5e/gear-kit';
import { CALLING_GEAR } from '@axe/domain/rules5e/magic-called';
import { CHARGED_GEAR } from '@axe/domain/rules5e/magic-charged';
import { bowsHarder, MAGIC_WEAPONS } from '@axe/domain/rules5e/magic-weapons';
import {
  type Ability,
  type AttackAction,
  CLANKING,
  type Creature,
  type DamageKind,
  modifierOf,
  RULES_EDITIONS,
  type RulesEdition,
} from '@axe/domain/rules5e/rules-data';

const BOTH = RULES_EDITIONS;
const NEWER: readonly RulesEdition[] = ['5.2.1'];
const OLDER: readonly RulesEdition[] = ['5.1'];
const STEEL: readonly DamageKind[] = ['bludgeoning', 'piercing', 'slashing'];

/** The scores the belts of the giants give, by the giant, with how hard each is to come by. */
const GIANT_BELTS = {
  hill: [21, 'rare'],
  stone: [23, 'veryRare'],
  frost: [23, 'veryRare'],
  fire: [25, 'veryRare'],
  cloud: [27, 'legendary'],
  storm: [29, 'legendary'],
} as const;

/** The scores the stones that circle a head add two to, by what each stone is called. */
const SCORE_STONES: Readonly<Record<string, Ability>> = {
  agility: 'dex',
  fortitude: 'con',
  insight: 'wis',
  intellect: 'int',
  leadership: 'cha',
  strength: 'str',
};

function titled(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** One whose score is made so much, where it is less. */
function scoreOf(ability: Ability, score: number): GearBook['does'] {
  return (creature) => withScore(creature, ability, () => score);
}

/** One who takes poison as a dwarf does, and sees in the dark as one. */
function dwarven(creature: Creature, name: string): Creature {
  const tough = withResists(
    withScore(creature, 'con', (score) => Math.min(20, score + 2)),
    'poison'
  );
  const seeing = { ...tough, senses: { ...tough.senses, darkvision: Math.max(60, tough.senses?.darkvision ?? 0) } };
  return seeing.traits?.some(({ does }) => does === 'dwarvenResilience')
    ? seeing
    : withTrait(seeing, name, 'dwarvenResilience');
}

/** One who is first to act more often, and notices more without looking. */
function alert(creature: Creature, name: string): Creature {
  const keen = { ...creature, passivePerception: creature.passivePerception + 5 };
  return keen.traits?.some(({ does }) => does === 'quickToAct') ? keen : withTrait(keen, name, 'quickToAct');
}

/** One whose every practised roll adds one more: blows, spells, and the saves and skills that add it. */
function masterly(creature: Creature): Creature {
  const skill = proficiencyOf(creature);
  const mods = creature.scores.map(modifierOf);
  const better = (bonus: number, mod: number): number => bonus + Math.max(0, Math.round((bonus - mod) / skill));
  const skills = Object.fromEntries(
    Object.entries(creature.skills ?? {}).map(([name, bonus]) => [
      name,
      better(bonus, mods[ABILITY_AT[abilityOfSkill(name)]]),
    ])
  );
  const more = <T extends { dc?: number; bonus?: number }>(one: T): T => ({
    ...one,
    ...(one.dc !== undefined ? { dc: one.dc + 1 } : {}),
    ...(one.bonus !== undefined ? { bonus: one.bonus + 1 } : {}),
  });
  return {
    ...creature,
    saves: creature.saves.map((save, at) => better(save, mods[at])),
    ...(creature.skills ? { skills } : {}),
    passivePerception:
      creature.passivePerception + (skills['perception'] ?? 0) - (creature.skills?.['perception'] ?? 0),
    ...(creature.traits
      ? { traits: creature.traits.map((trait) => (trait.kind === 'spells' ? more(trait) : trait)) }
      : {}),
    ...(creature.actions
      ? {
          actions: creature.actions.map((action) =>
            action.kind === 'attack' || action.kind === 'spells' ? more(action) : action
          ),
        }
      : {}),
    ...(creature.bonus
      ? { bonus: creature.bonus.map((action) => (action.kind === 'attack' ? more(action) : action)) }
      : {}),
  };
}

/** The blow struck with a shield that pushes whoever it hits away, among the blows of an attack of several. */
function bashing(creature: Creature, name: string): Creature {
  const str = modifierOf(creature.scores[0]);
  const bash: AttackAction = {
    kind: 'attack',
    name,
    text: '',
    to: 'melee',
    by: 'str',
    bonus: proficiencyOf(creature) + str,
    reach: 5,
    magical: true,
    hit: { damage: [{ dice: `2d6+${2 + str}`, type: 'force' }], push: 10 },
  };
  const armed = withAction(creature, bash);
  return {
    ...armed,
    actions: armed.actions?.map((action) =>
      action.kind === 'multi'
        ? { ...action, steps: action.steps.map((step) => ({ ...step, of: [...step.of, name] })) }
        : action
    ),
  };
}

/**
 * Everything to wear and to hold that the books have and the rules here do something for, but the weapons.
 * What a thing does is all of it that bears on a fight; what it does besides is left to the table.
 */
export const WORN_GEAR: Readonly<Record<string, GearBook>> = {
  armour: {
    name: 'Armor',
    rarity: ['rare', 'veryRare', 'legendary'],
    where: 'armour',
    suits: (creature) => isTagged(creature, ARMOURED),
    does: (creature, plus) => ({ ...creature, ac: creature.ac + plus }),
  },
  'adamantine-armour': {
    name: 'Adamantine Armor',
    rarity: ['uncommon'],
    where: 'armour',
    suits: (creature) => isTagged(creature, CLANKING),
    does: (creature) => withTrait(creature, 'adamantine-armour', 'critProof'),
  },
  'mithral-armour': {
    name: 'Mithral Armor',
    rarity: ['uncommon'],
    where: 'armour',
    suits: (creature) => isKnownAs(creature, CLANKING),
    does: (creature) => ({ ...creature, tags: creature.tags?.filter((tag) => tag !== CLANKING) }),
  },
  'armour-of-resistance': {
    name: 'Armor of Resistance',
    rarity: ['rare'],
    of: 'harm',
    where: 'armour',
    attuned: BOTH,
    suits: (creature, of) => isTagged(creature, ARMOURED) && !creature.resists?.includes(of as DamageKind),
    does: (creature, _, of) => withResists(creature, of as DamageKind),
  },
  'armour-of-invulnerability': {
    name: 'Armor of Invulnerability',
    rarity: ['legendary'],
    where: 'armour',
    attuned: BOTH,
    suits: (creature) => isTagged(creature, IN_PLATE),
    does: (creature, _, __, edition) =>
      edition === '5.1' ? withResists(creature, 'nonmagical') : withResists(creature, ...STEEL),
  },
  'dragon-scale-mail': {
    name: 'Dragon Scale Mail',
    rarity: ['veryRare'],
    of: 'harm',
    kinds: DRAGON_KINDS,
    where: 'armour',
    attuned: BOTH,
    suits: (creature) => isTagged(creature, IN_SCALE),
    does: (creature, _, of) => withResists({ ...creature, ac: creature.ac + 1 }, of as DamageKind),
  },
  'dwarven-plate': {
    name: 'Dwarven Plate',
    rarity: ['veryRare'],
    where: 'armour',
    suits: (creature) => isTagged(creature, IN_PLATE),
    does: (creature) => ({ ...creature, ac: creature.ac + 2 }),
  },
  'elven-chain': {
    name: 'Elven Chain',
    rarity: ['rare'],
    where: 'armour',
    suits: (creature) => isTagged(creature, IN_CHAIN),
    does: (creature) => ({ ...creature, ac: creature.ac + 1 }),
  },
  'glamoured-studded-leather': {
    name: 'Glamoured Studded Leather',
    rarity: ['rare'],
    where: 'armour',
    suits: (creature) => isTagged(creature, IN_STUDDED),
    does: (creature) => ({ ...creature, ac: creature.ac + 1 }),
  },
  shield: {
    name: 'Shield',
    rarity: ['uncommon', 'rare', 'veryRare'],
    where: 'shield',
    suits: (creature) => isTagged(creature, 'shield'),
    does: (creature, plus) => ({ ...creature, ac: creature.ac + plus }),
  },
  'animated-shield': {
    name: 'Animated Shield',
    rarity: ['veryRare'],
    where: 'shield',
    attuned: BOTH,
    suits: (creature) => isKnownAs(creature, SHIELD_TRAINED) && !isKnownAs(creature, 'shield'),
    does: (creature) => ({ ...creature, ac: creature.ac + 2 }),
  },
  'arrow-catching-shield': {
    name: 'Arrow-Catching Shield',
    rarity: ['rare'],
    where: 'shield',
    attuned: BOTH,
    suits: (creature) => isTagged(creature, 'shield'),
    does: (creature) => withTrait(creature, 'arrow-catching-shield', 'missileWard', { bonus: 2 }),
  },
  'sentinel-shield': {
    name: 'Sentinel Shield',
    rarity: ['uncommon'],
    older: [],
    where: 'shield',
    suits: (creature) => isTagged(creature, 'shield'),
    does: (creature) => alert(creature, 'sentinel-shield'),
  },
  'shield-of-the-cavalier': {
    name: 'Shield of the Cavalier',
    rarity: ['veryRare'],
    older: [],
    where: 'shield',
    attuned: NEWER,
    suits: (creature) => isTagged(creature, 'shield'),
    does: (creature) => bashing({ ...creature, ac: creature.ac + 2 }, 'shield-of-the-cavalier'),
  },
  'spellguard-shield': {
    name: 'Spellguard Shield',
    rarity: ['veryRare'],
    where: 'shield',
    attuned: BOTH,
    suits: (creature) => isTagged(creature, 'shield'),
    does: (creature) => withTrait(spellProof(creature, 'spellguard-shield'), 'spellguard-shield', 'spellWard'),
  },
  'bracers-of-defense': {
    name: 'Bracers of Defense',
    rarity: ['rare'],
    where: 'arms',
    attuned: BOTH,
    suits: (creature) => isOwn(creature) || !(isTagged(creature, ARMOURED) || isTagged(creature, 'shield')),
    does: (creature) => ({ ...creature, ac: creature.ac + 2 }),
  },
  'bracers-of-archery': {
    name: 'Bracers of Archery',
    rarity: ['uncommon'],
    where: 'arms',
    attuned: BOTH,
    suits: (creature) => BOWS.some((bow) => blowNamed(creature, bow) !== undefined),
    does: bowsHarder,
  },
  'cloak-of-protection': {
    name: 'Cloak of Protection',
    rarity: ['uncommon'],
    where: 'cloak',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => guarded(creature),
  },
  'cloak-of-displacement': {
    name: 'Cloak of Displacement',
    rarity: ['rare'],
    where: 'cloak',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => withTrait(creature, 'cloak-of-displacement', 'displaced'),
  },
  'cloak-of-elvenkind': {
    name: 'Cloak of Elvenkind',
    rarity: ['uncommon'],
    where: 'cloak',
    attuned: BOTH,
    suits: (creature) => !isKnownAs(creature, SOFT_FOOTED),
    does: (creature) => withTag(creature, SOFT_FOOTED),
  },
  'mantle-of-spell-resistance': {
    name: 'Mantle of Spell Resistance',
    rarity: ['rare'],
    where: 'cloak',
    attuned: BOTH,
    suits: (creature) => !isSpellProof(creature),
    does: (creature) => spellProof(creature, 'mantle-of-spell-resistance'),
  },
  'ring-of-protection': {
    name: 'Ring of Protection',
    rarity: ['rare'],
    where: 'ring',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => guarded(creature),
  },
  'ring-of-resistance': {
    name: 'Ring of Resistance',
    rarity: ['rare'],
    of: 'harm',
    where: 'ring',
    attuned: OLDER,
    suits: (creature, of) => !creature.resists?.includes(of as DamageKind),
    does: (creature, _, of) => withResists(creature, of as DamageKind),
  },
  'ring-of-warmth': {
    name: 'Ring of Warmth',
    rarity: ['uncommon'],
    where: 'ring',
    attuned: BOTH,
    suits: (creature) => !creature.resists?.includes('cold'),
    does: (creature) => withResists(creature, 'cold'),
  },
  'ring-of-evasion': {
    name: 'Ring of Evasion',
    rarity: ['rare'],
    where: 'ring',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => withTrait(creature, 'ring-of-evasion', 'savesAnyway', { save: 'dex', perDay: 3 }),
  },
  'ring-of-free-action': {
    name: 'Ring of Free Action',
    rarity: ['rare'],
    where: 'ring',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => withTrait(creature, 'ring-of-free-action', 'freeAction'),
  },
  'ring-of-spell-turning': {
    name: 'Ring of Spell Turning',
    rarity: ['legendary'],
    where: 'ring',
    attuned: BOTH,
    suits: (creature) => !isSpellProof(creature),
    does: (creature) => spellProof(creature, 'ring-of-spell-turning'),
  },
  'amulet-of-health': {
    name: 'Amulet of Health',
    rarity: ['rare'],
    where: 'neck',
    attuned: BOTH,
    suits: (creature) => isOwn(creature) || creature.scores[2] < 19,
    does: scoreOf('con', 19),
  },
  'brooch-of-shielding': {
    name: 'Brooch of Shielding',
    rarity: ['uncommon'],
    where: 'neck',
    attuned: BOTH,
    suits: (creature) => !creature.resists?.includes('force'),
    does: (creature) => withTrait(withResists(creature, 'force'), 'brooch-of-shielding', 'dartProof'),
  },
  'periapt-of-proof-against-poison': {
    name: 'Periapt of Proof against Poison',
    rarity: ['rare'],
    where: 'neck',
    attuned: NEWER,
    suits: (creature) => !creature.immune?.includes('poison'),
    does: (creature) => ({
      ...creature,
      immune: [...(creature.immune ?? []), 'poison'],
      conditionImmune: [...(creature.conditionImmune ?? []), 'poisoned'],
    }),
  },
  'periapt-of-wound-closure': {
    name: 'Periapt of Wound Closure',
    rarity: ['uncommon'],
    where: 'neck',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => withTrait(creature, 'periapt-of-wound-closure', 'woundCloser'),
  },
  'scarab-of-protection': {
    name: 'Scarab of Protection',
    rarity: ['legendary'],
    where: 'neck',
    attuned: BOTH,
    suits: () => true,
    does: (creature, _, __, edition) => {
      const warded = isSpellProof(creature) ? creature : spellProof(creature, 'scarab-of-protection');
      return edition === '5.1' ? warded : { ...warded, ac: warded.ac + 1 };
    },
  },
  'belt-of-dwarvenkind': {
    name: 'Belt of Dwarvenkind',
    rarity: ['rare'],
    where: 'belt',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => dwarven(creature, 'belt-of-dwarvenkind'),
  },
  ...Object.fromEntries(
    Object.entries(GIANT_BELTS).map(([giant, [score, rarity]]): [string, GearBook] => [
      `belt-of-${giant}-giant-strength`,
      {
        name: `Belt of ${titled(giant)} Giant Strength`,
        rarity: [rarity],
        where: 'belt',
        attuned: BOTH,
        suits: (creature) => isOwn(creature) || (creature.scores[0] < score && hasBlowBy(creature, 'str')),
        does: scoreOf('str', score),
      },
    ])
  ),
  'gauntlets-of-ogre-power': {
    name: 'Gauntlets of Ogre Power',
    rarity: ['uncommon'],
    where: 'hands',
    attuned: BOTH,
    suits: (creature) => isOwn(creature) || (creature.scores[0] < 19 && hasBlowBy(creature, 'str')),
    does: scoreOf('str', 19),
  },
  'headband-of-intellect': {
    name: 'Headband of Intellect',
    rarity: ['uncommon'],
    where: 'head',
    attuned: BOTH,
    suits: (creature) =>
      isOwn(creature) || (creature.scores[3] < 19 && castsOfOwn(creature).some(({ ability }) => ability === 'int')),
    does: scoreOf('int', 19),
  },
  'goggles-of-night': {
    name: 'Goggles of Night',
    rarity: ['uncommon'],
    where: 'eyes',
    suits: () => true,
    does: (creature, _, __, edition) => {
      const now = creature.senses?.darkvision ?? 0;
      return {
        ...creature,
        senses: { ...creature.senses, darkvision: edition === '5.1' ? Math.max(60, now) : now + 60 },
      };
    },
  },
  'boots-of-elvenkind': {
    name: 'Boots of Elvenkind',
    rarity: ['uncommon'],
    where: 'feet',
    suits: () => true,
    does: (creature) => withTag(creature, SOFT_FOOTED),
  },
  'boots-of-the-winterlands': {
    name: 'Boots of the Winterlands',
    rarity: ['uncommon'],
    where: 'feet',
    attuned: BOTH,
    suits: (creature) => !creature.resists?.includes('cold'),
    does: (creature) => withResists(creature, 'cold'),
  },
  'robe-of-the-archmagi': {
    name: 'Robe of the Archmagi',
    rarity: ['legendary'],
    where: 'body',
    attuned: BOTH,
    suits: (creature) =>
      isOwn(creature) ? isCaster(creature) : ['wizard', 'sorcerer', 'warlock'].includes(creature.id),
    does: (creature) => {
      const robed = isSpellProof(creature) ? creature : spellProof(creature, 'robe-of-the-archmagi');
      const base = 15 + modifierOf(robed.scores[1]);
      const ac = isKnownAs(robed, ARMOURED) ? robed.ac : Math.max(robed.ac, base);
      return warMage({ ...robed, ac }, 2, true);
    },
  },
  'rod-of-alertness': {
    name: 'Rod of Alertness',
    rarity: ['veryRare'],
    where: 'hand',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => alert(creature, 'rod-of-alertness'),
  },
  'wand-of-the-war-mage': {
    name: 'Wand of the War Mage',
    rarity: ['uncommon', 'rare', 'veryRare'],
    where: 'hand',
    attuned: BOTH,
    suits: (creature) => castsOfOwn(creature).some(({ bonus }) => bonus !== undefined),
    does: (creature, plus) => warMage(creature, plus, false),
  },
  'stone-of-good-luck': {
    name: 'Stone of Good Luck',
    rarity: ['uncommon'],
    where: 'bag',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => ({
      ...creature,
      initiative: creature.initiative + 1,
      passivePerception: creature.passivePerception + 1,
      saves: creature.saves.map((save) => save + 1),
      skills: Object.fromEntries(Object.entries(creature.skills ?? {}).map(([skill, bonus]) => [skill, bonus + 1])),
    }),
  },
  'pearl-of-power': {
    name: 'Pearl of Power',
    rarity: ['uncommon'],
    where: 'bag',
    attuned: BOTH,
    suits: (creature) => castsOfOwn(creature).some(({ slots }) => slots !== undefined),
    does: (creature) => withTrait(creature, 'pearl-of-power', 'slotBack', { perDay: 1 }),
  },
  ...Object.fromEntries(
    Object.entries(SCORE_STONES).map(([stone, ability]): [string, GearBook] => [
      `ioun-stone-of-${stone}`,
      {
        name: `Ioun Stone of ${titled(stone)}`,
        rarity: ['veryRare'],
        where: 'bag',
        attuned: BOTH,
        suits: (creature) => isOwn(creature) || creature.scores[ABILITY_AT[ability]] < 20,
        does: (creature) => withScore(creature, ability, (score) => Math.min(20, score + 2)),
      },
    ])
  ),
  'ioun-stone-of-protection': {
    name: 'Ioun Stone of Protection',
    rarity: ['rare'],
    where: 'bag',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => ({ ...creature, ac: creature.ac + 1 }),
  },
  'ioun-stone-of-mastery': {
    name: 'Ioun Stone of Mastery',
    rarity: ['legendary'],
    where: 'bag',
    attuned: BOTH,
    suits: (creature) => !isOwn(creature),
    does: masterly,
  },
};

const BOWS = ['Longbow', 'Shortbow'] as const;
const ABILITY_AT: Readonly<Record<Ability, number>> = { str: 0, dex: 1, con: 2, int: 3, wis: 4, cha: 5 };

function hasBlowBy({ actions, bonus }: Creature, ability: Ability): boolean {
  return [...(actions ?? []), ...(bonus ?? [])].some((action) => action.kind === 'attack' && action.by === ability);
}

function isSpellProof({ traits }: Creature): boolean {
  return traits?.some(({ does }) => does === 'magicResistance') === true;
}

function spellProof(creature: Creature, name: string): Creature {
  return isSpellProof(creature) ? creature : withTrait(creature, name, 'magicResistance');
}

/** One whose spells strike so much better, and are so much harder to resist where the thing does that too. */
function warMage(creature: Creature, plus: number, harderToo: boolean): Creature {
  return {
    ...creature,
    actions: creature.actions?.map((action) =>
      action.kind === 'spells'
        ? {
            ...action,
            ...(action.bonus !== undefined ? { bonus: action.bonus + plus } : {}),
            ...(harderToo && action.dc !== undefined ? { dc: action.dc + plus } : {}),
          }
        : action
    ),
  };
}

/** What a weapon that is only better and harder does. */
const PLAIN_WEAPON: GearBook = {
  name: 'Weapon',
  rarity: ['uncommon', 'rare', 'veryRare'],
  of: 'blow',
  where: 'weapon',
  suits: (creature, of) => blowNamed(creature, of) !== undefined,
  does: (creature, plus, of) => withBlow(creature, of, (blow) => sharpened(blow, plus)),
};

/** Everything to wear and to hold that the books have and the rules here do something for. */
export const GEAR: Readonly<Record<string, GearBook>> = {
  weapon: PLAIN_WEAPON,
  ...MAGIC_WEAPONS,
  ...WORN_GEAR,
  ...CHARGED_GEAR,
  ...CALLING_GEAR,
};
