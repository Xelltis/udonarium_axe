import type { BattlefieldAmount } from '@axe/domain/tabletop/battlefield/battlefield-request';

/** The kinds of country asked for by how much of the board they take. */
type SharedCountry = 'forest' | 'mountain' | 'coast' | 'lake';

/**
 * How much of the board each amount of a kind of country takes: the wood its trees, the mountains
 * their hills as well, a coast its sea, shallows and sand together, a lake its shallows too.
 */
const SHARES: Readonly<Record<SharedCountry, Readonly<Record<BattlefieldAmount, number>>>> = {
  forest: { none: 0, few: 0.1, normal: 0.21, many: 0.34 },
  mountain: { none: 0, few: 0.1, normal: 0.2, many: 0.32 },
  coast: { none: 0, few: 0.17, normal: 0.26, many: 0.36 },
  lake: { none: 0, few: 0.08, normal: 0.15, many: 0.23 },
};

/** How much of the board an amount of a kind of country is to take, from none of it to all. */
export function shareOfCells(country: SharedCountry, amount: BattlefieldAmount): number {
  return SHARES[country][amount];
}
