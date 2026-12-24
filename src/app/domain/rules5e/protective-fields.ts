import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { canReact, foesOf, isUp, takeReaction } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { canSee, stopHolding, traitOf } from '@axe/domain/rules5e/conditions';
import type { HitEffect } from '@axe/domain/rules5e/rules-data';
import { averageOf } from '@axe/domain/rules5e/rules-dice';
import { isAllIn } from '@axe/domain/rules5e/shells';
import { isSealedOff, shutIn } from '@axe/domain/rules5e/shutting';

/** How near somebody has to be to whoever holds the shield to be kept by it, in feet, and how long that lasts at most. */
const BESIDE = 5;
const ROUNDS = 10;
/** How far out of the space of whoever puts it up a field reaches, in cells. */
const ABOUT = 1;
/** The share of all that is left to one that has the shield put up for them by a keeper left to itself. */
const DIRE = 0.4;

/** What somebody has a field put up against: who does it, what that is, and what it would deal on the average. */
export interface Assault {
  readonly by: Fighter;
  readonly name: string;
  readonly harm: number;
  readonly is: 'aimed' | 'engulfs';
}

/** Who a field keeps that has just been put up, with the telling of that. */
export interface FieldRaised {
  readonly isKept: (one: Fighter) => boolean;
  readonly beats: Beat[];
}

/** What an effect deals at the first go on the average, but for what it deals in place of that. */
export function harmOnAverage({ damage = [] }: HitEffect = {}): number {
  return damage.reduce((sum, { dice, instead }) => sum + (instead ? 0 : averageOf(dice)), 0);
}

/**
 * Has whoever holds a shield that puts a field up do so, with their reaction, as they or one of their side beside them,
 * whom they see, are attacked or caught in an area: whoever is all inside of it then is out of reach of that, and nothing
 * goes in or out of it for as long as its keeper concentrates on it. Nothing where nobody does. One left to itself does so
 * against what would take much of what is left to one it keeps, but not to let go of a spell for it.
 */
export function raisedAgainst(
  battle: Battle,
  those: readonly Fighter[],
  { by, name, harm, is }: Assault
): FieldRaised | null {
  const { grid } = battle.ground;
  for (const keeper of battle.fighters) {
    const trait = traitOf(keeper, 'raisesField');
    if (!trait || !canReact(keeper) || (keeper.used[trait.name] ?? 0) > 0) continue;
    const isBeside = (one: Fighter): boolean =>
      one === keeper ||
      (one.side === keeper.side && feetBetween(grid, keeper, one) <= BESIDE && canSee(battle, keeper, one));
    const beside = those.filter((one) => one !== by && isBeside(one));
    if (beside.length < 1) continue;
    const about = { is, who: by.id, at: beside[0].id, name } as const;
    const option = { id: trait.name, name: trait.name, reaction: true };
    const isDire = (): boolean =>
      by.side !== keeper.side && !keeper.holding && beside.some((one) => harm >= DIRE * (one.hp + one.tempHp));
    if (decides(battle, keeper, about, option, isDire)) return raise(battle, keeper, trait.name);
  }
  return null;
}

/** Has a keeper put the field of its shield up about itself, which it concentrates on from then on. */
function raise(battle: Battle, keeper: Fighter, name: string): FieldRaised | null {
  const spell = battle.spellOf(name);
  if (!spell?.shell) return null;
  takeReaction(keeper);
  keeper.used[name] = 1;
  const told: Beat = { is: 'use', who: keeper.id, name, as: 'reaction', targets: [keeper.id] };
  const beats: Beat[] = [told, ...stopHolding(battle, keeper)];
  keeper.holding = name;
  const feet = (keeper.span + 2 * ABOUT) * FEET_A_CELL;
  const left: StandingSpell = {
    spell: name,
    from: keeper.id,
    level: 1,
    dc: 0,
    bonus: 0,
    plus: 0,
    turns: ROUNDS,
    castAt: keeper.at,
    held: true,
  };
  beats.push(...shutIn(battle, keeper, { ...spell, shell: { ...spell.shell, feet } }, left, keeper.at));
  const shell = battle.standing.find((one) => one.spell === name && one.from === keeper.id)?.shell;
  return { isKept: (one) => shell !== undefined && isAllIn(battle.ground.grid.cols, shell, one), beats };
}

/** Whether a keeper left to itself lets the field it has up go as its turn comes: with no foe up inside of it. */
export function letsFieldGo(battle: Battle, keeper: Fighter): boolean {
  if (keeper.holding === undefined || traitOf(keeper, 'raisesField')?.name !== keeper.holding) return false;
  return !foesOf(battle, keeper).some((foe) => isUp(foe) && !isSealedOff(battle, keeper, foe));
}
