import { armsMade } from '@axe/domain/rules5e/arming';
import { followsAny } from '@axe/domain/rules5e/callings';
import { UNTRAINED } from '@axe/domain/rules5e/clothing';
import { wearsAnyones } from '@axe/domain/rules5e/device-lore';
import { ARMOURS, WEIGHT_OF } from '@axe/domain/rules5e/gear-armour';
import {
  abilityOfSkill,
  castsOfOwn,
  DRAGON_SCALES,
  type DragonKind,
  type GearBook,
  guarded,
  inPlaceOfBlow,
  isCaster,
  isClad,
  isKnownAs,
  isOwn,
  isTagged,
  MITHRAL,
  proficiencyOf,
  sharpened,
  SOFT_FOOTED,
  withAction,
  withArm,
  withBetterSpells,
  withBoon,
  withBoonHeld,
  withResists,
  withScore,
  withTag,
  withTrait,
} from '@axe/domain/rules5e/gear-kit';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { ALERT_AURA, scalesOf } from '@axe/domain/rules5e/item-spells';
import type { ItemStore } from '@axe/domain/rules5e/item-stores';
import { partOf } from '@axe/domain/rules5e/item-stores';
import { mayTakeUp } from '@axe/domain/rules5e/magic-arms';
import { CALLING_GEAR } from '@axe/domain/rules5e/magic-called';
import { CHARGED_GEAR } from '@axe/domain/rules5e/magic-charged';
import { ODDMENTS } from '@axe/domain/rules5e/magic-oddments';
import { RINGS } from '@axe/domain/rules5e/magic-rings';
import { VESSELS } from '@axe/domain/rules5e/magic-vessels';
import { bowsHarder, isWithBow, MAGIC_WEAPONS } from '@axe/domain/rules5e/magic-weapons';
import { WONDERS } from '@axe/domain/rules5e/magic-wonders';
import {
  type Ability,
  type ArmourName,
  type AttackAction,
  type Creature,
  type CreatureTrait,
  type DamageKind,
  modifierOf,
  RULES_EDITIONS,
  type RulesEdition,
  STEEL,
} from '@axe/domain/rules5e/rules-data';
import { moreDice } from '@axe/domain/rules5e/rules-dice';
import { MISSILE_ATTRACTION, STORIED_WEAPONS } from '@axe/domain/rules5e/storied-weapons';

const BOTH = RULES_EDITIONS;
const NEWER: readonly RulesEdition[] = ['5.2.1'];
const OLDER: readonly RulesEdition[] = ['5.1'];

/** How far off a robe of eyes sees in the dark and past what hides things, in feet. */
const SEEN_BY_EYES = 120;

/** How many rounds the armour that takes its wearer onto the ethereal plane does so for, by the older rules and the newer. */
const TEN_MINUTES = 100;
const MINUTE = 10;
/** How many feet farther horseshoes of speed let what wears them go in a turn. */
const SHOD = 30;
const EIGHT_HOURS = 4800;

/** The spells a rod of alertness casts, as often as one likes. */
const ALERT_SPELLS = ['detect-evil-and-good', 'detect-magic', 'detect-poison-and-disease', 'see-invisibility'];

/** What is done once, and again from the next dawn on. */
const ONCE: ItemStore = { most: 1, back: 'dawn' };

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

/** Whether somebody casts spells of its own, or is attuned to what is meant for those who do. */
const byCaster: GearBook['suits'] = (creature, _, edition) => wearsAnyones(creature, edition) || isCaster(creature);

/** Whether somebody is a sorcerer, a warlock or a wizard, or is attuned to what is meant for them. */
const byArcane: GearBook['suits'] = (creature, _, edition) =>
  wearsAnyones(creature, edition) ||
  (isOwn(creature) ? isCaster(creature) : followsAny(creature, ['wizard', 'sorcerer', 'warlock']));

/** What the clawed gauntlets of demon armour have whoever wears it strike unarmed with. */
const CLAWS = { dice: '1d8', type: 'slashing', toHit: 1, toHarm: 1 } as const;

const EVERY_SUIT = Object.keys(ARMOURS) as ArmourName[];
/** What adamantine and mithral are worked into: any medium or heavy armour but hide. */
const OF_METAL: readonly ArmourName[] = EVERY_SUIT.filter((one) => WEIGHT_OF[one] !== 'light' && one !== 'hide');

/** The kinds of armour something is made as by both books alike. */
function madeAs(...kinds: readonly ArmourName[]): NonNullable<GearBook['made']> {
  return { '5.1': kinds, '5.2.1': kinds };
}

/** What is made of plate: by the newer book half of it as well. */
const PLATED: NonNullable<GearBook['made']> = { '5.1': ['plate'], '5.2.1': ['half-plate', 'plate'] };

function titled(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** One whose score is made so much, where it is less. */
function scoreOf(ability: Ability, score: number): GearBook['does'] {
  return (creature) => withScore(creature, ability, () => score);
}

/** One who bears more as a dwarf does, and poison and the dark besides where it is none of those itself. */
function dwarven(creature: Creature, name: string): Creature {
  const hale = withScore(creature, 'con', (score) => Math.min(20, score + 2));
  if (isKnownAs(creature, 'dwarf')) return hale;
  const tough = withResists(hale, 'poison');
  const seeing = { ...tough, senses: { ...tough.senses, darkvision: Math.max(60, tough.senses?.darkvision ?? 0) } };
  return seeing.traits?.some(({ does }) => does === 'dwarvenResilience')
    ? seeing
    : withTrait(seeing, name, 'dwarvenResilience');
}

/** One who is first to act more often, and notices everything the better. */
function alert(creature: Creature, name: string): Creature {
  const keen = withBoon(creature, name, { noticesWell: true });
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

/** One who may strike with the shield it holds in place of one of its attacks, to push whoever it hits away and down. */
function bashing(creature: Creature, id: string): Creature {
  const str = modifierOf(creature.scores[0]);
  const bash: AttackAction = {
    kind: 'attack',
    name: partOf(id, 'bash'),
    text: '',
    to: 'melee',
    by: 'str',
    ofAttack: true,
    magical: true,
    bonus: proficiencyOf(creature) + str,
    reach: 5,
    hit: { damage: [{ dice: moreDice('2d6', `${2 + str}`), type: 'force' }], pushes: { feet: 10 } },
    then: {
      save: 'str',
      sure: true,
      may: partOf(id, 'fells'),
      maxSize: creature.size,
      fail: { conditions: [{ is: 'prone' }] },
    },
  };
  return { ...creature, actions: inPlaceOfBlow(creature.actions ?? [], bash) };
}

/**
 * One with a shield that hovers about them for a minute once it is called, which leaves the hand free that held it: for
 * the blow of the other hand as well, which the older rules have of nobody with a shield on their arm.
 */
const animated: GearBook['does'] = (creature, _, __, edition, ___, id) => {
  const called = withAction(
    creature,
    {
      kind: 'gives',
      name: id,
      text: '',
      on: 'self',
      gives: { shieldAloft: true },
      lasts: MINUTE,
      quits: { takes: 'bonus' },
    },
    'bonus'
  );
  const { arms } = creature;
  if (edition !== '5.1' || !arms) return called;
  const { shield: _shield, ...pack } = arms.pack;
  const { other } = armsMade(edition, { ...arms, pack });
  return other.reduce<Creature>((one, blow) => withAction(one, { ...blow, whileOn: id }, 'bonus'), called);
};

/**
 * Everything to wear and to hold that the books have and the rules here do something for, but the weapons.
 * What a thing does is all of it that bears on a fight; what it does besides is left to the table.
 */
export const WORN_GEAR: Readonly<Record<string, GearBook>> = {
  armour: {
    name: 'Armor',
    rarity: ['rare', 'veryRare', 'legendary'],
    where: 'armour',
    made: madeAs(...EVERY_SUIT),
    suits: () => true,
    does: (creature, plus) => ({ ...creature, ac: creature.ac + plus }),
  },
  'adamantine-armour': {
    name: 'Adamantine Armor',
    rarity: ['uncommon'],
    where: 'armour',
    made: madeAs(...OF_METAL),
    suits: () => true,
    does: (creature) => withTrait(creature, 'adamantine-armour', 'critProof'),
  },
  'mithral-armour': {
    name: 'Mithral Armor',
    rarity: ['uncommon'],
    where: 'armour',
    made: madeAs(...OF_METAL),
    light: true,
    suits: () => true,
    does: (creature) => withTag(creature, MITHRAL),
  },
  'armour-of-resistance': {
    name: 'Armor of Resistance',
    rarity: ['rare'],
    of: 'harm',
    where: 'armour',
    attuned: BOTH,
    made: madeAs(...EVERY_SUIT),
    suits: (creature, of) => !creature.resists?.includes(of as DamageKind),
    does: (creature, _, of) => withResists(creature, of as DamageKind),
  },
  'armour-of-invulnerability': {
    name: 'Armor of Invulnerability',
    rarity: ['legendary'],
    where: 'armour',
    attuned: BOTH,
    made: madeAs('plate'),
    suits: () => true,
    holds: ONCE,
    does: (creature, _, __, edition, ___, id) => {
      const isOlder = edition === '5.1';
      const hardened = isOlder ? withBoon(creature, id, { resistsPlain: true }) : withResists(creature, ...STEEL);
      return withAction(hardened, {
        kind: 'gives',
        name: id,
        text: '',
        on: 'self',
        gives: isOlder ? { immunePlain: true } : { immune: [...STEEL] },
        lasts: TEN_MINUTES,
      });
    },
  },
  'plate-armour-of-etherealness': {
    name: 'Plate Armor of Etherealness',
    rarity: ['legendary'],
    holds: ONCE,
    where: 'armour',
    attuned: BOTH,
    made: PLATED,
    suits: () => true,
    does: (creature, _, __, edition, ___, id) =>
      withAction(creature, {
        kind: 'gives',
        name: id,
        text: '',
        on: 'self',
        gives: { ethereal: { shunted: true }, shed: 'back-to-the-ground' satisfies HouseName },
        lasts: edition === '5.1' ? TEN_MINUTES : EIGHT_HOURS,
      }),
  },
  'dragon-scale-mail': {
    name: 'Dragon Scale Mail',
    rarity: ['veryRare'],
    of: 'dragon',
    where: 'armour',
    attuned: BOTH,
    made: madeAs('scale-mail'),
    holds: ONCE,
    suits: (creature, of) => !creature.resists?.includes(DRAGON_SCALES[of as DragonKind]),
    does: (creature, _, of, edition, __, id) => {
      const dragon = of as DragonKind;
      const scaled = withResists({ ...creature, ac: creature.ac + 1 }, DRAGON_SCALES[dragon]);
      const warded = withBoon(scaled, id, {
        savesWellFrom: { kinds: ['dragon'], deeds: edition === '5.1' ? ['breath', 'presence'] : ['breath'] },
      });
      return withAction(warded, { kind: 'spells', name: id, text: '', spells: [{ spell: scalesOf(dragon) }] });
    },
  },
  'dwarven-plate': {
    name: 'Dwarven Plate',
    rarity: ['veryRare'],
    where: 'armour',
    made: PLATED,
    suits: () => true,
    does: (creature, _, __, ___, ____, id) => ({
      ...creature,
      ac: creature.ac + 2,
      traits: [...(creature.traits ?? []), { name: id, text: '', braces: 10 }],
    }),
  },
  'elven-chain': {
    name: 'Elven Chain',
    rarity: ['rare'],
    where: 'armour',
    made: { '5.1': ['chain-shirt'], '5.2.1': ['chain-mail', 'chain-shirt'] },
    untrained: true,
    suits: () => true,
    does: (creature) => {
      const traits = creature.traits?.filter(({ name }) => name !== UNTRAINED);
      return { ...creature, ac: creature.ac + 1, ...(traits ? { traits } : {}) };
    },
  },
  'glamoured-studded-leather': {
    name: 'Glamoured Studded Leather',
    rarity: ['rare'],
    where: 'armour',
    made: madeAs('studded-leather'),
    suits: () => true,
    does: (creature) => ({ ...creature, ac: creature.ac + 1 }),
  },
  'armour-of-vulnerability': {
    name: 'Armor of Vulnerability',
    rarity: ['rare'],
    of: 'harm',
    kinds: STEEL,
    where: 'armour',
    attuned: BOTH,
    made: { '5.1': ['plate'], '5.2.1': EVERY_SUIT },
    curse: {
      tellsItself: true,
      does: (creature, _, of) => ({
        ...creature,
        vulnerable: [...new Set([...(creature.vulnerable ?? []), ...STEEL.filter((kind) => kind !== of)])],
      }),
    },
    suits: () => true,
    does: (creature, _, of) => withResists(creature, of as DamageKind),
  },
  'demon-armour': {
    name: 'Demon Armor',
    rarity: ['veryRare'],
    where: 'armour',
    attuned: BOTH,
    made: { '5.1': ['plate'], '5.2.1': EVERY_SUIT },
    curse: {
      byWearing: true,
      clings: true,
      does: (creature) => withBoon(creature, partOf('demon-armour', 'curse'), { cowedBy: ['demon'] }),
    },
    suits: () => true,
    does: (creature, _, __, edition, ___, id) => {
      const tongues = creature.tongues ?? [];
      const clawed = withBoon({ ...creature, ac: creature.ac + 1 }, id, {
        unarmed: { ...CLAWS, ...(edition === '5.1' ? { magical: true } : {}) },
      });
      return tongues.includes('abyssal') ? clawed : { ...clawed, tongues: [...tongues, 'abyssal'] };
    },
  },
  shield: {
    name: 'Shield',
    rarity: ['uncommon', 'rare', 'veryRare'],
    where: 'shield',
    suits: () => true,
    does: (creature, plus) => ({ ...creature, ac: creature.ac + plus }),
  },
  'animated-shield': {
    name: 'Animated Shield',
    rarity: ['veryRare'],
    where: 'shield',
    attuned: BOTH,
    suits: () => true,
    does: animated,
  },
  'arrow-catching-shield': {
    name: 'Arrow-Catching Shield',
    rarity: ['rare'],
    where: 'shield',
    attuned: BOTH,
    suits: () => true,
    does: (creature, _, __, ___, ____, id) =>
      withTrait(creature, id, 'missileWard', { bonus: 2, catches: { feet: 5 } }),
  },
  'shield-of-missile-attraction': MISSILE_ATTRACTION,
  'sentinel-shield': {
    name: 'Sentinel Shield',
    rarity: ['uncommon'],
    older: [],
    where: 'shield',
    suits: () => true,
    does: (creature) => alert(creature, 'sentinel-shield'),
  },
  'shield-of-the-cavalier': {
    name: 'Shield of the Cavalier',
    rarity: ['veryRare'],
    older: [],
    where: 'shield',
    attuned: NEWER,
    suits: () => true,
    holds: { field: ONCE },
    does: (creature, _, __, ___, ____, id) =>
      withTrait(bashing({ ...creature, ac: creature.ac + 2 }, id), partOf(id, 'field'), 'raisesField'),
  },
  'spellguard-shield': {
    name: 'Spellguard Shield',
    rarity: ['veryRare'],
    where: 'shield',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => withTrait(spellProof(creature, 'spellguard-shield'), 'spellguard-shield', 'spellWard'),
  },
  'bracers-of-defense': {
    name: 'Bracers of Defense',
    rarity: ['rare'],
    where: 'arms',
    attuned: BOTH,
    suits: (creature) => isOwn(creature) || !(isClad(creature) || isTagged(creature, 'shield')),
    does: (creature) => ({ ...creature, ac: creature.ac + 2 }),
  },
  'bracers-of-archery': {
    name: 'Bracers of Archery',
    rarity: ['uncommon'],
    where: 'arms',
    attuned: BOTH,
    suits: ({ actions }) => actions?.some((one) => one.kind === 'attack' && isWithBow(one)) === true,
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
    does: (creature, _, __, ___, ____, id) => withBoon(creature, id, { savesWellAgainst: ['spell'] }),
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
    suits: (creature, _, edition) => edition !== '5.1' || !creature.resists?.includes('cold'),
    does: (creature, _, __, edition, ___, id) =>
      edition === '5.1'
        ? withResists(creature, 'cold')
        : withBoon(creature, id, { dulls: { kind: 'cold', dice: '2d8', each: true }, warmed: true }),
  },
  'ring-of-evasion': {
    name: 'Ring of Evasion',
    rarity: ['rare'],
    holds: { most: 3, back: 'dawn', dice: '1d3', charges: true },
    where: 'ring',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => withTrait(creature, 'ring-of-evasion', 'savesAnyway', { save: 'dex' }),
  },
  'ring-of-free-action': {
    name: 'Ring of Free Action',
    rarity: ['rare'],
    where: 'ring',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => withBoon(creature, 'ring-of-free-action', { unbound: 'magic' }),
  },
  'ring-of-spell-turning': {
    name: 'Ring of Spell Turning',
    rarity: ['legendary'],
    where: 'ring',
    attuned: BOTH,
    suits: () => true,
    does: (creature, _, __, edition, ___, id) =>
      withBoon(
        creature,
        id,
        edition === '5.1'
          ? { savesWellAgainst: ['aimedSpell'], turnsSpells: 'twenty' }
          : { savesWellAgainst: ['spell'], turnsSpells: 'made' }
      ),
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
    holds: { most: 12, back: 'never', charges: true, last: { breaks: 'gone', always: true } },
    suits: () => true,
    does: (creature, _, __, edition, ___, id) => {
      const keeps: CreatureTrait = {
        name: id,
        text: '',
        boon: { savesWellAgainst: ['spell'] },
        mends: [
          { tests: ['save'], how: 'comes', reaction: true, against: { schools: ['necromancy'], kinds: ['undead'] } },
        ],
      };
      const warded = { ...creature, traits: [...(creature.traits ?? []), keeps] };
      return edition === '5.1' ? warded : { ...warded, ac: warded.ac + 1 };
    },
  },
  'belt-of-dwarvenkind': {
    name: 'Belt of Dwarvenkind',
    rarity: ['rare'],
    where: 'belt',
    attuned: BOTH,
    puts: 'last',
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
    puts: 'last',
    suits: () => true,
    does: (creature) => ({
      ...creature,
      senses: { ...creature.senses, darkvision: (creature.senses?.darkvision ?? 0) + 60 },
    }),
  },
  'robe-of-eyes': {
    name: 'Robe of Eyes',
    rarity: ['rare'],
    where: 'body',
    attuned: BOTH,
    suits: () => true,
    does: (creature, _, __, edition) => {
      const { darkvision = 0, truesight = 0 } = creature.senses ?? {};
      const senses = {
        ...creature.senses,
        darkvision: Math.max(SEEN_BY_EYES, darkvision),
        ...(edition === '5.1' ? {} : { truesight: Math.max(SEEN_BY_EYES, truesight) }),
      };
      return withBoon({ ...creature, senses }, 'robe-of-eyes', {
        noticesWell: ['sight'],
        ...(edition === '5.1' ? { seesInvisible: SEEN_BY_EYES, seesEthereal: SEEN_BY_EYES, stares: true } : {}),
        dazzledBy: { light: 11, daylight: 15 },
      });
    },
  },
  'boots-of-elvenkind': {
    name: 'Boots of Elvenkind',
    rarity: ['uncommon'],
    where: 'feet',
    suits: () => true,
    does: (creature) => withTag(creature, SOFT_FOOTED),
  },
  'horseshoes-of-speed': {
    name: 'Horseshoes of Speed',
    rarity: ['rare'],
    where: 'hooves',
    suits: () => true,
    does: (creature, _, __, edition) =>
      edition === '5.1'
        ? { ...creature, speed: { ...creature.speed, walk: creature.speed.walk + SHOD } }
        : withBoon(creature, 'horseshoes-of-speed', { speed: SHOD }),
  },
  'horseshoes-of-a-zephyr': {
    name: 'Horseshoes of a Zephyr',
    rarity: ['veryRare'],
    where: 'hooves',
    suits: () => true,
    does: (creature) => withBoon(creature, 'horseshoes-of-a-zephyr', { floats: true, trackless: true, hoursADay: 12 }),
  },
  'boots-of-the-winterlands': {
    name: 'Boots of the Winterlands',
    rarity: ['uncommon'],
    where: 'feet',
    attuned: BOTH,
    suits: () => true,
    does: (creature, _, __, ___, ____, id) => withBoon(withResists(creature, 'cold'), id, { overIce: true }),
  },
  'robe-of-the-archmagi': {
    name: 'Robe of the Archmagi',
    rarity: ['legendary'],
    where: 'body',
    attuned: BOTH,
    suits: byArcane,
    attunes: byArcane,
    base: 15,
    does: (creature) => {
      const robed = isSpellProof(creature) ? creature : spellProof(creature, 'robe-of-the-archmagi');
      return withBetterSpells(robed, { hit: 2, dc: 2 });
    },
  },
  'rod-of-alertness': {
    name: 'Rod of Alertness',
    rarity: ['veryRare'],
    where: 'hand',
    attuned: BOTH,
    suits: () => true,
    holds: { aura: ONCE },
    does: (creature, _, __, ___, ____, id) => {
      const alerted = withBoonHeld(creature, id, { readier: true, noticesWell: true });
      const spells = ALERT_SPELLS.map((spell) => ({ spell }));
      const casting = withAction(alerted, { kind: 'spells', name: id, text: '', spells });
      const aura = { kind: 'spells', name: partOf(id, 'aura'), text: '', spells: [{ spell: ALERT_AURA }] } as const;
      return withAction(casting, { ...aura, spells: [...aura.spells] });
    },
  },
  'wand-of-the-war-mage': {
    name: 'Wand of the War Mage',
    rarity: ['uncommon', 'rare', 'veryRare'],
    where: 'hand',
    attuned: BOTH,
    suits: (creature) => castsOfOwn(creature).some(({ bonus }) => bonus !== undefined),
    attunes: byCaster,
    does: (creature, plus, _, __, ___, id) => withBoonHeld(creature, id, { spellsHit: plus, spellsPastCover: true }),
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
      everySave: (creature.everySave ?? 0) + 1,
      everyCheck: (creature.everyCheck ?? 0) + 1,
      skills: Object.fromEntries(Object.entries(creature.skills ?? {}).map(([skill, bonus]) => [skill, bonus + 1])),
    }),
  },
  'pearl-of-power': {
    name: 'Pearl of Power',
    rarity: ['uncommon'],
    where: 'bag',
    attuned: BOTH,
    suits: (creature) => castsOfOwn(creature).some(({ slots }) => slots !== undefined),
    attunes: byCaster,
    holds: { most: 1, back: 'dawn' },
    does: (creature, _, __, edition) =>
      withAction(creature, {
        kind: 'trade',
        name: 'pearl-of-power',
        text: '',
        trades: [{ pay: 'nothing', gain: { back: 3, lowered: edition === '5.1' } }],
      }),
  },
  ...Object.fromEntries(
    Object.entries(SCORE_STONES).map(([stone, ability]): [string, GearBook] => [
      `ioun-stone-of-${stone}`,
      {
        name: `Ioun Stone of ${titled(stone)}`,
        rarity: ['veryRare'],
        where: 'bag',
        attuned: BOTH,
        puts: 'last',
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
  'ioun-stone-of-awareness': {
    name: 'Ioun Stone of Awareness',
    rarity: ['rare'],
    where: 'bag',
    attuned: BOTH,
    suits: () => true,
    does: (creature, _, __, edition) =>
      edition === '5.1'
        ? withBoon(creature, 'ioun-stone-of-awareness', { unsurprised: true })
        : alert(creature, 'ioun-stone-of-awareness'),
  },
  'ioun-stone-of-mastery': {
    name: 'Ioun Stone of Mastery',
    rarity: ['legendary'],
    where: 'bag',
    attuned: BOTH,
    puts: 'first',
    suits: (creature) => !isOwn(creature),
    does: masterly,
  },
};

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

/** What a weapon that is only better and harder does. */
const PLAIN_WEAPON: GearBook = {
  name: 'Weapon',
  rarity: ['uncommon', 'rare', 'veryRare'],
  of: 'blow',
  where: 'weapon',
  suits: (creature, of, edition) => mayTakeUp(creature, of, edition),
  does: (creature, plus, _, __, called) => withArm(creature, called, (blow) => sharpened(blow, plus)),
};

/** Everything to wear and to hold that the books have and the rules here do something for. */
export const GEAR: Readonly<Record<string, GearBook>> = {
  weapon: PLAIN_WEAPON,
  ...MAGIC_WEAPONS,
  ...STORIED_WEAPONS,
  ...WORN_GEAR,
  ...CHARGED_GEAR,
  ...CALLING_GEAR,
  ...RINGS,
  ...WONDERS,
  ...VESSELS,
  ...ODDMENTS,
};
