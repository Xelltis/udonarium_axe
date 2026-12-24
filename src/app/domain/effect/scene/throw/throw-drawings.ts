import type { ThrownStyle } from '@axe/domain/effect/effect-kind';

/** How a weapon thrown is drawn on its way. */
export interface ThrownDrawing {
  /** How long it is, in cells. */
  readonly long: number;
  /** How many times a second it goes round. */
  readonly rounds: number;
  /** How high its arc is, as a share of how far it flies, and at the most, in cells. */
  readonly arc: number;
  readonly arcMost: number;
  /** How far aside its course swings, as a share of how far it flies. */
  readonly swings?: number;
}

export const THROWN_DRAWINGS: Readonly<Record<ThrownStyle, ThrownDrawing>> = {
  knife: { long: 1.35, rounds: 4.7, arc: 0.06, arcMost: 1 },
  kunai: { long: 1.4, rounds: 1.5, arc: 0.04, arcMost: 0.7 },
  shuriken: { long: 1.15, rounds: 6, arc: 0.03, arcMost: 0.6, swings: 0.05 },
  card: { long: 1, rounds: 4.5, arc: 0.05, arcMost: 0.8, swings: 0.09 },
  axe: { long: 1.75, rounds: 3.3, arc: 0.16, arcMost: 2 },
  sword: { long: 2.3, rounds: 3, arc: 0.13, arcMost: 1.8 },
  javelin: { long: 3, rounds: 0.8, arc: 0.24, arcMost: 3 },
  trident: { long: 2.9, rounds: 0.5, arc: 0.16, arcMost: 2.2 },
  scythe: { long: 2.9, rounds: 3.2, arc: 0.04, arcMost: 0.7, swings: 0.16 },
  hammer: { long: 1.8, rounds: 2.6, arc: 0.2, arcMost: 2.4 },
  stone: { long: 0.8, rounds: 2.2, arc: 0.15, arcMost: 1.8 },
  flail: { long: 1.15, rounds: 1.6, arc: 0.1, arcMost: 1.2 },
  boomerang: { long: 1.6, rounds: 4, arc: 0.07, arcMost: 1.1, swings: 0.26 },
  chakram: { long: 1.3, rounds: 5, arc: 0.04, arcMost: 0.7, swings: 0.2 },
  shield: { long: 1.6, rounds: 3, arc: 0.05, arcMost: 0.8, swings: 0.08 },
  sickle: { long: 1.4, rounds: 3, arc: 0.08, arcMost: 1 },
  flask: { long: 0.95, rounds: 2.4, arc: 0.28, arcMost: 3 },
  bomb: { long: 1.05, rounds: 1.4, arc: 0.36, arcMost: 3.6 },
  grenade: { long: 0.85, rounds: 2.8, arc: 0.3, arcMost: 3 },
  net: { long: 3.2, rounds: 0.9, arc: 0.2, arcMost: 2.2 },
  spear: { long: 3.1, rounds: 1, arc: 0.06, arcMost: 0.9 },
  mallet: { long: 1.5, rounds: 3.6, arc: 0.08, arcMost: 1.2 },
  picture: { long: 1.9, rounds: 2.8, arc: 0.12, arcMost: 1.6 },
};
