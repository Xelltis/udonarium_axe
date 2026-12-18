/** How far a balloon's shape reaches out of its box, in whole px, which is kept to its room with it. */
export interface VnBalloonReach {
  /** To either side of it. */
  readonly side: number;
  /** Over its top. */
  readonly above: number;
  /** Under its foot, its tail and all. */
  readonly below: number;
}

/** How far an emotion mark over a balloon's top corner rises over its box, in px. */
export const EMOTION_MARK_RISE_PX = 28;

/** How far the sudden ！？ over a balloon's top corner rises over its box, in px: it is drawn larger than the rest. */
export const SHOCK_MARK_RISE_PX = 60;
