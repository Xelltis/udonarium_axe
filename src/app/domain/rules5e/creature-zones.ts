import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';
import type { RulesEdition, Spell, WallAsked } from '@axe/domain/rules5e/rules-data';

/** The rounds of a minute. */
const MINUTE = 10;

/** What all of these have in common: they are put down as a spell of no level is, and are no spells. */
const ZONE = { level: 0, school: 'conjuration', cast: 'action', notSpell: true, text: '' } as const;

/** The way a creature leaves open that went through solid rock, or ate through what barred it (see `leaveTunnel`). */
export const DUG_WAY: Spell = {
  ...ZONE,
  id: 'dug-way',
  name: 'Tunneler',
  mundane: true,
  lasts: null,
  kind: 'passage',
};

/** What a cloud of something about the one who makes it is: put down where that one is, and lying there. */
const CLOUD = { ...ZONE, mundane: true, range: 0 } as const;

/** Holds whoever comes into it, whom any creature frees of it with its action by a check of Strength (5.1). */
const OLDER_WHIRLWIND: Spell = {
  ...ZONE,
  id: 'create-whirlwind',
  name: 'Create Whirlwind',
  range: 120,
  spotSeen: true,
  lasts: null,
  concentration: true,
  kind: 'save',
  save: 'str',
  sparesSelf: true,
  area: { shape: 'sphere', size: 5, high: 30 },
  fail: {
    conditions: [
      { is: 'restrained', until: 'leaves', escapes: { by: 'str', skilled: false, others: 'reach', putsOut: true } },
    ],
  },
  stays: {
    as: 'zone',
    on: ['enter'],
    quiet: true,
    eachEntry: true,
    carries: true,
    inSight: true,
    moves: { feet: 60, as: 'action' },
  },
};

/** Holds whoever it comes over or who comes into it, and harms those it holds (5.2.1). */
const NEWER_WHIRLWIND: Spell = {
  ...ZONE,
  id: 'create-whirlwind',
  name: 'Create Whirlwind',
  range: 120,
  spotSeen: true,
  lasts: null,
  concentration: true,
  kind: 'save',
  save: 'str',
  sparesSelf: true,
  area: { shape: 'sphere', size: 20, high: 60 },
  fail: { conditions: [{ is: 'restrained', until: 'leaves', saveEnds: true }] },
  stays: {
    as: 'zone',
    on: ['enter'],
    once: true,
    meets: true,
    carries: true,
    holds: { damage: [{ dice: '6d6', type: 'thunder' }] },
    moves: { feet: 20, as: 'start' },
  },
};

/** The gas about a dretch, which poisons those who start a turn in it, till their next one starts (5.1). */
const FETID_CLOUD: Spell = {
  ...CLOUD,
  id: 'fetid-cloud',
  name: 'Fetid Cloud',
  lasts: MINUTE,
  kind: 'save',
  save: 'con',
  area: { shape: 'emanation', size: 10, spreads: true },
  fail: {
    conditions: [{ is: 'poisoned', until: 'targetStart' }],
    gives: { oneOf: 'actionOrBonus', noReactions: true, while: 'poisoned', until: 'targetStart' },
  },
  obscures: 'light',
  blown: 0,
  stays: { as: 'zone', put: true, on: ['start'], quiet: true },
};

/** The ink about a kraken, which it sees through itself, there till its next turn ends (5.1). */
const KRAKEN_INK: Spell = {
  ...CLOUD,
  id: 'ink-cloud-kraken',
  name: 'Ink Cloud',
  lasts: 0,
  kind: 'save',
  save: 'con',
  half: true,
  underwater: true,
  sparesSelf: true,
  area: { shape: 'emanation', size: 60, spreads: true },
  fail: { damage: [{ dice: '3d10', type: 'poison' }] },
  obscures: 'heavy',
  clearToCaster: true,
  washes: true,
  stays: { as: 'zone', put: true, on: ['end'], quiet: true, turns: 1 },
};

/** The ink about an octopus, so far, which may dash with its bonus action after letting it out (5.1). */
function octopusInk(size: number): Spell {
  return {
    ...CLOUD,
    id: `ink-cloud-${size}`,
    name: 'Ink Cloud',
    lasts: MINUTE,
    kind: 'zone',
    on: 'self',
    underwater: true,
    gives: { dash: true, until: 'turnEnd' },
    area: { shape: 'emanation', size },
    obscures: 'heavy',
    washes: true,
    stays: { as: 'zone', put: true },
  };
}

/**
 * The ink an octopus lets out about itself with its reaction, as somebody ends a turn beside it or, a giant one, as it
 * is harmed: over the cube it is in, out of which it swims at once (5.2.1).
 */
function octopusCube(size: number): Spell {
  return {
    ...CLOUD,
    id: `ink-cloud-cube-${size}`,
    name: 'Ink Cloud',
    cast: 'reaction',
    lasts: MINUTE,
    kind: 'zone',
    on: 'self',
    underwater: true,
    setOff: size > FEET_A_CELL ? 'harmed' : 'endsBeside',
    area: { shape: 'near', size: 0, span: size / FEET_A_CELL },
    obscures: 'heavy',
    washes: true,
    stays: { as: 'zone', put: true },
    onward: { by: 'swim' },
  };
}

/**
 * What the ice an ice devil has rise is, however it runs: each ten feet of it broken by itself, with frigid air left
 * there.
 */
const DEVIL_ICE = {
  high: 10,
  blocks: true,
  opaque: true,
  pushes: true,
  theirs: true,
  cuts: true,
  within: 'all',
  sections: { feet: 10, ac: 5, hp: 30 },
  breaksToZone: true,
  immune: ['acid', 'cold', 'necrotic', 'poison', 'psychic'],
  vulnerable: ['fire'],
} as const satisfies Omit<WallAsked, 'form'>;

/** That ice as it stands in a line, and closed over whoever is in it. */
const ICE_LINE: WallAsked = { ...DEVIL_ICE, form: 'straight', feet: 30 };
const ICE_DOME: WallAsked = { ...DEVIL_ICE, form: 'dome', radius: 10 };

/** The wall of ice an ice devil has rise, there for a minute as long as it is up and about itself (5.1). */
const DEVIL_WALL: Spell = {
  ...ZONE,
  id: 'ice-devil-wall',
  name: 'Wall of Ice',
  school: 'evocation',
  range: 60,
  spotSeen: true,
  lasts: MINUTE,
  whileUp: true,
  kind: 'wall',
  save: 'dex',
  half: true,
  fail: { damage: [{ dice: '10d6', type: 'cold' }] },
  stays: { as: 'zone', on: ['enter'], quiet: true, save: 'con', fail: { damage: [{ dice: '5d6', type: 'cold' }] } },
  wall: ICE_LINE,
  ways: [
    { id: 'line', wall: ICE_LINE },
    { id: 'dome', wall: ICE_DOME },
  ],
};

/**
 * What a creature does that leaves an area lying, though no book lists it among the spells: a djinni's whirlwind, by
 * either of the rules; and by the older ones the gas about a dretch, the wall an ice devil has rise, and the ink a
 * kraken or an octopus lets out in the water about it, as an octopus does by the newer; and the way one that eats or
 * digs through leaves open. It is put down, kept up, moved and ended as what a spell leaves is.
 */
export function creatureZoneOf(id: string, edition: RulesEdition): Spell | undefined {
  if (id === DUG_WAY.id) return DUG_WAY;
  if (id === 'create-whirlwind') return edition === '5.1' ? OLDER_WHIRLWIND : NEWER_WHIRLWIND;
  if (edition !== '5.1') {
    const cube = /^ink-cloud-cube-(5|10)$/.exec(id)?.[1];
    return cube ? octopusCube(Number(cube)) : undefined;
  }
  if (id === 'fetid-cloud') return FETID_CLOUD;
  if (id === 'ink-cloud-kraken') return KRAKEN_INK;
  if (id === 'ice-devil-wall') return DEVIL_WALL;
  const ink = /^ink-cloud-(5|20)$/.exec(id)?.[1];
  return ink ? octopusInk(Number(ink)) : undefined;
}
