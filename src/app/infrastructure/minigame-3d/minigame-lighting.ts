import type { MinigameLook } from '@axe/domain/minigame/minigame-look';

/** How the stamp over a throw shown is put down: with a brush, struck in metal, or bent of light. */
export type MinigameStampKind = 'brush' | 'struck' | 'light';

/** How a look is lit and the stamp over a throw drawn, beside the model that is its room, table and things. */
export interface MinigameLighting {
  /** What the room fades into, near and far, in table units from the camera. */
  readonly background: number;
  readonly fog: readonly [number, number];
  /** The light from all about: from above, from below, and how strong. */
  readonly sky: number;
  readonly ground: number;
  readonly ambient: number;
  /** The light hung over the cloth: its colour, how strong, and where it hangs. */
  readonly key: number;
  readonly keyStrength: number;
  readonly keyAt: readonly [number, number, number];
  /** How strongly the polished things mirror the light about them. */
  readonly reflections: number;
  /** How strongly what glows spills light about it, and how far. */
  readonly glow: number;
  readonly glowRadius: number;
  /** The stamp's colour and how it is drawn, and the colour of the ink it throws. */
  readonly stamp: MinigameStampKind;
  readonly ink: string;
  readonly splash: string;
  /** The colour chō-han's sides' names are written on the cloth in, and how faint. */
  readonly sideInk: string;
  readonly sideAlpha: number;
}

/** How each look is lit, for every game played in it. */
export const MINIGAME_LIGHTING: Readonly<Record<MinigameLook, MinigameLighting>> = {
  wa: {
    background: 0x0e0905,
    fog: [8, 17],
    sky: 0xffe2b8,
    ground: 0x2a1a0c,
    ambient: 0.3,
    key: 0xffdcae,
    keyStrength: 30,
    keyAt: [1.2, 5.5, 2.4],
    reflections: 0.2,
    glow: 0.45,
    glowRadius: 0.5,
    stamp: 'brush',
    ink: '#c8231a',
    splash: '#a01810',
    sideInk: '#3a2a20',
    sideAlpha: 0.32,
  },
  tavern: {
    background: 0x0c0805,
    fog: [8, 16],
    sky: 0xffd8a8,
    ground: 0x20140a,
    ambient: 0.4,
    key: 0xffcf96,
    keyStrength: 38,
    keyAt: [0.6, 5.2, 2.0],
    reflections: 0.2,
    glow: 0.5,
    glowRadius: 0.5,
    stamp: 'brush',
    ink: '#f3ead8',
    splash: '#d9ccb0',
    sideInk: '#f0e6d0',
    sideAlpha: 0.38,
  },
  casino: {
    background: 0x07050a,
    fog: [9, 18],
    sky: 0xfff0dc,
    ground: 0x180c10,
    ambient: 0.45,
    key: 0xfff2e0,
    keyStrength: 46,
    keyAt: [0, 5.6, 1.8],
    reflections: 0.45,
    glow: 0.45,
    glowRadius: 0.45,
    stamp: 'struck',
    ink: '#f2c96a',
    splash: '#f7dd9a',
    sideInk: '#e8d6a6',
    sideAlpha: 0.42,
  },
  neon: {
    background: 0x05040c,
    fog: [7, 15],
    sky: 0x9fa8ff,
    ground: 0x10061a,
    ambient: 0.3,
    key: 0xd8c8ff,
    keyStrength: 26,
    keyAt: [0, 5.6, 2.0],
    reflections: 0.3,
    glow: 0.85,
    glowRadius: 0.45,
    stamp: 'light',
    ink: '#ff4fd0',
    splash: '#5fe8ff',
    sideInk: '#ff7fe0',
    sideAlpha: 0.5,
  },
  court: {
    background: 0x120c08,
    fog: [10, 20],
    sky: 0xfff1dc,
    ground: 0x2a1c12,
    ambient: 0.3,
    key: 0xfff0d8,
    keyStrength: 30,
    keyAt: [0.8, 5.8, 2.2],
    reflections: 0.3,
    glow: 0.4,
    glowRadius: 0.4,
    stamp: 'struck',
    ink: '#e9c070',
    splash: '#f5dc9c',
    sideInk: '#e8c88a',
    sideAlpha: 0.45,
  },
  pirate: {
    background: 0x060a14,
    fog: [8, 18],
    sky: 0x9fb4d8,
    ground: 0x1a120a,
    ambient: 0.45,
    key: 0xbcd0ff,
    keyStrength: 26,
    keyAt: [-1.0, 6.0, 1.6],
    reflections: 0.25,
    glow: 0.6,
    glowRadius: 0.5,
    stamp: 'struck',
    ink: '#d8b45a',
    splash: '#e8cf8a',
    sideInk: '#3a2c1c',
    sideAlpha: 0.4,
  },
  starship: {
    background: 0x04070c,
    fog: [9, 18],
    sky: 0xcfe6ff,
    ground: 0x0a1018,
    ambient: 0.3,
    key: 0xe6f2ff,
    keyStrength: 30,
    keyAt: [0, 5.8, 2.0],
    reflections: 0.3,
    glow: 0.7,
    glowRadius: 0.4,
    stamp: 'light',
    ink: '#5fd8ff',
    splash: '#b8f0ff',
    sideInk: '#7fdcff',
    sideAlpha: 0.45,
  },
  festival: {
    background: 0x0a0812,
    fog: [8, 17],
    sky: 0xffd6b0,
    ground: 0x1a1020,
    ambient: 0.45,
    key: 0xffe0c0,
    keyStrength: 32,
    keyAt: [0.5, 5.6, 2.2],
    reflections: 0.25,
    glow: 0.75,
    glowRadius: 0.5,
    stamp: 'brush',
    ink: '#d8241c',
    splash: '#b01810',
    sideInk: '#4a2a14',
    sideAlpha: 0.35,
  },
};
