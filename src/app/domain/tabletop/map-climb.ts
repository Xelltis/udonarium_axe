import type { MapBlock, MapBlocks } from '@axe/domain/tabletop/map-blocks';

/**
 * Whether pieces get up on top of what stands on a generated map: each thing as it is made (`own`), on top of
 * all of it, or of none of it.
 */
export type MapClimb = 'own' | 'all' | 'none';

export const MAP_CLIMBS: readonly MapClimb[] = ['own', 'all', 'none'];

/** A map with what stands on it to be got up on as asked; one left to its things is given back as it is. */
export function withClimb(map: MapBlocks, climb: MapClimb): MapBlocks {
  if (climb === 'own') return map;
  return { ...map, blocks: map.blocks.map((block) => (climb === 'all' ? climbed(block) : sheer(block))) };
}

function climbed(block: MapBlock): MapBlock {
  return block.blocksClimb ? { ...block, blocksClimb: false } : block;
}

/**
 * A block nobody gets up on. What is walked onto and on over, as a bridge or a field, stays the ground it is, and
 * what hangs over the ground, as the crown of a tree does, is walked under rather than shut off beneath.
 */
function sheer(block: MapBlock): MapBlock {
  if (block.floorOnly) return block;
  if ((block.altitude ?? 0) > 0) return { ...block, passage: 'open' };
  return { ...block, blocksClimb: true };
}
