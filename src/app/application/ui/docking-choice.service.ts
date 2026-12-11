import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';

/** What this browser writes down once it has turned docking off; nothing at all while it docks. */
const DOCKING_OFF = 'off';

/**
 * Whether this browser docks panels and tools at the edges of the screen at all.
 *
 * It is this browser's choice, on until it is turned off, and only the turning off is written down,
 * so what cannot be read back docks as before. Turned off, nothing docks however it is carried or
 * asked for, and what stood docked floats again; turned on, what stood docked goes back to its edge
 * (see `PanelDockService.allowed`, which reads it).
 */
@Injectable({ providedIn: 'root' })
export class DockingChoiceService {
  /** Whether this browser docks panels and tools. */
  readonly chosen = signal(readLocal(STORAGE_KEYS.docking) !== DOCKING_OFF);

  /** Turns docking on or off, and keeps the choice in this browser. */
  set(chosen: boolean): void {
    this.chosen.set(chosen);
    writeLocal(STORAGE_KEYS.docking, chosen ? null : DOCKING_OFF);
  }

  /** Turns docking the other way, and keeps the choice in this browser. */
  toggle(): void {
    this.set(!this.chosen());
  }
}
