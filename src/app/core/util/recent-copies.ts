/**
 * Copies made of things, as the object urls of pictures made from others, kept by a key: no more than
 * a limit of them, those used least lately let go of first. A copy used within the last `inUseMs` is
 * taken to be on screen and is never let go of, so that more may be kept than the limit for as long as
 * that many are in use; they are let go of once they are not.
 *
 * A copy let go of is given to `release` only once it has gone `inUseMs` more without being used:
 * one still shown, longer than that without being asked for, is asked for again by what shows it as
 * the copies kept change, and is taken back as it was rather than made again.
 */
export class RecentCopies {
  /** The copies kept, in the order they were last used, the least lately first. */
  private readonly kept = new Map<string, { readonly copy: string; usedAt: number }>();
  /** The copies let go of and not yet released, in the order they were let go of. */
  private readonly letGo = new Map<string, { readonly copy: string; goneAt: number }>();
  private readonly making = new Set<string>();

  constructor(
    private readonly limit: number,
    private readonly inUseMs: number,
    private readonly release: (copy: string) => void,
    private readonly now: () => number = () => Date.now()
  ) {}

  /** How many copies are kept, those let go of and not yet released aside. */
  get size(): number {
    return this.kept.size;
  }

  /**
   * The copy kept under a key, marked as used just now, and taken back where it had been let go of
   * and not yet released; undefined where none is.
   */
  use(key: string): string | undefined {
    const held = this.kept.get(key);
    if (held) {
      this.kept.delete(key);
      held.usedAt = this.now();
      this.kept.set(key, held);
      return held.copy;
    }
    const gone = this.letGo.get(key);
    if (!gone) return undefined;
    this.letGo.delete(key);
    this.kept.set(key, { copy: gone.copy, usedAt: this.now() });
    return gone.copy;
  }

  /**
   * Whether a copy under a key is to be made now, as none is kept, let go of and not yet released, or
   * being made under it; it is then taken to be being made, until it is kept.
   */
  begin(key: string): boolean {
    if (this.kept.has(key) || this.letGo.has(key) || this.making.has(key)) return false;
    this.making.add(key);
    return true;
  }

  /** Gives up the making of a copy under a key that could not be made, so that it may be begun again. */
  abandon(key: string): void {
    this.making.delete(key);
  }

  /**
   * Keeps a copy made under a key, as used just now. Releases the copies let go of that have not been
   * used for `inUseMs` since, each given to `release`, and lets go of the copies used least lately
   * past the limit, but for those still in use.
   */
  keep(key: string, copy: string): void {
    this.making.delete(key);
    const was = this.kept.get(key) ?? this.letGo.get(key);
    this.kept.delete(key);
    this.letGo.delete(key);
    if (was && was.copy !== copy) this.release(was.copy);
    this.kept.set(key, { copy, usedAt: this.now() });
    const inUseSince = this.now() - this.inUseMs;
    for (const [gone, held] of this.letGo) {
      if (held.goneAt >= inUseSince) continue;
      this.letGo.delete(gone);
      this.release(held.copy);
    }
    for (const [oldest, held] of this.kept) {
      if (this.kept.size <= this.limit || held.usedAt >= inUseSince) return;
      this.kept.delete(oldest);
      this.letGo.set(oldest, { copy: held.copy, goneAt: this.now() });
    }
  }
}
