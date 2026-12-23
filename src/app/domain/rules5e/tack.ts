import { type Battle, type Fighter, homeOf } from '@axe/domain/rules5e/battle';
import { isArmourName } from '@axe/domain/rules5e/gear-armour';
import { mountOf } from '@axe/domain/rules5e/mounted';
import type { ArmourName, Creature } from '@axe/domain/rules5e/rules-data';

/** The saddles, by what the goods of a party have them as: an animal has one on at a time. */
export const SADDLES = ['saddle-exotic', 'saddle-military', 'saddle-pack', 'saddle-riding'] as const;
export type Saddle = (typeof SADDLES)[number];

/** Where something of the goods goes on an animal: it has one thing at a time in each place. */
export const TACK_PLACES = ['saddle', 'bridle', 'bags', 'armour'] as const;
export type TackPlace = (typeof TACK_PLACES)[number];

/** Whether something of the goods is a saddle. */
export function isSaddle(id: string): id is Saddle {
  return SADDLES.some((one) => one === id);
}

/** What the armour made for an animal goes by among the goods, before the kind of armour it is. */
export const BARDING = 'barding/';

/** The kind of armour something of the goods is that is made for an animal, or nothing for what is none. */
export function bardingOf(id: string): ArmourName | undefined {
  const kind = id.startsWith(BARDING) ? id.slice(BARDING.length) : '';
  return isArmourName(kind) ? kind : undefined;
}

/** Where something of the goods goes on an animal, nothing for what does not go on one. */
export function tackPlaceOf(id: string): TackPlace | undefined {
  if (isSaddle(id)) return 'saddle';
  if (bardingOf(id)) return 'armour';
  return id === 'bit-and-bridle' ? 'bridle' : id === 'saddlebags' ? 'bags' : undefined;
}

/** The saddle a creature has on, where it has one. */
export function saddleOn({ clad = [] }: Pick<Fighter, 'clad'>): Saddle | undefined {
  return clad.find(isSaddle);
}

/** Whether a creature is one that goes through the air or lives in water, which nobody rides but in a saddle made for that. */
export function asksForExoticSaddle({ speed }: Pick<Creature, 'speed'>): boolean {
  const { walk = 0, swim = 0, fly = 0 } = speed;
  return fly > 0 || swim > walk;
}

/**
 * Whether a creature has on what it takes to be ridden: a saddle made for it, where it flies or lives in water. What
 * those the party meets ride is taken to have one.
 */
export function isSaddledToRide(mount: Pick<Fighter, 'clad' | 'creature' | 'side' | 'home'>): boolean {
  return homeOf(mount) !== 'party' || !asksForExoticSaddle(mount.creature) || saddleOn(mount) === 'saddle-exotic';
}

/** Whether somebody sits in a saddle that holds it fast, on whatever check it makes to stay on its mount. */
export function sitsFast(battle: Battle, rider: Fighter): boolean {
  const mount = mountOf(battle, rider);
  return mount !== undefined && saddleOn(mount) === 'saddle-military';
}
