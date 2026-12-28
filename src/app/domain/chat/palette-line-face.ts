/** A palette line as a narrow list shows it: what it is for, and what it rolls or does. */
export interface PaletteLineFace {
  readonly name: string;
  readonly formula: string;
}

const REPEAT = /^(?:x|rep|repeat)\d+\s+/i;
/** A run with no space in it, made of what commands are written with, and of references in braces. */
const COMMAND_WORD = /^(?:[!-z|~]|[{｛][^{}｛｝\n]*[}｝])+(?=\s)/;
/** What tells a command from words that start with a number: dice, a comparison, a sum, or a list to draw from. */
const ROLLS = /\d+[dbru]\d*|[<>=[]|[-+*/][\d{｛]/i;
/** A break written into a line, with the space round it. */
const WRITTEN_BREAK = /\s*\\n\s*/g;
/** A mark that aims the line, written after its command. */
const AIM = /^[tTｔＴ][a-z]*[:：]\S*(?=\s)/i;

/**
 * Parts a line into its name and its command, as a list too narrow for the whole of it shows the name
 * first: a line of a palette opens with its command, and the name that tells it from the others would
 * be what is cut off.
 *
 * A break written in the name, `\n`, is no part of it: it reads as the space between the words it parts.
 *
 * Null for a line that is not a command, a space and a name, as words to say or a change to a value
 * alone are, which a list shows as it is.
 */
export function paletteLineFace(line: string): PaletteLineFace | null {
  const text = line.trim();
  const repeat = REPEAT.exec(text)?.[0] ?? '';
  const word = COMMAND_WORD.exec(text.slice(repeat.length))?.[0] ?? '';
  if (!ROLLS.test(word)) return null;
  let formula = repeat + word;
  let name = text.slice(formula.length).trim();
  const aim = AIM.exec(name)?.[0];
  if (aim) {
    formula = `${formula} ${aim}`;
    name = name.slice(aim.length).trim();
  }
  name = name.replace(WRITTEN_BREAK, ' ').trim();
  return name.length > 0 ? { name, formula } : null;
}

/**
 * How far into a line its command goes, for a figure to be written on to it: up to the name after it, so
 * that `+2` written there is rolled with. The end of a line that has no name after a command, as words to
 * say have none.
 */
export function commandEndOf(line: string): number {
  const from = line.length - line.trimStart().length;
  const text = line.slice(from);
  const repeat = REPEAT.exec(text)?.[0] ?? '';
  const word = COMMAND_WORD.exec(text.slice(repeat.length))?.[0] ?? '';
  return ROLLS.test(word) ? from + repeat.length + word.length : line.length;
}
