import type { ShownDie, ShownRoll } from '@axe/core/event/rolls-shown';

/** The most dice a sum is told die by die of; any more are told by what they come to together. */
const TOLD_ONE_BY_ONE = 6;
const MINUS = '−';

/**
 * How a roll came to what it did, as `14 + 5 = 19`: the dice that count, those taken away, and what is added
 * to them. It is nothing for a roll nothing is added to of a single die, or of more than are told one by one,
 * as what it came to says it all.
 */
export function rollSum({ dice, plus, total }: Pick<ShownRoll, 'dice' | 'plus' | 'total'>): string {
  const facesOf = (as: ShownDie['as']): number[] => dice.filter((die) => die.as === as).map(({ face }) => face);
  const counted = facesOf(undefined);
  const less = facesOf('less');
  const added = plus === 0 ? '' : ` ${plus < 0 ? MINUS : '+'} ${Math.abs(plus)}`;
  const isTold = counted.length <= TOLD_ONE_BY_ONE;
  if ((counted.length < 2 || !isTold) && less.length < 1 && added === '') return '';
  const first = isTold ? counted.join(' + ') : `${counted.reduce((sum, face) => sum + face, 0)}`;
  return `${first}${less.map((face) => ` ${MINUS} ${face}`).join('')}${added} = ${total}`;
}
