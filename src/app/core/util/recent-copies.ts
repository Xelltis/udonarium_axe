/**
 * Copies made of things, as the object urls of pictures made from others, kept by a key: no more than
 * a limit of them, those used least lately let go of first. A copy used within the last `inUseMs` is
 * taken to be on screen and is never let go of, so that more may be kept than the limit for as long as
 * that many are in use; they are let go of once they are not.
 */
export class RecentCopies {
  /** The copies kept, in the order they were last used, the least lately first. */
  private readonly kept = new Map<string, { readonly copy: string; usedAt: number }>();
  private readonly making = new Set<string>();

  constructor(
    private readonly limit: number,
    private readonly inUseMs: number,
    private readonly release: (copy: string) => void,
    private readonly now: () => number = () => Date.now()
  ) {}

  /** How many copies are kept. */
  get size(): number {
    return this.kept.size;
  }

  /** The copy kept under a key, marked as used just now; undefined where none is kept. */
  use(key: string): string | undefined {
    const held = this.kept.get(key);
    if (!held) return undefined;
    this.kept.delete(key);
    held.usedAt = this.now();
    this.kept.set(key, held);
    return held.copy;
  }

  /**
   * Whether a copy under a key is to be made now, as none is kept or being made under it; it is then
   * taken to be being made, until it is kept.
   */
  begin(key: string): boolean {
    if (this.kept.has(key) || this.making.has(key)) return false;
    this.making.add(key);
    return true;
  }

  /** Gives up the making of a copy under a key that could not be made, so that it may be begun again. */
  abandon(key: string): void {
    this.making.delete(key);
  }

  /**
   * Keeps a copy made under a key, as used just now, and lets go of the copies used least lately past
   * the limit, each given to `release` as it goes, but for those still in use.
   */
  keep(key: string, copy: string): void {
    this.making.delete(key);
    const was = this.kept.get(key);
    this.kept.delete(key);
    if (was && was.copy !== copy) this.release(was.copy);
    this.kept.set(key, { copy, usedAt: this.now() });
    const inUseSince = this.now() - this.inUseMs;
    for (const [oldest, held] of this.kept) {
      if (this.kept.size <= this.limit || held.usedAt >= inUseSince) return;
      this.kept.delete(oldest);
      this.release(held.copy);
    }
  }
}
