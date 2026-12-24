import { inject, Injectable, Injector, signal } from '@angular/core';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';

/** The key the name of a kind of creature is translated by. */
export function creatureTypeKey(type: CreatureType): string {
  return `feature.dungeonRun.rules.creatureType.${type}`;
}

/**
 * The kinds of creature the monsters of the rules are of, by what a piece is by the rules
 * (`GameCharacter.rulesKey`), for whatever draws a piece to tell of it. The rules are read only once a
 * piece of them is asked of, and what reads them is fetched only then, so that a room on no adventure
 * takes on nothing of them.
 */
@Injectable({ providedIn: 'root' })
export class CreatureTypesService {
  private readonly injector = inject(Injector);
  private readonly known = signal<ReadonlyMap<string, CreatureType>>(new Map());
  /** The editions read or being read, by the part of a key that names one. */
  private readonly asked = new Set<string>();

  /**
   * The kind of creature a monster of the rules is, by what a piece is by the rules: null for a piece that
   * is no monster of the rules, and until the rules are read. What is settled of one of a creature is nothing to its
   * kind. Read inside a computed, it follows them.
   */
  typeOf(rulesKey: string): CreatureType | null {
    const [edition, creature] = rulesKey.split('/', 2);
    const type = this.known().get([edition, creature].join('/'));
    if (type) return type;
    if (edition && !this.asked.has(edition)) {
      this.asked.add(edition);
      void this.read(edition);
    }
    return null;
  }

  private async read(edition: string): Promise<void> {
    try {
      const { creatureTypesOf } = await trackLazyLoad(import('@axe/application/adventure/creature-types-read'));
      const types = await creatureTypesOf(this.injector, edition);
      if (types.size > 0) this.known.update((known) => new Map([...known, ...types]));
    } catch {
      this.asked.delete(edition);
    }
  }
}
