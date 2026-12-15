import { AMBIENCE_PICK_LAYER } from '@axe/domain/tabletop/pick/ambience-pick';
import { FLOOR_PICTURE_PICK_LAYER } from '@axe/domain/tabletop/pick/floor-picture-pick';
import type { PickHit } from '@axe/domain/tabletop/pick/pick-index';
import { TERRAIN_PICK_LAYER } from '@axe/domain/tabletop/pick/terrain-pick';

/**
 * The layers of what lies on the ground as part of the map, under and round the pieces: the blocks,
 * the looks laid over the ground and the pictures laid on the floor.
 */
export const MAP_PICK_LAYERS: readonly string[] = [TERRAIN_PICK_LAYER, AMBIENCE_PICK_LAYER, FLOOR_PICTURE_PICK_LAYER];

/**
 * What a press takes, of the first thing on the table it is taken by and the first thing drawn faint
 * where the master put it out of sight that it lands on: the faint thing where the press is taken by
 * nothing on the table, or where the faint thing stands nearer the eye than the part of the map the
 * press is taken by; the thing on the table otherwise. A faint thing so gives way to every piece, and
 * keeps no press from one, whether it stands in front of the piece or behind it.
 */
export function pressedAmongFaint(onTable: PickHit | null, faint: PickHit | null): PickHit | null {
  if (!faint) return onTable;
  if (!onTable) return faint;
  return MAP_PICK_LAYERS.includes(onTable.target.layer) && faint.t < onTable.t ? faint : onTable;
}
