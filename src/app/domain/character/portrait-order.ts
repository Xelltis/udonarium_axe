import { portraitCommandSite } from '@axe/domain/chat/chat-portrait-command';
import type { DataElement } from '@axe/domain/data/data-element';

/** Which side of the picture it was dropped on what is moved goes. */
export type BesidePortrait = 'before' | 'after';

/**
 * A list with some of what is on it moved beside another of it, in the order they stood in. Null
 * where that leaves the list as it was, or `over` is itself moved or not on the list.
 */
export function movedBeside<T>(list: readonly T[], held: readonly T[], over: T, side: BesidePortrait): T[] | null {
  const lifted = new Set(held);
  if (lifted.has(over) || !list.includes(over)) return null;
  const left = list.filter((item) => !lifted.has(item));
  left.splice(left.indexOf(over) + (side === 'after' ? 1 : 0), 0, ...list.filter((item) => lifted.has(item)));
  return left.every((item, index) => item === list[index]) ? null : left;
}

/**
 * Puts the pictures of a list in an order, moving as few of them as it takes, so that the room is told
 * of those alone. A picture the order leaves out stays, after the others.
 */
export function arrangePictures(images: DataElement, order: readonly DataElement[]): void {
  const now = [...images.children] as DataElement[];
  const wanted = [...order.filter((picture) => now.includes(picture)), ...now.filter((one) => !order.includes(one))];
  const staying = new Set(longestRising(wanted.map((picture) => now.indexOf(picture))).map((at) => wanted[at]));
  for (let at = wanted.length - 1; at >= 0; at--) {
    const picture = wanted[at];
    if (staying.has(picture)) continue;
    const next = wanted[at + 1];
    if (next) images.insertBefore(picture, next);
    else images.appendChild(picture);
  }
}

/** Where in a run of numbers the longest rising part of it stands, not one after another as they need be. */
function longestRising(numbers: readonly number[]): number[] {
  const lengths = numbers.map(() => 1);
  const before = numbers.map(() => -1);
  let end = numbers.length > 0 ? 0 : -1;
  numbers.forEach((number, at) => {
    for (let earlier = 0; earlier < at; earlier++) {
      if (numbers[earlier] >= number || lengths[earlier] + 1 <= lengths[at]) continue;
      lengths[at] = lengths[earlier] + 1;
      before[at] = earlier;
    }
    if (lengths[at] > lengths[end]) end = at;
  });
  const run: number[] = [];
  for (let at = end; at >= 0; at = before[at]) run.unshift(at);
  return run;
}

/** Says where the picture that stood somewhere in a list stands now, both counted from 0; null for one that is gone. */
export function placesAfter<T>(before: readonly T[], after: readonly T[]): (place: number) => number | null {
  return (place) => {
    const now = place >= 0 && place < before.length ? after.indexOf(before[place]) : -1;
    return now < 0 ? null : now;
  };
}

/** What sets which picture the speaker's own piece shows, with the number it sets it to: `:ICON=3`, but not a target's `t:ICON=3`. */
const PIECE_PICTURE_SET = /(?<![a-zａ-ｚ])([:：](?:ICON|ＩＣＯＮ)\s*[=＝]\s*)(\d+)/gi;

/**
 * The text of a palette with every line that names a portrait by its number naming the same portrait
 * once the pictures have moved: `@3` at the end of a line, which counts from 1, and `:ICON=3`, which
 * counts from 0. Answers the text and how many were changed.
 */
export function renumberPortraitCalls(
  text: string,
  movedTo: (place: number) => number | null
): { readonly text: string; readonly changed: number } {
  let changed = 0;
  const renumbered = (written: number, counted: number): number => {
    const now = movedTo(written - counted);
    if (now === null || now === written - counted) return written;
    changed++;
    return now + counted;
  };
  const lines = text.split('\n').map((line) => {
    const held = line.replace(PIECE_PICTURE_SET, (_all, head: string, place: string) => {
      return `${head}${renumbered(Number(place), 0)}`;
    });
    const site = portraitCommandSite(held);
    if (site?.command.type !== 'index') return held;
    const mark = held.slice(site.from, site.from + 1);
    return `${held.slice(0, site.from)}${mark}${renumbered(site.command.position, 1)}${held.slice(site.to)}`;
  });
  return { text: lines.join('\n'), changed };
}
