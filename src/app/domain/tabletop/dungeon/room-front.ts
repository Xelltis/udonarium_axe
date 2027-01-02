import type { Side } from '@axe/domain/tabletop/cell-steps';

/**
 * The side a room is taken to be come into by where no way leads into it: the nearer of its long ones to whoever looks
 * at the board.
 */
export function wayInByShape({ w, h }: { readonly w: number; readonly h: number }): Side {
  return w >= h ? 's' : 'e';
}

/**
 * The wall a class sits looking at, by the side its room is come into by: with the passage on its right, for the light
 * to come over its left hand from the windows across from that.
 */
export const CLASS_LOOKS_TO: Readonly<Record<Side, Side>> = { s: 'e', e: 'n', n: 'w', w: 's' };
