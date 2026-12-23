import type { Battle, CastInTurn, Fighter } from '@axe/domain/rules5e/battle';
import type { Spell } from '@axe/domain/rules5e/rules-data';

/** A spell about to be cast, and whether that takes a slot. */
type CastNext = CastInTurn & Pick<Spell, 'notSpell'> & { slot?: boolean };

/**
 * Whether one may cast a spell in its own turn beside those it has cast in it. By the newer rules only one spell a turn
 * is cast with a slot, and none of the first level or higher beside one that was bent to be cast as a bonus action,
 * whatever the level of that and whichever comes first. By the older ones a spell cast as a bonus action has none
 * beside it but cantrips that take an action. In a turn of somebody else nothing keeps it from any.
 */
export function mayCastBeside({ edition, turn }: Battle, { id, spent }: Fighter, next: CastNext): boolean {
  if (turn !== id || next.notSpell) return true;
  const casts = spent.casts ?? [];
  if (edition === '5.1') {
    const isPlain = (one: CastInTurn): boolean => one.level === 0 && one.as === 'action';
    if (next.as === 'bonus') return casts.every(isPlain);
    return isPlain(next) || casts.every(({ as }) => as !== 'bonus');
  }
  if (next.slot && spent.slot) return false;
  if (next.quickened) return casts.every(({ level }) => level < 1);
  return next.level < 1 || casts.every(({ quickened }) => !quickened);
}

/** Notes a spell somebody casts in its own turn, for what may be cast beside it. */
export function noteCast({ turn }: Battle, { id, spent }: Fighter, cast: CastInTurn): void {
  if (turn === id) (spent.casts ??= []).push(cast);
}
