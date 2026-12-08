import { BUFF_TIMINGS, BuffTiming } from '@axe/domain/character/buff-timing-names';
import { readPictureEffects, writePictureEffects } from '@axe/domain/character/picture-effect';

/**
 * One state a room keeps on hand to put on a piece: poisoned, bound, on fire.
 *
 * It is not held on any piece. It says what to write down when somebody ticks it on, and the
 * writing down is an ordinary buff, so the badge over the piece, the buff manager and the
 * counting of rounds all work on it without knowing it came from here.
 */
export interface StatusAilment {
  /**
   * What it is called, which is also how it is asked for as a column.
   *
   * The display items are separated by spaces, so a name with a space in it could never be
   * named as one. A name is a single word here for that reason.
   */
  name: string;
  /** A key from `BUFF_COLORS` or a hex colour. Empty for the usual one. */
  color: string;
  /** The mark on the badge. Empty for the usual one. */
  icon: string;
  /** How long it lasts. Zero waits to be taken away. */
  rounds: number;
  timing: BuffTiming;
  /** A line about what it does, which rides along on the buff. */
  effect: string;
  /**
   * The status it moves while it is worn, if any, such as `移動`.
   *
   * A state that only reads as a note leaves the master to move the sheet by hand and to put
   * it back afterwards. Named here, the state moves the sheet itself and gives back exactly
   * what it took when it is taken off.
   *
   * One word, like the name: the states are written one to a line with spaces between the
   * fields, and a status with a space in it could never be read back.
   */
  stat: string;
  /** How it moves it: `+`, `-` or `=`, as the `&!` command spells them. */
  op: string;
  /** How far it moves it, or what it holds it at. */
  amount: string;
  /**
   * `buff` for a state that helps the piece wearing it, such as a blessing; left out for one that
   * hinders it, which a state with no mark is. It is read through `statusAilmentKindOf`.
   */
  kind?: 'buff';
  /**
   * The effects shown on the picture of a piece wearing the state, where the room asks for them, as
   * `writePictureEffects` writes them; left out, or empty, for none.
   */
  look?: string;
}

const CODE_PREFIX = {
  color: 'color:',
  icon: 'icon:',
  rounds: 'rounds:',
  timing: 'timing:',
  stat: 'stat:',
  op: 'op:',
  amount: 'amount:',
  kind: 'kind:',
  look: 'look:',
  effect: 'effect:',
} as const;

/**
 * The words of a state's look as they are written on its line: each family once, in its order. The
 * fields of a line are parted by spaces, so its words are written parted by commas instead.
 */
function lookWordsOf(look: string | undefined): string[] {
  const code = writePictureEffects(readPictureEffects(look), look ?? '');
  return code.split(/\s+/).filter((word) => word.length > 0);
}

/**
 * Whether a word may stand as a state's name: one word with no colon in it. The states are written
 * one to a line with spaces between the fields, and a colon marks a field, so a name with either
 * could never be read back.
 */
export function isStatusAilmentName(name: string): boolean {
  return /^[^\s:]+$/.test(name);
}

/**
 * Whether a value may stand as one field of a state written down: its colour, its mark, the status it
 * moves, how and how far. Nothing, or one word: only the effect, written last, may hold spaces.
 */
export function isStatusAilmentField(value: string): boolean {
  return !/\s/.test(value.trim());
}

/** Whether every field of a state but its effect is one word or nothing, so that it is read back as written. */
export function isStatusAilmentWritable(ailment: StatusAilment): boolean {
  return [ailment.color, ailment.icon, ailment.stat, ailment.op, ailment.amount].every(isStatusAilmentField);
}

/**
 * When a state ends, where nobody said.
 *
 * Given a number of rounds, it is meant to run out with them; given none, it is meant to be
 * held until somebody clears it.
 */
export function impliedBuffTiming(rounds: number): BuffTiming {
  return rounds > 0 ? 'roundEnd' : 'none';
}

/**
 * Sets how long a state lasts.
 *
 * The moment it ends follows the count while nobody has chosen one: giving a state rounds
 * means it should run out with them, and taking them away means it should be held. A moment
 * somebody picked on purpose is left where they put it.
 */
export function withRounds(ailment: StatusAilment, rounds: number): StatusAilment {
  const next = Number.isFinite(rounds) ? Math.max(0, Math.floor(rounds)) : 0;
  const chosen = ailment.timing !== impliedBuffTiming(ailment.rounds);
  return { ...ailment, rounds: next, timing: chosen ? ailment.timing : impliedBuffTiming(next) };
}

/**
 * A fresh state of that name with nothing else set: no colour or icon, no rounds, and held until
 * cleared.
 */
export function newStatusAilment(name: string): StatusAilment {
  return { name, color: '', icon: '', rounds: 0, timing: 'none', effect: '', stat: '', op: '', amount: '' };
}

/**
 * Writes one down as a line; empty for a state whose name {@link isStatusAilmentName} refuses, which
 * could not be read back.
 *
 * Only what differs from what would be assumed is written, so a plain state is its name alone, and
 * a state that hinders carries no mark of its kind. The effect comes last because it is the only
 * field that may hold spaces; the kind's mark and the look go before it, each as a word of its own
 * that a reader which does not know it passes over.
 */
export function encodeStatusAilment(ailment: StatusAilment): string {
  const name = ailment.name.trim();
  if (!isStatusAilmentName(name)) return '';

  const codes = [name];
  if (ailment.color.trim().length > 0) codes.push(CODE_PREFIX.color + ailment.color.trim());
  if (ailment.icon.trim().length > 0) codes.push(CODE_PREFIX.icon + ailment.icon.trim());
  if (ailment.rounds > 0) codes.push(CODE_PREFIX.rounds + ailment.rounds);
  if (ailment.timing !== impliedBuffTiming(ailment.rounds)) codes.push(CODE_PREFIX.timing + ailment.timing);
  const stat = ailment.stat.trim().split(/\s+/)[0] ?? '';
  if (stat.length > 0) {
    codes.push(CODE_PREFIX.stat + stat);
    codes.push(CODE_PREFIX.op + ailment.op.trim());
    codes.push(CODE_PREFIX.amount + ailment.amount.trim());
  }
  if (ailment.kind === 'buff') codes.push(CODE_PREFIX.kind + ailment.kind);
  const look = lookWordsOf(ailment.look);
  if (look.length > 0) codes.push(CODE_PREFIX.look + look.join(','));
  if (ailment.effect.trim().length > 0) codes.push(CODE_PREFIX.effect + ailment.effect.trim());
  return codes.join(' ');
}

/**
 * Reads one back. Null for a line with no name on it.
 *
 * A token it has never heard of is passed over rather than throwing the line away, so a room
 * where somebody runs an older build loses the one field it cannot name, not the whole state. A
 * kind's mark that says anything but `buff`, or nothing, reads as no mark: a state that hinders.
 */
export function decodeStatusAilment(line: string): StatusAilment | null {
  const tokens = (line ?? '').trim().split(/\s+/);
  const name = tokens.shift() ?? '';
  if (!isStatusAilmentName(name)) return null;

  const ailment = newStatusAilment(name);
  let timingSaid = false;
  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    if (token.startsWith(CODE_PREFIX.effect)) {
      // The rest of the line is the effect, spaces and all.
      ailment.effect = [token.slice(CODE_PREFIX.effect.length), ...tokens.slice(i + 1)].join(' ').trim();
      break;
    }
    if (token.startsWith(CODE_PREFIX.color)) {
      ailment.color = token.slice(CODE_PREFIX.color.length);
    } else if (token.startsWith(CODE_PREFIX.icon)) {
      ailment.icon = token.slice(CODE_PREFIX.icon.length);
    } else if (token.startsWith(CODE_PREFIX.rounds)) {
      const rounds = Number(token.slice(CODE_PREFIX.rounds.length));
      if (Number.isFinite(rounds) && rounds >= 0) ailment.rounds = Math.floor(rounds);
    } else if (token.startsWith(CODE_PREFIX.stat)) {
      ailment.stat = token.slice(CODE_PREFIX.stat.length);
    } else if (token.startsWith(CODE_PREFIX.op)) {
      ailment.op = token.slice(CODE_PREFIX.op.length);
    } else if (token.startsWith(CODE_PREFIX.amount)) {
      ailment.amount = token.slice(CODE_PREFIX.amount.length);
    } else if (token.startsWith(CODE_PREFIX.kind)) {
      if (token.slice(CODE_PREFIX.kind.length) === 'buff') ailment.kind = 'buff';
    } else if (token.startsWith(CODE_PREFIX.look)) {
      const look = token
        .slice(CODE_PREFIX.look.length)
        .split(',')
        .filter((word) => word.length > 0);
      if (look.length > 0) ailment.look = look.join(' ');
    } else if (token.startsWith(CODE_PREFIX.timing)) {
      const timing = token.slice(CODE_PREFIX.timing.length);
      if ((BUFF_TIMINGS as readonly string[]).includes(timing)) {
        ailment.timing = timing as BuffTiming;
        timingSaid = true;
      }
    }
  }
  if (!timingSaid) ailment.timing = impliedBuffTiming(ailment.rounds);
  return ailment;
}

/** The states a room keeps, one to a line. Two of a name would be two of a column, so the first wins. */
export function parseStatusAilments(text: string): StatusAilment[] {
  const ailments: StatusAilment[] = [];
  const taken = new Set<string>();
  for (const line of (text ?? '').split(/\r?\n/)) {
    const ailment = decodeStatusAilment(line);
    if (!ailment || taken.has(ailment.name)) continue;
    taken.add(ailment.name);
    ailments.push(ailment);
  }
  return ailments;
}

/**
 * Writes the states down one to a line, as the catalog stores them. A state with no name is left
 * out.
 */
export function formatStatusAilments(list: readonly StatusAilment[]): string {
  return list
    .map((ailment) => encodeStatusAilment(ailment))
    .filter((line) => line.length > 0)
    .join('\n');
}

/** The state of exactly that name in the list, or null. */
export function findStatusAilment(list: readonly StatusAilment[], name: string): StatusAilment | null {
  return list.find((ailment) => ailment.name === name) ?? null;
}
