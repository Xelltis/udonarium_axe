import { Injectable, signal, untracked } from '@angular/core';
import { type HeldPlace, heldPlaceOf, standingAt } from '@axe/domain/tabletop/held-place';
import type { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

/**
 * The pieces a hand has taken up and is carrying about, each held to where it stood as it was taken
 * up for whatever reads the table by where its pieces stand: the sight and the lights.
 *
 * A piece carried over a closed door would otherwise look past it, and a piece carried back again
 * would have shown what lies there without having gone. Only the place is held: the piece itself is
 * drawn under the hand all the while. Letting it go reads the table again from where it was put down.
 */
@Injectable({ providedIn: 'root' })
export class HeldPlacesService {
  private readonly places = signal<ReadonlyMap<string, HeldPlace>>(new Map());
  private readonly standIns = new Map<string, TabletopObject>();
  private readonly lettings = signal(0);

  /** The pieces held, by identifier, with where each is held to. */
  readonly held = this.places.asReadonly();

  /** Holds a piece to where it stands now, unless it is held already. */
  hold(piece: TabletopObject): void {
    if (this.places().has(piece.identifier)) return;
    this.places.update((places) => new Map(places).set(piece.identifier, heldPlaceOf(piece)));
  }

  /** Lets a piece go, to be read where it stands again. */
  letGo(identifier: string): void {
    if (!this.places().has(identifier)) return;
    this.places.update((places) => {
      const left = new Map(places);
      left.delete(identifier);
      return left;
    });
    this.standIns.delete(identifier);
    this.lettings.update((count) => count + 1);
  }

  /**
   * Holds just these pieces: those not held yet to where they stand now, the rest as they were held,
   * and lets every other go.
   */
  holdOnly(pieces: readonly TabletopObject[]): void {
    const kept = new Set(pieces.map(({ identifier }) => identifier));
    const places = this.places();
    const isSame = places.size === kept.size && [...kept].every((identifier) => places.has(identifier));
    if (isSame) return;
    const next = new Map<string, HeldPlace>();
    for (const piece of pieces) next.set(piece.identifier, places.get(piece.identifier) ?? heldPlaceOf(piece));
    for (const identifier of this.standIns.keys()) if (!kept.has(identifier)) this.standIns.delete(identifier);
    const letsGo = [...places.keys()].some((identifier) => !kept.has(identifier));
    this.places.set(next);
    if (letsGo) this.lettings.update((count) => count + 1);
  }

  /**
   * The piece as it is read for the sight and the lights: where it is held to while it is held. The
   * same stand-in is handed back for as long as the piece is held, so what is kept by the piece read
   * through it is kept once.
   *
   * Read in a signal's reckoning, it is read again as a piece is let go of, and not as one is taken up:
   * it is held where it stands then, and reads the same.
   */
  asSeen<T extends TabletopObject>(piece: T): T {
    this.lettings();
    const place = untracked(this.places).get(piece.identifier);
    if (!place) return piece;
    const known = this.standIns.get(piece.identifier);
    if (known && Object.getPrototypeOf(known) === piece) return known as T;
    const standIn = standingAt(piece, place);
    this.standIns.set(piece.identifier, standIn);
    return standIn;
  }
}
