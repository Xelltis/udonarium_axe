import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { mountLedBy } from '@axe/domain/rules5e/mounted';

/** What the key of something a hand has a mount do begins with, its id and the key of that among its own after it. */
const SPUR = 'spur';

/** What a mount that is led may do for its action, by the keys of that; what it does as a bonus action is left to it. */
const LED_ACTIONS: readonly string[] = ['action/plain/dash', 'action/plain/slip', 'action/plain/dodge'];
const LED_BONUS = 'bonus/deed/';

/** Something a rider has the mount it leads do, and the key of that among what the mount may do. */
export interface Spur {
  readonly mount: Fighter;
  readonly key: string;
}

/** Whether something a creature may do is what it may be had to do while somebody on its back leads it. */
export function isForLed(key: string): boolean {
  return LED_ACTIONS.includes(key) || key.startsWith(LED_BONUS);
}

/** What something a rider has its mount do is told apart by from everything the rider does itself. */
export function keyOfSpur({ mount, key }: Spur): string {
  return `${SPUR}/${mount.id}/${key}`;
}

/** What a key has the mount somebody leads do; nothing for any other key, or where it leads that one no more. */
export function spurBehind(battle: Battle, rider: Fighter, key: string): Spur | undefined {
  const mount = key.startsWith(`${SPUR}/`) ? mountLedBy(battle, rider) : undefined;
  if (!mount || !key.startsWith(`${SPUR}/${mount.id}/`)) return undefined;
  const own = key.slice(`${SPUR}/${mount.id}/`.length);
  return isForLed(own) ? { mount, key: own } : undefined;
}
