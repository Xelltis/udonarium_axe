import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { caughtIn } from '@axe/domain/rules5e/blows';
import { askSaves, kindsOf } from '@axe/domain/rules5e/harm';
import type { AttackAction, EffectArea } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** How wide the line is that a weapon flies along as a bolt, in feet. */
const WIDE = 5;

/** The line a weapon somebody hurls flies along as a bolt to where it is hurled, and whom it asks its save there. */
export interface BoltFlown {
  readonly area: EffectArea;
  readonly cells: readonly number[];
  readonly caught: Fighter[];
}

/**
 * The line a weapon would fly along as a bolt from whoever hurls it to a creature or to where a thing is (see
 * `AttackAction.bolts`), with all of those in it that it asks its save: not the one at the end of it, but where the
 * bolt takes the place of the attack on that one.
 */
export function boltTo(
  battle: Battle,
  source: Fighter,
  bolts: NonNullable<AttackAction['bolts']>,
  to: Footing
): BoltFlown {
  const area: EffectArea = { shape: 'line', size: feetBetween(battle.ground.grid, source, to), width: WIDE };
  const { cells, caught } = caughtIn(battle, source, area, to.at, bolts, false);
  const struck = bolts.forgoes ? battle.fighters.filter((one) => one === to) : [];
  const others = caught.filter((one) => one !== to);
  return { area, cells, caught: [...struck, ...others].filter(({ stilled }) => !stilled) };
}

/** Has what a weapon does along the line it is hurled along as a bolt come of it, where it does anything of the sort. */
export function hurlBolt(
  battle: Battle,
  attacker: Fighter,
  { name, bolts }: AttackAction,
  to: Footing,
  draw: Draw
): Beat[] {
  if (!bolts) return [];
  const { area, cells, caught } = boltTo(battle, attacker, bolts, to);
  const as = battle.turn === attacker.id ? 'action' : 'reaction';
  const targets = caught.map(({ id }) => id);
  return [
    { is: 'use', who: attacker.id, name, as, targets, area, aim: to.at, cells: [...cells], types: kindsOf(bolts.fail) },
    ...askSaves(battle, attacker, caught, bolts, { name, origin: attacker }, draw),
  ];
}
