import { followsAny } from '@axe/domain/rules5e/callings';
import { wearsAnyones } from '@axe/domain/rules5e/device-lore';
import { type GearBook, isOwn, withAction, withBoon } from '@axe/domain/rules5e/gear-kit';
import type { ItemStore, StoresHeld } from '@axe/domain/rules5e/item-stores';
import { partOf } from '@axe/domain/rules5e/item-stores';
import { castingOf, hardBy, swimming, THREE_CHARGES, withOwnTrait, worn } from '@axe/domain/rules5e/magic-rings';
import {
  type Creature,
  modifierOf,
  RULES_EDITIONS,
  type RulesEdition,
  type SaveAction,
  type SmallAction,
  type SpellKnown,
} from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice, rollDie } from '@axe/domain/rules5e/rules-dice';

const BOTH = RULES_EDITIONS;
const NEWER: readonly RulesEdition[] = ['5.2.1'];
const OLDER: readonly RulesEdition[] = ['5.1'];
const MINUTE = 10;
const HOUR = 600;
const ONCE: ItemStore = { most: 1, back: 'dawn' };

/** What the beads of a necklace of prayer beads cast, by what each is called. */
const BEADS: Readonly<Record<string, (edition: RulesEdition) => SpellKnown[]>> = {
  blessing: () => [{ spell: 'bless' }],
  curing: (edition) => [
    { spell: 'cure-wounds', level: 2 },
    ...(edition === '5.1' ? [{ spell: 'lesser-restoration' }] : []),
  ],
  favor: () => [{ spell: 'greater-restoration' }],
  smiting: (edition) => [{ spell: edition === '5.1' ? 'branding-smite' : 'shining-smite' }],
  summons: (edition) => [{ spell: edition === '5.1' ? 'planar-ally' : 'guardian-of-faith' }],
  windwalking: () => [{ spell: 'wind-walk' }],
};
/** The beads there may be, by the d20 that says which one is, each up to the face told. */
const BEADS_BY_FACE: readonly (readonly [upTo: number, bead: string])[] = [
  [6, 'blessing'],
  [12, 'curing'],
  [16, 'favor'],
  [18, 'smiting'],
  [19, 'summons'],
  [20, 'windwalking'],
];

/** Which bead a face of the d20 comes to. */
export function beadAt(face: number): string {
  return BEADS_BY_FACE.find(([upTo]) => face <= upTo)?.[1] ?? 'blessing';
}

/** The beads of a necklace as its name tells them, each by itself: `blessing+curing+curing`. */
export function beadsIn(of: string): readonly string[] {
  return of.split('+').filter((bead) => Object.hasOwn(BEADS, bead));
}

/** What a necklace of prayer beads with no beads told has: the likeliest four of them. */
export const PLAIN_BEADS = 'blessing+blessing+curing+favor';

/** The store of the bead that is the so-many-eth of its kind on a necklace. */
function partsOfBeads(of: string): readonly (readonly [part: string, bead: string])[] {
  const count = new Map<string, number>();
  return beadsIn(of || PLAIN_BEADS).map((bead) => {
    const nth = (count.get(bead) ?? 0) + 1;
    count.set(bead, nth);
    return [nth > 1 ? `${bead}-${'x'.repeat(nth - 1)}` : bead, bead] as const;
  });
}

const PRIESTS = ['cleric', 'druid', 'paladin'];

/** What stands before the beads in what a necklace of prayer beads goes by. */
const BEADED = 'necklace-of-prayer-beads/';

/** A necklace of prayer beads with the beads it is found with, three to six of them, or whatever else as it is. */
export function beadsDrawn(id: string, draw: Draw): string {
  if (!id.startsWith(BEADED)) return id;
  const count = rollDice('1d4+2', draw).total;
  return `${BEADED}${Array.from({ length: count }, () => beadAt(rollDie(20, draw))).join('+')}`;
}

/** Something that does what it does by an action that gives its wearer something for a while. */
function givingFor(
  id: string,
  gives: SmallAction['gives'],
  lasts: number,
  more: Partial<SmallAction> = {}
): SmallAction {
  return { kind: 'gives', name: id, text: '', on: 'self', gives, lasts, ...more };
}

/** A stone about the head of whoever has it. */
function stone(name: string, rarity: GearBook['rarity'][number], does: GearBook['does'], more: Partial<GearBook> = {}) {
  return worn(`Ioun Stone of ${name}`, rarity, 'bag', BOTH, does, more);
}

/** The levels of spells a stone cancels before it is but a stone. */
function cancelling(
  most: number,
  levels: Readonly<Record<RulesEdition, number>>
): Partial<GearBook> & Pick<GearBook, 'does'> {
  return {
    holds: (edition) => ({ most: levels[edition], back: 'never', last: { breaks: 'plain', always: true } }),
    does: (creature, _, __, edition, ___, id) =>
      withOwnTrait(creature, { name: id, absorbsSpells: { most, ...(edition === '5.1' ? { aimed: true } : {}) } }),
  };
}

/** What is worn, held or about one that guards, casts and finds in ways of its own. */
export const WONDERS: Readonly<Record<string, GearBook>> = {
  'boots-of-levitation': worn('Boots of Levitation', 'rare', 'feet', BOTH, (creature, _, __, ___, ____, id) =>
    withAction(creature, castingOf(id, [{ spell: 'levitate', as: { on: 'self' } }]))
  ),
  'cloak-of-the-bat': worn(
    'Cloak of the Bat',
    'rare',
    'cloak',
    BOTH,
    (creature, _, __, ___, ____, id) => {
      const unseen = withBoon(creature, id, { checksWellAt: ['stealth'] });
      const flying = withOwnTrait(unseen, { name: partOf(id, 'flies'), gloomWings: 40 });
      const bat: SpellKnown = {
        spell: 'polymorph',
        unlit: true,
        as: {
          on: 'self',
          kind: 'shape',
          shape: { most: 'own', on: 'self', only: ['bat'], mind: true },
        },
      };
      return withAction(flying, castingOf(partOf(id, 'bat'), [bat]));
    },
    { holds: { bat: ONCE } }
  ),
  'cloak-of-the-manta-ray': worn(
    'Cloak of the Manta Ray',
    'uncommon',
    'cloak',
    NEWER,
    (creature, _, __, ___, ____, id) => withBoon(swimming(creature, 60), id, { breathesWater: true })
  ),
  'hat-of-disguise': worn('Hat of Disguise', 'uncommon', 'head', BOTH, (creature, _, __, ___, ____, id) =>
    withAction(creature, castingOf(id, [{ spell: 'disguise-self' }]))
  ),
  'helm-of-telepathy': worn(
    'Helm of Telepathy',
    'uncommon',
    'head',
    BOTH,
    (creature, _, __, ___, ____, id) => {
      const reading = withAction(creature, castingOf(partOf(id, 'reads'), [{ spell: 'detect-thoughts' }], hardBy(13)));
      return withAction(reading, castingOf(partOf(id, 'suggests'), [{ spell: 'suggestion' }], hardBy(13)));
    },
    {
      holds: (edition): StoresHeld => (edition === '5.1' ? { suggests: ONCE } : { reads: ONCE, suggests: ONCE }),
    }
  ),
  'helm-of-teleportation': worn(
    'Helm of Teleportation',
    'rare',
    'head',
    BOTH,
    (creature, _, __, ___, ____, id) => withAction(creature, castingOf(id, [{ spell: 'teleport' }])),
    { holds: THREE_CHARGES }
  ),
  'medallion-of-thoughts': worn(
    'Medallion of Thoughts',
    'uncommon',
    'neck',
    BOTH,
    (creature, _, __, ___, ____, id) => withAction(creature, castingOf(id, [{ spell: 'detect-thoughts' }], hardBy(13))),
    { holds: (edition) => (edition === '5.1' ? THREE_CHARGES : { most: 5, back: 'dawn', dice: '1d4', charges: true }) }
  ),
  'eyes-of-the-eagle': worn('Eyes of the Eagle', 'uncommon', 'eyes', OLDER, (creature, _, __, ___, ____, id) =>
    withBoon(creature, id, { noticesWell: ['sight'] })
  ),
  'gem-of-seeing': worn(
    'Gem of Seeing',
    'rare',
    'bag',
    BOTH,
    (creature, _, __, ___, ____, id) =>
      withAction(creature, givingFor(id, { senses: { truesight: 120 } }, 10 * MINUTE, { spoken: true })),
    { holds: THREE_CHARGES }
  ),
  'gloves-of-missile-snaring': worn(
    'Gloves of Missile Snaring',
    'uncommon',
    'hands',
    BOTH,
    (creature, _, __, ___, ____, id) => {
      const more = modifierOf(creature.scores[1]);
      const dice = `1d10${more < 0 ? more : more > 0 ? `+${more}` : ''}`;
      return withOwnTrait(creature, { name: id, lessens: { dice, of: 'missile' } });
    }
  ),
  'gloves-of-thievery': worn(
    'Gloves of Thievery',
    'uncommon',
    'hands',
    [],
    (creature, _, __, ___, ____, id) => withBoon(creature, id, { checks: { 'sleight-of-hand': 5 } }),
    { older: [] }
  ),
  'necklace-of-adaptation': worn(
    'Necklace of Adaptation',
    'uncommon',
    'neck',
    BOTH,
    (creature, _, __, edition, ___, id) =>
      withBoon(creature, id, {
        breathesWater: true,
        breathesAnything: true,
        savesWellAgainst: [edition === '5.1' ? 'vapours' : 'poisoned'],
      })
  ),
  'amulet-of-proof-against-detection': worn(
    'Amulet of Proof against Detection and Location',
    'uncommon',
    'neck',
    BOTH,
    (creature, _, __, edition, ___, id) => {
      const unlet = edition === '5.1' ? {} : { unlet: true as const };
      return withBoon(creature, id, { veils: [{ divination: true, of: ['place', 'sight'], spells: true, ...unlet }] });
    }
  ),
  'wand-of-magic-detection': worn(
    'Wand of Magic Detection',
    'uncommon',
    'hand',
    [],
    (creature, _, __, ___, ____, id) => withAction(creature, castingOf(id, [{ spell: 'detect-magic' }])),
    { holds: THREE_CHARGES }
  ),
  'wand-of-secrets': worn(
    'Wand of Secrets',
    'uncommon',
    'hand',
    [],
    (creature, _, __, ___, ____, id) => withAction(creature, castingOf(id, [{ spell: id }])),
    { holds: THREE_CHARGES }
  ),
  'wand-of-enemy-detection': worn(
    'Wand of Enemy Detection',
    'rare',
    'hand',
    BOTH,
    (creature, _, __, ___, ____, id) => {
      const gives = { knows: { feet: 60, through: true as const, foes: true as const }, whileHeld: id };
      return withAction(creature, givingFor(id, gives, MINUTE, { spoken: true }));
    },
    { holds: { most: 7, back: 'dawn', dice: '1d6+1', charges: true, last: { breaks: 'gone' } } }
  ),
  'ioun-stone-of-absorption': stone('Absorption', 'veryRare', ...split(cancelling(4, { '5.1': 20, '5.2.1': 20 }))),
  'ioun-stone-of-greater-absorption': stone(
    'Greater Absorption',
    'legendary',
    ...split(cancelling(8, { '5.1': 50, '5.2.1': 20 }))
  ),
  'ioun-stone-of-regeneration': stone('Regeneration', 'legendary', (creature, _, __, ___, ____, id) =>
    withOwnTrait(creature, { name: id, closes: { dice: '15', minutes: 60 } })
  ),
  'ioun-stone-of-sustenance': stone('Sustenance', 'rare', (creature, _, __, ___, ____, id) =>
    withOwnTrait(creature, { name: id, sustained: true })
  ),
  'ioun-stone-of-reserve': stone(
    'Reserve',
    'rare',
    (creature, _, __, edition, ___, id) => {
      const most = edition === '5.1' ? 3 : 4;
      return withOwnTrait(creature, { name: id, keepsSpells: { levels: most, most } });
    },
    {
      holds: (edition) =>
        edition === '5.1' ? { most: 3, back: 'never', spells: '1d4-1' } : { most: 4, back: 'never', spells: '1d4' },
    }
  ),
  'necklace-of-prayer-beads': worn(
    'Necklace of Prayer Beads',
    'rare',
    'neck',
    BOTH,
    (creature, _, of, edition, __, id) =>
      partsOfBeads(of).reduce(
        (all, [part, bead]) => withAction(all, castingOf(partOf(id, part), BEADS[bead](edition)), 'bonus'),
        creature
      ),
    {
      of: 'beads',
      attunes: (creature, _, edition) =>
        wearsAnyones(creature, edition) || isOwn(creature) || followsAny(creature, PRIESTS),
      suits: (creature, _, edition) =>
        wearsAnyones(creature, edition) || isOwn(creature) || followsAny(creature, PRIESTS),
      holdsBy: (of) => Object.fromEntries(partsOfBeads(of).map(([part]) => [part, ONCE])),
    }
  ),
  'rod-of-resurrection': worn(
    'Rod of Resurrection',
    'legendary',
    'hand',
    BOTH,
    (creature, _, __, ___, ____, id) =>
      withAction(creature, castingOf(id, [{ spell: 'heal' }, { spell: 'resurrection', cost: 5 }])),
    {
      older: [],
      holds: { most: 5, back: 'dawn', dice: '1', charges: true, last: { breaks: 'gone' } },
    }
  ),
  'rod-of-rulership': worn(
    'Rod of Rulership',
    'rare',
    'hand',
    BOTH,
    (creature, _, __, ___, ____, id) => {
      const rules: SaveAction = {
        kind: 'save',
        name: id,
        text: '',
        save: 'wis',
        dc: 15,
        area: { shape: 'emanation', size: 120 },
        choosy: true,
        sighted: true,
        fail: { conditions: [{ is: 'charmed', until: 'wronged', hours: '8', sways: true }] },
      };
      return withAction(creature, rules);
    },
    { holds: ONCE }
  ),
  'rod-of-absorption': worn(
    'Rod of Absorption',
    'veryRare',
    'hand',
    BOTH,
    (creature, _, __, ___, ____, id) =>
      withOwnTrait(creature, { name: id, holding: id, absorbsSpells: { aimed: true }, lendsSlots: 5 }),
    { holds: { '': { most: 50, back: 'never', filled: '1d10' }, spent: { most: 50, back: 'never' } } }
  ),
};

/** What {@link stone} takes, out of what a stone that cancels spells is written as. */
function split({ does, ...more }: Partial<GearBook> & Pick<GearBook, 'does'>): [GearBook['does'], Partial<GearBook>] {
  return [does, more];
}

/** How many hours the charm of a rod of rulership lasts, for whoever tells of it. */
export const RULED_FOR = 8 * HOUR;

/** Whether a creature has anything on that keeps spells for it to cast (see `CreatureTrait.keepsSpells`). */
export function keepsAny({ traits }: Pick<Creature, 'traits'>): boolean {
  return traits?.some(({ keepsSpells }) => keepsSpells !== undefined) === true;
}
