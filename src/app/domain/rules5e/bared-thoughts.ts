import { type Battle, type Beat, type Fighter, fighterOf } from '@axe/domain/rules5e/battle';
import { type BattleGround, feetBetween, type Footing, GROUND, hasLine } from '@axe/domain/rules5e/battle-ground';
import { isUnread } from '@axe/domain/rules5e/closed-minds';
import { stopHolding } from '@axe/domain/rules5e/conditions';

/** The skills one who reads the thoughts of another gets the better of that one by. */
export const READING_HELPS: readonly string[] = ['insight', 'deception', 'intimidation', 'persuasion'];

/** Whether somebody checks one of the skills against another that reading the thoughts of that one helps with (see `BoonGiven.bared`). */
export function readsThoughts(
  battle: Battle,
  fighter: Fighter,
  skill: string | undefined,
  at: string | undefined
): boolean {
  const other = at === undefined ? undefined : fighterOf(battle, at);
  if (!other || skill === undefined || !READING_HELPS.includes(skill)) return false;
  return other.effects.some(
    ({ name, boon, from: by }) =>
      boon?.bared !== undefined && by === fighter.id && !isUnread(battle, other, { by, name })
  );
}

/** Has whoever reads the thoughts of another that has gone too far off for it leave off concentrating on them. */
export function loseThoughts(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) => {
    const lost = one.effects.find(({ boon, from }) => {
      const reader = boon?.bared === undefined ? undefined : fighterOf(battle, from);
      return reader !== undefined && feetBetween(battle.ground.grid, one, reader) > (boon?.bared ?? 0);
    });
    const reader = lost && fighterOf(battle, lost.from);
    return reader ? stopHolding(battle, reader) : [];
  });
}

/** What of a board is left in the way of a thought, by the board it was made of. */
const THICK = new WeakMap<BattleGround['cells'], BattleGround['cells']>();

/**
 * Whether the mind of another is reached from somewhere: past a door and whatever else is thin, but through no wall,
 * which is two feet of stone or more.
 */
export function reachesMind(ground: BattleGround, from: Footing, to: Footing): boolean {
  let cells = THICK.get(ground.cells);
  if (!cells) {
    const inTheWay = GROUND.solid | GROUND.opaque;
    cells = ground.cells.map((cell) =>
      (cell & inTheWay) === inTheWay ? cell : cell & ~(GROUND.opaque | GROUND.sealed)
    );
    THICK.set(ground.cells, cells);
  }
  return hasLine({ ...ground, cells }, from, to);
}
