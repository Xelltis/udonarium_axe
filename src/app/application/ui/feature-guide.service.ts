import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

/** One asking of the guide to show an entry, told apart from the asking before it for the same entry. */
export interface FeatureGuideAsking {
  readonly id: string;
  readonly turn: number;
}

const SEEN = 'seen';

/**
 * What the screen holds about the guide to the features: whether the search for a feature is out,
 * which entry the guide was last asked to show, and whether this browser has ever had the guide up.
 *
 * The guide itself is a panel and the search a window over the screen, each drawn by the feature
 * that owns it; this is only what the two and the keys that bring them out have to agree on.
 */
@Injectable({ providedIn: 'root' })
export class FeatureGuideService {
  private readonly held = signal(false);
  private readonly askedFor = signal<FeatureGuideAsking | null>(null);
  private readonly askedSection = signal<FeatureGuideAsking | null>(null);
  private opened = readLocal(STORAGE_KEYS.featureGuideSeen) === SEEN;

  /** Whether the search for a feature is out over the screen. */
  readonly searching = this.held.asReadonly();

  /** The entry the guide was last asked to show, or null where it has been asked for none. */
  readonly asked = this.askedFor.asReadonly();

  openSearch(): void {
    this.held.set(true);
  }

  closeSearch(): void {
    this.held.set(false);
  }

  toggleSearch(): void {
    this.held.update((shown) => !shown);
  }

  /** Asks the guide to bring an entry into view; asking for the same one again counts as a new asking. */
  show(id: string): void {
    this.askedFor.update((asked) => ({ id, turn: (asked?.turn ?? 0) + 1 }));
  }

  /** Takes the asking away once the guide has answered it, so a guide opened later starts at its top. */
  answered(): void {
    this.askedFor.set(null);
  }

  /** The section the guide was last asked to narrow to, named by its id, or null where it has been asked for none. */
  readonly section = this.askedSection.asReadonly();

  /** Asks the guide to list one section alone; asking for the same one again counts as a new asking. */
  showSection(id: string): void {
    this.askedSection.update((asked) => ({ id, turn: (asked?.turn ?? 0) + 1 }));
  }

  /** Takes that asking away once the guide has answered it. */
  sectionAnswered(): void {
    this.askedSection.set(null);
  }

  /**
   * Whether the guide is to be shown unasked with the room now opening: once, in a browser that has
   * never had it up. Answering yes writes down, there and then, that it has been.
   *
   * A browser that keeps nothing for the site cannot be told at its next start from one new to the
   * guide. It is answered no, rather than shown the guide over its table at every start.
   */
  takeFirstShowing(): boolean {
    if (this.opened) return false;
    this.opened = true;
    return writeLocal(STORAGE_KEYS.featureGuideSeen, SEEN);
  }

  /** Writes down that the guide has been up, by whatever way it was opened, so it is not shown unasked after. */
  noteOpened(): void {
    if (this.opened) return;
    this.opened = true;
    writeLocal(STORAGE_KEYS.featureGuideSeen, SEEN);
  }
}
