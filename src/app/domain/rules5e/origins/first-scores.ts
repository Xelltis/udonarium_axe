import { type ChoicesMade, idOfNth } from '@axe/domain/rules5e/class-choices';
import type { BornAs, Past, People } from '@axe/domain/rules5e/origins/origin-kit';
import { ABILITIES } from '@axe/domain/rules5e/rules-data';

/** How somebody comes by its first scores: an array of the book, so many points to share out, or dice. */
export const SCORES_BY = 'scores-by';
export const ARRAY = 'array';
export const POINTS = 'points';
export const DICE = 'dice';

/** Which ability each score of the array, or each it rolled, goes to, the highest of them first. */
export const SCORE = 'score';
/** What it buys of each ability with its points. */
export const POINT = 'point';
/** Which abilities its past raises, and which its people do where it has it choose any. */
export const PAST_RAISES = 'past-raises';
export const PEOPLE_RAISES = 'people-raises';

/** The scores of the array, the highest first. */
const FIRST_SCORES: readonly number[] = [15, 14, 13, 12, 10, 8];
/** What each score costs of the points there are to share out. */
const COSTS: Readonly<Record<string, number>> = { 8: 0, 9: 1, 10: 2, 11: 3, 12: 4, 13: 5, 14: 7, 15: 9 };
const POINTS_IN_ALL = 27;
/** The dice of one score that is rolled, the lowest of which is left out. */
const DICE_OF_A_SCORE = 4;
/** All of the three abilities of a past being raised by one, in place of one by two and another by one. */
const EACH = 'each';
/** What stands between the ability that is raised by two and the one that is by one. */
const AND = '-';

/** What a score costs of the points there are to share out, or nothing for what none is bought at. */
export function costOf(score: string): number | undefined {
  return COSTS[score];
}

/** What somebody's first scores go by. */
export interface ScoresAsked {
  readonly people: People;
  readonly past: Past;
  /** How its scores are laid out where nobody chose. */
  readonly born: Pick<BornAs, 'spread'>;
  /** What rolls the dice of its scores, where it has them rolled. */
  readonly draw: () => number;
}

/** The scores somebody sets out with: what it laid out, bought or rolled, with what its people and its past add to it. */
export function firstScores(made: ChoicesMade, asked: ScoresAsked): number[] {
  const { people, past, born } = asked;
  const added = [raisedByPeople(made, people, born.spread), raisedByPast(made, past, born.spread)];
  const scores = laidOut(made, asked);
  return scores.map((score, at) => added.reduce((sum, one) => sum + one[at], score));
}

const none = (): number[] => ABILITIES.map(() => 0);

/** What its people adds to the scores of somebody, those it has it choose among those it adds nothing to. */
function raisedByPeople(made: ChoicesMade, { raises, raisesMore = 0 }: People, spread: readonly number[]): number[] {
  const added = [...(raises ?? none())];
  const open = spread.filter((at) => added[at] === 0).map((at) => ABILITIES[at]);
  const of = ABILITIES.filter((one) => open.includes(one));
  const chosen = made.makeSome({ id: PEOPLE_RAISES, from: 1, of, are: 'abilities' }, raisesMore, open);
  for (const one of chosen) added[ABILITIES.findIndex((ability) => ability === one)]++;
  return added;
}

/** How a past may raise its three abilities: each by one, or one of them by two and another by one. */
export function raisesOpen(abilities: readonly number[]): string[] {
  const names = abilities.map((at) => ABILITIES[at]);
  return [EACH, ...names.flatMap((one) => names.filter((other) => other !== one).map((other) => one + AND + other))];
}

/** The abilities a past raises by two and by one, where it does not raise all of its three by one. */
export function raisedBy(how: string): string[] {
  return how === EACH ? [] : how.split(AND);
}

/** What its past adds to the scores of somebody, the highest of the three it raises first where nobody chose. */
function raisedByPast(made: ChoicesMade, { raises }: Past, spread: readonly number[]): number[] {
  const added = none();
  if (!raises) return added;
  const [first, second] = spread.filter((at) => raises.includes(at)).map((at) => ABILITIES[at]);
  const of = raisesOpen(raises);
  const drawn = first + AND + second;
  const how = made.make({ id: PAST_RAISES, from: 1, of, are: 'raises', drawn }) ?? drawn;
  if (how === EACH) for (const at of raises) added[at]++;
  for (const [nth, one] of raisedBy(how).entries()) added[ABILITIES.findIndex((ability) => ability === one)] += 2 - nth;
  return added;
}

function laidOut(made: ChoicesMade, { born: { spread }, draw }: ScoresAsked): number[] {
  const how = made.make({ id: SCORES_BY, from: 1, of: [ARRAY, POINTS, DICE], drawn: ARRAY });
  if (how === POINTS) return bought(made, spread);
  const scores = how === DICE ? rolledScores(draw) : FIRST_SCORES;
  const chosen = made.makeSome(
    { id: SCORE, from: 1, of: ABILITIES, are: 'abilities' },
    scores.length,
    spread.map((at) => ABILITIES[at]),
    (nth) => ({ worth: scores[nth - 1] })
  );
  return ABILITIES.map((one) => scores[chosen.indexOf(one)]);
}

/** Six scores of four dice each, but for the lowest of these, the highest score first. */
function rolledScores(draw: () => number): number[] {
  return FIRST_SCORES.map(() => {
    const faces = Array.from({ length: DICE_OF_A_SCORE }, () => 1 + Math.floor(draw() * 6));
    return faces.reduce((sum, face) => sum + face) - Math.min(...faces);
  }).sort((a, b) => b - a);
}

/**
 * The scores somebody shares its points out over, those of the array where nobody said: of each ability whatever the
 * points that are left beside what the others cost come to.
 */
function bought(made: ChoicesMade, spread: readonly number[]): number[] {
  const usual = ABILITIES.map((_, at) => String(FIRST_SCORES[spread.indexOf(at)]));
  const wanted = usual.map((one, at) => {
    const said = made.saidOf(idOfNth(POINT, at + 1));
    return said !== undefined && said in COSTS ? said : one;
  });
  const has: string[] = [];
  ABILITIES.forEach((ability, at) => {
    const others = [...has, ...wanted.slice(at + 1)].reduce((sum, one) => sum + COSTS[one], 0);
    const left = Math.max(0, POINTS_IN_ALL - others);
    const of = Object.keys(COSTS).filter((score) => COSTS[score] <= left);
    const one = made.make({
      id: idOfNth(POINT, at + 1),
      from: 1,
      nth: at + 1,
      of,
      are: 'scores',
      ability,
      drawn: of.includes(usual[at]) ? usual[at] : of[of.length - 1],
    });
    has.push(one!);
  });
  return has.map(Number);
}
