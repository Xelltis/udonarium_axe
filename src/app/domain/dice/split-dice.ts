/** The most dice one term may throw, past which the dice library rolls nothing and answers 0. */
export const MOST_DICE_IN_A_TERM = 200;
/** How many dice one roll may throw in all: the dice library gives up past this. */
export const MOST_DICE_IN_A_ROLL = 10_000;

/** What works a sum out as a game system does, rounding as it rounds. */
export interface SumSystem {
  eval(command: string): { readonly text: string } | null;
}

/** A command as a line leads up to it: any count of repeats, as `3 `, `x3 ` or `rep3 `, and the `s` of a secret roll. */
const BEFORE_COMMAND = /^\s*(?:(?:x|rep|repeat)?\d+\s+)?s?(?=[-(\d])/i;
/** What a command made of sums of dice, and of what they are compared with, is written in. */
const SUMS_OF_DICE = /^[-+*/().\d<>=!?dbcfru]+$/i;
/** What a sum with no dice in it is written in, with the letters that say how a share is rounded. */
const SUM_ALONE = /^[-+*/()\d]+(?:[cfru][-+*/()\d]*)*$/i;

/**
 * Has a line throw as many dice as it asks for where a term asks for more than the dice library throws:
 * the term is written as several, so that `201d10` goes to the library as `200d10+1d10`, each rolled and
 * all added up. A count worked out on the spot, as in `(10+191)d10`, is worked out as the game system does.
 *
 * Only plain sums of dice are written anew. A term that keeps some of its dice, as `201d10KH3`, comes to
 * something else in parts, and so does a command that is a system's own; each is handed on as it is, as
 * is a term of more dice than one roll may throw. So is everything else about the line: its count of
 * repeats, its `s`, and what is written after the command.
 */
export function splitManyDice(line: string, system: SumSystem | null): string {
  const lead = BEFORE_COMMAND.exec(line)?.[0];
  if (lead === undefined) return line;
  const command = /^\S*/.exec(line.slice(lead.length))![0];
  if (!SUMS_OF_DICE.test(command)) return line;

  let written = '';
  let at = 0;
  while (at < command.length) {
    const term = diceTermAt(command, at);
    if (!term) {
      written += command[at++];
      continue;
    }
    const count = countOf(term.count, system);
    const splits = count !== null && MOST_DICE_IN_A_TERM < count && count <= MOST_DICE_IN_A_ROLL;
    written += splits ? inParts(count, term.dice, command[at - 1], command[term.to]) : command.slice(at, term.to);
    at = term.to;
  }
  return lead + written + line.slice(lead.length + command.length);
}

/**
 * Whether the term that begins at a place of a command is one {@link splitManyDice} throws in parts, should
 * it ask for too many dice: one of a plain sum of dice, after any `s` of a secret roll.
 */
export function isTermSplit(command: string, at: number): boolean {
  const lead = BEFORE_COMMAND.exec(command)?.[0].length ?? 0;
  const sums = command.slice(lead);
  return SUMS_OF_DICE.test(sums) && at >= lead && diceTermAt(sums, at - lead) !== null;
}

/** A term that throws dice: how its count is written, its dice without it, as `d10`, and where it ends. */
interface DiceTerm {
  readonly count: string;
  readonly dice: string;
  readonly to: number;
}

/** The term that begins at a place of a command, or null where none does, or one that says more than how many dice to throw. */
function diceTermAt(command: string, at: number): DiceTerm | null {
  if (/[\d.a-z]/i.test(command[at - 1] ?? '')) return null;
  const countTo = numberEnd(command, at);
  if (countTo === at || !/[db]/i.test(command[countTo] ?? '')) return null;
  const to = numberEnd(command, countTo + 1);
  if (/[a-z(.]/i.test(command[to] ?? '')) return null;
  return { count: command.slice(at, countTo), dice: command.slice(countTo, to), to };
}

/** Where a number, or a sum in brackets, that begins at a place ends: the place itself where there is neither. */
function numberEnd(command: string, at: number): number {
  if (command[at] !== '(') return at + /^\d*/.exec(command.slice(at))![0].length;
  let depth = 0;
  for (let i = at; i < command.length; i++) {
    if (command[i] === '(') depth++;
    else if (command[i] === ')' && --depth === 0) return i + 1;
  }
  return at;
}

function countOf(written: string, system: SumSystem | null): number | null {
  if (/^\d+$/.test(written)) return Number(written);
  if (!system || !SUM_ALONE.test(written)) return null;
  const said = /＞ (\d+)$/.exec(system.eval(`C${written}`)?.text ?? '');
  return said ? Number(said[1]) : null;
}

/** Dice thrown in parts of as many as the library throws, in brackets where what stands beside them would take in but one part. */
function inParts(count: number, dice: string, before: string | undefined, after: string | undefined): string {
  const parts = Array.from({ length: Math.floor(count / MOST_DICE_IN_A_TERM) }, () => MOST_DICE_IN_A_TERM + dice);
  if (count % MOST_DICE_IN_A_TERM > 0) parts.push((count % MOST_DICE_IN_A_TERM) + dice);
  const sum = parts.join('+');
  return /[-*/]/.test(before ?? '') || /[*/]/.test(after ?? '') ? `(${sum})` : sum;
}
