import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';

/** The party the heroes of an adventure are in, by its identifier. */
export function heroesOf(run: DungeonRun): string {
  return `${run.identifier}_heroes`;
}

/** The party the foes of an adventure are in, by its identifier. */
export function foesOf(run: DungeonRun): string {
  return `${run.identifier}_foes`;
}
