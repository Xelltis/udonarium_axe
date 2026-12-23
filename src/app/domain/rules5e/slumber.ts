import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isOfKind, SLEEPLESS } from '@axe/domain/rules5e/blows';
import { boonsAbout } from '@axe/domain/rules5e/conditions';
import { bring } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';

/** What sleeping of oneself is told as, as no book has a name for it. */
export const ASLEEP: HouseName = 'asleep';

/**
 * How a creature spends a night: asleep; in a trance of four hours, awake to what is about it, and up after that; or up
 * all through, needing no sleep at all.
 */
export type Repose = 'sleeps' | 'trances' | 'wakes';

/** How many hours of trance are a night of sleep to those who go into one, by both books. */
export const TRANCE_HOURS = 4;

/** Those who do not sleep but lie in a trance. */
const TRANCES = 'elf';

/** How a creature spends a night (see `Repose`): nothing that tires of nothing sleeps. */
export function reposeOf(fighter: Fighter): Repose {
  if (isOfKind(fighter, TRANCES)) return 'trances';
  return isOfKind(fighter, SLEEPLESS) || ['construct', 'undead'].includes(fighter.creature.type) ? 'wakes' : 'sleeps';
}

/**
 * Has some lie asleep as a fight comes upon them: unconscious, till something hurts them or somebody spends an action
 * shaking them awake (see `EffectOn.shaken`); but whoever something wakes as a fight begins is awake.
 */
export function layAsleep(battle: Battle, sleepers: readonly Fighter[]): Beat[] {
  return sleepers
    .filter((one) => !boonsAbout(battle, one).some(({ roused }) => roused))
    .flatMap((one) =>
      bring(battle, one, { is: 'unconscious', until: 'hurt', shaken: true }, { name: ASLEEP, by: one.id })
    );
}
