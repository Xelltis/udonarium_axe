import type { ChimePreset } from '@axe/core/audio/turn-chime';

/** The won spots lit on the layout: a shimmer of bells climbing as the light runs over them. */
export const SICBO_SOUND_GLOW: ChimePreset = {
  id: 'sicbo-glow',
  name: 'glow',
  reverb: 0.4,
  brightness: 12000,
  voices: [
    { t: 0, f: 6000, g: 0.12, a: 0.08, d: 0.5, q: 0.6, type: 'noise' },
    ...[1568, 1976, 2349, 3136, 3951].map((f, i) => ({
      t: i * 0.05,
      f,
      g: 0.16,
      d: 0.45,
      p: [
        [1, 1, 1],
        [2.76, 0.3, 0.5],
        [5.4, 0.15, 0.3],
      ] as const,
    })),
  ],
};

/** A triple come up: a brass fanfare of three rising chords over a drum roll, and a cymbal. */
export const SICBO_SOUND_TRIPLE: ChimePreset = {
  id: 'sicbo-triple',
  name: 'triple',
  reverb: 0.45,
  brightness: 9000,
  gain: 1.2,
  voices: [
    ...[0, 0.05, 0.1, 0.15, 0.2, 0.25].map((t) => ({ t, f: 180, g: 0.3, d: 0.07, q: 1.2, type: 'noise' as const })),
    ...[
      [0.3, [523.3, 659.3, 784]],
      [0.5, [587.3, 740, 880]],
      [0.7, [784, 987.8, 1174.7, 1568]],
    ].flatMap(([t, chord]) =>
      (chord as number[]).map((f) => ({
        t: t as number,
        f,
        g: 0.2,
        a: 0.02,
        d: t === 0.7 ? 1.2 : 0.3,
        w: 'sawtooth' as const,
      }))
    ),
    { t: 0.7, f: 7000, g: 0.4, a: 0.01, d: 1.4, q: 0.5, type: 'noise' },
    { t: 0.7, f: 65, f0: 130, s: 0.08, g: 0.9, d: 0.6 },
  ],
};
