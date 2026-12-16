import { inject, Injectable, signal } from '@angular/core';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';

/** A thing that can be put on the table at a point: what it is called, its mark, and how it is made there. */
export interface PlacingThing {
  readonly id: string;
  readonly icon: string;
  readonly name: string;
  readonly make: (position: PointerCoordinate) => void;
  /** Where the table puts it, behind it or beside it, for a thing that does not stand at the point it is made at. */
  readonly standsByItself?: 'behind' | 'beside';
}

/** How somebody took a thing up to place it, which decides where the next step is offered. */
export type PlacingBy = 'pointer' | 'keyboard';

/**
 * Putting a thing on the table from somewhere other than the table's own menu.
 *
 * A thing is either dropped on the table at once, or held ready and put down by the next press on
 * the table. Either way it is made at the point of the table under that place on the screen, read
 * the way the table's right-click menu reads the point it was opened at, so a thing placed from
 * here stands where one made from that menu would.
 */
@Injectable({ providedIn: 'root' })
export class PlacingService {
  private readonly tablePick = inject(TablePickService);

  private readonly held = signal<PlacingThing | null>(null);
  private readonly heldBy = signal<PlacingBy>('pointer');
  private readonly sheetAsked = signal(0);

  /** The thing held ready to be put down by the next press on the table, or null. */
  readonly armed = this.held.asReadonly();

  /** How the thing held ready was taken up. */
  readonly armedBy = this.heldBy.asReadonly();

  /** Counts each time the list of things to place is asked for on a screen that keeps it in a sheet. */
  readonly sheetRequests = this.sheetAsked.asReadonly();

  /** Holds a thing ready, in place of whatever was held before; the same thing again lets it go. */
  arm(thing: PlacingThing, by: PlacingBy = 'pointer'): void {
    if (this.held()?.id === thing.id) {
      this.disarm();
      return;
    }
    this.heldBy.set(by);
    this.held.set(thing);
  }

  /** Lets go of the thing held ready, placing nothing. */
  disarm(): void {
    this.held.set(null);
  }

  /** Makes a thing at the point of the table under a place on the screen. */
  place(thing: PlacingThing, pageX: number, pageY: number): void {
    thing.make(this.tablePick.landingAt(pageX, pageY));
  }

  /** Puts the thing held ready down under a place on the screen, and lets go of it. */
  putDown(pageX: number, pageY: number): void {
    const thing = this.held();
    if (!thing) return;
    this.disarm();
    this.place(thing, pageX, pageY);
  }

  /** Asks for the list of things to place, on a screen that keeps it in a sheet. */
  askForSheet(): void {
    this.sheetAsked.update((count) => count + 1);
  }
}
