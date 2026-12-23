import { MADNESS_NAMES } from '@axe/domain/rules5e/madness-tables';

/** What a shrine may answer a prayer with: blessings first, then curses. */
export const OMEN_NAMES = [
  'omen-might',
  'omen-ward',
  'omen-stride',
  'omen-mend',
  'omen-doubt',
  'omen-frailty',
  'omen-weariness',
  'omen-toll',
] as const;
export type OmenName = (typeof OMEN_NAMES)[number];

/** What the party does or comes under by a name of the app's own, as no book has one for it. */
export const HOUSE_NAMES = [
  'light-keg',
  'holy-spring',
  'old-shrine',
  'falling',
  'landing',
  'break-surface',
  'crowding',
  'seat',
  'bears-rider',
  'lands-on-feet',
  'galloped',
  'immersed',
  'ashore',
  'coming-back',
  'back-to-the-ground',
  'burrow',
  'burrow-under',
  'burning',
  'roll-sphere',
  'lift-sphere',
  'put-down-sphere',
  'touch-bead',
  'throw-globe',
  'give-globe',
  'lay-globe-down',
  'take-globe-up',
  'cover-light',
  'bare-light',
  'take-light-up',
  'put-light-down',
  'regain-form',
  'become-cloud',
  'turning-form',
  'lethargy',
  'eat-goodberry',
  'hand-over-berries',
  'take-berries',
  'asleep',
  'hit-die',
  'stay-in-shape',
  'hunger',
  'thirst',
  'bitter-cold',
  'blazing-heat',
  'frigid-water',
  'deep-water',
  'slippery-ice',
  'convalescence',
  'finding-the-way',
  'apparition',
  'nightmare-gate',
  'strange-water',
  'fiendish-idol',
  'foraging',
  'thin-ice',
  'forced-march',
  'turn-on-caller',
  'help-caller',
  ...OMEN_NAMES,
  ...MADNESS_NAMES,
] as const;
export type HouseName = (typeof HOUSE_NAMES)[number];

/** Whether something goes by a name of the app's own. */
export function isHouseName(name: string): name is HouseName {
  return (HOUSE_NAMES as readonly string[]).includes(name);
}
