import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { BURNING } from '@axe/domain/rules5e/burning';
import { scoreOf } from '@axe/domain/rules5e/conditions';
import { goodsLeft } from '@axe/domain/rules5e/gear-held';
import { proficiencyOf } from '@axe/domain/rules5e/gear-kit';
import { gearName } from '@axe/domain/rules5e/gear-names';
import {
  type AttackAction,
  type CreatureAction,
  type HitEffect,
  modifierOf,
  type SaveAction,
} from '@axe/domain/rules5e/rules-data';
import { heldByNet, NET } from '@axe/domain/rules5e/snares';

/**
 * What the party throws at a foe that is no weapon: acid, alchemist’s fire, holy water, oil, and by the newer rules a
 * net. The older rules have it hit with a ranged attack, as something improvised; the newer have whoever it is thrown
 * at save against it, and let it take the place of one of the attacks of the Attack action.
 */

/** What is thrown so by both books, and what by the newer alone, the net being a weapon of the older. */
const FLASKS = ['acid', 'alchemists-fire', 'holy-water', 'oil'] as const;
const THROWN = [...FLASKS, 'net'] as const;
type Thrown = (typeof THROWN)[number];

/** How far a flask is thrown, and a net, in feet. */
const FLASK_FEET = 20;
const NET_FEET = 15;
/** How large a creature is that gets clear of any net. */
const TOO_LARGE = 'huge';
/** What getting out of a net takes. */
const NET_DC = 10;
/** What putting out alchemist’s fire takes by the older rules. */
const DOUSE_DC = 10;

/** Having oil all over one, till it dries. */
const OILED: HitEffect = { gives: { oiled: true, until: 'minute' } };

/** What each does to whoever it hits by the older rules. */
const SPLASHED: Readonly<Record<(typeof FLASKS)[number], HitEffect>> = {
  acid: { damage: [{ dice: '2d6', type: 'acid' }] },
  'alchemists-fire': {
    festers: {
      kind: 'fire',
      damage: [{ dice: '1d4', type: 'fire' }],
      tended: { how: 'douse', check: { ability: 'dex', dc: DOUSE_DC }, others: true },
    },
  },
  'holy-water': { washes: true, damage: [{ dice: '2d6', type: 'radiant', vs: ['fiend', 'undead'] }] },
  oil: OILED,
};

/** What each does to whoever fails the save against it by the newer rules. */
function caughtBy(id: Thrown): HitEffect {
  switch (id) {
    case 'acid':
      return { damage: [{ dice: '2d6', type: 'acid' }] };
    case 'alchemists-fire':
      return { damage: [{ dice: '1d4', type: 'fire' }], festers: BURNING };
    case 'holy-water':
      return { washes: true, damage: [{ dice: '2d8', type: 'radiant', vs: ['fiend', 'undead'] }] };
    case 'oil':
      return OILED;
    case 'net':
      return { conditions: [heldByNet(NET, NET_DC, true)] };
  }
}

/** What sets alight what burns where it breaks. */
const IGNITES = { 'alchemists-fire': { ignites: true } } as const;

function flung(fighter: Fighter, id: (typeof FLASKS)[number]): AttackAction {
  return {
    kind: 'attack',
    name: gearName(id, 'throw'),
    text: '',
    gear: id,
    to: 'ranged',
    range: [FLASK_FEET, FLASK_FEET],
    by: 'dex',
    bonus: modifierOf(scoreOf(fighter, 'dex')),
    hit: SPLASHED[id],
    ...(id === 'alchemists-fire' ? IGNITES[id] : {}),
  };
}

function lobbed(fighter: Fighter, id: Thrown): SaveAction {
  const isNet = id === 'net';
  return {
    kind: 'save',
    name: gearName(id, 'throw'),
    text: '',
    gear: id,
    ...(isNet ? { keepsGear: true, sureFor: TOO_LARGE } : {}),
    replacesAttack: true,
    save: 'dex',
    dc: 8 + modifierOf(scoreOf(fighter, 'dex')) + proficiencyOf(fighter.creature),
    range: isNet ? NET_FEET : FLASK_FEET,
    targets: 1,
    sighted: true,
    fail: caughtBy(id),
    ...(id === 'alchemists-fire' ? IGNITES[id] : {}),
  };
}

/** What a fighter may throw of what the party has left (see `hasGoodsAtHand`). */
export function thrownGear(battle: Battle, fighter: Fighter): CreatureAction[] {
  const isEarlier = battle.edition === '5.1';
  const left = <T extends string>(ids: readonly T[]): T[] => ids.filter((id) => goodsLeft(battle, id) > 0);
  return isEarlier ? left(FLASKS).map((id) => flung(fighter, id)) : left(THROWN).map((id) => lobbed(fighter, id));
}
