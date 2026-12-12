import type { ChimePreset, ChimeVoice } from '@axe/core/audio/turn-chime';
import type { MinigameStampKind } from '@axe/infrastructure/minigame-3d/minigame-lighting';

/** A die striking wood or another die: a short, bright knock. */
function clack(t: number, f: number, g: number): ChimeVoice {
  return { t, f, g, d: 0.035, q: 7, type: 'noise' };
}

/** A small seeded random, so a sound made of many knocks is laid out the same every time. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Knocks of dice scattered over a stretch, as dice tumbling about in the cup. */
function clatter(from: number, to: number, count: number, gain: number, seed: number): ChimeVoice[] {
  const random = seeded(seed);
  return Array.from({ length: count }, (_, i) => {
    const t = from + ((to - from) * (i + random() * 0.8)) / count;
    return clack(t, 2200 + random() * 1800, gain * (0.6 + random() * 0.4));
  });
}

/**
 * Dice tossed into a cup: a knock for each die as it lands in it, a hollow knock of the cup, and the dice
 * tumbling a moment after.
 */
export function diceTossSound(dice: number): ChimePreset {
  const knocks: readonly (readonly [number, number, number])[] = [
    [0.27, 3000, 0.55],
    [0.31, 2500, 0.45],
    [0.35, 2800, 0.4],
    [0.38, 3300, 0.35],
  ];
  return {
    id: `minigame-toss-${dice}`,
    name: 'toss',
    reverb: 0.1,
    brightness: 9000,
    voices: [
      ...knocks.slice(0, dice).map(([t, f, g]) => clack(t, f, g)),
      { t: 0.28, f: 380, g: 0.35, d: 0.09, w: 'triangle' },
      ...clatter(0.33, 0.42, 1 + dice, 0.25, 11),
    ],
  };
}

/**
 * A cup shaken: the dice rattling to and fro at each moment it is swung, more of them the more dice, with
 * the rush of the cup through the air over `length` seconds.
 */
export function diceRattleSound(dice: number, swings: readonly number[], length: number): ChimePreset {
  return {
    id: `minigame-rattle-${dice}-${swings.length}`,
    name: 'rattle',
    reverb: 0.08,
    brightness: 10000,
    voices: [
      ...swings.flatMap((at, i) => clatter(at, at + 0.07, dice * 2, 0.42, 31 + i)),
      { t: 0, f: 900, g: 0.12, a: 0.06, d: length, q: 0.8, type: 'noise' },
    ],
  };
}

/** A cup slammed down on the cloth: a deep thud through the table, the dice settling under it. */
export const MINIGAME_SOUND_SLAM: ChimePreset = {
  id: 'minigame-slam',
  name: 'slam',
  reverb: 0.25,
  brightness: 7000,
  gain: 1.3,
  voices: [
    { t: 0, f: 62, f0: 150, s: 0.06, g: 1, d: 0.45 },
    { t: 0, f: 170, g: 0.9, d: 0.2, q: 1.1, type: 'noise' },
    { t: 0, f: 320, g: 0.45, d: 0.09, w: 'triangle' },
    clack(0.03, 2600, 0.3),
    clack(0.07, 3100, 0.22),
  ],
};

/** A bet slid over the cloth and set down on its stack. */
export const MINIGAME_SOUND_SLIDE: ChimePreset = {
  id: 'minigame-slide',
  name: 'slide',
  reverb: 0.06,
  brightness: 9000,
  voices: [
    { t: 0, f: 1500, g: 0.22, a: 0.08, d: 0.25, q: 0.8, type: 'noise' },
    clack(0.38, 4200, 0.45),
    clack(0.43, 3600, 0.3),
    {
      t: 0.38,
      f: 2400,
      g: 0.12,
      d: 0.1,
      p: [
        [1, 1, 1],
        [2.4, 0.5, 0.6],
      ],
    },
  ],
};

/** A cup gripped and swept up off the throw. */
export const MINIGAME_SOUND_LIFT: ChimePreset = {
  id: 'minigame-lift',
  name: 'lift',
  reverb: 0.15,
  brightness: 8000,
  voices: [
    { t: 0, f: 1100, g: 0.4, a: 0.12, d: 0.32, q: 0.7, type: 'noise' },
    { t: 0.02, f: 260, g: 0.25, d: 0.07, w: 'triangle' },
  ],
};

/** The stamp over a throw brushed down: the swish of the brush and a drum's heavy beat. */
export const MINIGAME_SOUND_STAMP_BRUSH: ChimePreset = {
  id: 'minigame-stamp-brush',
  name: 'stamp',
  reverb: 0.4,
  brightness: 8000,
  gain: 1.3,
  voices: [
    { t: 0, f: 2600, g: 0.55, a: 0.02, d: 0.12, q: 0.8, type: 'noise' },
    { t: 0.06, f: 82, f0: 170, s: 0.07, g: 1, d: 0.6 },
    { t: 0.06, f: 240, g: 0.65, d: 0.28, q: 1.2, type: 'noise' },
    { t: 0.06, f: 164, g: 0.3, d: 0.35, w: 'triangle' },
  ],
};

/** The stamp over a throw struck in metal: a hammer's clang ringing out. */
export const MINIGAME_SOUND_STAMP_STRUCK: ChimePreset = {
  id: 'minigame-stamp-struck',
  name: 'stamp',
  reverb: 0.35,
  brightness: 11000,
  gain: 1.2,
  voices: [
    { t: 0, f: 3000, g: 0.5, d: 0.05, q: 2, type: 'noise' },
    { t: 0, f: 110, f0: 200, s: 0.05, g: 0.8, d: 0.35 },
    {
      t: 0,
      f: 880,
      g: 0.5,
      d: 1.3,
      p: [
        [1, 1, 1],
        [2.76, 0.6, 0.6],
        [5.4, 0.4, 0.4],
        [8.93, 0.22, 0.3],
      ],
    },
  ],
};

/** The stamp over a throw bent of light: a charged hum swelling to a burst. */
export const MINIGAME_SOUND_STAMP_LIGHT: ChimePreset = {
  id: 'minigame-stamp-light',
  name: 'stamp',
  reverb: 0.35,
  brightness: 6000,
  gain: 1.1,
  voices: [
    { t: 0, f: 880, f0: 180, s: 0.12, g: 0.4, d: 0.5, w: 'sawtooth' },
    { t: 0, f: 440, g: 0.2, d: 0.45, w: 'square' },
    { t: 0.02, f: 55, f0: 110, s: 0.08, g: 0.9, d: 0.55 },
    { t: 0, f: 4000, g: 0.35, d: 0.08, q: 1.5, type: 'noise' },
  ],
};

/** The sound of the stamp over a throw, as the look puts it down. */
export const MINIGAME_STAMP_SOUNDS: Readonly<Record<MinigameStampKind, ChimePreset>> = {
  brush: MINIGAME_SOUND_STAMP_BRUSH,
  struck: MINIGAME_SOUND_STAMP_STRUCK,
  light: MINIGAME_SOUND_STAMP_LIGHT,
};

/** The bets settled: the losing stakes raked in and the winners' chips stacked, a run of coins. */
export const MINIGAME_SOUND_SETTLE: ChimePreset = {
  id: 'minigame-settle',
  name: 'settle',
  reverb: 0.15,
  brightness: 11000,
  voices: [
    { t: 0, f: 2000, g: 0.18, a: 0.05, d: 0.3, q: 1, type: 'noise' },
    ...[0, 0.06, 0.11, 0.19, 0.24, 0.3].map((t, i) => ({
      t,
      f: 2900 + ((i * 433) % 900),
      g: 0.16,
      d: 0.16,
      p: [
        [1, 1, 1],
        [1.51, 0.4, 0.5],
        [2.72, 0.3, 0.4],
      ] as const,
    })),
  ],
};

/** This seat's bet won: a bright rising call. */
export const MINIGAME_SOUND_WON: ChimePreset = {
  id: 'minigame-won',
  name: 'won',
  reverb: 0.3,
  brightness: 10000,
  voices: [1046.5, 1318.5, 1568, 2093].map((f, i) => ({
    t: i * 0.08,
    f,
    g: 0.32,
    d: i === 3 ? 0.7 : 0.25,
    p: [
      [1, 1, 1],
      [2, 0.25, 0.5],
      [3.01, 0.08, 0.3],
    ] as const,
  })),
};

/** This seat's bet lost: a low falling pair of notes. */
export const MINIGAME_SOUND_LOST: ChimePreset = {
  id: 'minigame-lost',
  name: 'lost',
  reverb: 0.25,
  brightness: 5000,
  voices: [
    { t: 0, f: 311, g: 0.3, d: 0.3, w: 'triangle' },
    { t: 0.16, f: 233, f0: 262, s: 0.25, g: 0.32, d: 0.6, w: 'triangle' },
  ],
};
