import { computed, Injectable, signal } from '@angular/core';
import type { TableWorldSpellWall } from '@axe/domain/tabletop/world/spell-walls';

/**
 * What {@link SpellWallsService.all} answers while no wall stands, the same each time so that nothing is drawn anew.
 */
const NONE: readonly TableWorldSpellWall[] = [];

/**
 * The walls of magic standing on the table in view, told by whatever knows of them, as the adventure going on, for the
 * table to draw: those of each teller under a name of its own, told anew all at once.
 */
@Injectable({ providedIn: 'root' })
export class SpellWallsService {
  private readonly told = signal<ReadonlyMap<string, readonly TableWorldSpellWall[]>>(new Map());

  /** Every wall standing now. */
  readonly all = computed<readonly TableWorldSpellWall[]>(() => {
    const walls = [...this.told().values()].flat();
    return walls.length > 0 ? walls : NONE;
  });

  /** Has these walls stand in place of those the same teller had stand before; none takes them all away. */
  stand(by: string, walls: readonly TableWorldSpellWall[]): void {
    const were = this.told().get(by);
    if (walls === were || (walls.length < 1 && !were)) return;
    this.told.update((told) => {
      const next = new Map(told);
      if (walls.length > 0) next.set(by, walls);
      else next.delete(by);
      return next;
    });
  }
}
