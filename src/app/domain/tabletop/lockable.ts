import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

/**
 * Whether a tabletop object is locked in place, so that a caller moving several at once leaves it
 * behind. The lock goes by two names: most pieces call it `isLock`, a terrain `isLocked`.
 */
export function isLockedInPlace(obj: TabletopObject): boolean {
  return ('isLock' in obj && obj.isLock === true) || ('isLocked' in obj && obj.isLocked === true);
}
