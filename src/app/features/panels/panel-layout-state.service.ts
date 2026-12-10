import { Injectable, signal, type WritableSignal } from '@angular/core';

/**
 * Which arrangement of the windows is being brought back, by its id, from when it is asked for
 * until it stands; null otherwise. `PanelLayoutService` writes it and nothing else does. It is kept
 * apart from that so that what only waits on an arrangement, as the memory of where panels were
 * docked, does not load the arrangements, which come with what keeps and brings them back.
 */
@Injectable({ providedIn: 'root' })
export class PanelLayoutStateService {
  private readonly underWay = signal<string | null>(null);

  /** The arrangement being brought back, by its id, from when it is asked for until it stands; null otherwise. */
  readonly applying = this.underWay.asReadonly();

  /** The signal the bringing back of an arrangement writes, for `PanelLayoutService` alone. */
  applyingSignal(): WritableSignal<string | null> {
    return this.underWay;
  }
}
