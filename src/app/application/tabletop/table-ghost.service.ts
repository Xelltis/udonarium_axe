import { Injectable, signal } from '@angular/core';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';

const NONE: readonly TableWorldModel[] = [];

/**
 * What is about to be set down on the table in view, drawn faint where it would stand for this seat alone: nothing
 * of it is on the table, and nobody else is told of it.
 */
@Injectable({ providedIn: 'root' })
export class TableGhostService {
  private readonly held = signal<readonly TableWorldModel[]>(NONE);

  /** The models drawn faint now. */
  readonly models = this.held.asReadonly();

  /** Draws these in place of those before; none with an empty list. */
  show(models: readonly TableWorldModel[]): void {
    this.held.set(models.length > 0 ? models : NONE);
  }
}
