import { Injectable, signal } from '@angular/core';

/**
 * Whether this reader is pointing out on the table whom or where something is meant for. While they are,
 * what they pass over is being chosen rather than looked into or taken hold of, so that nothing on the
 * table opens its details or brings out its handles.
 */
@Injectable({ providedIn: 'root' })
export class TableAimService {
  private readonly aiming = signal(false);
  readonly isAiming = this.aiming.asReadonly();

  set(isAiming: boolean): void {
    this.aiming.set(isAiming);
  }
}
