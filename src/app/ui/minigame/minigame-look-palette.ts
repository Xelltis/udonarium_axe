import type { MinigameLook } from '@axe/domain/minigame/minigame-look';

/**
 * The colours a dressing is drawn in where a game's table is drawn flat: the ground round the table,
 * the cloth the dice land on, what is written on it, the mark of what a throw fell on, and the face of
 * the dice and their pips.
 */
export interface MinigameLookPalette {
  readonly ground: string;
  readonly cloth: string;
  readonly ink: string;
  readonly accent: string;
  readonly die: string;
  readonly pip: string;
}

/** The colours of every dressing, drawn flat. */
export const MINIGAME_LOOK_PALETTES: Readonly<Record<MinigameLook, MinigameLookPalette>> = {
  wa: { ground: '#3a2c1c', cloth: '#ece5d2', ink: '#1d1a16', accent: '#b3261e', die: '#f4efe2', pip: '#1d1a16' },
  tavern: { ground: '#24170e', cloth: '#7a5232', ink: '#f6e7c8', accent: '#e0b04a', die: '#efe3c8', pip: '#2b1d12' },
  casino: { ground: '#0d1d16', cloth: '#0f5a36', ink: '#f5f1e3', accent: '#d8b23a', die: '#c3172e', pip: '#fdf8ee' },
  neon: { ground: '#07071a', cloth: '#17173a', ink: '#e8f8ff', accent: '#ff3bd9', die: '#0e2238', pip: '#58f3ff' },
  court: { ground: '#24101c', cloth: '#6e1b38', ink: '#f8ecd4', accent: '#e2bd6a', die: '#f7f1e6', pip: '#6e1b38' },
  pirate: { ground: '#1d1711', cloth: '#80603d', ink: '#f3e4c4', accent: '#cc3b2b', die: '#e9dcc0', pip: '#2a1d10' },
  starship: { ground: '#081420', cloth: '#1a2c3e', ink: '#e1f5ff', accent: '#38d4ff', die: '#e6eef5', pip: '#0b4a7a' },
  festival: { ground: '#1f130e', cloth: '#c6432c', ink: '#fff4df', accent: '#ffd23f', die: '#fffaf0', pip: '#c6432c' },
};

/** Where the pips of each face sit on a die a hundred wide. */
export const DIE_PIPS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [26, 26],
    [50, 50],
    [74, 74],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [27, 27],
    [73, 27],
    [50, 50],
    [27, 73],
    [73, 73],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};
