import { wearsAnyones } from '@axe/domain/rules5e/device-lore';
import {
  type GearBook,
  guarded,
  isCaster,
  isOwn,
  proficiencyOf,
  ROPE_OF_ITS_OWN,
  ROPED,
  withAction,
  withBoon,
  withResists,
  withTag,
  withWebs,
} from '@axe/domain/rules5e/gear-kit';
import { AMONG_STARS, RAM } from '@axe/domain/rules5e/item-spells';
import type { ItemStore } from '@axe/domain/rules5e/item-stores';
import { partOf } from '@axe/domain/rules5e/item-stores';
import {
  type AttackAction,
  type Creature,
  type CreatureAction,
  modifierOf,
  ROUNDS_WITHOUT_END,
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

function isOneOf(callings: readonly string[]): GearBook['suits'] {
  return (creature, _, edition) =>
    wearsAnyones(creature, edition) || (isOwn(creature) ? isCaster(creature) : callings.includes(creature.id));
}

/** Whether somebody casts spells, or puts on what is meant for those who do. */
const byCaster: GearBook['suits'] = (creature, _, edition) => wearsAnyones(creature, edition) || isCaster(creature);

/** Whether somebody casts spells, for what only the older rules ask that of whoever would be attuned to it. */
const byOlderCaster: GearBook['suits'] = (creature, of, edition) =>
  edition !== '5.1' || byCaster(creature, of, edition);

/** The charges the wands of the books have, which crumble as the last of them is spent on a 1. */
const WAND: ItemStore = { most: 7, back: 'dawn', dice: '1d6+1', charges: true, last: { breaks: 'gone' } };

/** The most charges of a wand that go into one spell: all it has by the older rules, and three by the newer. */
function wandful(edition: RulesEdition): number {
  return edition === '5.1' ? WAND.most : 3;
}

/** The charges most of their staffs have, by how many come back and what becomes of one whose last is spent. */
function staffOf(dice = '1d6+4', last: ItemStore['last'] = { breaks: 'gone' }, most = 10): ItemStore {
  return { most, back: 'dawn', dice, charges: true, last };
}

/** What has three charges, a few of which come back at dawn. */
const THREE: ItemStore = { most: 3, back: 'dawn', dice: '1d3', charges: true };

/** How long the winged boots fly: four hours in all by the older rules, two of which come back for twelve of rest. */
const wingedBoots: GearBook['holds'] = (edition) =>
  edition === '5.1'
    ? { most: 240, back: 'idle', hours: '12', dice: '120', minutes: true }
    : { most: 4, back: 'dawn', dice: '1d4', charges: true };

/** What is done once, and again from the next dawn on. */
const ONCE: ItemStore = { most: 1, back: 'dawn' };

/** The spells something casts out of what it holds, a cast taking one of that or the many written. */
function casting(name: string, spells: SpellKnown[], more: Partial<SpellsAction> = {}): SpellsAction {
  return { kind: 'spells', name, text: '', spells, ...more };
}

/** A spell as hard to resist as the thing that casts it makes it, which adds eight less to hit. */
function fixed(dc: number): Partial<SpellsAction> {
  return { dc, bonus: dc - 8 };
}

/** Something held that casts spells out of what it holds, and does nothing else. */
function caster(
  name: string,
  rarity: GearBook['rarity'],
  attuned: boolean,
  suits: GearBook['suits'],
  holds: GearBook['holds'],
  cast: (edition: RulesEdition) => SpellsAction,
  where: GearBook['where'] = 'hand'
): GearBook {
  return {
    name,
    rarity,
    where,
    ...(attuned ? { attuned: BOTH, attunes: suits } : {}),
    suits,
    holds,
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

/** Something that does what it does out of what it holds. */
function holding(holds: GearBook['holds'], book: GearBook): GearBook {
  return { ...book, holds };
}

/** What something gives whoever wears or holds it for a while, and how they may put an end to that before its time. */
function givesSelf(
  name: string,
  gives: SmallAction['gives'],
  lasts: number,
  quits?: SmallAction['quits']
): SmallAction {
  return { kind: 'gives', name, text: '', on: 'self', gives, lasts, ...(quits ? { quits } : {}) };
}

/**
 * The flying of the winged boots: by the older rules as fast as their wearer walks, at no action, for as long as there
 * is left of their hours or till they set foot on the ground and would have it over; by the newer for an hour. One up
 * in the air as it is over comes down slowly.
 */
function onWingedBoots({ speed }: Creature, edition: RulesEdition): SmallAction {
  const leaves = 'settles' as const;
  if (edition !== '5.1') return givesSelf('winged-boots', { fly: 30, leaves }, HOUR);
  const flight = givesSelf('winged-boots', { fly: speed.walk, leaves }, 4 * HOUR, { takes: 'nothing', landed: true });
  return { ...flight, byMinutes: true, free: true };
}

const always = (): boolean => true;

/** The things the books have that cast spells or do something of their own out of charges that come back. */
export const CHARGED_GEAR: Readonly<Record<string, GearBook>> = {
  'wand-of-magic-missiles': caster('Wand of Magic Missiles', ['uncommon'], false, always, WAND, (edition) =>
    casting('wand-of-magic-missiles', [{ spell: 'magic-missile', upTo: wandful(edition) }])
  ),
  'wand-of-fireballs': caster('Wand of Fireballs', ['rare'], true, byCaster, WAND, (edition) =>
    casting('wand-of-fireballs', [{ spell: 'fireball', upTo: wandful(edition) }], fixed(15))
  ),
  'wand-of-lightning-bolts': caster('Wand of Lightning Bolts', ['rare'], true, byCaster, WAND, (edition) =>
    casting('wand-of-lightning-bolts', [{ spell: 'lightning-bolt', upTo: wandful(edition) }], fixed(15))
  ),
  'wand-of-web': caster('Wand of Web', ['uncommon'], true, byCaster, WAND, (edition) =>
    casting('wand-of-web', [{ spell: 'web' }], fixed(edition === '5.1' ? 15 : 13))
  ),
  'wand-of-binding': caster('Wand of Binding', ['rare'], true, byOlderCaster, WAND, () =>
    casting(
      'wand-of-binding',
      [
        { spell: 'hold-person', cost: 2 },
        { spell: 'hold-monster', cost: 5 },
      ],
      fixed(17)
    )
  ),
  'wand-of-fear': caster('Wand of Fear', ['rare'], true, always, WAND, (edition) =>
    casting('wand-of-fear', [{ spell: 'command' }, { spell: 'fear', cost: edition === '5.1' ? 2 : 3 }], fixed(15))
  ),
  'wand-of-polymorph': caster('Wand of Polymorph', ['veryRare'], true, byCaster, WAND, () =>
    casting('wand-of-polymorph', [{ spell: 'polymorph' }], fixed(15))
  ),
  'wand-of-paralysis': {
    name: 'Wand of Paralysis',
    rarity: ['rare'],
    where: 'hand',
    attuned: BOTH,
    suits: byCaster,
    attunes: byCaster,
    holds: WAND,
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
    attunes: isOneOf(WILD),
    holds: staffOf(),
    does: (creature) =>
      withAction(
        withResists(creature, 'fire'),
        casting('staff-of-fire', [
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
    attunes: isOneOf(WILD),
    holds: staffOf(),
    does: (creature) =>
      withAction(
        withResists(creature, 'cold'),
        casting('staff-of-frost', [
          { spell: 'ice-storm', cost: 4 },
          { spell: 'wall-of-ice', cost: 4 },
          { spell: 'cone-of-cold', cost: 5 },
        ])
      ),
  },
  'staff-of-healing': caster('Staff of Healing', ['rare'], true, isOneOf(HEALERS), staffOf(), () =>
    casting('staff-of-healing', [
      { spell: 'cure-wounds', upTo: 4 },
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
    attunes: isOneOf(ARCANE),
    holds: staffOf('2d8+4', { breaks: 'weapon-2/Quarterstaff', regains: '1d8+2' }, 20),
    does: (creature) =>
      withAction(
        spellsBetter(guarded(creature, 2, 2), 2),
        casting('staff-of-power', [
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
    attunes: isOneOf(ARCANE),
    holds: staffOf('4d6+2', { regains: '1d12+1' }, 50),
    does: (creature) =>
      withAction(
        spellsBetter(creature, 2),
        casting('staff-of-the-magi', [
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
  'staff-of-charming': caster(
    'Staff of Charming',
    ['rare'],
    true,
    isOneOf(ANY_CASTER),
    (edition) => staffOf('1d8+2', { breaks: edition === '5.1' ? 'plain' : 'gone' }),
    () => casting('staff-of-charming', [{ spell: 'charm-person' }, { spell: 'command' }])
  ),
  'staff-of-swarming-insects': caster('Staff of Swarming Insects', ['rare'], true, isOneOf(ANY_CASTER), staffOf(), () =>
    casting('staff-of-swarming-insects', [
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
    attunes: isOneOf(['druid']),
    holds: (edition) =>
      edition === '5.1' ? staffOf('1d6+4', { breaks: 'plain' }) : staffOf('1d6', { breaks: 'plain' }, 6),
    does: (creature) =>
      withAction(
        spellsBetter(creature, 2),
        casting('staff-of-the-woodlands', [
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
    holds: ONCE,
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
      };
      return withAction(creature, strike);
    },
  },
  [RAM]: caster(
    'Ring of the Ram',
    ['rare'],
    true,
    always,
    THREE,
    () => casting(RAM, [{ spell: RAM, upTo: 3 }], { bonus: 7 }),
    'ring'
  ),
  'ring-of-invisibility': {
    ...doing('Ring of Invisibility', ['rare'], 'ring', BOTH, (_, edition) =>
      givesSelf(
        'ring-of-invisibility',
        { conditions: ['invisible'], ...(edition === '5.1' ? { endsOnAct: ['attacks', 'casts'] } : {}) },
        ROUNDS_WITHOUT_END,
        { takes: 'bonus' }
      )
    ),
    older: ['legendary'],
  },
  'cloak-of-invisibility': {
    ...holding(
      THREE,
      doing('Cloak of Invisibility', ['legendary'], 'cloak', NEWER, () =>
        givesSelf('cloak-of-invisibility', { conditions: ['invisible'] }, HOUR, { takes: 'nothing' })
      )
    ),
    older: [],
  },
  'cloak-of-arachnida': {
    name: 'Cloak of Arachnida',
    rarity: ['veryRare'],
    where: 'cloak',
    attuned: BOTH,
    suits: always,
    holds: ONCE,
    does: (creature) =>
      withAction(
        withBoon(withWebs(withResists(creature, 'poison'), 'cloak-of-arachnida', 'slips'), 'cloak-of-arachnida', {
          climbs: true,
        }),
        casting('cloak-of-arachnida', [{ spell: 'web' }], fixed(13))
      ),
  },
  'circlet-of-blasting': caster(
    'Circlet of Blasting',
    ['uncommon'],
    false,
    always,
    ONCE,
    () => casting('circlet-of-blasting', [{ spell: 'scorching-ray' }], { bonus: 5, dc: 13 }),
    'head'
  ),
  'cape-of-the-mountebank': caster(
    'Cape of the Mountebank',
    ['rare'],
    false,
    always,
    ONCE,
    () => casting('cape-of-the-mountebank', [{ spell: 'dimension-door' }]),
    'cloak'
  ),
  'eyes-of-charming': caster(
    'Eyes of Charming',
    ['uncommon'],
    true,
    always,
    { most: 3, back: 'dawn', charges: true },
    (edition) =>
      casting(
        'eyes-of-charming',
        [edition === '5.1' ? { spell: 'charm-person' } : { spell: 'charm-person', upTo: 3 }],
        fixed(13)
      ),
    'eyes'
  ),
  'robe-of-stars': {
    name: 'Robe of Stars',
    rarity: ['veryRare'],
    where: 'body',
    attuned: BOTH,
    suits: always,
    holds: { most: 6, back: 'dusk', dice: '1d6' },
    does: (creature) =>
      withAction(
        withAction(guarded(creature, 0, 1), casting(AMONG_STARS, [{ spell: 'magic-missile', level: 5 }])),
        casting(partOf(AMONG_STARS, 'astral'), [{ spell: AMONG_STARS }])
      ),
  },
  'robe-of-scintillating-colors': holding(
    THREE,
    doing('Robe of Scintillating Colors', ['veryRare'], 'body', BOTH, (_, edition) =>
      givesSelf('robe-of-scintillating-colors', { hardToHit: true }, edition === '5.1' ? MINUTE : 1)
    )
  ),
  'winged-boots': holding(wingedBoots, {
    ...doing('Winged Boots', ['uncommon'], 'feet', BOTH, onWingedBoots),
    does: (creature, _, __, edition) =>
      withAction(creature, onWingedBoots(creature, edition), edition === '5.1' ? 'bonus' : 'actions'),
  }),
  'wings-of-flying': holding(
    { most: 1, back: 'hours', hours: '1d12', from: 'end' },
    doing('Wings of Flying', ['rare'], 'cloak', BOTH, () =>
      givesSelf('wings-of-flying', { fly: 60 }, HOUR, { takes: 'action' })
    )
  ),
  'broom-of-flying': doing('Broom of Flying', ['uncommon'], 'bag', NEWER, () =>
    givesSelf('broom-of-flying', { fly: 50 }, HOUR)
  ),
  'boots-of-striding-and-springing': {
    name: 'Boots of Striding and Springing',
    rarity: ['uncommon'],
    where: 'feet',
    attuned: BOTH,
    suits: () => true,
    does: ({ speed, ...creature }, _, __, edition) =>
      withBoon(
        { ...creature, speed: { ...speed, walk: Math.max(30, speed.walk) } },
        'boots-of-striding-and-springing',
        edition === '5.1' ? { leapTimes: 3 } : { leap: { feet: 30, costs: 10 } }
      ),
  },
  'gloves-of-swimming-and-climbing': {
    name: 'Gloves of Swimming and Climbing',
    rarity: ['uncommon'],
    where: 'hands',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => withBoon(creature, 'gloves-of-swimming-and-climbing', { climbs: true }),
  },
  'slippers-of-spider-climbing': {
    name: 'Slippers of Spider Climbing',
    rarity: ['uncommon'],
    where: 'feet',
    attuned: BOTH,
    suits: () => true,
    does: (creature) => withBoon(creature, 'slippers-of-spider-climbing', { climbs: true }),
  },
  'rope-of-climbing': {
    name: 'Rope of Climbing',
    rarity: ['uncommon'],
    where: 'bag',
    attuned: [],
    suits: () => true,
    does: (creature) => withTag(withTag(creature, ROPED), ROPE_OF_ITS_OWN),
  },
  'ring-of-jumping': doing(
    'Ring of Jumping',
    ['uncommon'],
    'ring',
    BOTH,
    () => ({ kind: 'spells', name: 'ring-of-jumping', text: '', spells: [{ spell: 'jump', as: { on: 'self' } }] }),
    'bonus'
  ),
  'boots-of-speed': holding(
    { most: 10, back: 'longRest', minutes: true },
    doing(
      'Boots of Speed',
      ['rare'],
      'feet',
      BOTH,
      () => ({
        ...givesSelf('boots-of-speed', { speedTimes: 2, leavesWell: true }, 10 * MINUTE, { takes: 'bonus' }),
        byMinutes: true,
      }),
      'bonus'
    )
  ),
  'periapt-of-health': {
    name: 'Periapt of Health',
    rarity: ['uncommon'],
    older: [],
    where: 'neck',
    attuned: NEWER,
    suits: always,
    holds: ONCE,
    does: (creature) => {
      const mend: SmallAction = {
        kind: 'heal',
        name: 'periapt-of-health',
        text: '',
        dice: '2d4+2',
        on: 'self',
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
  'iron-bands': holding(
    ONCE,
    doing('Iron Bands', ['rare'], 'bag', [], (creature): AttackAction => ({
      kind: 'attack',
      name: 'iron-bands',
      text: '',
      to: 'ranged',
      bonus: proficiencyOf(creature) + modifierOf(creature.scores[1]),
      range: [60, 60],
      maxSize: 'huge',
      hit: { conditions: [{ is: 'restrained', escape: 20 }] },
    }))
  ),
  'pipes-of-haunting': holding(
    THREE,
    doing('Pipes of Haunting', ['uncommon'], 'bag', [], (): SaveAction => ({
      kind: 'save',
      name: 'pipes-of-haunting',
      text: '',
      save: 'wis',
      dc: 15,
      area: { shape: 'emanation', size: 30 },
      choosy: true,
      fail: { conditions: [{ is: 'frightened', until: 'minute', saveEnds: true }] },
    }))
  ),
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
