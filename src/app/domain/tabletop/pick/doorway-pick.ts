import type { GltfDoorLeaf } from '@axe/core/storage/gltf-facts';
import type { PickPoint2, PickPrism } from '@axe/domain/tabletop/pick/pick-geometry';
import type { PickTarget } from '@axe/domain/tabletop/pick/pick-index';
import type { TableWorldModelGap } from '@axe/domain/tabletop/world/table-models';

/** A door drawn as a whole doorway out of the kit its walls are: the gap it fills, where its middle stands, and the leaves hung in it. */
export interface Doorway {
  readonly gap: TableWorldModelGap;
  readonly middle: PickPoint2;
  readonly cellPx: number;
  readonly open: boolean;
  readonly leaves: readonly GltfDoorLeaf[];
}

/** How far the stone round a doorway stands out either side of its middle, in cells. */
const STONE_DEEP = 0.2;
/** How far up its stone the arch of a doorway is open, from 0 at its foot to 1 at its top. */
const ARCH_CROWN = 0.775;
/** Half how thick a leaf of a door is taken to be pressed, in cells. */
const LEAF_DEEP = 0.06;

/**
 * What a press lands on of a doorway, from the foot of its block to its top: the whole of it while it
 * is shut, from the pier at one end to the pier at the other; and open, the stone either side of the
 * opening and over it and each leaf where it has swung to, so that what stands in the opening is
 * pressed through it.
 */
export function doorwayPickTarget(target: PickTarget, base: number, top: number, doorway: Doorway): PickTarget {
  const { gap, middle, cellPx, open, leaves } = doorway;
  const turn = (gap.deg * Math.PI) / 180;
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
  /** A point so far along the wall and across it, in cells, on the board. */
  const on = (along: number, across: number): PickPoint2 => ({
    x: middle.x + (along * cos - across * sin) * cellPx,
    y: middle.y + (along * sin + across * cos) * cellPx,
  });
  const stone = (from: number, to: number, foot = base): PickPrism => ({
    kind: 'prism',
    outline: [on(from, -STONE_DEEP), on(to, -STONE_DEEP), on(to, STONE_DEEP), on(from, STONE_DEEP)],
    base: foot,
    top,
  });
  const end = (gap.cells + 1) / 2;
  if (!open || leaves.length < 1) return { ...target, shapes: [stone(-end, end)] };
  const jamb = Math.max(...leaves.map((leaf) => Math.abs(leaf.x))) * end;
  const crown = base + (top - base) * ARCH_CROWN;
  const swung = leaves.map((leaf): PickPrism => {
    const way = ((leaf.x < 0 ? 0 : 180) - leaf.deg) * (Math.PI / 180);
    const [dx, dy] = [Math.cos(way), Math.sin(way)];
    const [x, length] = [leaf.x * end, jamb];
    const corner = (out: number, side: number) =>
      on(x + dx * length * out - dy * LEAF_DEEP * side, leaf.z + dy * length * out + dx * LEAF_DEEP * side);
    return { kind: 'prism', outline: [corner(0, -1), corner(1, -1), corner(1, 1), corner(0, 1)], base, top: crown };
  });
  return { ...target, shapes: [stone(-end, -jamb), stone(jamb, end), stone(-jamb, jamb, crown), ...swung] };
}
