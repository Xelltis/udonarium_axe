import { Injectable, signal } from '@angular/core';

/**
 * Which tab of each character's palette this reader has open, and how far down it is scrolled, kept
 * while the page is, so that a palette closed and opened again, or swapped for another character's and
 * back, opens where it was.
 */
@Injectable({ providedIn: 'root' })
export class ChatPaletteTabService {
  private readonly chosen = signal<ReadonlyMap<string, number>>(new Map());

  /** The tab open in a character's palette, the first until another is chosen. */
  tabOf(identifier: string): number {
    return this.chosen().get(identifier) ?? 0;
  }

  private readonly scrolled = new Map<string, number>();

  /** How far through a character's palette was scrolled as it was last shown, as a share of it. */
  scrollOf(identifier: string): number {
    return this.scrolled.get(identifier) ?? 0;
  }

  /** Notes how far through a character's palette is scrolled, for it to come back there wherever it is drawn. */
  noteScroll(identifier: string, share: number): void {
    this.scrolled.set(identifier, share);
  }

  /** Opens a tab of a character's palette. */
  choose(identifier: string, index: number): void {
    this.chosen.update((chosen) => new Map(chosen).set(identifier, index));
  }
}
