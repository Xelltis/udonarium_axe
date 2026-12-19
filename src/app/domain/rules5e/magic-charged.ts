import {
  type GearBook,
  guarded,
  isCaster,
  isOwn,
  proficiencyOf,
  withAction,
  withResists,
} from '@axe/domain/rules5e/gear-kit';
import {
  type AttackAction,
  type Creature,
  type CreatureAction,
  modifierOf,
  RULES_EDITIONS,
  type RulesEdition,
  type SaveAction,
  type SmallAction,
  type SpellKnown,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';

const BOTH = RULES_EDITIONS;
const NEWER: readonly RulesEdition[] = ['5.2.1'];
const HOUR = 600;
const MINUTE = 10;

/** The callings the staffs of the books are made for. */
const ARCANE = ['sorcerer', 'warlock', 'wizard'];
const WILD = ['druid', ...ARCANE];
const HEALERS = ['bard', 'cleric', 'druid'];
const ANY_CASTER = ['bard', 'cleric', 'druid', ...ARCANE];

function isOneOf(callings: readonly string[]): (creature: Creature) => boolean {
  return (creature) => (isOwn(creature) ? isCaster(creature) : callings.includes(creature.id));
}

/** The spells something casts out of the charges it has, a cast taking one of them or the many written. */
function casting(name: string, charges: number, spells: SpellKnown[], more: Partial<SpellsAction> = {}): SpellsAction {
  return { kind: 'spells', name, text: '', perDay: charges, spells, ...more };
}

/** A spell as hard to resist as the thing that casts it makes it, which adds eight less to hit. */
function fixed(dc: number): Partial<SpellsAction> {
  return { dc, bonus: dc - 8 };
}

/** Something held that casts spells out of its charges, and does nothing else. */
function caster(
  name: string,
  rarity: GearBook['rarity'],
  attuned: boolean,
  suits: GearBook['suits'],
  cast: (edition: RulesEdition) => SpellsAction,
  where: GearBook['where'] = 'hand'
): GearBook {
  return {
    name,
    rarity,
    where,
    ...(attuned ? { attuned: BOTH } : {}),
    suits,
    does: (creature, _, __, edition) => withAction(creature, cast(edition)),
  };
}

/** Something that gives whoever has it a thing to do, with an action or with a bonus action. */
function doing(
  name: string,
  rarity: GearBook['rarity'],
  where: GearBook['where'],
  attuned: readonly RulesEdition[],
  act: (creature: Creature, edition: RulesEdition) => CreatureAction,
  as: 'actions' | 'bonus' = 'actions'
): GearBook {
  return {
    name,
    rarity,
    where,
    attuned,
    suits: () => true,
    does: (creature, _, __, edition) => withAction(creature, act(creature, edition), as),
  };
}

function givesSelf(name: string, gives: SmallAction['gives'], lasts: number, perDay?: number): SmallAction {
  return { kind: 'gives', name, text: '', on: 'self', gives, lasts, ...(perDay ? { perDay } : {}) };
}

const always = (): boolean => true;

/** The things the books have that cast spells or do something of their own out of charges that come back. */
export const CHARGED_GEAR: Readonly<Record<string, GearBook>> = {
  'wand-of-magic-missiles': caster('Wand of Magic Missiles', ['uncommon'], false, always, () =>
    casting('wand-of-magic-missiles', 7, [{ spell: 'magic-missile' }])
  ),
  'wand-of-fireballs': caster('Wand of Fireballs', ['rare'], true, isCaster, () =>
    casting('wand-of-fireballs', 7, [{ spell: 'fireball' }], fixed(15))
  ),
  'wand-of-lightning-bolts': caster('Wand of Lightning Bolts', ['rare'], true, isCaster, () =>
    casting('wand-of-lightning-bolts', 7, [{ spell: 'lightning-bolt' }], fixed(15))
  ),
  'wand-of-web': caster('Wand of Web', ['uncommon'], true, isCaster, (edition) =>
    casting('wand-of-web', 7, [{ spell: 'web' }], fixed(edition === '5.1' ? 15 : 13))
  ),
  'wand-of-binding': caster('Wand of Binding', ['rare'], true, isCaster, () =>
    casting(
      'wand-of-binding',
      7,
      [
        { spell: 'hold-person', cost: 2 },
        { spell: 'hold-monster', cost: 5 },
      ],
      fixed(17)
    )
  ),
  'wand-of-fear': caster('Wand of Fear', ['rare'], true, always, (edition) =>
    casting('wand-of-fear', 7, [{ spell: 'command' }, { spell: 'fear', cost: edition === '5.1' ? 2 : 3 }], fixed(15))
  ),
  'wand-of-polymorph': caster('Wand of Polymorph', ['veryRare'], true, isCaster, () =>
    casting('wand-of-polymorph', 7, [{ spell: 'polymorph' }], fixed(15))
  ),
  'wand-of-paralysis': {
    name: 'Wand of Paralysis',
    rarity: ['rare'],
    where: 'hand',
    attuned: BOTH,
    suits: isCaster,
    does: (creature) => {
      const ray: SaveAction = {
        kind: 'save',
        name: 'wand-of-paralysis',
        text: '',
        save: 'con',
        dc: 15,
        range: 60,
        targets: 1,
        fail: { conditions: [{ is: 'paralyzed', until: 'minute', saveEnds: true }] },
        perDay: 7,
      };
      return withAction(creature, ray);
    },
  },
  'staff-of-fire': {
    name: 'Staff of Fire',
    rarity: ['veryRare'],
    where: 'hand',
    attuned: BOTH,
    suits: isOneOf(WILD),
    does: (creature) =>
      withAction(
        withResists(creature, 'fire'),
        casting('staff-of-fire', 10, [
          { spell: 'burning-hands' },
          { spell: 'fireball', cost: 3 },
          { spell: 'wall-of-fire', cost: 4 },
        ])
      ),
  },
  'staff-of-frost': {
    name: 'Staff of Frost',
    rarity: ['veryRare'],
    where: 'hand',
    attuned: BOTH,
    suits: isOneOf(WILD),
    does: (creature) =>
      withAction(
        withResists(creature, 'cold'),
        casting('staff-of-frost', 10, [
          { spell: 'ice-storm', cost: 4 },
          { spell: 'wall-of-ice', cost: 4 },
          { spell: 'cone-of-cold', cost: 5 },
        ])
      ),
  },
  'staff-of-healing': caster('Staff of Healing', ['rare'], true, isOneOf(HEALERS), () =>
    casting('staff-of-healing', 10, [
      { spell: 'cure-wounds', level: 4, cost: 4 },
      { spell: 'lesser-restoration', cost: 2 },
      { spell: 'mass-cure-wounds', cost: 5 },
    ])
  ),
  'staff-of-power': {
    name: 'Staff of Power',
    rarity: ['veryRare'],
    where: 'hand',
    attuned: BOTH,
    suits: isOneOf(ARCANE),
    does: (creature) =>
      withAction(
        spellsBetter(guarded(creature, 2, 2), 2),
        casting('staff-of-power', 20, [
          { spell: 'magic-missile' },
          { spell: 'ray-of-enfeeblement' },
          { spell: 'fireball', level: 5, cost: 5 },
          { spell: 'lightning-bolt', level: 5, cost: 5 },
          { spell: 'cone-of-cold', cost: 5 },
          { spell: 'hold-monster', cost: 5 },
        ])
      ),
  },
  'staff-of-the-magi': {
    name: 'Staff of the Magi',
    rarity: ['legendary'],
    where: 'hand',
    attuned: BOTH,
    suits: isOneOf(ARCANE),
    does: (creature) =>
      withAction(
        spellsBetter(creature, 2),
        casting('staff-of-the-magi', 50, [
          { spell: 'flaming-sphere', cost: 2 },
          { spell: 'invisibility', cost: 2 },
          { spell: 'web', cost: 2 },
          { spell: 'fireball', level: 7, cost: 7 },
          { spell: 'lightning-bolt', level: 7, cost: 7 },
          { spell: 'ice-storm', cost: 4 },
          { spell: 'wall-of-fire', cost: 4 },
          { spell: 'conjure-elemental', cost: 7 },
        ])
      ),
  },
  'staff-of-charming': caster('Staff of Charming', ['rare'], true, isOneOf(ANY_CASTER), () =>
    casting('staff-of-charming', 10, [{ spell: 'charm-person' }, { spell: 'command' }])
  ),
  'staff-of-swarming-insects': caster('Staff of Swarming Insects', ['rare'], true, isOneOf(ANY_CASTER), () =>
    casting('staff-of-swarming-insects', 10, [
      { spell: 'giant-insect', cost: 4 },
      { spell: 'insect-plague', cost: 5 },
    ])
  ),
  'staff-of-the-woodlands': {
    name: 'Staff of the Woodlands',
    rarity: ['rare'],
    where: 'hand',
    attuned: BOTH,
    suits: isOneOf(['druid']),
    does: (creature) =>
      withAction(
        spellsBetter(creature, 2),
        casting('staff-of-the-woodlands', 6, [
          { spell: 'barkskin', cost: 2 },
          { spell: 'wall-of-thorns', cost: 6 },
        ])
      ),
  },
  'staff-of-thunder-and-lightning': {
    name: 'Staff of Thunder and Lightning',
    rarity: ['veryRare'],
    where: 'hand',
    attuned: BOTH,
    suits: always,
    does: (creature) => {
      const strike: SaveAction = {
        kind: 'save',
        name: 'staff-of-thunder-and-lightning',
        text: '',
        save: 'dex',
        dc: 17,
        area: { shape: 'line', size: 120, width: 5 },
        fail: { damage: [{ dice: '9d6', type: 'lightning' }] },
        half: true,
        perDay: 1,
      };
      return withAction(creature, strike);
    },
  },
  'ring-of-the-ram': doing('Ring of the Ram', ['rare'], 'ring', BOTH, (): AttackAction => ({
    kind: 'attack',
    name: 'ring-of-the-ram',
    text: '',
    to: 'ranged',
    bonus: 7,
    range: [60, 60],
    magical: true,
    hit: { damage: [{ dice: '2d10', type: 'force' }], push: 5 },
    perDay: 3,
  })),
  'ring-of-invisibility': {
    ...doing('Ring of Invisibility', ['rare'], 'ring', BOTH, () =>
      givesSelf('ring-of-invisibility', { conditions: ['invisible'], endsOnAct: true }, HOUR)
    ),
    older: ['legendary'],
  },
  'cloak-of-invisibility': doing('Cloak of Invisibility', ['legendary'], 'cloak', BOTH, (_, edition) =>
    givesSelf('cloak-of-invisibility', { conditions: ['invisible'] }, HOUR, edition === '5.1' ? 2 : 3)
  ),
  'cloak-of-arachnida': {
    name: 'Cloak of Arachnida',
    rarity: ['veryRare'],
    where: 'cloak',
    attuned: BOTH,
    suits: always,
    does: (creature) =>
      withAction(withResists(creature, 'poison'), casting('cloak-of-arachnida', 1, [{ spell: 'web' }], fixed(13))),
  },
  'circlet-of-blasting': caster(
    'Circlet of Blasting',
    ['uncommon'],
    false,
    always,
    () => casting('circlet-of-blasting', 1, [{ spell: 'scorching-ray' }], { bonus: 5, dc: 13 }),
    'head'
  ),
  'cape-of-the-mountebank': caster(
    'Cape of the Mountebank',
    ['rare'],
    false,
    always,
    () => casting('cape-of-the-mountebank', 1, [{ spell: 'dimension-door' }]),
    'cloak'
  ),
  'eyes-of-charming': caster(
    'Eyes of Charming',
    ['uncommon'],
    true,
    always,
    () => casting('eyes-of-charming', 3, [{ spell: 'charm-person' }], fixed(13)),
    'eyes'
  ),
  'robe-of-stars': {
    name: 'Robe of Stars',
    rarity: ['veryRare'],
    where: 'body',
    attuned: BOTH,
    suits: always,
    does: (creature) =>
      withAction(guarded(creature, 0, 1), casting('robe-of-stars', 6, [{ spell: 'magic-missile', level: 5 }])),
  },
  'robe-of-scintillating-colors': doing('Robe of Scintillating Colors', ['veryRare'], 'body', BOTH, (_, edition) =>
    givesSelf('robe-of-scintillating-colors', { hardToHit: true }, edition === '5.1' ? MINUTE : 1, 3)
  ),
  'winged-boots': doing('Winged Boots', ['uncommon'], 'feet', BOTH, (creature, edition) =>
    givesSelf('winged-boots', { fly: edition === '5.1' ? creature.speed.walk : 30 }, HOUR, 4)
  ),
  'wings-of-flying': doing('Wings of Flying', ['rare'], 'cloak', BOTH, () =>
    givesSelf('wings-of-flying', { fly: 60 }, HOUR, 1)
  ),
  'broom-of-flying': doing('Broom of Flying', ['uncommon'], 'bag', NEWER, () =>
    givesSelf('broom-of-flying', { fly: 50 }, HOUR)
  ),
  'boots-of-speed': doing(
    'Boots of Speed',
    ['rare'],
    'feet',
    BOTH,
    () => givesSelf('boots-of-speed', { speedTimes: 2 }, 10 * MINUTE, 1),
    'bonus'
  ),
  'periapt-of-health': {
    name: 'Periapt of Health',
    rarity: ['uncommon'],
    older: [],
    where: 'neck',
    attuned: NEWER,
    suits: always,
    does: (creature) => {
      const mend: SmallAction = {
        kind: 'heal',
        name: 'periapt-of-health',
        text: '',
        dice: '2d4+2',
        on: 'self',
        perDay: 1,
      };
      const hale = withAction(creature, mend);
      return hale.traits?.some(({ does }) => does === 'dwarvenResilience')
        ? hale
        : {
            ...hale,
            traits: [...(hale.traits ?? []), { name: 'periapt-of-health', text: '', does: 'dwarvenResilience' }],
          };
    },
  },
  'rope-of-entanglement': doing('Rope of Entanglement', ['rare'], 'bag', [], (): SaveAction => ({
    kind: 'save',
    name: 'rope-of-entanglement',
    text: '',
    save: 'dex',
    dc: 15,
    range: 20,
    targets: 1,
    fail: { conditions: [{ is: 'restrained', escape: 15 }] },
  })),
  'iron-bands': doing('Iron Bands', ['rare'], 'bag', [], (creature): AttackAction => ({
    kind: 'attack',
    name: 'iron-bands',
    text: '',
    to: 'ranged',
    bonus: proficiencyOf(creature) + modifierOf(creature.scores[1]),
    range: [60, 60],
    maxSize: 'huge',
    hit: { conditions: [{ is: 'restrained', escape: 20 }] },
    perDay: 1,
  })),
  'pipes-of-haunting': doing('Pipes of Haunting', ['uncommon'], 'bag', [], (): SaveAction => ({
    kind: 'save',
    name: 'pipes-of-haunting',
    text: '',
    save: 'wis',
    dc: 15,
    area: { shape: 'emanation', size: 30 },
    choosy: true,
    fail: { conditions: [{ is: 'frightened', until: 'minute', saveEnds: true }] },
    perDay: 3,
  })),
};

/** One whose spells strike so much better. */
function spellsBetter(creature: Creature, plus: number): Creature {
  return {
    ...creature,
    actions: creature.actions?.map((action) =>
      action.kind === 'spells' && action.bonus !== undefined ? { ...action, bonus: action.bonus + plus } : action
    ),
  };
}
