import type { SicboBet, SicboChip } from '@axe/domain/sicbo/sicbo-bet';
import {
  isTriple,
  SICBO_RATES,
  SICBO_SPOTS,
  SICBO_TOTAL_RATES,
  type SicboDice,
  type SicboSpot,
  type SicboSpotKind,
  spotKindOf,
  spotPayoutOf,
  totalOf,
  winRateOf,
} from '@axe/domain/sicbo/sicbo-rules';

/** One band of the layout as the board draws it: what it is called, its spots and how many to a row. */
export interface SicboBoardSection {
  /** Names the band among the board's words. */
  readonly key: 'evenMoney' | 'triples' | 'doubles' | 'totals' | 'combos' | 'singles';
  readonly spots: readonly SicboSpot[];
  readonly columns: number;
}

function spotsOf(...kinds: SicboSpotKind[]): SicboSpot[] {
  return SICBO_SPOTS.filter((spot) => kinds.includes(spotKindOf(spot)));
}

/**
 * The layout as the board draws it, band by band from the top: small, odd, even and big; any triple
 * and each triple; each double; the totals in two rows; the pairs in three; each single face.
 */
export const SICBO_BOARD: readonly SicboBoardSection[] = [
  { key: 'evenMoney', spots: spotsOf('small', 'odd', 'even', 'big'), columns: 4 },
  { key: 'triples', spots: spotsOf('anyTriple', 'triple'), columns: 7 },
  { key: 'doubles', spots: spotsOf('double'), columns: 6 },
  { key: 'totals', spots: spotsOf('total'), columns: 7 },
  { key: 'combos', spots: spotsOf('combo'), columns: 5 },
  { key: 'singles', spots: spotsOf('single'), columns: 6 },
];

/** The faces a spot is drawn with: a triple's three, a double's two, a pair's two, a single's one. */
export function facesOf(spot: SicboSpot): number[] {
  const digits = spot.slice(spot.indexOf('-') + 1);
  switch (spotKindOf(spot)) {
    case 'triple':
      return [Number(digits), Number(digits), Number(digits)];
    case 'double':
      return [Number(digits), Number(digits)];
    case 'combo':
      return [Number(digits[0]), Number(digits[1])];
    case 'single':
      return [Number(digits)];
    default:
      return [];
  }
}

/** The total a spot of the totals is laid for, or null for any other spot. */
export function laidTotalOf(spot: SicboSpot): number | null {
  return spotKindOf(spot) === 'total' ? Number(spot.slice('total-'.length)) : null;
}

/** What a spot pays for each point, as the board prints it: 1:6, or 1:1〜1:3 for a single face. */
export function rateLabelOf(spot: SicboSpot): string {
  switch (spotKindOf(spot)) {
    case 'triple':
      return `1:${SICBO_RATES.triple}`;
    case 'anyTriple':
      return `1:${SICBO_RATES.anyTriple}`;
    case 'double':
      return `1:${SICBO_RATES.double}`;
    case 'combo':
      return `1:${SICBO_RATES.combo}`;
    case 'single':
      return '1:1〜1:3';
    case 'total':
      return `1:${SICBO_TOTAL_RATES[laidTotalOf(spot) as keyof typeof SICBO_TOTAL_RATES]}`;
    default:
      return `1:${SICBO_RATES.evenMoney}`;
  }
}

/** How a throw is called: its total, big or small or a triple, and odd or even but for a triple. */
export interface SicboCall {
  readonly total: number;
  readonly size: 'big' | 'small' | 'triple';
  readonly parity: 'odd' | 'even' | null;
}

/** How a throw is called. */
export function callOf(dice: SicboDice): SicboCall {
  const total = totalOf(dice);
  if (isTriple(dice)) return { total, size: 'triple', parity: null };
  return { total, size: total >= 11 ? 'big' : 'small', parity: total % 2 === 0 ? 'even' : 'odd' };
}

/** The spots a throw wins. */
export function wonSpotsOf(dice: SicboDice): ReadonlySet<SicboSpot> {
  return new Set(SICBO_SPOTS.filter((spot) => winRateOf(spot, dice) > 0));
}

/** What one chip of a bet came to on a throw. */
export interface SicboChipOutcome extends SicboChip {
  readonly payout: number;
}

/**
 * What a bet came to once the throw is shown: what it gained or lost all told, spot by spot, with what
 * the stake went from and to where the seat has settled it; or nothing, its stake gone.
 */
export type SicboOutcome =
  | {
      readonly kind: 'won' | 'lost' | 'even';
      readonly payout: number;
      readonly chips: readonly SicboChipOutcome[];
      readonly settled: { readonly from: number; readonly to: number } | null;
    }
  | { readonly kind: 'void' };

/** What a bet came to on a throw, or null before the throw is shown. */
export function outcomeOf(bet: SicboBet, dice: SicboDice | null): SicboOutcome | null {
  if (!dice) return null;
  if (bet.voided) return { kind: 'void' };
  const chips = bet.chips.map((chip) => ({ ...chip, payout: spotPayoutOf(chip.spot, chip.amount, dice) }));
  const payout = chips.reduce((sum, chip) => sum + chip.payout, 0);
  return {
    kind: payout > 0 ? 'won' : payout < 0 ? 'lost' : 'even',
    payout,
    chips,
    settled: bet.settled ?? null,
  };
}

/** The points the other seats have on each spot, added up. */
export function othersOnSpots(
  bets: readonly { readonly mine: boolean; readonly bet: SicboBet }[]
): Map<SicboSpot, number> {
  const totals = new Map<SicboSpot, number>();
  for (const { mine, bet } of bets) {
    if (mine) continue;
    for (const chip of bet.chips) totals.set(chip.spot, (totals.get(chip.spot) ?? 0) + chip.amount);
  }
  return totals;
}
