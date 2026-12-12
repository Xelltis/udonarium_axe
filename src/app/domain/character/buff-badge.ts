import { ImageStorage } from '@axe/core/storage/image-storage';
import { DEFAULT_BUFF_COLOR } from '@axe/domain/character/buff-appearance';
import { buffGroupOf, isBuffGroupMember } from '@axe/domain/character/buff-group';
import { type BuffKind, buffKindMarkOf } from '@axe/domain/character/buff-kind';
import { BuffEffectTiming, buffEffectTimingOf, buffExpires } from '@axe/domain/character/buff-timing';
import { DataElement, DataElementAttribute } from '@axe/domain/data/data-element';

export interface BuffBadge {
  identifier: string;
  icon: string;
  /** Where the picture is, for an icon naming one that was brought in. Empty for a mark. */
  iconUrl: string;
  name: string;
  effect: string;
  strength: string;
  rounds: number;
  /** Whether the rounds mean anything: a buff that waits to be taken away counts nothing down. */
  expires: boolean;
  /** The moment the buff's effect moves at, where it has one of its own; null where it has none. */
  effectTiming: BuffEffectTiming | null;
  color: string;
  /** The kind the buff is marked as by hand or by a command, or null where it carries no mark. */
  kindMark: BuffKind | null;
}

export const BUFF_BADGES_PER_ROW = 5;

const DEFAULT_ICON = '✦';
/** The first number or roll of an effect, with its sign: `+2`, `-1d4`, `0.5`. */
const FIRST_TERM = /[+-]?\d+(?:[dD]\d+|\.\d+)?/;

/**
 * A term added on after the first, standing on its own: one run into a word (`-3R`, `+1ターン`), a
 * percentage or a die without faces (`+1d`) belongs to the words after it, not to the sum.
 */
const LATER_TERM = /^[+-]\d+(?:[dD]\d+|\.\d+)?(?![\p{L}\p{N}_%％]|\.\d)/u;

const PLAIN_NUMBER = /^\d+(?:\.\d+)?$/;
const NEGATIVE_PLAIN_NUMBER = /^-\d+(?:\.\d+)?$/;

/**
 * Takes the strength out of an effect field: the first number or roll, with the terms added on
 * after it, so `+1d4+1` lends all of itself. Two numbers written without a sign and joined by a
 * hyphen (`10-20`) are a span, and only the first is taken. Empty when there is no number, and for
 * a strength of nought.
 */
export function parseBuffStrength(effect: string): string {
  const text = (effect ?? '').replace(/−/g, '-');
  const first = FIRST_TERM.exec(text);
  if (!first) return '';

  let strength = first[0];
  let rest = text.slice(first.index + strength.length);
  for (let later = LATER_TERM.exec(rest); later; later = LATER_TERM.exec(rest)) {
    if (PLAIN_NUMBER.test(strength) && NEGATIVE_PLAIN_NUMBER.test(later[0])) break;
    strength += later[0];
    rest = rest.slice(later[0].length);
  }
  return Number(strength) === 0 ? '' : strength;
}

/** The colour a buff's badge is drawn in, or the translucent black default when none was set. */
export function buffColorOf(element: DataElement): string {
  const color = (element.getAttribute(DataElementAttribute.BUFF_COLOR) ?? '').trim();
  return color.length > 0 ? color : DEFAULT_BUFF_COLOR;
}

/**
 * The mark shown on a buff's badge, or `✦` when none was set. It may name a picture instead;
 * `buffIconUrlOf` tells which.
 */
export function buffIconOf(element: DataElement): string {
  const icon = (element.getAttribute(DataElementAttribute.BUFF_ICON) ?? '').trim();
  return icon.length > 0 ? icon : DEFAULT_ICON;
}

/**
 * The picture an icon stands for, or nothing where it is a mark to be written.
 *
 * An icon is a mark by default - an emoji, a letter - but it may instead name a picture that
 * was brought into the room. Which it is, is answered by asking whether a picture goes by that
 * name rather than by the shape of the text, so no emoji can ever be mistaken for one.
 */
export function buffIconUrlOf(icon: string): string {
  // An emoji is never the name of a picture, and asking after one is a lookup guaranteed to
  // miss. Every badge on every row asks, so the ones that cannot be a name do not.
  if (icon.length < 1 || !IDENTIFIER_LIKE.test(icon)) return '';
  return ImageStorage.instance.get(icon)?.url ?? '';
}

/**
 * What a picture's name is made of, which no emoji and no word of a mark is: printable ASCII with no
 * space. A picture brought in goes by its hash, and one the app carries, as a die's face, by its path,
 * brackets and slashes and all.
 */
const IDENTIFIER_LIKE = /^[\x21-\x7e]+$/;

/**
 * How many buffs the rows under a piece's buffs hold: every row of a row that holds rows of its own,
 * and each row of a kind that time takes away.
 */
export function countBuffs(rows: readonly DataElement[]): number {
  let count = 0;
  for (const row of rows) {
    if (row.children.length > 0) count += row.children.length;
    else if (row.isNumberResource) count += 1;
  }
  return count;
}

/**
 * Folds each buff into a badge of its icon, its strength and the rounds left. A buff that moves
 * several statuses a row apiece is one badge, its first row's, saying what every row moves.
 */
export function toBuffBadges(buffRoot: DataElement | null): BuffBadge[] {
  if (!buffRoot) return [];

  const rows: DataElement[] = [];
  const walk = (element: DataElement) => {
    for (const child of element.children) {
      const data = child as DataElement;
      if (data.children.length > 0) walk(data);
      else if (data.isNumberResource) rows.push(data);
    }
  };
  walk(buffRoot);

  const badges: BuffBadge[] = [];
  for (const data of rows) {
    if (isBuffGroupMember(data)) continue;
    const group = buffGroupOf(data);
    const effect =
      group.length > 0
        ? rows
            .filter((row) => buffGroupOf(row) === group)
            .map((row) => `${row.currentValue ?? ''}`)
            .join(',')
        : `${data.currentValue ?? ''}`;
    badges.push(buffBadgeOf(data, effect));
  }
  return badges;
}

/**
 * The badge of one buff's row: its icon in its colour, the strength read from the effect given, its
 * own by default, and the rounds left where time takes it away.
 */
export function buffBadgeOf(data: DataElement, effect = `${data.currentValue ?? ''}`): BuffBadge {
  const rounds = Number(data.value);
  const icon = buffIconOf(data);
  return {
    identifier: data.identifier,
    icon,
    iconUrl: buffIconUrlOf(icon),
    name: data.name,
    effect,
    strength: parseBuffStrength(effect),
    rounds: Number.isFinite(rounds) ? rounds : 0,
    expires: buffExpires(data),
    effectTiming: buffEffectTimingOf(data),
    color: buffColorOf(data),
    kindMark: buffKindMarkOf(data),
  };
}
