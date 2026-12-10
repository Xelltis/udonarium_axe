import type { VnBubbleShape } from '@axe/domain/visual-novel/vn-emote';

/** How far a balloon's shape reaches out of its box, in px. */
export interface VnBalloonReach {
  /** To either side of it. */
  readonly side: number;
  /** Over its top. */
  readonly above: number;
  /** Under its foot. */
  readonly below: number;
}

/**
 * How far an emotion mark over a balloon's top corner rises over its box, in px, as high as the
 * spikes of a shout do.
 */
const REACH_ABOVE_PX = 28;

/**
 * How far each shape of balloon reaches out of its box, in px: the tail of a normal one and the
 * lower of the dots of a thought under it, the spikes of a shout all round it, and a little air
 * under a whisper, which has none.
 */
const REACH_PX: Readonly<Record<VnBubbleShape, VnBalloonReach>> = {
  normal: { side: 0, above: REACH_ABOVE_PX, below: 12 },
  thought: { side: 0, above: REACH_ABOVE_PX, below: 26 },
  shout: { side: 36, above: REACH_ABOVE_PX, below: 28 },
  whisper: { side: 0, above: REACH_ABOVE_PX, below: 4 },
};

/** How far a balloon of the shape reaches out of its box, which is kept to its room with it. */
export function vnBalloonReachOf(shape: VnBubbleShape): VnBalloonReach {
  return REACH_PX[shape];
}
