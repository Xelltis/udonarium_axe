import type { GearId } from '@axe/domain/rules5e/gear-goods';
import { gearBehind, gearName } from '@axe/domain/rules5e/gear-names';
import type { PoisonId } from '@axe/domain/rules5e/poison-vials';
import type { RulesEdition, Spell } from '@axe/domain/rules5e/rules-data';

/**
 * What the things somebody lays on the ground do to whoever comes onto it, told as what a spell leaves is, though there
 * is no magic in any of it (see `Spell.mundane`): it lies there, is gone round by whoever sees it, and is drawn, as
 * that is.
 */

/** What all of these have in common: they are put down as a spell of no level is, and stay till they are taken up. */
const LAID = {
  name: '',
  level: 0,
  school: '',
  cast: 'action',
  notSpell: true,
  mundane: true,
  text: '',
  lasts: null,
  range: 5,
  kind: 'zone',
} as const;

/** What the caltrops somebody spread goes by, the bearings they spilt, and the trap they set. */
export const CALTROPS_LAID = gearName('caltrops', 'lay');
export const BEARINGS_LAID = gearName('ball-bearings', 'lay');
export const TRAP_SET = gearName('hunting-trap', 'lay');
/** What the oil somebody poured out goes by, and the same once it burns. */
export const OIL_POURED = gearName('oil', 'pour');
export const OIL_ALIGHT = gearName('oil', 'light');
/** What holds somebody, and lies where that one was once it is out of it (see `leaveLying`). */
export const TIES = ['net', 'rope', 'silk-rope', 'chain', 'manacles'] as const satisfies readonly GearId[];
/** What a net goes by that lies where it came down with nobody in it. */
export const NET_LYING = gearName('net', 'lay');

/** What each of these counts for, in hit points, with whoever sees it and thinks of going over it. */
const DREADED = { caltrops: 6, bearings: 4, trap: 12 };

const caltrops = (edition: RulesEdition): Spell => ({
  ...LAID,
  id: CALTROPS_LAID,
  save: 'dex',
  stays: {
    as: 'zone',
    on: ['enter'],
    treads: 'lands',
    grounded: true,
    dreaded: DREADED.caltrops,
    ...(edition === '5.1' ? { careful: true } : {}),
  },
  fail: {
    damage: [{ dice: '1', type: 'piercing' }],
    ...(edition === '5.1'
      ? { stops: true, gives: { slows: 10, tillMended: true, until: 'longRest' } }
      : { gives: { speedTimes: 0, until: 'targetStart' } }),
  },
});

const bearings = (edition: RulesEdition): Spell => ({
  ...LAID,
  id: BEARINGS_LAID,
  save: 'dex',
  stays: {
    as: 'zone',
    on: ['enter'],
    treads: 'lands',
    grounded: true,
    dreaded: DREADED.bearings,
    ...(edition === '5.1' ? { careful: true } : {}),
  },
  fail: { conditions: [{ is: 'prone' }] },
});

/** The chain of a trap is three feet long, which leaves whoever is in it nowhere to go. */
const trap = (edition: RulesEdition): Spell => ({
  ...LAID,
  id: TRAP_SET,
  save: 'dex',
  stays: { as: 'zone', on: ['enter'], treads: 'lands', grounded: true, springs: true, dreaded: DREADED.trap },
  fail: {
    damage: [{ dice: '1d4', type: 'piercing' }],
    stops: true,
    gives: {
      speedTimes: 0,
      chained: 'steps',
      until: 'leaves',
      escapes: { dc: 13, by: 'str', skilled: edition !== '5.1', others: 'reach', bites: 1 },
    },
  },
});

const LYING: Spell = { ...LAID, id: '', stays: { as: 'zone' } };

const ALIGHT: Spell = {
  ...LAID,
  id: OIL_ALIGHT,
  lasts: 2,
  save: 'dex',
  fail: { damage: [{ dice: '5', type: 'fire' }] },
  stays: {
    as: 'zone',
    on: ['enter', 'end'],
    once: true,
    grounded: true,
    treads: 'lands',
    save: 'none',
    fail: { damage: [{ dice: '5', type: 'fire' }] },
  },
};

/** The saves whoever comes onto some of these makes, by what they go by. */
const HARD: Readonly<Record<string, number>> = { [CALTROPS_LAID]: 15, [BEARINGS_LAID]: 10, [TRAP_SET]: 13 };

/** How hard what somebody laid is to come through unharmed; or, for poison smeared on something, to make out. */
export function difficultyOf(id: string): number {
  return HARD[id] ?? 10;
}

/** The poison somebody smeared on something, by what that goes by as it lies there; nothing for anything else. */
export function smearedWith(name: string): PoisonId | undefined {
  const behind = gearBehind(name);
  return behind?.deed === 'smear' ? (behind.id as PoisonId) : undefined;
}

/** What jams a door as it is hammered in beside it, which has nothing to be seen on the ground. */
export const JAMS = ['iron-spikes', 'piton'] as const satisfies readonly GearId[];

const { stays: _, ...JAMMING } = LYING;

/** What a clockwork toy goes by where it was put down to go about (see `roveToys`). */
export const TOY_LAID = gearName('device-toy', 'lay');

const DEEDS: Readonly<Record<string, (edition: RulesEdition) => Spell>> = {
  [CALTROPS_LAID]: caltrops,
  [BEARINGS_LAID]: bearings,
  [TRAP_SET]: trap,
  [OIL_ALIGHT]: () => ALIGHT,
  [OIL_POURED]: () => ({ ...LYING, id: OIL_POURED }),
  [TOY_LAID]: () => ({ ...LYING, id: TOY_LAID }),
  ...Object.fromEntries(TIES.map((id) => [gearName(id, 'lay'), () => ({ ...LYING, id: gearName(id, 'lay') })])),
  ...Object.fromEntries(JAMS.map((id) => [gearName(id, 'jam'), () => ({ ...JAMMING, id: gearName(id, 'jam') })])),
};

/** What something somebody laid on the ground, or smeared on something, does there by the rules of an edition. */
export function laidGearOf(id: string, edition: RulesEdition): Spell | undefined {
  if (smearedWith(id)) return { ...LYING, id, camouflaged: true };
  return Object.hasOwn(DEEDS, id) ? DEEDS[id](edition) : undefined;
}
