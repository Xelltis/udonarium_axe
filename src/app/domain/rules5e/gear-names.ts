import type { RulesEdition } from '@axe/domain/rules5e/rules-data';

/** What goes before whatever is done with goods, and whatever comes of them, in what that goes by. */
const START = 'gear/';

/** What is done with some goods: what they are thrown, poured, laid, lit or tied for, or put on something. */
export const GEAR_DEEDS = [
  'throw',
  'splash',
  'pour',
  'lay',
  'light',
  'hoodDown',
  'hoodUp',
  'putOut',
  'takeUp',
  'turn',
  'steady',
  'drink',
  'bind',
  'coat',
  'blow',
  'smear',
  'feed',
  'anchor',
  'unhook',
  'hook',
  'jam',
  'dab',
  'gather',
  'draw',
  'make',
  'touch',
  'mend',
  'dismantle',
  'hurry',
] as const;
export type GearDeed = (typeof GEAR_DEEDS)[number];

/** What goes before what a device made for a while does, in the name it goes by among the goods (see `makeDevice`). */
export const DEVICE = 'device-';
/** What each book has a clockwork device do, one of these to be chosen as it is made. */
export const DEVICE_KINDS: Readonly<Record<RulesEdition, readonly string[]>> = {
  '5.1': ['toy', 'fire-starter', 'music-box'],
  '5.2.1': [
    'sparks',
    'wind',
    'notes',
    'odour',
    'ignites',
    'snuffs',
    'cleans',
    'soils',
    'chills',
    'warms',
    'flavours',
    'colour',
    'mark',
    'symbol',
    'trinket',
    'image',
  ],
};

/** What some goods do goes by, or what is done with them where that is told: `gear/oil`, `gear/oil/pour`. */
export function gearName(id: string, deed?: GearDeed): string {
  return deed ? `${START}${id}/${deed}` : `${START}${id}`;
}

/** The goods behind a name and what is done with them by it, or null for the name of anything else. */
export function gearBehind(name: string): { readonly id: string; readonly deed?: GearDeed } | null {
  if (!name.startsWith(START)) return null;
  const [id, said] = name.slice(START.length).split('/');
  const deed = GEAR_DEEDS.find((one) => one === said);
  return deed ? { id, deed } : { id };
}

/** The name among the goods of the device that something on whoever made it stands for; nothing for anything else. */
export function deviceOf(name: string): string | undefined {
  const { id, deed } = gearBehind(name) ?? {};
  return deed === undefined && id?.startsWith(DEVICE) ? id : undefined;
}
