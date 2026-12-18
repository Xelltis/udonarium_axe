import { Injectable, signal } from '@angular/core';

/** What something taken up is likely to come to on one it may be turned on. */
export interface TurnAim {
  /** In a word or two, for beside a face; empty where there is nothing to say. */
  readonly short: string;
  /** In whole lines. */
  readonly told: readonly string[];
  /** Whether going about it gives somebody a blow at whoever does. */
  readonly isDaring: boolean;
  /** Whether it has been picked out already, where several are to be picked out. */
  readonly isPicked: boolean;
}

/** Something taken up in a turn and waiting for whom to turn it on. */
export interface TurnAiming {
  /** Whom it may be turned on, by the identifier of the piece. */
  readonly targets: ReadonlyMap<string, TurnAim>;
  /** Presses one of them, as a press on the piece does. */
  press(identifier: string): void;
  /** Points at one of them, or at nobody. */
  point(identifier: string | null): void;
}

/**
 * What whoever plays a turn is choosing somebody for, for the turn order to show over the faces and to be
 * answered from there. Whatever plays the turn puts it here, and takes it back. The turn order in its turn
 * puts here whose faces it shows, so that whoever has none may be chosen somewhere else.
 */
@Injectable({ providedIn: 'root' })
export class TurnAimService {
  private readonly held = signal<TurnAiming | null>(null);
  /** What somebody is being chosen for now, or null for nothing. */
  readonly aiming = this.held.asReadonly();

  private readonly shown = signal<ReadonlySet<string>>(new Set(), { equal: isSameSet });
  /** Those whose faces stand in the turn order on this screen, by the identifiers of their pieces. */
  readonly faces = this.shown.asReadonly();

  set(aiming: TurnAiming | null): void {
    this.held.set(aiming);
  }

  showFaces(identifiers: readonly string[]): void {
    this.shown.set(new Set(identifiers));
  }
}

function isSameSet(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  return a.size === b.size && [...a].every((one) => b.has(one));
}
