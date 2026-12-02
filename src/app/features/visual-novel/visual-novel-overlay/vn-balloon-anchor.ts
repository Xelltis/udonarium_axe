import { clamp } from '@axe/core/util/clamp';
import { VnBubbleShape } from '@axe/domain/visual-novel/vn-emote';
import { VnBalloonPlace } from '@axe/features/visual-novel/visual-novel-settings.service';

/** How far a balloon's shape reaches out of its box, in px. */
export interface VnBalloonReach {
  /** To either side of it. */
  readonly side: number;
  /** Over its top. */
  readonly above: number;
  /** Under its foot. */
  readonly below: number;
}

/** Where the balloon of the line being read is drawn over the stage. */
export interface VnBalloonAnchor {
  /**
   * Where across the screen the balloon stands, in percent of its width from the left: its tail is
   * on it, and its box is centred over it where the room the box is kept to allows.
   */
  readonly left: number;
  /** How high the foot of the balloon's box stands, as a CSS length up from the foot of the screen. */
  readonly bottom: string;
  /** How far the balloon's shape reaches out of its box, which is kept to the room with it. */
  readonly reach: VnBalloonReach;
}

/** The band a balloon at one height is centred within, in percent of the stage's width. */
const FIXED_BAND = { from: 17, to: 83 } as const;

/** How high the foot of a balloon at one height stands. */
const FIXED_FOOT = '58vh';

/**
 * How much larger the speaking portrait is drawn than the others, from its middle, as its
 * `scale-105` draws it: its head rises by half of what it grows.
 */
const SPEAKING_SCALE = 1.05;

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

/**
 * Where the balloon of a line is drawn, for a speaker standing `speakerLeft` percent of the way
 * across the stage, whose portrait stands `portraitHeightDvh` tall from the foot of the screen.
 *
 * On the speaker (`portrait`), the balloon stands right over the speaker, the foot of its box on
 * the speaking portrait's head, as high above it as its shape reaches below the box. At one height
 * (`fixed`), it stands at the speaker at the same height for everyone, held off the edges of the
 * stage, as it always has. Either way its box is kept to the room the overlay leaves it, its tail
 * still on where it stands (see `VnBalloonDirective`).
 */
export function vnBalloonAnchor(
  place: VnBalloonPlace,
  speakerLeft: number,
  portraitHeightDvh: number,
  shape: VnBubbleShape
): VnBalloonAnchor {
  const reach = REACH_PX[shape];
  if (place === 'fixed') {
    return { left: clamp(speakerLeft, FIXED_BAND.from, FIXED_BAND.to), bottom: FIXED_FOOT, reach };
  }
  const head = Math.round(((portraitHeightDvh * (1 + SPEAKING_SCALE)) / 2) * 100) / 100;
  return { left: speakerLeft, bottom: `calc(${head}dvh + ${reach.below}px)`, reach };
}
