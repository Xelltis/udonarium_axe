import { FIGHT_TOLD_MS } from '@axe/application/adventure/fight-call.service';

/** One thing that moves as the start of a fight is told of, with how long it takes and when it begins. */
export interface FightMotion {
  readonly frames: Keyframe[];
  readonly duration: number;
  readonly delay: number;
  readonly easing: string;
}

/** A motion over the whole of the telling. */
function through(...frames: Keyframe[]): FightMotion {
  return { frames, duration: FIGHT_TOLD_MS, delay: 0, easing: 'linear' };
}

/** One half rushing in from its side until the two of them meet, and torn away again at the end. */
function rush(side: -1 | 1): FightMotion {
  const at = (far: number, offset: number): Keyframe => ({ translate: `${side * far}% 0`, offset });
  return through(at(112, 0), at(112, 0.06), at(-2.2, 0.143), at(1.4, 0.18), at(0, 0.22), at(-1.1, 0.84), at(115, 1));
}

/**
 * How the start of a fight is told of: the two halves rush in and meet in a flash, the foes behind it are
 * seen as shadows before the light falls on them, the words are slammed on letter by letter, and all of it
 * is torn apart again.
 */
export const FIGHT_MOTIONS = {
  dim: through(
    { opacity: 0, offset: 0 },
    { opacity: 1, offset: 0.09 },
    { opacity: 1, offset: 0.84 },
    { opacity: 0, offset: 1 }
  ),
  rays: through(
    { opacity: 0, scale: 1.5, rotate: '0deg', offset: 0 },
    { opacity: 0.85, scale: 1.36, rotate: '0.2deg', offset: 0.04 },
    { opacity: 0.95, scale: 1, rotate: '0.8deg', offset: 0.14 },
    { opacity: 0.55, scale: 1, rotate: '1deg', offset: 0.17 },
    { opacity: 0.16, scale: 1.02, rotate: '2.4deg', offset: 0.4 },
    { opacity: 0.1, scale: 1.06, rotate: '5deg', offset: 0.84 },
    { opacity: 0, scale: 1.4, rotate: '6deg', offset: 1 }
  ),
  fromLeft: rush(-1),
  fromRight: rush(1),
  quake: through(
    { transform: 'none', offset: 0 },
    { transform: 'none', offset: 0.14 },
    { transform: 'translate(1.6cqmin, -1.5cqmin) scale(1.05)', offset: 0.15 },
    { transform: 'translate(-1.5cqmin, 1.3cqmin) scale(1.03)', offset: 0.17 },
    { transform: 'translate(1cqmin, 0.9cqmin) scale(1)', offset: 0.19 },
    { transform: 'translate(-0.7cqmin, -0.6cqmin) scale(1)', offset: 0.21 },
    { transform: 'translate(0.4cqmin, 0.3cqmin) scale(1)', offset: 0.23 },
    { transform: 'none', offset: 0.26 },
    { transform: 'none', offset: 1 }
  ),
  crack: through(
    { opacity: 0, scale: '1 0', offset: 0 },
    { opacity: 0, scale: '1 0', offset: 0.14 },
    { opacity: 1, scale: '1 1', offset: 0.143 },
    { opacity: 1, scale: '1 1', offset: 0.84 },
    { opacity: 0, scale: '1 1', offset: 0.9 },
    { opacity: 0, scale: '1 1', offset: 1 }
  ),
  reveal: through(
    { filter: 'brightness(0) drop-shadow(0 0 2cqmin #ff3a14)', scale: 1, offset: 0 },
    { filter: 'brightness(0) drop-shadow(0 0 2cqmin #ff3a14)', scale: 1, offset: 0.186 },
    { filter: 'brightness(2.6) drop-shadow(0 0 3cqmin #ffb066)', scale: 1.16, offset: 0.24 },
    { filter: 'brightness(1.06) drop-shadow(0 0 1.6cqmin #ff5a20)', scale: 1, offset: 0.33 },
    { filter: 'brightness(1.06) drop-shadow(0 0 1.6cqmin #ff5a20)', scale: 1.05, offset: 1 }
  ),
  ink: through(
    { opacity: 0, offset: 0 },
    { opacity: 0, offset: 0.164 },
    { opacity: 0.92, offset: 0.165 },
    { opacity: 0.92, offset: 0.186 },
    { opacity: 0, offset: 0.187 },
    { opacity: 0, offset: 1 }
  ),
  flash: through(
    { opacity: 0, offset: 0 },
    { opacity: 0.75, offset: 0.01 },
    { opacity: 0, offset: 0.05 },
    { opacity: 0, offset: 0.136 },
    { opacity: 1, offset: 0.142 },
    { opacity: 1, offset: 0.164 },
    { opacity: 0, offset: 0.165 },
    { opacity: 0, offset: 0.186 },
    { opacity: 0.8, offset: 0.187 },
    { opacity: 0, offset: 0.25 },
    { opacity: 0, offset: 0.84 },
    { opacity: 0.7, offset: 0.86 },
    { opacity: 0, offset: 0.94 },
    { opacity: 0, offset: 1 }
  ),
  shard: {
    frames: [
      { opacity: 1, transform: 'translate(-50%, -50%) scale(0.2)', offset: 0 },
      { opacity: 1, offset: 0.7 },
      {
        opacity: 0,
        transform:
          'translate(calc(-50% + var(--shard-x)), calc(-50% + var(--shard-y))) rotate(var(--shard-turn)) scale(1.25)',
        offset: 1,
      },
    ],
    duration: 900,
    delay: 300,
    easing: 'cubic-bezier(0.12, 0.7, 0.3, 1)',
  },
  letter: through(
    { opacity: 0, scale: 5.5, offset: 0 },
    { opacity: 0, scale: 5.5, offset: 0.2 },
    { opacity: 1, scale: 4.4, offset: 0.21 },
    { opacity: 1, scale: 0.86, offset: 0.27 },
    { opacity: 1, scale: 1.08, offset: 0.3 },
    { opacity: 1, scale: 1, offset: 0.33 },
    { opacity: 1, scale: 1, offset: 1 }
  ),
  words: through(
    { opacity: 1, transform: 'none', offset: 0 },
    { opacity: 1, transform: 'none', offset: 0.83 },
    { opacity: 0, transform: 'scale(1.5)', offset: 1 }
  ),
  names: through(
    { opacity: 0, translate: '4cqmin 0', offset: 0 },
    { opacity: 0, translate: '4cqmin 0', offset: 0.34 },
    { opacity: 1, translate: '0 0', offset: 0.42 },
    { opacity: 1, translate: '0 0', offset: 0.84 },
    { opacity: 0, translate: '0 0', offset: 0.92 },
    { opacity: 0, translate: '0 0', offset: 1 }
  ),
} as const satisfies Record<string, FightMotion>;

export type FightMotionName = keyof typeof FIGHT_MOTIONS;
