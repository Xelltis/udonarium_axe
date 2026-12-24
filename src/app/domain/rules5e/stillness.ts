import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { canSee, outdoesQuiet, stillnessOf } from '@axe/domain/rules5e/conditions';

/**
 * Has a creature that goes unnoticed for keeping still (see `CreatureTrait.unnoticed`) not do so any more, having moved
 * or done something: by the older rules to anybody, by the newer to those who see it.
 */
export function stir(battle: Battle, fighter: Fighter): void {
  if (stillnessOf(fighter) === undefined) return;
  if (battle.edition === '5.1') {
    fighter.stirred = true;
    return;
  }
  const moving = { ...fighter, stirred: true };
  const watching = [...battle.fighters, ...(battle.about ?? [])].filter(
    (one) => one.id !== fighter.id && !one.dead && canSee(battle, one, moving)
  );
  notedBy(fighter, watching);
}

/** Whether a check to look about finds out a creature that goes unseen, for hiding or for keeping still. */
export function isFoundBy(battle: Battle, { id }: Fighter, foe: Fighter, noticed: number): boolean {
  const takes = foe.noticedBy?.includes(id) ? undefined : stillnessOf(foe);
  if (takes !== undefined && (takes === 'always' || noticed < takes)) return false;
  return foe.hidden === undefined || outdoesQuiet(battle, noticed, foe.hidden);
}

/** Has a creature that went unseen be found out by a fighter, who tells its side of it. */
export function findOut(battle: Battle, { side }: Fighter, foe: Fighter): void {
  foe.hidden = undefined;
  if (stillnessOf(foe) !== undefined)
    notedBy(
      foe,
      battle.fighters.filter((one) => one.side === side)
    );
}

function notedBy(fighter: Fighter, by: readonly Fighter[]): void {
  const known = fighter.noticedBy ?? [];
  const more = by.flatMap(({ id }) => (known.includes(id) ? [] : [id]));
  if (more.length > 0) fighter.noticedBy = [...known, ...more];
}
