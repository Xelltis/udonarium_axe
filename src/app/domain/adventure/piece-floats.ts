import type { GameCharacter } from '@axe/domain/character/game-character';
import { FEET_A_CELL } from '@axe/domain/rules5e/battle-ground';

/** How many cells over what is under it a piece floats at the least for that to be more than a look somebody gave it. */
const ALOFT_CELLS = 1;

/**
 * How many feet up off the floor of a board a piece floats, by cells so many pixels across, whatever stands there under
 * it: none for one that stands on that, or as good as on it.
 */
export function feetAloft({ altitude, posZ }: Pick<GameCharacter, 'altitude' | 'posZ'>, cellPx: number): number {
  return altitude < ALOFT_CELLS ? 0 : Math.round(altitude + posZ / cellPx) * FEET_A_CELL;
}

/**
 * Has a piece float so many feet up off the floor of a board, over whatever stands there under it; or stand on that,
 * for none, one that somebody has float by less than a cell being left as it is.
 */
export function floatAt(piece: Pick<GameCharacter, 'altitude' | 'posZ'>, feet: number, cellPx: number): void {
  const cells = feet > 0 ? Math.max(0, feet / FEET_A_CELL - piece.posZ / cellPx) : 0;
  const isThere = feet > 0 ? piece.altitude === cells : piece.altitude < ALOFT_CELLS;
  if (!isThere) piece.altitude = cells;
}
