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

/** Whether something is a suit of armour or a shield of the tables. */
export function isArmourId(id: string): id is ArmourId {
  return Object.hasOwn(ARMOUR_SHEETS, id);
}
