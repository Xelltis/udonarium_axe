import type { GameCharacter } from '@axe/domain/character/game-character';
import { withInlineStampsAsSpaces } from '@axe/domain/chat/inline-stamp';
import { resourceCommandSites } from '@axe/domain/data/resource-command-words';

/**
 * Which pieces a line aimed with a `t` mark goes to, as the mark is written: `t` the pieces marked
 * on the table, `ta` every piece on the table, `tc` every piece on the speaker's side, and
 * `t[name]` every piece in the party of that name.
 */
export type AimSet =
  | { readonly kind: 'marked' }
  | { readonly kind: 'all' }
  | { readonly kind: 'camp' }
  | { readonly kind: 'party'; readonly name: string };

/**
 * How many of the pieces a set gathers a line goes to, drawn by lot, as `t:rand3` writes it: each
 * once, or with `repeats`, as `t:rand3重複` writes it, drawn from them all every time.
 */
export interface AimPick {
  readonly count: number;
  readonly repeats: boolean;
}

/** The most pieces a line may draw by lot. */
export const MAX_AIM_PICK = 20;

/**
 * Why a line aimed at targets goes to none of them: the set gathers nobody, as each set tells, or
 * the marks cannot be read as one way to aim it.
 */
export type AimRefusal =
  /** `t`: nothing is marked. */
  | 'none'
  /** `ta`: no piece on the table may be aimed at. */
  | 'noneOnTable'
  /** `tc`: the line is spoken as no piece, which the side is told by. */
  | 'noSpeakerPiece'
  /** `tc`: the speaker's piece is on no side. */
  | 'speakerOnNoSide'
  /** `tc`: no piece on the speaker's side may be aimed at. */
  | 'noneOnSide'
  /** `t[name]`: no piece of the party may be aimed at, or there is no such party. */
  | 'noneInParty'
  /** Two sets are written in one line. */
  | 'mixed'
  /** Two different draws are written in one line. */
  | 'picks'
  /** A draw asks for fewer than one piece or more than {@link MAX_AIM_PICK}. */
  | 'count'
  /** A draw that repeats is written with `範囲`, where the line goes to them all at once. */
  | 'repeatsAtOnce';

const MARK_PROBLEMS: ReadonlySet<AimRefusal> = new Set(['mixed', 'picks', 'count', 'repeatsAtOnce']);

/**
 * Whether a line goes to none of its targets for how its marks are written, whatever the table
 * holds, rather than for the set gathering nobody.
 */
export function isAimMarkProblem(refusal: AimRefusal): boolean {
  return MARK_PROBLEMS.has(refusal);
}

/**
 * How many pieces a line goes to where its set gathers `gathered` of them: as many as its draw
 * takes, no more than there are unless the draw repeats, and every one gathered where it has none.
 */
export function aimedCount(gathered: number, pick: AimPick | null): number {
  if (!pick || gathered < 1) return gathered;
  return pick.repeats ? pick.count : Math.min(pick.count, gathered);
}

/** The pieces a set gathers, in the order of the table, or why it gathers none. */
export interface GatheredAim {
  readonly pieces: readonly GameCharacter[];
  readonly refusal: AimRefusal | null;
}

/** What the aiming marks of a text are read as, and the text written with the `t` marks alone. */
export interface AimMarks {
  /**
   * The text with every set written as the `t` mark it is read by, `ta:HP-5` as `t:HP-5`, and every
   * draw as a lone `t:`, which the rest of the reading takes as it always has. A word that reads as
   * no command once so written is left as typed.
   */
  readonly text: string;
  /** Where each character of {@link text} was typed, with one more for the end of the text. */
  readonly typedAt: readonly number[];
  /** The set the marks name, or null where no mark does. */
  readonly set: AimSet | null;
  /** The draw a word asks for, or null where none does. */
  readonly pick: AimPick | null;
  /** Why the marks cannot be read as one way to aim the line, or null where they can. */
  readonly problem: Extract<AimRefusal, 'mixed' | 'picks' | 'count' | 'repeatsAtOnce'> | null;
}

/**
 * A word that starts with a `t` mark: the `s` that keeps its commands secret, the `t`, the letters
 * that name a set, the `:` or `&`, and the rest of the word. Full-width letters are read as
 * half-width ones, and either case as either.
 */
const MARK_WORD = /(?<!\S)([sSｓＳ]?)([tTｔＴ])([aAａＡ]|[cCｃＣ]|[[［][^\][［］\n]+[\]］])?([:：&＆])(\S*)/g;

/** What follows the `:` of a lone mark that aims a line at them all at once. */
const AT_ONCE_WORD = /^(?:範囲|area)$/;

/** What follows the `:` of a draw, read in half-width and lower case. */
const PICK_WORD = /^rand(\d*)(重複|dup)?$/;

/**
 * Reads the aiming marks of a text, and writes it with the `t` marks alone.
 *
 * A mark starts a word, a stamp put inside the text ending a word as a space does. It is a lone
 * `t:` or `t:範囲` (`t:area`), a draw such as `t:rand3`, or a resource or buff command aimed at the
 * targets, `t:HP-5` or `t&毒/3`, any of them with the letters of a set after the `t`: `ta`, `tc` or
 * `t[name]`. Each names its set, `t` alone the pieces marked. A draw is `rand` and how many to draw,
 * one where no number follows, with `重複` (`dup`) where a piece may be drawn more than once; it
 * becomes a lone `t:`, which aims the line and is not said.
 */
export function readAimMarks(text: string): AimMarks {
  const seen = withInlineStampsAsSpaces(text);
  let written = '';
  const typedAt: number[] = [];
  let copied = 0;
  const copyTo = (end: number) => {
    for (let index = copied; index < end; index++) {
      written += text[index];
      typedAt.push(index);
    }
  };
  const sets: AimSet[] = [];
  const picks: AimPick[] = [];
  let atOnce = false;

  for (const match of seen.matchAll(MARK_WORD)) {
    const [word, secret, t, letters = '', sign, rest] = match;
    const at = match.index;
    const setFrom = at + secret.length + t.length;
    const signAt = setFrom + letters.length;
    const set = setOf(letters);
    const read = rest.normalize('NFKC').toLowerCase();
    const colon = sign === ':' || sign === '：';
    const pick = colon ? readPick(read) : null;
    if (pick) {
      sets.push(set);
      picks.push(pick);
      copyTo(at);
      written += t + sign;
      typedAt.push(at + secret.length, signAt);
      copied = at + word.length;
      continue;
    }
    const lone = colon && (rest.length < 1 || AT_ONCE_WORD.test(read));
    if (!lone && !holdsAimedCommand(secret + t + sign + rest)) continue;
    if (lone && rest.length > 0) atOnce = true;
    sets.push(set);
    copyTo(setFrom);
    copied = signAt;
  }
  copyTo(text.length);
  typedAt.push(text.length);

  const kinds = distinct(sets, (set) => (set.kind === 'party' ? `party:${set.name}` : set.kind));
  const draws = distinct(picks, (pick) => `${pick.count}:${pick.repeats}`);
  const pick = draws[0] ?? null;
  const problem =
    kinds.length > 1
      ? 'mixed'
      : draws.length > 1
        ? 'picks'
        : pick && (pick.count < 1 || pick.count > MAX_AIM_PICK)
          ? 'count'
          : pick?.repeats && atOnce
            ? 'repeatsAtOnce'
            : null;
  return { text: written, typedAt, set: kinds[0] ?? null, pick, problem };
}

/** The text with every set written as the `t` mark it is read by; see {@link readAimMarks}. */
export function aimSetsAsMarked(text: string): string {
  return readAimMarks(text).text;
}

/**
 * Reads how a line is aimed both as typed and as its references fill it in, `{全体攻撃}` reading
 * `2d6 ta:範囲`: the marks of both are read as one line's.
 */
export function readLineAimMarks(typed: string, filled: string): AimMarks {
  return filled === typed ? readAimMarks(typed) : readAimMarks(`${typed}\n${filled}`);
}

function setOf(letters: string): AimSet {
  if (letters.length < 1) return { kind: 'marked' };
  const letter = letters.normalize('NFKC').toLowerCase();
  if (letter === 'a') return { kind: 'all' };
  if (letter === 'c') return { kind: 'camp' };
  return { kind: 'party', name: letters.slice(1, -1).trim() };
}

function readPick(read: string): AimPick | null {
  const found = PICK_WORD.exec(read);
  if (!found) return null;
  return { count: found[1] ? Number(found[1]) : 1, repeats: found[2] !== undefined };
}

/** Whether a word, written with the `t` mark alone, holds a resource or buff command aimed at the targets. */
function holdsAimedCommand(word: string): boolean {
  const words = resourceCommandSites(word);
  return [...words.resources, ...words.buffs].some((site) => site.command.startsWith('t'));
}

function distinct<T>(items: readonly T[], keyOf: (item: T) => string): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = keyOf(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Draws a line's pieces by lot from those a set gathers, in the order drawn: `count` of them each
 * once, every one where there are no more than that; or with `repeats`, `count` draws from them all.
 * `random` answers a number from 0 up to 1, as `Math.random` does.
 */
export function drawAimPick<T>(pieces: readonly T[], pick: AimPick, random: () => number): T[] {
  if (pieces.length < 1) return [];
  const indexOf = (size: number) => Math.min(size - 1, Math.floor(random() * size));
  if (pick.repeats) return Array.from({ length: pick.count }, () => pieces[indexOf(pieces.length)]);
  const left = [...pieces];
  const drawn: T[] = [];
  while (drawn.length < pick.count && left.length > 0) drawn.push(left.splice(indexOf(left.length), 1)[0]);
  return drawn;
}

/**
 * The line that tells what a draw was made from and what it drew, as `choice` tells it:
 * `(rand2[A,B,C]) ＞ A,C`, the draw written as it may be typed, with `repeatsWord` after the count of
 * one that repeats, the names it was made from in the order gathered and those drawn in the order drawn.
 */
export function drawnAimLine(
  pick: AimPick,
  from: readonly string[],
  drawn: readonly string[],
  repeatsWord: string
): string {
  const word = `rand${pick.count}${pick.repeats ? repeatsWord : ''}`;
  return `(${word}[${from.join(',')}]) ＞ ${drawn.join(',')}`;
}
