import { AFTER_HIT } from '@axe/domain/rules5e/after-hit-spells';
import { partOf } from '@axe/domain/rules5e/item-stores';
import { ROUNDS_WITHOUT_END, type RulesEdition, type Spell } from '@axe/domain/rules5e/rules-data';

/** The staffs that do more than cast spells, by what they go by. */
export const STAFF_OF_POWER = 'staff-of-power';
export const STAFF_OF_THE_MAGI = 'staff-of-the-magi';
export const STAFF_OF_CHARMING = 'staff-of-charming';
export const STAFF_OF_INSECTS = 'staff-of-swarming-insects';
export const STAFF_OF_STORMS = 'staff-of-thunder-and-lightning';
export const STAFF_OF_WOODLANDS = 'staff-of-the-woodlands';
export const STAFF_OF_WITHERING = 'staff-of-withering';

/** What a staff of power adds to a hit struck with it, by the older book alone. */
export const POWER_STRIKE = partOf(STAFF_OF_POWER, 'strike');
/** The cloud of insects about whoever holds a staff of swarming insects. */
export const INSECT_CLOUD = partOf(STAFF_OF_INSECTS, 'cloud');
/** The tree a staff of the woodlands grows into planted in the earth. */
export const TREE_FORM = partOf(STAFF_OF_WOODLANDS, 'tree');
/** What a staff of thunder and lightning adds to a hit struck with it: either of them, or both at once. */
export const LIGHTNING_HIT = partOf(STAFF_OF_STORMS, 'lightning');
export const THUNDER_HIT = partOf(STAFF_OF_STORMS, 'thunder');
export const BOTH_HIT = partOf(STAFF_OF_STORMS, 'both');

/** The rounds a cloud of insects is about whoever let it out: ten minutes. */
const TEN_MINUTES = 100;

/** What a hit struck with a staff has done besides, at no action of its own. */
function addedTo(staff: string): Pick<Spell, 'afterHit'> & typeof AFTER_HIT {
  return { ...AFTER_HIT, afterHit: { by: 'melee', with: [staff] } };
}

/** The crack of thunder that stuns whom a staff of thunder and lightning has hit. */
const CRACK: Pick<Spell, 'kind' | 'save' | 'fail'> = {
  kind: 'save',
  save: 'con',
  fail: { conditions: [{ is: 'stunned', until: 'sourceEnd' }] },
};

/**
 * What staffs do that is told of as spells are, for it to be offered, chosen and done as those are (see `itemSpellOf`),
 * by the id of each. None of these is a spell.
 */
export const STAFF_DEEDS: Readonly<Record<string, (edition: RulesEdition) => Spell>> = {
  [POWER_STRIKE]: () => ({
    ...addedTo(STAFF_OF_POWER),
    id: POWER_STRIKE,
    name: 'Power Strike',
    school: 'evocation',
    kind: 'gives',
    on: 'self',
    gives: { hits: [{ dice: '1d6', type: 'force' }], hitsBy: 'melee', once: true },
  }),
  [INSECT_CLOUD]: () => ({
    id: INSECT_CLOUD,
    name: 'Insect Cloud',
    level: 0,
    school: 'conjuration',
    cast: 'action',
    range: 0,
    lasts: TEN_MINUTES,
    kind: 'zone',
    area: { shape: 'emanation', size: 30 },
    obscures: 'heavy',
    clearToCaster: true,
    blown: 0,
    stays: { as: 'zone' },
    notSpell: true,
    text: '',
  }),
  [TREE_FORM]: () => ({
    id: TREE_FORM,
    name: 'Tree Form',
    level: 0,
    school: 'transmutation',
    cast: 'action',
    range: 5,
    lasts: ROUNDS_WITHOUT_END,
    kind: 'zone',
    area: { shape: 'cube', size: 5, unoccupied: true },
    stays: { as: 'zone', fills: true },
    planted: STAFF_OF_WOODLANDS,
    rooted: true,
    notSpell: true,
    text: '',
  }),
  [STAFF_OF_WITHERING]: () => ({
    ...addedTo(STAFF_OF_WITHERING),
    id: STAFF_OF_WITHERING,
    name: 'Withering',
    school: 'necromancy',
    kind: 'save',
    save: 'con',
    gives: { hits: [{ dice: '2d10', type: 'necrotic' }], hitsBy: 'melee', once: true },
    fail: { gives: { savesBadly: ['str', 'con'], checksBadly: ['str', 'con'], until: 'hour' } },
  }),
  [LIGHTNING_HIT]: () => ({
    ...addedTo(STAFF_OF_STORMS),
    id: LIGHTNING_HIT,
    name: 'Lightning',
    school: 'evocation',
    kind: 'gives',
    on: 'self',
    gives: { hits: [{ dice: '2d6', type: 'lightning' }], hitsBy: 'melee', once: true },
  }),
  [THUNDER_HIT]: () => ({
    ...addedTo(STAFF_OF_STORMS),
    ...CRACK,
    id: THUNDER_HIT,
    name: 'Thunder',
    school: 'evocation',
  }),
  [BOTH_HIT]: () => ({
    ...addedTo(STAFF_OF_STORMS),
    ...CRACK,
    id: BOTH_HIT,
    name: 'Thunder and Lightning',
    school: 'evocation',
    cast: 'bonus',
    gives: { hits: [{ dice: '2d6', type: 'lightning' }], hitsBy: 'melee', once: true },
  }),
};
