/** The three dice of one throw, each from 1 to 6. */
export type SicboDice = readonly [number, number, number];

/** A face of a die. */
type Face = 1 | 2 | 3 | 4 | 5 | 6;
/** A total of three dice that a spot of its own is laid for: 4 to 17. */
type LaidTotal = 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17;

/**
 * A spot on the sic bo layout a bet is put on: small (4 to 10) and big (11 to 17), odd and even, any
 * triple and each triple, each double, each total from 4 to 17, each pair of two different faces, and
 * each single face. 52 in all.
 */
export type SicboSpot =
  | 'small'
  | 'big'
  | 'odd'
  | 'even'
  | 'anyTriple'
  | `triple-${Face}`
  | `double-${Face}`
  | `total-${LaidTotal}`
  | `combo-${Face}${Face}`
  | `single-${Face}`;

const FACES: readonly Face[] = [1, 2, 3, 4, 5, 6];
const TOTALS: readonly LaidTotal[] = [4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17];

/** The two different faces of each pair a spot is laid for, the lower first. */
const COMBOS: readonly (readonly [Face, Face])[] = FACES.flatMap((low) =>
  FACES.filter((high) => high > low).map((high) => [low, high] as const)
);

/** Every spot, in the order the layout lays them out: row by row, each row from the left. */
export const SICBO_SPOTS: readonly SicboSpot[] = [
  'small',
  'odd',
  'even',
  'big',
  'anyTriple',
  ...FACES.map((face) => `triple-${face}` as const),
  ...FACES.map((face) => `double-${face}` as const),
  ...TOTALS.map((total) => `total-${total}` as const),
  ...COMBOS.map(([low, high]) => `combo-${low}${high}` as const),
  ...FACES.map((face) => `single-${face}` as const),
];

const SPOTS: ReadonlySet<string> = new Set(SICBO_SPOTS);

/** Whether a value names a spot of the layout. */
export function isSicboSpot(value: unknown): value is SicboSpot {
  return typeof value === 'string' && SPOTS.has(value);
}

/**
 * What a bet on each total wins for each point staked, as the house pays in Macau and Hong Kong: the
 * totals at the ends, which come up least, pay the most.
 */
export const SICBO_TOTAL_RATES: Readonly<Record<LaidTotal, number>> = {
  4: 50,
  5: 18,
  6: 14,
  7: 12,
  8: 8,
  9: 6,
  10: 6,
  11: 6,
  12: 6,
  13: 8,
  14: 12,
  15: 14,
  16: 18,
  17: 50,
};

/**
 * What a bet wins for each point staked: small, big, odd and even at even money, and a triple, any
 * triple, a double and a pair.
 */
export const SICBO_RATES = { evenMoney: 1, triple: 150, anyTriple: 24, double: 8, combo: 5 } as const;

/** The kind of a spot, which says how it is won and what it pays. */
export type SicboSpotKind =
  'small' | 'big' | 'odd' | 'even' | 'anyTriple' | 'triple' | 'double' | 'total' | 'combo' | 'single';

/** The kind of a spot. */
export function spotKindOf(spot: SicboSpot): SicboSpotKind {
  const dash = spot.indexOf('-');
  return (dash < 0 ? spot : spot.slice(0, dash)) as SicboSpotKind;
}

/** The number a spot is laid for: the face of a triple, a double or a single, or the total. */
function spotNumber(spot: SicboSpot): number {
  return Number(spot.slice(spot.indexOf('-') + 1));
}

/** The two faces of a pair spot. */
function comboFaces(spot: SicboSpot): readonly [number, number] {
  const faces = spot.slice('combo-'.length);
  return [Number(faces[0]), Number(faces[1])];
}

/** How many of the dice show a face. */
function countOf(dice: SicboDice, face: number): number {
  return dice.filter((each) => each === face).length;
}

/** Whether all three dice show one face. */
export function isTriple(dice: SicboDice): boolean {
  return dice[0] === dice[1] && dice[1] === dice[2];
}

/** The total of a throw. */
export function totalOf(dice: SicboDice): number {
  return dice[0] + dice[1] + dice[2];
}

/**
 * What a bet on a spot wins for each point staked once the dice are known, or 0 where it loses. Small,
 * big, odd and even lose to any triple, the house's edge; a total wins whatever the dice show it as,
 * a triple among them; a single face pays once for each die that shows it.
 */
export function winRateOf(spot: SicboSpot, dice: SicboDice): number {
  const total = totalOf(dice);
  switch (spotKindOf(spot)) {
    case 'small':
      return !isTriple(dice) && total <= 10 ? SICBO_RATES.evenMoney : 0;
    case 'big':
      return !isTriple(dice) && total >= 11 ? SICBO_RATES.evenMoney : 0;
    case 'odd':
      return !isTriple(dice) && total % 2 === 1 ? SICBO_RATES.evenMoney : 0;
    case 'even':
      return !isTriple(dice) && total % 2 === 0 ? SICBO_RATES.evenMoney : 0;
    case 'anyTriple':
      return isTriple(dice) ? SICBO_RATES.anyTriple : 0;
    case 'triple':
      return isTriple(dice) && dice[0] === spotNumber(spot) ? SICBO_RATES.triple : 0;
    case 'double':
      return countOf(dice, spotNumber(spot)) >= 2 ? SICBO_RATES.double : 0;
    case 'total':
      return total === spotNumber(spot) ? SICBO_TOTAL_RATES[total as LaidTotal] : 0;
    case 'combo': {
      const [low, high] = comboFaces(spot);
      return countOf(dice, low) >= 1 && countOf(dice, high) >= 1 ? SICBO_RATES.combo : 0;
    }
    case 'single':
      return countOf(dice, spotNumber(spot));
  }
}

/** What a bet of `amount` on a spot comes to once the dice are known: gained times the rate, or lost. */
export function spotPayoutOf(spot: SicboSpot, amount: number, dice: SicboDice): number {
  const rate = winRateOf(spot, dice);
  return rate > 0 ? amount * rate : -amount;
}

/** Every throw three dice can make, each order of the faces apart: 216 in all. */
export const ALL_SICBO_THROWS: readonly SicboDice[] = FACES.flatMap((a) =>
  FACES.flatMap((b) => FACES.map((c) => [a, b, c] as const))
);
