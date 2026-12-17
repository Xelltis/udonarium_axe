import { listOf, parsed, recordOf, strings, whole } from '@axe/domain/adventure/run-text';
import { takenOffFor } from '@axe/domain/rules5e/magic-items';

/** What was found in something opened. */
export interface Loot {
  /** Pieces of gold. */
  readonly gold: number;
  /** What is magic, by what it goes by (see `magicItemOf`), one of a name for each there is. */
  readonly items: readonly string[];
}

/** What the party carries between them, and what each of them wears out of it. */
export interface RunPouch {
  readonly gold: number;
  /** How many there are of each thing nobody wears, by what it goes by. */
  readonly items: Readonly<Record<string, number>>;
  /** What each of them wears, by the mark of their piece. */
  readonly worn: Readonly<Record<string, readonly string[]>>;
}

const MOST_GOLD = 1e9;
const MOST_ALIKE = 999;

/** Reads what the party carries, nothing for one that was never written down. */
export function readRunPouch(raw: unknown): RunPouch {
  const read = recordOf(parsed(raw));
  const items = Object.entries(recordOf(read['items'])).flatMap(([id, count]) => {
    const many = whole(count, 0, MOST_ALIKE, 0);
    return many > 0 ? [[id, many] as const] : [];
  });
  const worn = Object.entries(recordOf(read['worn'])).flatMap(([mark, list]) => {
    const on = strings(listOf(list));
    return on.length > 0 ? [[mark, on] as const] : [];
  });
  return {
    gold: whole(read['gold'], 0, MOST_GOLD, 0),
    items: Object.fromEntries(items),
    worn: Object.fromEntries(worn),
  };
}

/** Writes what the party carries, nothing at all where it is nothing. */
export function writeRunPouch(pouch: RunPouch): string {
  const { gold, items, worn } = readRunPouch(JSON.stringify(pouch));
  const isEmpty = gold === 0 && Object.keys(items).length < 1 && Object.keys(worn).length < 1;
  return isEmpty ? '' : JSON.stringify({ gold, items, worn });
}

/** The pouch with what was found put in it. */
export function intoPouch(pouch: RunPouch, { gold, items }: Loot): RunPouch {
  const held = { ...pouch.items };
  for (const id of items) held[id] = (held[id] ?? 0) + 1;
  return { ...pouch, gold: pouch.gold + gold, items: held };
}

/** The pouch with one thing fewer of a name in it, or null where it holds none. */
export function outOfPouch(pouch: RunPouch, id: string): RunPouch | null {
  const count = Object.hasOwn(pouch.items, id) ? pouch.items[id] : 0;
  if (count < 1) return null;
  const { [id]: _, ...others } = pouch.items;
  return { ...pouch, items: count > 1 ? { ...others, [id]: count - 1 } : others };
}

/** What one of the party wears. */
export function wornBy({ worn }: RunPouch, mark: string): readonly string[] {
  return Object.hasOwn(worn, mark) ? worn[mark] : [];
}

/** The pouch once one of the party has put something out of it on, with what they took off for it put back, or null where it holds none. */
export function putOn(pouch: RunPouch, mark: string, id: string): RunPouch | null {
  const left = outOfPouch(pouch, id);
  if (!left) return null;
  const on = wornBy(pouch, mark);
  const off = takenOffFor(on, id);
  return intoPouch(
    { ...left, worn: { ...left.worn, [mark]: [...on.filter((one) => !off.includes(one)), id] } },
    { gold: 0, items: off }
  );
}

/** The pouch once one of the party has taken something off and put it back in, or null where they do not wear it. */
export function takeOff(pouch: RunPouch, mark: string, id: string): RunPouch | null {
  const on = wornBy(pouch, mark);
  if (!on.includes(id)) return null;
  const left = on.filter((one) => one !== id);
  return intoPouch({ ...pouch, worn: { ...pouch.worn, [mark]: left } }, { gold: 0, items: [id] });
}
