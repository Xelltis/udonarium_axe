import {
  ABILITIES,
  type Ability,
  type ArmourName,
  type ArmourWeight,
  modifierOf,
  type RulesEdition,
  type Unarmoured,
} from '@axe/domain/rules5e/rules-data';

/** What each suit of armour, and a shield, costs, in copper pieces, and weighs, in pounds: both books have them alike. */
type Priced = readonly [cost: number, weight: number];

const GP = 100;

const alike = (cost: number, weight: number): readonly [Priced, Priced] => [
  [cost * GP, weight],
  [cost * GP, weight],
];

/** The armour of the tables, by what it goes by. */
export const ARMOUR_SHEETS = {
  padded: alike(5, 8),
  leather: alike(10, 10),
  'studded-leather': alike(45, 13),
  hide: alike(10, 12),
  'chain-shirt': alike(50, 20),
  'scale-mail': alike(50, 45),
  breastplate: alike(400, 20),
  'half-plate': alike(750, 40),
  'ring-mail': alike(30, 40),
  'chain-mail': alike(75, 55),
  splint: alike(200, 60),
  plate: alike(1500, 65),
  shield: alike(10, 6),
} as const;
export type ArmourId = keyof typeof ARMOUR_SHEETS;

/**
 * What else the tables tell of some armour: the strength it takes to go as fast as ever in it, and whether it is
 * `loud`.
 */
export const ARMOUR_ASKS: Readonly<Partial<Record<ArmourId, { readonly strength?: number; readonly loud?: true }>>> = {
  padded: { loud: true },
  'scale-mail': { loud: true },
  'half-plate': { loud: true },
  'ring-mail': { loud: true },
  'chain-mail': { strength: 13, loud: true },
  splint: { strength: 15, loud: true },
  plate: { strength: 15, loud: true },
};

/** An armour of the books: the armour class it gives, the most dexterity adds to that, and whether it is of metal. */
interface ArmourBook {
  readonly ac: number;
  readonly most: number;
  readonly metal?: true;
}

/** The armours of the books, the same in both. */
export const ARMOURS: Readonly<Record<ArmourName, ArmourBook>> = {
  padded: { ac: 11, most: Infinity },
  leather: { ac: 11, most: Infinity },
  'studded-leather': { ac: 12, most: Infinity },
  hide: { ac: 12, most: 2 },
  'chain-shirt': { ac: 13, most: 2, metal: true },
  'scale-mail': { ac: 14, most: 2, metal: true },
  breastplate: { ac: 14, most: 2, metal: true },
  'half-plate': { ac: 15, most: 2, metal: true },
  'ring-mail': { ac: 14, most: 0, metal: true },
  'chain-mail': { ac: 16, most: 0, metal: true },
  splint: { ac: 17, most: 0, metal: true },
  plate: { ac: 18, most: 0, metal: true },
};

export const WEIGHT_OF: Readonly<Record<ArmourName, ArmourWeight>> = {
  padded: 'light',
  leather: 'light',
  'studded-leather': 'light',
  hide: 'medium',
  'chain-shirt': 'medium',
  'scale-mail': 'medium',
  breastplate: 'medium',
  'half-plate': 'medium',
  'ring-mail': 'heavy',
  'chain-mail': 'heavy',
  splint: 'heavy',
  plate: 'heavy',
};

/** How heavy armour is, from the lightest on. */
export const ARMOUR_WEIGHTS: readonly ArmourWeight[] = ['light', 'medium', 'heavy'];

/** The armour class of one without armour, before its dexterity. */
export const BARE_AC = 10;
/** What a shield adds to the armour class of whoever holds it. */
export const SHIELD_AC = 2;

/** What the modifier of a dexterity comes to in some armour: no more than that lets it, and nothing in heavy armour. */
export function dexIn(armour: ArmourName | undefined, mod: number): number {
  const most = armour ? ARMOURS[armour].most : Infinity;
  return most > 0 ? Math.min(most, mod) : 0;
}

/** The armour class some armour gives one with such a modifier of dexterity, before all else. */
export function acIn(armour: ArmourName | undefined, mod: number): number {
  return (armour ? ARMOURS[armour].ac : BARE_AC) + dexIn(armour, mod);
}

/** The armour class one of some scores has without armour, before its shield, by the best way it has of going without. */
export function bareAcBy(scores: readonly number[], guard: Unarmoured | undefined, hasShield: boolean): number {
  const add = (ability: Ability): number => modifierOf(scores[ABILITIES.indexOf(ability)]);
  const ways = guard ? [guard, ...(guard.or ?? [])].filter(({ noShield }) => !(noShield && hasShield)) : [];
  if (ways.length < 1) return BARE_AC + add('dex');
  return Math.max(...ways.map(({ base, by }) => base + add('dex') + by.reduce((sum, one) => sum + add(one), 0)));
}

/** What somebody has on against blows, with no magic in it: a suit of armour, and a shield. */
export interface Clothes {
  readonly armour?: ArmourName;
  readonly shield?: true;
}

/**
 * What somebody has on in place of what is in its pack, for whatever of the two is told: a suit of armour, or none
 * (`null`); a shield, or none (`false`).
 */
export interface ClothesOver {
  readonly armour?: ArmourName | null;
  readonly shield?: boolean;
}

const DON_S: Readonly<Record<ArmourWeight, number>> = { light: 60, medium: 300, heavy: 600 };
const DOFF_S: Readonly<Record<ArmourWeight, number>> = { light: 60, medium: 60, heavy: 300 };
/** The seconds it takes to put a shield on, or down. */
export const SHIELD_S = 6;

/** Whether some armour is heavy, which none is not. */
export function isHeavy(armour: ArmourName | undefined): boolean {
  return armour !== undefined && WEIGHT_OF[armour] === 'heavy';
}

/** The seconds it takes to put on so much armour and a shield. */
export function donningS({ armour, shield }: Clothes): number {
  return (armour ? DON_S[WEIGHT_OF[armour]] : 0) + (shield ? SHIELD_S : 0);
}

/** The seconds it takes to get out of so much armour and to put a shield down, by the older rules in half with help. */
export function doffingS({ armour, shield }: Clothes, edition: RulesEdition, isHelped = false): number {
  const alone = armour ? DOFF_S[WEIGHT_OF[armour]] : 0;
  return (edition === '5.1' && isHelped ? alone / 2 : alone) + (shield ? SHIELD_S : 0);
}

/** Whether something is the name of a suit of armour of the tables. */
export function isArmourName(id: string): id is ArmourName {
  return Object.hasOwn(ARMOURS, id);
}

/** Whether something is a suit of armour or a shield of the tables. */
export function isArmourId(id: string): id is ArmourId {
  return Object.hasOwn(ARMOUR_SHEETS, id);
}
