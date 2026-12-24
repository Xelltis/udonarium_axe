import { BRILLIANT_HELM, HELM_OF_BRILLIANCE } from '@axe/domain/rules5e/brilliant-helm';
import { followsAny } from '@axe/domain/rules5e/callings';
import { CUBE_FACES, FORCE_CUBE } from '@axe/domain/rules5e/cube-faces';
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
  withBoonHeld,
  withResists,
  withTag,
  withTrait,
  withWebs,
} from '@axe/domain/rules5e/gear-kit';
import { AMONG_STARS, CAPE_SMOKE, RAM, SCINTILLATING } from '@axe/domain/rules5e/item-spells';
import type { ItemStore } from '@axe/domain/rules5e/item-stores';
import { partOf } from '@axe/domain/rules5e/item-stores';
import { LORDLY_MIGHT, LORDLY_ROD } from '@axe/domain/rules5e/lordly-rod';
import { playsWinds } from '@axe/domain/rules5e/proficiencies';
import {
  type AttackAction,
  type Creature,
  type CreatureAction,
  type CreatureTrait,
  type Escapes,
  type EscapeWay,
  modifierOf,
  ROUNDS_WITHOUT_END,
  RULES_EDITIONS,
  type RulesEdition,
  type SaveAction,
  type SmallAction,
  type SpellKnown,
  type SpellsAction,
  type StaffBroken,
  type ThingHad,
  WHOEVER,
} from '@axe/domain/rules5e/rules-data';
import {
  BOTH_HIT,
  INSECT_CLOUD,
  LIGHTNING_HIT,
  POWER_STRIKE,
  STAFF_OF_CHARMING,
  STAFF_OF_INSECTS,
  STAFF_OF_POWER,
  STAFF_OF_STORMS,
  STAFF_OF_THE_MAGI,
  STAFF_OF_WITHERING,
  STAFF_OF_WOODLANDS,
  THUNDER_HIT,
  TREE_FORM,
} from '@axe/domain/rules5e/staff-deeds';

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
    wearsAnyones(creature, edition) || (isOwn(creature) ? isCaster(creature) : followsAny(creature, callings));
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

/** A staff the books say nothing of striking with, which by the newer is a plain quarterstaff all the same. */
const AS_ANY_STAFF: GearBook['strikes'] = { '5.2.1': 'plain' };

/** One that is a quarterstaff by both books, so much the better for its magic. */
function wielded(plus: number): GearBook['strikes'] {
  return { '5.1': plus, '5.2.1': plus };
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

/** The cone of amber light the tip of a wand of fear gives out by the older book. */
const CONE_OF_FEAR: SaveAction = {
  kind: 'save',
  name: partOf('wand-of-fear', 'cone'),
  text: '',
  pool: 'wand-of-fear',
  takes: 2,
  save: 'wis',
  dc: 15,
  area: { shape: 'cone', size: 60 },
  fail: { conditions: [{ is: 'frightened', until: 'minute', saveEnds: true, flees: 'turned' }] },
};

/** The rope that darts forward to tie somebody up, and the hit points it has. */
const ENTANGLING = 'rope-of-entanglement';
const ROPE_HP = 20;

/** Has the rope tie up somebody seen near. */
function entangling(edition: RulesEdition): SaveAction {
  const [strong, nimble] = edition === '5.1' ? [{}, {}] : [{ skill: 'athletics' }, { skill: 'acrobatics' }];
  const ways: EscapeWay[] = [
    { ability: 'str', ...strong, dc: 15 },
    { ability: 'dex', ...nimble, dc: 15 },
  ];
  const escapes: Escapes = { by: 'either', skilled: edition !== '5.1', ways };
  return {
    kind: 'save',
    name: ENTANGLING,
    text: '',
    save: 'dex',
    dc: 15,
    range: 20,
    targets: 1,
    sighted: true,
    withThing: ENTANGLING,
    spoken: true,
    fail: { conditions: [{ is: 'restrained', escape: 15, escapes, thing: ENTANGLING }] },
  };
}

/** Letting go, by a word, of whoever something thrown or sent out holds. */
function releasing(id: string): SmallAction {
  return { kind: 'ends', name: partOf(id, 'release'), text: '', letsGo: id, spoken: true, magic: true };
}

/** Breaking a staff over the knee, which lets loose what magic it holds yet (see `breakStaff`). */
function retribution(id: string, bursts: StaffBroken): SmallAction {
  return { kind: 'ends', name: partOf(id, 'break'), text: '', bursts, magic: true };
}

/** What a staff of the magi casts for no charges. */
const FREE_OF_THE_MAGI: SpellKnown[] = [
  'arcane-lock',
  'detect-magic',
  'enlarge-reduce',
  'light',
  'mage-hand',
  'protection-from-evil-and-good',
].map((spell) => ({ spell }));

/** The bolt that leaps from a staff of thunder and lightning, and the clap that goes out about it. */
const LIGHTNING_STRIKE: SaveAction = {
  kind: 'save',
  name: 'strike',
  text: '',
  save: 'dex',
  dc: 17,
  area: { shape: 'line', size: 120, width: 5 },
  fail: { damage: [{ dice: '9d6', type: 'lightning' }] },
  half: true,
};
const THUNDERCLAP: SaveAction = {
  kind: 'save',
  name: 'clap',
  text: '',
  save: 'con',
  dc: 17,
  area: { shape: 'emanation', size: 60 },
  fail: { damage: [{ dice: '2d6', type: 'thunder' }], conditions: [{ is: 'deafened', until: 'minute' }] },
  half: true,
  heard: 600,
};

/** Both of those at the same time with one action, which spends neither of them (5.1). */
function bothAtOnce(...both: readonly SaveAction[]): CreatureAction[] {
  const parts = both.map((one): SaveAction => ({ ...one, name: `${one.name}-both`, stepOnly: true }));
  const steps = parts.map(({ name }) => ({ times: 1, of: [name] }));
  return [{ kind: 'multi', name: partOf(STAFF_OF_STORMS, 'both'), text: '', steps, alone: true }, ...parts];
}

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
  'wand-of-binding': {
    name: 'Wand of Binding',
    rarity: ['rare'],
    where: 'hand',
    attuned: BOTH,
    suits: byOlderCaster,
    attunes: byOlderCaster,
    holds: WAND,
    does: (creature, _, __, edition) => {
      const able = withAction(
        creature,
        casting(
          'wand-of-binding',
          [
            { spell: 'hold-person', cost: 2 },
            { spell: 'hold-monster', cost: 5 },
          ],
          fixed(17)
        )
      );
      const escaping: CreatureTrait = {
        name: partOf('wand-of-binding', 'escape'),
        text: '',
        pool: 'wand-of-binding',
        holding: 'wand-of-binding',
        eases: { saves: ['paralyzed', 'restrained'], grapples: true },
      };
      return edition === '5.1' ? { ...able, traits: [...(able.traits ?? []), escaping] } : able;
    },
  },
  'wand-of-fear': {
    name: 'Wand of Fear',
    rarity: ['rare'],
    where: 'hand',
    attuned: BOTH,
    suits: always,
    holds: WAND,
    does: (creature, _, __, edition) => {
      const commands: SpellKnown[] = ['flee', 'grovel'].map((way) => ({ spell: 'command', way }));
      const wide: SpellKnown = { spell: 'fear', cost: 3, as: { area: { shape: 'cone', size: 60 } } };
      const isOlder = edition === '5.1';
      const able = withAction(creature, casting('wand-of-fear', isOlder ? commands : [...commands, wide], fixed(15)));
      return isOlder ? withAction(able, CONE_OF_FEAR) : able;
    },
  },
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
    strikes: AS_ANY_STAFF,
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
    strikes: AS_ANY_STAFF,
    attuned: BOTH,
    suits: isOneOf(WILD),
    attunes: isOneOf(WILD),
    holds: staffOf(),
    does: (creature) =>
      withAction(
        withResists(creature, 'cold'),
        casting('staff-of-frost', [
          { spell: 'fog-cloud' },
          { spell: 'ice-storm', cost: 4 },
          { spell: 'wall-of-ice', cost: 4 },
          { spell: 'cone-of-cold', cost: 5 },
        ])
      ),
  },
  'staff-of-healing': {
    strikes: AS_ANY_STAFF,
    ...caster('Staff of Healing', ['rare'], true, isOneOf(HEALERS), staffOf(), () =>
      casting('staff-of-healing', [
        { spell: 'cure-wounds', upTo: 4 },
        { spell: 'lesser-restoration', cost: 2 },
        { spell: 'mass-cure-wounds', cost: 5 },
      ])
    ),
  },
  [STAFF_OF_POWER]: {
    name: 'Staff of Power',
    rarity: ['veryRare'],
    where: 'hand',
    strikes: wielded(2),
    attuned: BOTH,
    suits: isOneOf(ARCANE),
    attunes: isOneOf(ARCANE),
    holds: staffOf('2d8+4', { breaks: 'weapon-2/Quarterstaff', regains: '1d8+2' }, 20),
    does: (creature, _, __, edition) => {
      const held = withBoonHeld(creature, STAFF_OF_POWER, { ac: 2, everySave: 2, spellsHit: 2 });
      const able = withAction(
        held,
        casting(STAFF_OF_POWER, [
          { spell: 'magic-missile' },
          { spell: 'ray-of-enfeeblement' },
          { spell: 'levitate', cost: 2 },
          { spell: 'fireball', level: 5, cost: 5 },
          { spell: 'lightning-bolt', level: 5, cost: 5 },
          { spell: 'cone-of-cold', cost: 5 },
          { spell: 'hold-monster', cost: 5 },
          { spell: 'wall-of-force', cost: 5 },
          { spell: 'globe-of-invulnerability', cost: 6 },
        ])
      );
      const armed =
        edition === '5.1'
          ? withAction(able, casting(POWER_STRIKE, [{ spell: POWER_STRIKE }], { pool: STAFF_OF_POWER }))
          : able;
      return withAction(armed, retribution(STAFF_OF_POWER, edition === '5.1' ? [8, 6, 4] : [4, 4, 4]));
    },
  },
  [STAFF_OF_THE_MAGI]: {
    name: 'Staff of the Magi',
    rarity: ['legendary'],
    where: 'hand',
    strikes: wielded(2),
    attuned: BOTH,
    suits: isOneOf(ARCANE),
    attunes: isOneOf(ARCANE),
    holds: staffOf('4d6+2', { regains: '1d12+1' }, 50),
    does: (creature, _, __, edition) => {
      const bursts = edition === '5.1' ? ([8, 6, 4] as const) : ([6, 6, 6] as const);
      const held = withBoonHeld(creature, STAFF_OF_THE_MAGI, { spellsHit: 2, savesWellAgainst: ['spell'] });
      const absorbing: CreatureTrait = {
        name: partOf(STAFF_OF_THE_MAGI, 'absorbs'),
        text: '',
        pool: STAFF_OF_THE_MAGI,
        holding: STAFF_OF_THE_MAGI,
        absorbsSpells: { aimed: true, bursts },
      };
      const able = withAction(
        { ...held, traits: [...(held.traits ?? []), absorbing] },
        casting(STAFF_OF_THE_MAGI, [
          { spell: 'flaming-sphere', cost: 2 },
          { spell: 'invisibility', cost: 2 },
          { spell: 'knock', cost: 2 },
          { spell: 'web', cost: 2 },
          { spell: 'dispel-magic', cost: 3 },
          { spell: 'ice-storm', cost: 4 },
          { spell: 'wall-of-fire', cost: 4 },
          { spell: 'passwall', cost: 5 },
          { spell: 'telekinesis', cost: 5 },
          { spell: 'conjure-elemental', cost: 7 },
          { spell: 'fireball', level: 7, cost: 7 },
          { spell: 'lightning-bolt', level: 7, cost: 7 },
          { spell: 'plane-shift', cost: 7 },
        ])
      );
      const free = casting(partOf(STAFF_OF_THE_MAGI, 'free'), FREE_OF_THE_MAGI);
      return withAction(withAction(able, free), retribution(STAFF_OF_THE_MAGI, bursts));
    },
  },
  [STAFF_OF_CHARMING]: {
    name: 'Staff of Charming',
    rarity: ['rare'],
    where: 'hand',
    strikes: { '5.1': 0, '5.2.1': 'plain' },
    attuned: BOTH,
    suits: isOneOf(ANY_CASTER),
    attunes: isOneOf(ANY_CASTER),
    holds: (edition) => ({
      '': staffOf('1d8+2', { breaks: edition === '5.1' ? 'plain' : 'gone' }),
      resists: ONCE,
    }),
    does: (creature) => {
      const resists: CreatureTrait = {
        name: partOf(STAFF_OF_CHARMING, 'resists'),
        text: '',
        holding: STAFF_OF_CHARMING,
        mends: [{ tests: ['save'], how: 'comes', against: { schools: ['enchantment'], alone: true } }],
      };
      const reflects: CreatureTrait = {
        name: partOf(STAFF_OF_CHARMING, 'reflects'),
        text: '',
        pool: STAFF_OF_CHARMING,
        holding: STAFF_OF_CHARMING,
        castsBack: ['enchantment'],
      };
      return withAction(
        { ...creature, traits: [...(creature.traits ?? []), resists, reflects] },
        casting(STAFF_OF_CHARMING, [{ spell: 'charm-person' }, { spell: 'command' }, { spell: 'comprehend-languages' }])
      );
    },
  },
  [STAFF_OF_INSECTS]: {
    name: 'Staff of Swarming Insects',
    rarity: ['rare'],
    where: 'hand',
    strikes: AS_ANY_STAFF,
    attuned: BOTH,
    suits: isOneOf(ANY_CASTER),
    attunes: isOneOf(ANY_CASTER),
    holds: staffOf(),
    does: (creature) =>
      withAction(
        withAction(
          creature,
          casting(STAFF_OF_INSECTS, [
            { spell: 'giant-insect', cost: 4 },
            { spell: 'insect-plague', cost: 5 },
          ])
        ),
        casting(INSECT_CLOUD, [{ spell: INSECT_CLOUD }], { pool: STAFF_OF_INSECTS })
      ),
  },
  [STAFF_OF_WOODLANDS]: {
    name: 'Staff of the Woodlands',
    rarity: ['rare'],
    where: 'hand',
    strikes: wielded(2),
    attuned: BOTH,
    suits: isOneOf(['druid']),
    attunes: isOneOf(['druid']),
    holds: (edition) =>
      edition === '5.1' ? staffOf('1d6+4', { breaks: 'plain' }) : staffOf('1d6', { breaks: 'plain' }, 6),
    does: (creature, _, __, edition) => {
      const isOlder = edition === '5.1';
      const able = withAction(
        withBoonHeld(creature, STAFF_OF_WOODLANDS, { spellsHit: 2 }),
        casting(STAFF_OF_WOODLANDS, [
          { spell: 'animal-friendship' },
          { spell: 'speak-with-animals' },
          { spell: 'barkskin', cost: 2 },
          { spell: 'locate-animals-or-plants', cost: 2 },
          ...(isOlder ? [] : [{ spell: 'pass-without-trace', cost: 2 }]),
          { spell: 'speak-with-plants', cost: 3 },
          { spell: 'awaken', cost: 5 },
          { spell: 'wall-of-thorns', cost: 6 },
        ])
      );
      const free = casting(partOf(STAFF_OF_WOODLANDS, 'free'), [{ spell: 'pass-without-trace' }]);
      const rooting = casting(TREE_FORM, [{ spell: TREE_FORM }], { pool: STAFF_OF_WOODLANDS });
      return withAction(isOlder ? withAction(able, free) : able, rooting);
    },
  },
  [STAFF_OF_STORMS]: {
    name: 'Staff of Thunder and Lightning',
    rarity: ['veryRare'],
    where: 'hand',
    strikes: wielded(2),
    attuned: BOTH,
    suits: always,
    holds: { lightning: ONCE, thunder: ONCE, strike: ONCE, clap: ONCE, both: ONCE },
    does: (creature, _, __, edition) => {
      const [strike, clap] = [LIGHTNING_STRIKE, THUNDERCLAP].map((deed): SaveAction => ({
        ...deed,
        name: partOf(STAFF_OF_STORMS, deed.name),
      }));
      const hits = [LIGHTNING_HIT, THUNDER_HIT, ...(edition === '5.1' ? [] : [BOTH_HIT])];
      const able = [
        ...hits.map((spell) => casting(spell, [{ spell }], { dc: strike.dc })),
        strike,
        clap,
        ...(edition === '5.1' ? bothAtOnce(strike, clap) : []),
      ];
      return able.reduce((all, one) => withAction(all, one), creature);
    },
  },
  [STAFF_OF_WITHERING]: {
    name: 'Staff of Withering',
    rarity: ['rare'],
    where: 'hand',
    strikes: wielded(0),
    attuned: BOTH,
    suits: always,
    attunes: (creature, of, edition) =>
      edition !== '5.1' || isOneOf(['cleric', 'druid', 'warlock'])(creature, of, edition),
    holds: THREE,
    does: (creature) => withAction(creature, casting(STAFF_OF_WITHERING, [{ spell: STAFF_OF_WITHERING }], fixed(15))),
  },
  [LORDLY_ROD]: LORDLY_MIGHT,
  [BRILLIANT_HELM]: HELM_OF_BRILLIANCE,
  [FORCE_CUBE]: {
    name: 'Cube of Force',
    rarity: ['rare'],
    where: 'bag',
    attuned: BOTH,
    suits: always,
    holds: (edition) => ({
      most: edition === '5.1' ? 36 : 10,
      back: 'dawn',
      dice: edition === '5.1' ? '1d20' : '1d6',
      charges: true,
    }),
    does: (creature, _, __, edition) => {
      const faces: SpellKnown[] = CUBE_FACES.map(([face, cost]) => ({ spell: partOf(FORCE_CUBE, face), cost }));
      const spells: SpellKnown[] = [
        { spell: 'mage-armor' },
        { spell: 'shield' },
        { spell: 'tiny-hut', cost: 3 },
        { spell: 'private-sanctum', cost: 4 },
        { spell: 'resilient-sphere', cost: 4 },
        { spell: 'wall-of-force', cost: 5 },
      ];
      const { dc, bonus } = fixed(17);
      return withAction(
        creature,
        casting(FORCE_CUBE, edition === '5.1' ? faces : spells, { pool: FORCE_CUBE, dc, bonus })
      );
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
        casting('cloak-of-arachnida', [{ spell: 'web', as: { places: { most: 2, joined: 'faces' } } }], fixed(13))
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
    (edition) => {
      const smokes = { of: CAPE_SMOKE, ...(edition === '5.1' ? { both: true as const } : {}) };
      return casting('cape-of-the-mountebank', [{ spell: 'dimension-door', as: { smokes } }]);
    },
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
        [
          edition === '5.1'
            ? { spell: 'charm-person', as: { sighted: true, heeds: 'see' } }
            : { spell: 'charm-person', upTo: 3 },
        ],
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
  [SCINTILLATING]: holding(
    THREE,
    doing('Robe of Scintillating Colors', ['veryRare'], 'body', BOTH, () =>
      casting(SCINTILLATING, [{ spell: SCINTILLATING }], fixed(15))
    )
  ),
  'winged-boots': holding(wingedBoots, {
    ...doing('Winged Boots', ['uncommon'], 'feet', BOTH, onWingedBoots),
    does: (creature, _, __, edition) =>
      withAction(creature, onWingedBoots(creature, edition), edition === '5.1' ? 'bonus' : 'actions'),
  }),
  'wings-of-flying': holding(
    { most: 1, back: 'hours', hours: '1d12', from: 'end' },
    doing('Wings of Flying', ['rare'], 'cloak', BOTH, () => ({
      ...givesSelf('wings-of-flying', { fly: 60 }, HOUR, { takes: 'action' }),
      spoken: true,
    }))
  ),
  'broom-of-flying': doing('Broom of Flying', ['uncommon'], 'bag', NEWER, () => ({
    ...givesSelf(
      'broom-of-flying',
      { fly: 50, flyLaden: { over: 200, fly: 30 }, tillLanded: true },
      ROUNDS_WITHOUT_END,
      { takes: 'nothing', landed: true }
    ),
    spoken: true,
  })),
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
    does: (creature) =>
      withBoon(creature, 'gloves-of-swimming-and-climbing', {
        climbs: true,
        swims: 'easily',
        checksTo: { to: ['climb', 'swim'], plus: 5 },
      }),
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
      (_, edition) => ({
        ...givesSelf(
          'boots-of-speed',
          { ...(edition === '5.1' ? { walkTimes: 2 } : { speedTimes: 2 }), leavesWell: true },
          10 * MINUTE,
          { takes: 'bonus' }
        ),
        byMinutes: true,
      }),
      'bonus'
    )
  ),
  'periapt-of-health': {
    name: 'Periapt of Health',
    rarity: ['uncommon'],
    where: 'neck',
    attuned: NEWER,
    suits: always,
    holds: (edition) => (edition === '5.1' ? undefined : ONCE),
    does: (creature, _, __, edition, ___, id) => {
      if (edition === '5.1') return withTrait(withBoon(creature, id, { stillsIll: true }), id, 'noDisease');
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
  [ENTANGLING]: {
    name: 'Rope of Entanglement',
    rarity: ['rare'],
    where: 'bag',
    attuned: [],
    suits: always,
    holds: { hp: { most: ROPE_HP, back: 'steady', each: 5 * 60, hitPoints: true } },
    does: (creature, plus, of, edition) => {
      const rope: ThingHad = {
        name: ENTANGLING,
        ac: 20,
        hp: ROPE_HP,
        immune: ['poison', 'psychic'],
        magic: true,
        back: { store: partOf(ENTANGLING, 'hp') },
      };
      const having = { ...creature, things: [...(creature.things ?? []), rope] };
      return withAction(withAction(having, entangling(edition)), releasing(ENTANGLING), 'bonus');
    },
  },
  'iron-bands': {
    name: 'Iron Bands',
    rarity: ['rare'],
    where: 'bag',
    attuned: [],
    suits: always,
    holds: ONCE,
    does: (creature, _, __, edition) => {
      const way: EscapeWay = {
        ability: 'str',
        ...(edition === '5.1' ? {} : { skill: 'athletics' }),
        dc: 20,
        bursts: true,
      };
      const escapes: Escapes = { by: 'str', skilled: edition !== '5.1', ways: [way], others: 'reach', onceADay: true };
      const thrown: AttackAction = {
        kind: 'attack',
        name: 'iron-bands',
        text: '',
        to: 'ranged',
        bonus: proficiencyOf(creature) + modifierOf(creature.scores[1]),
        range: [60, 60],
        maxSize: 'huge',
        spoken: true,
        hit: { conditions: [{ is: 'restrained', escape: 20, escapes }] },
      };
      return withAction(withAction(creature, thrown), releasing('iron-bands'), 'bonus');
    },
  },
  'pipes-of-haunting': {
    ...holding(
      THREE,
      doing('Pipes of Haunting', ['uncommon'], 'bag', [], (_, edition): SaveAction => ({
        kind: 'save',
        name: 'pipes-of-haunting',
        text: '',
        save: 'wis',
        dc: 15,
        area: { shape: 'emanation', size: 30 },
        choosy: true,
        ...(edition === '5.1' ? { heeds: 'hear' as const } : {}),
        fail: { conditions: [{ is: 'frightened', until: 'minute', saveEnds: true }] },
        inures: { after: 'saved', kin: [WHOEVER] },
      }))
    ),
    suits: (creature, _, edition) => edition !== '5.1' || isOwn(creature) || playsWinds(creature),
  },
};
