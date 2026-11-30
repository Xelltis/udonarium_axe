import { Injectable, signal } from '@angular/core';
import { SpotlitPlace } from '@axe/domain/ui/place-spotlight';

/** How long a place stays lit when nothing is pressed in the meantime. */
export const SPOTLIGHT_MS = 5000;

/**
 * The one place on the screen that is lit just now, to show somebody where a thing is kept.
 *
 * Whoever is asked where something is says so here. The part of the screen that holds it brings it
 * into sight, opening or unfolding itself as it has to, and marks the element; the light is then
 * drawn over that element by one component, wherever it turns out to be. The light goes out by
 * itself after a while, or as soon as anything is pressed.
 */
@Injectable({ providedIn: 'root' })
export class PlaceSpotlightService {
  private readonly lit = signal<SpotlitPlace | null>(null);
  private timer: ReturnType<typeof setTimeout> | null = null;

  /** The place lit just now, or null. */
  readonly shown = this.lit.asReadonly();

  /** Lights a place, in place of whichever was lit before. */
  show(place: SpotlitPlace): void {
    this.stopTimer();
    this.lit.set(place);
    this.timer = setTimeout(() => this.clear(), SPOTLIGHT_MS);
  }

  /** Puts the light out. */
  clear(): void {
    this.stopTimer();
    if (this.lit()) this.lit.set(null);
  }

  private stopTimer(): void {
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
