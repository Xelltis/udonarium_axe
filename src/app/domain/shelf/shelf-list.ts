import type { ShelfEntry, ShelfKind } from '@axe/core/storage/shelf-store';

/** How long a thing taken off the shelf can still be put back, in ms. */
export const PUT_BACK_MS = 60 * 60 * 1000;

/** A folder of the shelf with what is filed in it, empty of name for what is filed in none. */
export interface ShelfFolder {
  readonly name: string;
  readonly entries: readonly ShelfEntry[];
}

/** Whether a thing kept is one the shelf lists: neither what was last copied nor what was taken off. */
export function isOnShelf(entry: ShelfEntry): boolean {
  return entry.kind !== 'copied' && entry.removedAt === undefined;
}

/**
 * What the shelf lists of one kind, by folder: what is in none first and the folders by name, the newest
 * first in each. Given words to find, only what has every one of them in its name or its folder's.
 */
export function shelfFoldersOf(entries: readonly ShelfEntry[], kind: ShelfKind, words: string): ShelfFolder[] {
  const wanted = searchable(words).split(/\s+/).filter(Boolean);
  const byFolder = new Map<string, ShelfEntry[]>();
  for (const entry of entries) {
    if (!isOnShelf(entry) || entry.kind !== kind) continue;
    const said = searchable(`${entry.name} ${entry.folder}`);
    if (!wanted.every((word) => said.includes(word))) continue;
    byFolder.set(entry.folder, [...(byFolder.get(entry.folder) ?? []), entry]);
  }
  return [...byFolder]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
    .map(([name, filed]) => ({ name, entries: filed.sort((a, b) => b.savedAt - a.savedAt) }));
}

/** The folders things of one kind are filed in, by name. */
export function shelfFolderNames(entries: readonly ShelfEntry[], kind: ShelfKind): string[] {
  const names = entries.filter((entry) => isOnShelf(entry) && entry.kind === kind).map(({ folder }) => folder);
  return [...new Set(names)].filter(Boolean).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** How many things the shelf lists and how much room they take, a picture several came with counted once. */
export function shelfUsage(entries: readonly ShelfEntry[]): { readonly count: number; readonly bytes: number } {
  const listed = entries.filter(isOnShelf);
  const assets = new Map(listed.flatMap((entry) => entry.assets.map(({ key, size }) => [key, size] as const)));
  const written = listed.reduce((sum, { textBytes }) => sum + textBytes, 0);
  return { count: listed.length, bytes: [...assets.values()].reduce((sum, size) => sum + size, written) };
}

/**
 * The thing on the shelf that goes by the same name as one about to be put there and is of the same kind,
 * the newest where there are several; null for none, or for a thing with no name.
 */
export function shelfTwinOf(
  entries: readonly ShelfEntry[],
  { kind, tag, name }: Pick<ShelfEntry, 'kind' | 'tag' | 'name'>
): ShelfEntry | null {
  if (name.trim() === '') return null;
  const twins = entries.filter(
    (entry) => isOnShelf(entry) && entry.kind === kind && entry.tag === tag && entry.name === name
  );
  return twins.sort((a, b) => b.savedAt - a.savedAt)[0] ?? null;
}

function searchable(text: string): string {
  return text.normalize('NFKC').toLowerCase();
}
