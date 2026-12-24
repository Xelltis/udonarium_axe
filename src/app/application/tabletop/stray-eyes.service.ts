import { Injectable, signal } from '@angular/core';
import type { StrayEye } from '@axe/domain/tabletop/vision-scene/stray-eyes';

function areSame(a: readonly StrayEye[], b: readonly StrayEye[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The eyes off by themselves on the table in view that the sight is worked out with (see `withStrayEyes`). */
@Injectable({ providedIn: 'root' })
export class StrayEyesService {
  private readonly kept = signal<readonly StrayEye[]>([], { equal: areSame });
  readonly eyes = this.kept.asReadonly();

  /** Has just these eyes be on the table. */
  put(eyes: readonly StrayEye[]): void {
    this.kept.set(eyes);
  }
}
