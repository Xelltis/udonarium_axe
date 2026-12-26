import type { ShelfEntry } from '@axe/core/storage/shelf-store';

/** The addresses the small pictures of things on the shelf are shown by, each made once and given back at the end. */
export class ShelfPictures {
  private readonly urls = new Map<string, string>();

  /** The address of a thing's small picture, or null for a thing with none. */
  urlOf(entry: ShelfEntry): string | null {
    if (!entry.thumbnail) return null;
    const key = keyOf(entry);
    let url = this.urls.get(key);
    if (!url) {
      const { bytes, type } = entry.thumbnail;
      url = URL.createObjectURL(new Blob([bytes], { type }));
      this.urls.set(key, url);
    }
    return url;
  }

  /** Gives back the addresses of all but these things. */
  keepOnly(entries: readonly ShelfEntry[]): void {
    const wanted = new Set(entries.map(keyOf));
    for (const [key, url] of this.urls) {
      if (wanted.has(key)) continue;
      URL.revokeObjectURL(url);
      this.urls.delete(key);
    }
  }
}

function keyOf({ id, savedAt }: ShelfEntry): string {
  return `${id} ${savedAt}`;
}
