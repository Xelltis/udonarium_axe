import type { ThrownStyle } from '@axe/domain/effect/effect-kind';
import type { EffectPreset } from '@axe/domain/effect/effect-preset';

/*
 * How the weapons effects throw behave, by what each is: kept apart from the drawing of them, as when
 * they land and how hard they strike is asked for by what never draws.
 */

/** How a weapon goes through the air: point first, turning over and over, or spinning flat. */
export const THROWN_FLIGHTS = ['point', 'tumble', 'flat'] as const;
export type ThrownFlight = (typeof THROWN_FLIGHTS)[number];

/**
 * What may be chosen to become of a weapon where it strikes: it is left standing in it, falls back and
 * lies, swings on round and back to the hand it was thrown from, is held a moment and called back to it,
 * or breaks.
 */
export const THROWN_ENDS = ['sticks', 'falls', 'returns', 'recalled', 'breaks'] as const;
/** The same, with what only some weapons do: one on a chain is drawn back by it, and a net opens over its target. */
export type ThrownEnd = (typeof THROWN_ENDS)[number] | 'chained' | 'opens';

export interface ThrownLook {
  readonly flight: ThrownFlight;
  readonly ends: ThrownEnd;
  /** How hard it strikes: a blade that cuts, a weapon with some weight, and what shakes the ground. */
  readonly weight: 0 | 1 | 2;
  /** How long it is in the air, in milliseconds. */
  readonly travelMs: number;
}

export const THROWN_LOOKS: Readonly<Record<ThrownStyle, ThrownLook>> = {
  knife: { flight: 'tumble', ends: 'sticks', weight: 0, travelMs: 320 },
  kunai: { flight: 'point', ends: 'sticks', weight: 0, travelMs: 250 },
  shuriken: { flight: 'flat', ends: 'sticks', weight: 0, travelMs: 280 },
  card: { flight: 'flat', ends: 'sticks', weight: 0, travelMs: 320 },
  axe: { flight: 'tumble', ends: 'sticks', weight: 1, travelMs: 460 },
  sword: { flight: 'tumble', ends: 'sticks', weight: 1, travelMs: 460 },
  javelin: { flight: 'point', ends: 'sticks', weight: 1, travelMs: 480 },
  trident: { flight: 'point', ends: 'sticks', weight: 1, travelMs: 440 },
  scythe: { flight: 'flat', ends: 'returns', weight: 1, travelMs: 480 },
  hammer: { flight: 'tumble', ends: 'falls', weight: 2, travelMs: 500 },
  stone: { flight: 'tumble', ends: 'falls', weight: 1, travelMs: 400 },
  flail: { flight: 'point', ends: 'chained', weight: 2, travelMs: 340 },
  boomerang: { flight: 'flat', ends: 'returns', weight: 0, travelMs: 520 },
  chakram: { flight: 'flat', ends: 'returns', weight: 0, travelMs: 420 },
  shield: { flight: 'flat', ends: 'returns', weight: 2, travelMs: 400 },
  sickle: { flight: 'tumble', ends: 'chained', weight: 0, travelMs: 360 },
  flask: { flight: 'tumble', ends: 'breaks', weight: 0, travelMs: 520 },
  bomb: { flight: 'tumble', ends: 'breaks', weight: 2, travelMs: 640 },
  grenade: { flight: 'tumble', ends: 'breaks', weight: 2, travelMs: 860 },
  net: { flight: 'flat', ends: 'opens', weight: 0, travelMs: 460 },
  spear: { flight: 'point', ends: 'recalled', weight: 1, travelMs: 420 },
  mallet: { flight: 'tumble', ends: 'recalled', weight: 2, travelMs: 440 },
  picture: { flight: 'tumble', ends: 'sticks', weight: 1, travelMs: 440 },
};

/** The weapons that do one thing alone where they strike, whatever is chosen: on a chain, breaking open or opening out. */
const SET_IN_ITS_WAYS: ReadonlySet<ThrownStyle> = new Set(['flail', 'sickle', 'flask', 'bomb', 'grenade', 'net']);

/** Whether how a shot flies and what becomes of it where it strikes may be chosen: those of a weapon thrown, but for a few. */
export function mayBeThrownOtherwise(style: string): boolean {
  return Object.hasOwn(THROWN_LOOKS, style) && !SET_IN_ITS_WAYS.has(style as ThrownStyle);
}

/**
 * How what a preset throws behaves, or null for one that throws nothing by hand: as the weapon does, or
 * as is chosen for it.
 */
export function thrownLookOf(
  preset: Pick<EffectPreset, 'effectKind' | 'projectileLook' | 'thrownFlight' | 'thrownEnd'>
): ThrownLook | null {
  const style = preset.projectileLook;
  if (preset.effectKind !== 'projectile' || !Object.hasOwn(THROWN_LOOKS, style)) return null;
  const own = THROWN_LOOKS[style as ThrownStyle];
  if (!mayBeThrownOtherwise(style)) return own;
  const flight = THROWN_FLIGHTS.find((one) => one === preset.thrownFlight) ?? own.flight;
  const ends = THROWN_ENDS.find((one) => one === preset.thrownEnd) ?? own.ends;
  return flight === own.flight && ends === own.ends ? own : { ...own, flight, ends };
}

/** Whether a shot is left standing in what it strikes, for a while at least: an arrow, or a weapon thrown that sticks. */
export function sticksWhereItStrikes(preset: Parameters<typeof thrownLookOf>[0]): boolean {
  const ends = thrownLookOf(preset)?.ends;
  return preset.projectileLook === 'arrow' || ends === 'sticks' || ends === 'recalled';
}
