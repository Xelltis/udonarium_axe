/**
 * The looks a wall drawn out of a kit of parts may wear in place of its plain one, where its kit has
 * the part: an arch left open over a sill, one closed by an iron grate, one fallen in, a pier standing
 * alone, and a wide arch carried over open floor from one pier to the next, walked under.
 */
export const WALL_LOOKS = ['window', 'grate', 'ruin', 'pier', 'arch'] as const;

export type WallLook = (typeof WALL_LOOKS)[number];

/** What may fill a gap left in a wall: a door hung in it, or a wide arch carried over it. */
export type WallGap = 'door' | Extract<WallLook, 'arch'>;

/** The looks that stand in the way as any wall does, but are seen and shot through. */
export const WALL_LOOKS_SEEN_THROUGH: readonly WallLook[] = ['window', 'grate', 'ruin', 'arch'];

/** The look a block is written down to wear, or empty for the plain wall, as for one this version does not know. */
export function wallLookOf(written: unknown): WallLook | '' {
  return (WALL_LOOKS as readonly unknown[]).includes(written) ? (written as WallLook) : '';
}
