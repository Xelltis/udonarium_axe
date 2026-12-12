import {
  ALL_SICBO_THROWS,
  isSicboSpot,
  SICBO_SPOTS,
  type SicboSpot,
  spotKindOf,
  spotPayoutOf,
  totalOf,
  winRateOf,
} from '@axe/domain/sicbo/sicbo-rules';

/**
 * How many of the 216 throws win a spot at each rate, worked out from how three dice fall rather than
 * from the rules under test: a spot is held to the table the house in Macau and Hong Kong pays by.
 */
function expectedWins(spot: SicboSpot): Record<number, number> {
  const kind = spotKindOf(spot);
  const n = Number(spot.slice(spot.indexOf('-') + 1));
  switch (kind) {
    case 'small':
    case 'big':
    case 'odd':
    case 'even':
      // 108 throws fall on each side; the three triples on it go to the house.
      return { 1: 105 };
    case 'anyTriple':
      return { 24: 6 };
    case 'triple':
      return { 150: 1 };
    case 'double':
      // Two of the face and one of the five others, in three places, or all three of it.
      return { 8: 16 };
    case 'combo':
      // 216 - 2 x 125 + 64 throws hold both faces.
      return { 5: 30 };
    case 'single':
      // One die of three shows it (3 x 25), two do (3 x 5), or all three do.
      return { 1: 75, 2: 15, 3: 1 };
    case 'total': {
      const ways = [0, 0, 0, 0, 3, 6, 10, 15, 21, 25, 27, 27, 25, 21, 15, 10, 6, 3];
      const rates = [0, 0, 0, 0, 50, 18, 14, 12, 8, 6, 6, 6, 6, 8, 12, 14, 18, 50];
      return { [rates[n]]: ways[n] };
    }
  }
}

/** The table as the house prints it: what each kind of spot pays for each point when it wins. */
const PRINTED = {
  evenMoney: 1,
  triple: 150,
  anyTriple: 24,
  double: 8,
  combo: 5,
  total: { 4: 50, 5: 18, 6: 14, 7: 12, 8: 8, 9: 6, 10: 6, 11: 6, 12: 6, 13: 8, 14: 12, 15: 14, 16: 18, 17: 50 },
} as const;

/**
 * What a spot pays a throw, read straight off the printed table with the dice sorted: written apart
 * from the rules under test, so that two spots paying alike cannot be mixed up unnoticed.
 */
function printedRate(spot: SicboSpot, dice: readonly number[]): number {
  const [low, middle, high] = [...dice].sort((a, b) => a - b);
  const sum = low + middle + high;
  const triple = low === high;
  const shows = (face: number) => [low, middle, high].filter((each) => each === face).length;
  const [kind, tail = ''] = spot.split('-');
  switch (kind) {
    case 'small':
      return !triple && sum >= 4 && sum <= 10 ? PRINTED.evenMoney : 0;
    case 'big':
      return !triple && sum >= 11 && sum <= 17 ? PRINTED.evenMoney : 0;
    case 'odd':
      return !triple && sum % 2 === 1 ? PRINTED.evenMoney : 0;
    case 'even':
      return !triple && sum % 2 === 0 ? PRINTED.evenMoney : 0;
    case 'anyTriple':
      return triple ? PRINTED.anyTriple : 0;
    case 'triple':
      return triple && low === Number(tail) ? PRINTED.triple : 0;
    case 'double':
      return shows(Number(tail)) >= 2 ? PRINTED.double : 0;
    case 'total':
      return sum === Number(tail) ? PRINTED.total[sum as keyof typeof PRINTED.total] : 0;
    case 'combo':
      return shows(Number(tail[0])) > 0 && shows(Number(tail[1])) > 0 ? PRINTED.combo : 0;
    default:
      return shows(Number(tail));
  }
}

describe('the sic bo layout', () => {
  it('pays every one of the 52 spots on every one of the 216 throws as the printed table does', () => {
    const wrong: string[] = [];
    for (const spot of SICBO_SPOTS) {
      for (const dice of ALL_SICBO_THROWS) {
        if (winRateOf(spot, dice) !== printedRate(spot, dice)) wrong.push(`${spot} ${dice.join(',')}`);
        const amount = 7;
        const expected = printedRate(spot, dice) > 0 ? amount * printedRate(spot, dice) : -amount;
        if (spotPayoutOf(spot, amount, dice) !== expected) wrong.push(`${spot} ${dice.join(',')} payout`);
      }
    }

    expect(wrong).toEqual([]);
  });

  it('lays out 52 spots, each once', () => {
    expect(SICBO_SPOTS).toHaveLength(52);
    expect(new Set(SICBO_SPOTS).size).toBe(52);
    expect(SICBO_SPOTS.filter((spot) => spotKindOf(spot) === 'combo')).toHaveLength(15);
    expect(SICBO_SPOTS.filter((spot) => spotKindOf(spot) === 'total')).toHaveLength(14);
  });

  it('knows its spots and nothing else', () => {
    expect(isSicboSpot('big')).toBe(true);
    expect(isSicboSpot('combo-36')).toBe(true);
    expect(isSicboSpot('combo-63')).toBe(false);
    expect(isSicboSpot('total-3')).toBe(false);
    expect(isSicboSpot('total-18')).toBe(false);
    expect(isSicboSpot('triple-7')).toBe(false);
    expect(isSicboSpot(5)).toBe(false);
  });

  it('throws every one of the 216 ways three dice fall, once', () => {
    expect(ALL_SICBO_THROWS).toHaveLength(216);
    expect(new Set(ALL_SICBO_THROWS.map((dice) => dice.join(''))).size).toBe(216);
  });

  it.each(SICBO_SPOTS)('wins %s on as many of the 216 throws at each rate as the house pays', (spot) => {
    const wins: Record<number, number> = {};
    for (const dice of ALL_SICBO_THROWS) {
      const rate = winRateOf(spot, dice);
      if (rate > 0) wins[rate] = (wins[rate] ?? 0) + 1;
    }

    expect(wins).toEqual(expectedWins(spot));
  });

  it('gives the house its edge on every spot, as the table it pays by does', () => {
    const edgeOf = (spot: SicboSpot) =>
      ALL_SICBO_THROWS.reduce((sum, dice) => sum + spotPayoutOf(spot, 216, dice), 0) / 216 / 216;

    expect(edgeOf('small')).toBeCloseTo(-0.0278, 4);
    expect(edgeOf('triple-4')).toBeCloseTo(-0.3009, 4);
    expect(edgeOf('anyTriple')).toBeCloseTo(-0.3056, 4);
    expect(edgeOf('double-2')).toBeCloseTo(-0.3333, 4);
    expect(edgeOf('combo-25')).toBeCloseTo(-0.1667, 4);
    expect(edgeOf('single-6')).toBeCloseTo(-0.0787, 4);
    expect(edgeOf('total-4')).toBeCloseTo(-0.2917, 4);
    for (const spot of SICBO_SPOTS) expect(edgeOf(spot), spot).toBeLessThan(0);
  });

  it('pays the spots a throw of 3, 5 and 6 wins, and takes the rest', () => {
    const dice = [3, 5, 6] as const;
    const won = SICBO_SPOTS.filter((spot) => winRateOf(spot, dice) > 0);

    expect(totalOf(dice)).toBe(14);
    expect(won).toEqual([
      'even',
      'big',
      'total-14',
      'combo-35',
      'combo-36',
      'combo-56',
      'single-3',
      'single-5',
      'single-6',
    ]);
    expect(spotPayoutOf('total-14', 10, dice)).toBe(120);
    expect(spotPayoutOf('small', 10, dice)).toBe(-10);
  });

  it('lets a triple take small, big, odd and even, and pays the total it makes', () => {
    const dice = [4, 4, 4] as const;

    for (const spot of ['small', 'big', 'odd', 'even'] as const) expect(winRateOf(spot, dice)).toBe(0);
    expect(winRateOf('total-12', dice)).toBe(6);
    expect(winRateOf('triple-4', dice)).toBe(150);
    expect(winRateOf('anyTriple', dice)).toBe(24);
    expect(winRateOf('double-4', dice)).toBe(8);
    expect(winRateOf('single-4', dice)).toBe(3);
    expect(spotPayoutOf('single-4', 20, dice)).toBe(60);
  });
});
