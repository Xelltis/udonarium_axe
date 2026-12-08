/**
 * How a table looked at from straight above is shown on one screen: with its north held at the top,
 * with the pieces drawn bare of their pedestals and shadows, and with their names and bars hung under
 * them rather than over. Each is a choice of its own, and none of them does anything while the table
 * is looked at along its length.
 */
export interface TopDownLook {
  readonly northUp: boolean;
  readonly bare: boolean;
  readonly labelsBelow: boolean;
}

/** The three choices of a look, by name. */
export const TOP_DOWN_LOOK_KEYS = ['northUp', 'bare', 'labelsBelow'] as const;

export type TopDownLookKey = (typeof TOP_DOWN_LOOK_KEYS)[number];

/** A table looked at from straight above as it always was: none of the three taken. */
export const PLAIN_TOP_DOWN_LOOK: TopDownLook = { northUp: false, bare: false, labelsBelow: false };

/** The word each choice is written as, in a table's advice and in what this browser keeps. */
const WORDS: Readonly<Record<TopDownLookKey, string>> = { northUp: 'north', bare: 'bare', labelsBelow: 'below' };

/** The word a look none of whose choices is taken is written as, so that it is told from no look at all. */
const PLAIN_WORD = 'plain';

/** The attribute of a table its advice is kept in; a table that advises nothing has none. */
export const TOP_DOWN_ADVICE_ATTRIBUTE = 'topDownLook';

/**
 * A look read from the words it is written as, split on white space. A word no version knows is passed
 * over, so a look written by a later version is read for as much of it as is known here.
 */
export function topDownLookOfWords(words: string): TopDownLook {
  const said = new Set(words.split(/\s+/));
  return {
    northUp: said.has(WORDS.northUp),
    bare: said.has(WORDS.bare),
    labelsBelow: said.has(WORDS.labelsBelow),
  };
}

/** The words a look is written as: one for each choice taken, or `plain` for none. */
export function wordsOfTopDownLook(look: TopDownLook): string {
  const taken = TOP_DOWN_LOOK_KEYS.filter((key) => look[key]).map((key) => WORDS[key]);
  return taken.length > 0 ? taken.join(' ') : PLAIN_WORD;
}

/** Whether two looks take the same choices. */
export function sameTopDownLook(a: TopDownLook, b: TopDownLook): boolean {
  return TOP_DOWN_LOOK_KEYS.every((key) => a[key] === b[key]);
}

/** A look with one choice taken or let go of, the rest as they were. */
export function withTopDownChoice(look: TopDownLook, key: TopDownLookKey, taken: boolean): TopDownLook {
  return { ...look, [key]: taken };
}

/** What a table keeps of its advice: the words, or nothing where it advises nothing. */
export interface TopDownAdvising {
  getAttribute(name: string): string;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
}

/**
 * The look a table advises the seats that look at it from straight above, or null for a table that
 * advises none: one saved before there was such a thing, or whose advice was taken back.
 */
export function topDownAdviceOf(table: Pick<TopDownAdvising, 'getAttribute'>): TopDownLook | null {
  const words = String(table.getAttribute(TOP_DOWN_ADVICE_ATTRIBUTE) ?? '').trim();
  return words === '' ? null : topDownLookOfWords(words);
}

/**
 * Writes the look a table advises, or takes its advice back for null. Advice taken back leaves no
 * attribute behind, so a save of the table holds nothing of it.
 */
export function adviseTopDownLook(table: TopDownAdvising, look: TopDownLook | null): void {
  if (look === null) table.removeAttribute(TOP_DOWN_ADVICE_ATTRIBUTE);
  else table.setAttribute(TOP_DOWN_ADVICE_ATTRIBUTE, wordsOfTopDownLook(look));
}

/**
 * How a seat takes the advice of the table it looks at: asked each time, always followed, or never
 * followed.
 */
export const TOP_DOWN_ADVICE_TREATMENTS = ['ask', 'always', 'never'] as const;

export type TopDownAdviceTreatment = (typeof TOP_DOWN_ADVICE_TREATMENTS)[number];

/** Until a seat says otherwise, it is asked whether to follow a table's advice. */
export const DEFAULT_TOP_DOWN_ADVICE_TREATMENT: TopDownAdviceTreatment = 'ask';

/** A stored value read as a way of taking advice, or null when it is not one. */
export function asTopDownAdviceTreatment(value: unknown): TopDownAdviceTreatment | null {
  return typeof value === 'string' && (TOP_DOWN_ADVICE_TREATMENTS as readonly string[]).includes(value)
    ? (value as TopDownAdviceTreatment)
    : null;
}

/**
 * What a seat answered about the advice of one table: to follow it, which holds whatever the table
 * comes to advise afterwards, or not to, which holds only for the advice it was given then, written
 * as its words.
 */
export interface TopDownAdviceAnswer {
  readonly follows: boolean;
  readonly advice: string;
}

/**
 * Whether a seat follows the advice of a table: never where the table advises nothing or the seat
 * never follows; where it answered for this table, as it answered, a refusal of other advice than the
 * table gives now aside; and otherwise only where it always follows.
 */
export function followsTopDownAdvice(
  treatment: TopDownAdviceTreatment,
  advice: TopDownLook | null,
  answer: TopDownAdviceAnswer | undefined
): boolean {
  if (advice === null || treatment === 'never') return false;
  if (answer?.follows) return true;
  if (answer && answer.advice === wordsOfTopDownLook(advice)) return false;
  return treatment === 'always';
}

/** The look a seat is shown by: the table's advice while it follows it, and its own otherwise. */
export function chosenTopDownLook(own: TopDownLook, advice: TopDownLook | null, follows: boolean): TopDownLook {
  return follows && advice ? advice : own;
}

/**
 * Whether a seat is to be asked to follow a table's advice: one that asks each time, given advice it
 * has not answered, that would show it the table otherwise than its own look does.
 */
export function asksAboutTopDownAdvice(
  treatment: TopDownAdviceTreatment,
  own: TopDownLook,
  advice: TopDownLook | null,
  answer: TopDownAdviceAnswer | undefined
): boolean {
  if (treatment !== 'ask' || advice === null || sameTopDownLook(own, advice)) return false;
  return answer === undefined || (!answer.follows && answer.advice !== wordsOfTopDownLook(advice));
}
