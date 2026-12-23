import { type GearBook, type Rarity, withAction, withBoon, withResists } from '@axe/domain/rules5e/gear-kit';
import type { ItemStore } from '@axe/domain/rules5e/item-stores';
import { partOf } from '@axe/domain/rules5e/item-stores';
import {
  type BoonGiven,
  type Creature,
  type CreatureTrait,
  RULES_EDITIONS,
  type RulesEdition,
  type SaveAction,
  type SmallAction,
  type SpellKnown,
  type SpellsAction,
} from '@axe/domain/rules5e/rules-data';

const BOTH = RULES_EDITIONS;
const MINUTE = 10;
const always = (): boolean => true;

/** Three charges, a few of which come back at dawn. */
export const THREE_CHARGES: ItemStore = { most: 3, back: 'dawn', dice: '1d3', charges: true };

/** The spells something casts, out of what it holds or as often as whoever has it on likes. */
export function castingOf(name: string, spells: SpellKnown[], more: Partial<SpellsAction> = {}): SpellsAction {
  return { kind: 'spells', name, text: '', spells, ...more };
}

/** A spell as hard to resist as the thing that casts it makes it. */
export function hardBy(dc: number): Partial<SpellsAction> {
  return { dc, bonus: dc - 8 };
}

/** A creature with one trait more. */
export function withOwnTrait(creature: Creature, trait: Omit<CreatureTrait, 'text'>): Creature {
  return { ...creature, traits: [...(creature.traits ?? []), { text: '', ...trait }] };
}

/** A creature that swims at least so fast. */
export function swimming(creature: Creature, feet: number): Creature {
  return { ...creature, speed: { ...creature.speed, swim: Math.max(feet, creature.speed.swim ?? 0) } };
}

/** Something worn that anybody has a use for, in both editions alike but where it says otherwise. */
export function worn(
  name: string,
  rarity: Rarity,
  where: GearBook['where'],
  attuned: readonly RulesEdition[],
  does: GearBook['does'],
  more: Partial<GearBook> = {}
): GearBook {
  return { name, rarity: [rarity], where, attuned, suits: always, does, ...more };
}

/** One of the elemental planes a ring is linked to: who is of it, and what the ring does by it. */
interface Plane {
  /** The creatures of it, by the ids they go by in the books. */
  readonly ids: readonly string[];
  /** What the older book gives whoever wears it, and what more once they have helped slay one of those. */
  readonly older: (creature: Creature, id: string) => Creature;
  readonly roused: (creature: Creature, id: string) => Creature;
  readonly olderSpells: SpellKnown[];
  readonly newer: (creature: Creature, id: string) => Creature;
  readonly newerSpells: SpellKnown[];
}

function costing(...spells: readonly (readonly [spell: string, cost: number])[]): SpellKnown[] {
  return spells.map(([spell, cost]) => ({ spell, ...(cost > 1 ? { cost } : {}) }));
}

function given(boon: BoonGiven): (creature: Creature, id: string) => Creature {
  return (creature, id) => withBoon(creature, id, boon);
}

/** A creature that goes through earth and rock as others do through hard going, and leaves no trace of it. */
function gliding(creature: Creature, id: string): Creature {
  const { speed } = creature;
  const burrow = Math.max(speed.burrow ?? 0, Math.floor(speed.walk / 10) * 5);
  return withOwnTrait({ ...creature, speed: { ...speed, burrow } }, { name: id, digs: 'glides' });
}

/** The planes the rings of elemental command are linked to. */
const PLANES: Readonly<Record<string, Plane>> = {
  air: {
    ids: ['air-elemental', 'djinni', 'invisible-stalker'],
    older: given({ sinks: 60 }),
    roused: (creature, id) => withResists(withBoon(creature, id, { fly: 'speed', hovers: true }), 'lightning'),
    olderSpells: costing(['wind-wall', 1], ['gust-of-wind', 2], ['chain-lightning', 3]),
    newer: (creature, id) => withResists(withBoon(creature, id, { fly: 'speed', hovers: true }), 'lightning'),
    newerSpells: costing(['wind-wall', 1], ['gust-of-wind', 2], ['chain-lightning', 3]),
  },
  earth: {
    ids: ['earth-elemental', 'gargoyle', 'xorn'],
    older: given({ overRubble: true }),
    roused: (creature, id) => gliding(withResists(creature, 'acid'), id),
    olderSpells: costing(['stone-shape', 2], ['stoneskin', 3], ['wall-of-stone', 3]),
    newer: (creature, id) =>
      gliding(withResists(withBoon(creature, id, { overRubble: true }), 'acid'), partOf(id, 'earth')),
    newerSpells: costing(['stone-shape', 2], ['stoneskin', 3], ['wall-of-stone', 3], ['earthquake', 5]),
  },
  fire: {
    ids: ['fire-elemental', 'azer', 'azer-sentinel', 'efreeti', 'salamander', 'magmin'],
    older: (creature) => withResists(creature, 'fire'),
    roused: (creature) => ({ ...creature, immune: [...(creature.immune ?? []), 'fire'] }),
    olderSpells: costing(['burning-hands', 1], ['fireball', 2], ['wall-of-fire', 3]),
    newer: (creature) => ({ ...creature, immune: [...(creature.immune ?? []), 'fire'] }),
    newerSpells: costing(['burning-hands', 1], ['fireball', 2], ['wall-of-fire', 3], ['fire-storm', 4]),
  },
  water: {
    ids: ['water-elemental', 'marid', 'water-weird'],
    older: given({ overWater: true }),
    roused: given({ breathesWater: true, swims: true }),
    olderSpells: costing(['create-or-destroy-water', 1], ['ice-storm', 2], ['control-water', 3], ['wall-of-ice', 3]),
    newer: (creature, id) => withBoon(swimming(creature, 60), id, { breathesWater: true }),
    newerSpells: costing(
      ['create-or-destroy-water', 1],
      ['ice-storm', 2],
      ['water-walk', 2],
      ['wall-of-ice', 3],
      ['tsunami', 5]
    ),
  },
};

/** What a ring of elemental command goes by once whoever wears it has helped slay one of its plane, by the older book. */
export const ROUSED = '-roused';

/** The ring of elemental command that is roused as somebody slays a creature, by what that goes by, where one is. */
export function rousedBySlaying(ring: string, slain: Pick<Creature, 'id'>): string | undefined {
  const plane = Object.entries(PLANES).find(([of]) => ring === ringOf(of))?.[1];
  return plane?.ids[0] === slain.id ? `${ring}${ROUSED}` : undefined;
}

function ringOf(plane: string): string {
  return `ring-of-${plane}-elemental-command`;
}

/** A ring of elemental command, as it is found or as slaying one of its plane has roused it. */
function commanding(plane: string, isRoused: boolean): GearBook {
  const { ids, older, roused, olderSpells, newer, newerSpells } = PLANES[plane];
  const [first] = ids;
  const does: GearBook['does'] = (creature, _, __, edition, ___, id) => {
    const isOlder = edition === '5.1';
    const wards = withBoon(creature, id, { baneOf: isOlder ? ids : ['elemental'] });
    if (!isOlder) {
      const compels: SaveAction = {
        kind: 'save',
        name: partOf(id, 'compels'),
        text: '',
        save: 'wis',
        dc: 18,
        range: 60,
        targets: 1,
        sighted: true,
        only: ['elemental'],
        fail: { conditions: [{ is: 'charmed', until: 'sourceStart', sways: true, commanded: 'anyTime' }] },
      };
      const free = plane === 'air' ? [castingOf(partOf(id, 'free'), [{ spell: 'feather-fall' }], hardBy(18))] : [];
      return [compels, castingOf(id, newerSpells, hardBy(18)), ...free].reduce<Creature>(
        (all, one) => withAction(all, one),
        newer(wards, id)
      );
    }
    const dominates: SpellKnown = { spell: 'dominate-monster', cost: 2, as: { onlyIds: [first] } };
    const spells = [dominates, ...(isRoused ? olderSpells : [])];
    const lent = older(wards, id);
    return withAction(isRoused ? roused(lent, partOf(id, 'more')) : lent, castingOf(id, spells, hardBy(17)));
  };
  return {
    ...worn(`Ring of ${plane[0].toUpperCase()}${plane.slice(1)} Elemental Command`, 'legendary', 'ring', BOTH, does),
    ...(isRoused ? { rarity: [] } : {}),
    holds: { most: 5, back: 'dawn', dice: '1d4+1', charges: true },
  };
}

/** The strain of looking through walls with a ring more than once between long rests. */
const STRAIN_DC = 15;

/** The rings that do more than guard whoever wears them. */
export const RINGS: Readonly<Record<string, GearBook>> = {
  'ring-of-telekinesis': worn('Ring of Telekinesis', 'veryRare', 'ring', BOTH, (creature, _, __, edition, ___, id) =>
    withAction(creature, castingOf(id, [{ spell: 'telekinesis', ...(edition === '5.1' ? { way: 'object' } : {}) }]))
  ),
  'ring-of-swimming': worn('Ring of Swimming', 'uncommon', 'ring', [], (creature) => swimming(creature, 40)),
  'ring-of-water-walking': worn('Ring of Water Walking', 'uncommon', 'ring', [], (creature, _, __, edition, ___, id) =>
    edition === '5.1'
      ? withBoon(creature, id, { overWater: true })
      : withAction(creature, castingOf(id, [{ spell: 'water-walk', as: { on: 'self', targets: 1 } }]))
  ),
  'ring-of-feather-falling': worn('Ring of Feather Falling', 'rare', 'ring', BOTH, (creature, _, __, ___, ____, id) =>
    withBoon(creature, id, { sinks: 60 })
  ),
  'ring-of-animal-influence': worn(
    'Ring of Animal Influence',
    'rare',
    'ring',
    [],
    (creature, _, __, edition, ___, id) => {
      const beasts = { only: ['beast' as const], ...(edition === '5.1' ? { mostInt: 3 } : {}) };
      const spells: SpellKnown[] = [
        { spell: 'animal-friendship' },
        { spell: 'fear', as: beasts },
        { spell: 'speak-with-animals' },
      ];
      return withAction(creature, castingOf(id, spells, hardBy(13)));
    },
    { holds: THREE_CHARGES }
  ),
  'ring-of-three-wishes': worn(
    'Ring of Three Wishes',
    'legendary',
    'ring',
    [],
    (creature, _, __, ___, ____, id) => withAction(creature, castingOf(id, [{ spell: 'wish' }])),
    { holds: { most: 3, back: 'never', charges: true, last: { breaks: 'plain', always: true } } }
  ),
  'ring-of-mind-shielding': worn('Ring of Mind Shielding', 'uncommon', 'ring', BOTH, (creature, _, __, ___, ____, id) =>
    withBoon(creature, id, { veils: [{ of: ['thoughts', 'feelings', 'kind', 'alignment'], unlet: true }] })
  ),
  'ring-of-x-ray-vision': worn('Ring of X-ray Vision', 'rare', 'ring', BOTH, (creature, _, __, ___, ____, id) => {
    const looks: SmallAction = {
      kind: 'gives',
      name: id,
      text: '',
      on: 'self',
      gives: { knows: { feet: 30, through: true } },
      lasts: MINUTE,
      strains: STRAIN_DC,
      spoken: true,
    };
    return withAction(creature, looks);
  }),
  'ring-of-regeneration': worn('Ring of Regeneration', 'veryRare', 'ring', BOTH, (creature, _, __, ___, ____, id) =>
    withOwnTrait(creature, { name: id, closes: { dice: '1d6', minutes: 10 }, limbs: '1d6+1' })
  ),
  'ring-of-shooting-stars': worn(
    'Ring of Shooting Stars',
    'veryRare',
    'ring',
    BOTH,
    (creature, _, __, edition, ___, id) => {
      const unlit = edition === '5.1' ? { unlit: true as const } : {};
      const lights = castingOf(partOf(id, 'lights'), [
        { spell: 'dancing-lights', ...unlit },
        { spell: 'light', ...unlit },
      ]);
      const stars = castingOf(partOf(id, 'stars'), [{ spell: partOf(id, 'stars'), upTo: 3 }], {
        ...hardBy(15),
        pool: id,
      });
      const spheres = castingOf(partOf(id, 'spheres'), [{ spell: partOf(id, 'spheres'), cost: 2 }], {
        ...hardBy(15),
        pool: id,
      });
      const fire = castingOf(id, [{ spell: 'faerie-fire' }]);
      return [lights, fire, spheres, stars].reduce<Creature>((all, one) => withAction(all, one), creature);
    },
    { holds: { most: 6, back: 'dawn', dice: '1d6', charges: true } }
  ),
  'ring-of-spell-storing': worn(
    'Ring of Spell Storing',
    'rare',
    'ring',
    BOTH,
    (creature, _, __, ___, ____, id) => withOwnTrait(creature, { name: id, keepsSpells: { levels: 5, most: 5 } }),
    { holds: { most: 5, back: 'never', spells: '1d6-1' } }
  ),
  ...Object.fromEntries(
    Object.keys(PLANES).flatMap((plane): [string, GearBook][] => [
      [ringOf(plane), commanding(plane, false)],
      [`${ringOf(plane)}${ROUSED}`, commanding(plane, true)],
    ])
  ),
};
