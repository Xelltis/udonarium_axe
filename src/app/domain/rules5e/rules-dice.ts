/** A draw between 0 and 1, the one excluded. `Math.random` is one; a test hands in its own. */
export type Draw = () => number;

/** Dice of one kind and what is added to them: `2d6+3`, or a plain number. */
export interface DiceRoll {
  count: number;
  sides: number;
  plus: number;
}

/** Dice of one kind that were thrown: the face each came up as, and what is added to them. */
export interface DiceThrown {
  readonly sides: number;
  readonly faces: readonly number[];
  readonly plus: number;
  /** Whether they are taken away from what they go with. */
  readonly less?: boolean;
}

const DICE = /^(\d+)(?:d(\d+)(?:([+-])(\d+))?)?$/;

/** Reads dice as the books write them, or null for what is not dice. */
export function diceOf(text: string): DiceRoll | null {
  const found = DICE.exec(text.replace(/\s+/g, ''));
  if (!found) return null;
  if (!found[2]) return { count: 0, sides: 0, plus: Number(found[1]) };
  const plus = found[4] ? Number(found[4]) * (found[3] === '-' ? -1 : 1) : 0;
  return { count: Number(found[1]), sides: Number(found[2]), plus };
}

/** Writes dice the way the books do. */
export function diceText({ count, sides, plus }: DiceRoll): string {
  if (count === 0) return `${plus}`;
  return `${count}d${sides}${plus === 0 ? '' : plus > 0 ? `+${plus}` : plus}`;
}

/** One die of so many sides. */
export function rollDie(sides: number, draw: Draw): number {
  return 1 + Math.min(sides - 1, Math.floor(draw() * sides));
}

/** The dice thrown and the sum of them with what is added, never less than zero. */
export function rollDice(text: string, draw: Draw, times = 1): DiceThrown & { readonly total: number } {
  const dice = diceOf(text);
  if (!dice) return { sides: 0, faces: [], plus: 0, total: 0 };
  const { sides, plus } = dice;
  const faces: number[] = [];
  for (let at = 0; at < dice.count * times; at++) faces.push(rollDie(sides, draw));
  return { sides, faces, plus, total: Math.max(0, faces.reduce((sum, face) => sum + face, 0) + plus) };
}

/** The dice as though each came up as high as it can. */
export function highestOf(text: string): DiceThrown & { readonly total: number } {
  const dice = diceOf(text);
  if (!dice) return { sides: 0, faces: [], plus: 0, total: 0 };
  const faces = Array.from({ length: dice.count }, () => dice.sides);
  return { sides: dice.sides, faces, plus: dice.plus, total: Math.max(0, dice.count * dice.sides + dice.plus) };
}

/** The dice of some rolls that had any, as they are told of with what came of them; nothing where none had. */
export function thrownOf(...rolls: readonly (DiceThrown | undefined)[]): { thrown?: readonly DiceThrown[] } {
  const thrown = rolls.filter((roll): roll is DiceThrown => roll !== undefined && roll.faces.length > 0);
  return thrown.length > 0 ? { thrown } : {};
}

/** What dice come to on the average, the dice thrown more than once over where asked. */
export function averageOf(text: string, times = 1): number {
  const dice = diceOf(text);
  if (!dice) return 0;
  return Math.max(0, (dice.count * times * (dice.sides + 1)) / 2 + dice.plus);
}

/** What dice come to on the average where they are thrown twice and the better sum is kept. */
export function averageOfBetter(text: string, times = 1): number {
  const dice = diceOf(text);
  if (!dice) return 0;
  let chances = [1];
  for (let at = 0; at < dice.count * times; at++) {
    const next = new Array<number>(chances.length + dice.sides).fill(0);
    chances.forEach((chance, sum) => {
      for (let face = 1; face <= dice.sides; face++) next[sum + face] += chance / dice.sides;
    });
    chances = next;
  }
  let average = 0;
  let below = 0;
  chances.forEach((chance, sum) => {
    average += sum * ((below + chance) ** 2 - below ** 2);
    below += chance;
  });
  return Math.max(0, average + dice.plus);
}

/** Dice with more of the same kind added to them; dice of another kind are left as they were. */
export function moreDice(text: string, more: string, times = 1): string {
  const dice = diceOf(text);
  const extra = diceOf(more);
  if (!dice || !extra || times <= 0) return text;
  if (dice.count > 0 && extra.count > 0 && dice.sides !== extra.sides) return text;
  return diceText({
    count: dice.count + extra.count * times,
    sides: dice.sides || extra.sides,
    plus: dice.plus + extra.plus * times,
  });
}

/** How a d20 is rolled: once, or twice for the better or the worse of the two. */
export type RollMode = 'plain' | 'advantage' | 'disadvantage';

/** The way to roll with so many reasons for and against; any of both cancel out. */
export function modeOf(reasonsFor: number, reasonsAgainst: number): RollMode {
  if (reasonsFor > 0 === reasonsAgainst > 0) return 'plain';
  return reasonsFor > 0 ? 'advantage' : 'disadvantage';
}

/** A d20 rolled one way or another: every face, and the one that counts. */
export function rollD20(mode: RollMode, draw: Draw): { faces: number[]; face: number } {
  const first = rollDie(20, draw);
  if (mode === 'plain') return { faces: [first], face: first };
  const second = rollDie(20, draw);
  const face = mode === 'advantage' ? Math.max(first, second) : Math.min(first, second);
  return { faces: [first, second], face };
}

/** The chance of rolling a face or higher on a d20, rolled one way or another. */
export function chanceOfFace(least: number, mode: RollMode): number {
  const plain = Math.min(1, Math.max(0, (21 - least) / 20));
  if (mode === 'advantage') return 1 - (1 - plain) ** 2;
  if (mode === 'disadvantage') return plain ** 2;
  return plain;
}

/** The chance an attack hits: a 1 always misses and a 20 always hits. */
export function hitChance(bonus: number, ac: number, mode: RollMode): number {
  return chanceOfFace(Math.min(20, Math.max(2, ac - bonus)), mode);
}

/** The chance a save is made; no face of its own decides a save. */
export function saveChance(bonus: number, dc: number, mode: RollMode): number {
  return chanceOfFace(dc - bonus, mode);
}
