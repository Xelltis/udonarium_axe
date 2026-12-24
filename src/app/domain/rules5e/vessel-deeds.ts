import { LESSON_BOOKS } from '@axe/domain/rules5e/lesson-books';
import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';
import { ROUNDS_WITHOUT_END } from '@axe/domain/rules5e/rules-data';

const HOUR = 600;

/** What all of these have alike: no spell, but what a thing does as though one were cast. */
const DEED = { level: 0, school: 'conjuration', cast: 'action', notSpell: true, item: true, text: '' } as const;

type Told = Omit<Spell, 'id' | 'name'>;

/** What whoever runs the adventure says what comes of. */
const JUDGED: Told = { ...DEED, range: 0, lasts: 0, kind: 'works', works: { does: 'judged' } };

/** A creature of the books a thing calls up beside whoever uses it, or near them. */
const calls = (id: string, hours: number, more: Partial<NonNullable<Spell['summon']>>, range = 30): Told => ({
  ...DEED,
  range,
  lasts: hours * HOUR,
  kind: 'summon',
  summon: { ways: [{ count: 1, ids: [id] }], ...more },
});

/** What things do that is told of as spells are, for it to be offered, chosen and done as those are, by the id of each. */
const DEEDS: Readonly<Record<string, (edition: RulesEdition) => Told>> = {
  'eversmoking-bottle:smoke': (edition) => ({
    ...DEED,
    range: 0,
    lasts: ROUNDS_WITHOUT_END,
    kind: 'zone',
    area: { shape: 'emanation', size: 60 },
    stays: { as: 'zone' },
    obscures: 'heavy',
    swells: { by: 10, every: 10, most: 120 },
    lingers: 100,
    blown: edition === '5.1' ? 1 : 10,
    dismissed: true,
    single: true,
  }),
  'decanter-of-endless-water:stream': () => ({
    ...DEED,
    range: 0,
    lasts: 0,
    kind: 'works',
    works: { does: 'pours', made: { food: 0, gallons: 1 } },
  }),
  'decanter-of-endless-water:fountain': () => ({
    ...DEED,
    range: 0,
    lasts: 0,
    kind: 'works',
    works: { does: 'pours', made: { food: 0, gallons: 5 } },
  }),
  'feather-token-bird': () => ({ ...calls('roc', 24, { tame: true, dismissed: { takes: 'action' } }, 5) }),
  'feather-token-tree': () => ({
    ...DEED,
    school: 'transmutation',
    range: 5,
    lasts: ROUNDS_WITHOUT_END,
    kind: 'zone',
    area: { shape: 'cube', size: 5, unoccupied: true },
    stays: { as: 'zone', fills: true },
    sky: { needed: true, storm: '0' },
  }),
  'feather-token-whip': () => ({
    ...DEED,
    school: 'evocation',
    range: 10,
    lasts: HOUR,
    kind: 'attack',
    to: 'melee',
    hit: { damage: [{ dice: '1d6+5', type: 'force' }] },
    stays: { as: 'bonus', speed: 20, waits: true, reaches: 10 },
    whileUp: true,
    dismissed: true,
  }),
  'feather-token-anchor': () => JUDGED,
  'feather-token-fan': () => JUDGED,
  'feather-token-swan-boat': () => JUDGED,
  'pipes-of-the-sewers:rats': () => calls('swarm-of-rats', 1, { idle: true, hostile: true, more: { count: 1 } }),
  'efreeti-bottle': () => ({ ...DEED, range: 0, lasts: 0, kind: 'works', works: { does: 'uncorks' } }),
  'efreeti-bottle:attacks': () => ({ ...calls('efreeti', 0, { hostile: true }), lasts: 5 }),
  'efreeti-bottle:serves': () => calls('efreeti', 1, { commands: { within: Infinity, unbidden: 'defends' } }),
  'efreeti-bottle:wishes': () => calls('efreeti', 1, { tame: true }),
  'mirror-of-life-trapping': () => ({
    ...DEED,
    range: 5,
    lasts: ROUNDS_WITHOUT_END,
    kind: 'save',
    save: 'cha',
    area: { shape: 'sphere', size: 30, range: 5 },
    seen: true,
    sparesSelf: true,
    madeBy: ['construct'],
    fail: { gone: 'cured' },
    stays: { as: 'zone', on: ['enter', 'start'] },
    dismissed: true,
  }),
  'bead-of-nourishment': () => ({
    ...DEED,
    range: 0,
    lasts: 0,
    kind: 'works',
    works: { does: 'feeds', made: { food: 1, gallons: 1 } },
  }),
  'wand-of-wonder': () => ({
    ...DEED,
    range: 120,
    lasts: 0,
    kind: 'works',
    works: { does: 'wonders', by: 'wand' },
  }),
  'dust-of-dryness:water': () => ({
    ...DEED,
    school: 'transmutation',
    range: 5,
    lasts: ROUNDS_WITHOUT_END,
    kind: 'zone',
    area: { shape: 'cube', size: 15, range: 5 },
    stays: { as: 'zone' },
    tide: { does: 'parts' },
    dismissed: true,
  }),
  'deck-of-many-things': () => ({ ...DEED, range: 0, lasts: 0, kind: 'works', works: { does: 'draws' } }),
  'mysterious-deck': () => ({ ...DEED, range: 0, lasts: 0, kind: 'works', works: { does: 'draws' } }),
  'deck-of-many-things:knight': () => ({ ...calls('knight', 0, {}), lasts: ROUNDS_WITHOUT_END }),
  'mysterious-deck:knight': () => ({ ...calls('knight', 0, {}), lasts: ROUNDS_WITHOUT_END }),
  'deck-of-many-things:skull': () => ({
    ...calls('avatar-of-death', 0, { hostile: true }, 10),
    lasts: ROUNDS_WITHOUT_END,
  }),
  'mysterious-deck:skull': () => ({ ...calls('avatar-of-death', 0, { hostile: true }, 10), lasts: ROUNDS_WITHOUT_END }),
  'deck-of-illusions': () => ({ ...DEED, range: 30, lasts: 0, kind: 'works', works: { does: 'wonders', by: 'cards' } }),
  'bag-of-beans:plant': () => ({ ...DEED, range: 0, lasts: 0, kind: 'works', works: { does: 'wonders', by: 'beans' } }),
  'hat-of-many-spells:wonder': () => ({
    ...DEED,
    range: 60,
    lasts: 0,
    kind: 'works',
    works: { does: 'wonders', by: 'hat' },
  }),
  'instant-fortress': (edition) => ({
    ...DEED,
    range: 5,
    lasts: ROUNDS_WITHOUT_END,
    kind: 'save',
    save: 'dex',
    area: { shape: 'cube', size: 20, range: 5, span: 4 },
    ...(edition === '5.1'
      ? { half: true, fail: { damage: [{ dice: '10d10', type: 'bludgeoning' }] } }
      : { sure: true, fail: {} }),
    both: { push: 20 },
    stays: { as: 'zone', fills: true },
    dismissed: true,
  }),
  'dragon-orb:peer': () => ({ ...DEED, range: 0, lasts: 0, kind: 'works', works: { does: 'peers' } }),
  'dragon-orb:calls': () => JUDGED,
  'amulet-of-the-planes:astray': () => JUDGED,
  'sphere-of-annihilation': (edition) => ({
    ...DEED,
    range: 60,
    lasts: ROUNDS_WITHOUT_END,
    kind: 'zone',
    area: { shape: 'cube', size: 5, range: 60, unoccupied: true },
    stays: { as: 'zone', on: ['enter'] },
    save: 'dex',
    fail: {
      damage: [{ dice: edition === '5.1' ? '4d10' : '8d10', type: 'force' }],
      ...(edition === '5.1' ? {} : { dusts: true }),
    },
    single: true,
  }),
  'sphere-of-annihilation:moves': () => ({ ...DEED, range: 60, lasts: 0, kind: 'works', works: { does: 'sends' } }),
  'rod-of-security': () => ({
    ...DEED,
    range: 0,
    lasts: 200 * 14400,
    kind: 'works',
    works: { does: 'dwells', days: 200 },
    dismissed: true,
  }),
  ...Object.fromEntries(
    ['bullseye-lantern', 'mirror', 'pole', 'rope', 'sack'].map((goods): [string, () => Told] => [
      `robe-of-useful-items:${goods === 'bullseye-lantern' ? 'lantern' : goods}`,
      () => ({ ...DEED, range: 0, lasts: 0, kind: 'works', works: { does: 'yields', goods } }),
    ])
  ),
  'robe-of-useful-items:dagger': () => JUDGED,
  'robe-of-useful-items:patch': () => ({
    ...DEED,
    range: 0,
    lasts: 0,
    kind: 'works',
    works: { does: 'wonders', by: 'patches' },
  }),
  ...Object.fromEntries(
    [
      'apparatus-of-the-crab',
      'bag-of-devouring',
      'folding-boat',
      'manual-of-golems',
      'sovereign-glue',
      'universal-solvent',
      'well-of-many-worlds',
      'immovable-rod',
      'marvelous-pigments',
    ].map((id): [string, () => Told] => [id, () => JUDGED])
  ),
  ...Object.fromEntries(
    LESSON_BOOKS.map(([id]): [string, () => Told] => [
      id,
      () => ({ ...DEED, range: 0, lasts: 0, kind: 'works', works: { does: 'teaches' } }),
    ])
  ),
};

/** What a thing does by the name of that, as a spell only it casts; nothing for anything else. */
export function vesselDeedOf(id: string, edition: RulesEdition): Spell | undefined {
  return Object.hasOwn(DEEDS, id) ? { ...DEEDS[id](edition), id, name: id } : undefined;
}
