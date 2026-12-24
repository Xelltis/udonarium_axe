import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, fighterOf } from '@axe/domain/rules5e/battle';
import { crowBetween, FEET_A_CELL, feetBetween, type Footing, wayTo } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import type { Use } from '@axe/domain/rules5e/blows';
import { wayAway } from '@axe/domain/rules5e/bolting';
import { harmLying } from '@axe/domain/rules5e/compelled';
import { dropEffects, endSaved, feetLeft, hasCondition, speedOf } from '@axe/domain/rules5e/conditions';
import { dropHeld } from '@axe/domain/rules5e/dropped-weapons';
import { bring } from '@axe/domain/rules5e/harm';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { goOffTalked } from '@axe/domain/rules5e/talked-into';
import { doPlain, perform, usesOf } from '@axe/domain/rules5e/uses';
import { reachFor, walk } from '@axe/domain/rules5e/walking';

/** What comes of a word one is commanded with: what is told of it, and whether the turn is over with it. */
export interface Obeyed {
  beats: Beat[];
  isOver: boolean;
}

/** What following a word comes to: nothing where it cannot be followed. */
type Followed = Obeyed | null;

/**
 * Has one a spell commands follow the word of it as its turn starts (see `Command`): it comes toward whoever spoke it
 * by the shortest way, its turn over where it comes to within five feet of them; it drops whatever it holds, or
 * falls prone, and its turn is over; it spends the whole turn getting away from them, as fast as it can; or it does
 * nothing at all. By the older rules the spell ends on one that cannot follow the word, its turn its own; by the newer
 * that turn is over but for one told to come, which goes on with it. One talked into leaving gets away on each of its
 * turns till it is out of sight, and is gone then; one talked into fighting no more looks after itself alone.
 */
export function obey(battle: Battle, fighter: Fighter, draw: Draw): Obeyed {
  const on = fighter.effects.find((one) => one.boon?.obeys);
  const word = on?.boon?.obeys;
  if (!on || !word || !canAct(fighter)) return { beats: [], isOver: false };
  const told = { is: 'obey', who: fighter.id, from: on.from, name: on.name, word } as const;
  const followed = follow(battle, fighter, on, draw);
  if (!followed && battle.edition === '5.1') {
    const same = (one: EffectOn): boolean => one.name === on.name && one.from === on.from;
    return { beats: [{ ...told, lost: true }, ...dropEffects(fighter, same)], isOver: false };
  }
  const { beats, isOver } = followed ?? { beats: [], isOver: word !== 'approach' };
  if (isOver) fighter.spent = { ...fighter.spent, action: true, bonus: true, feet: 10000 };
  return { beats: [told, ...beats], isOver };
}

/** Follows the word of what commands a fighter, or nothing where it cannot. */
function follow(battle: Battle, fighter: Fighter, on: EffectOn, draw: Draw): Followed {
  const caller = fighterOf(battle, on.from);
  switch (on.boon?.obeys) {
    case 'approach': {
      const to = on.spot === undefined ? caller : { at: on.spot, span: 1 };
      return to ? comeTo(battle, fighter, to, draw) : null;
    }
    case 'drop': {
      const beats = dropHeld(battle, fighter);
      return beats.length > 0 ? { beats, isOver: true } : null;
    }
    case 'flee':
      return caller ? getAway(battle, fighter, caller, draw) : null;
    case 'leave': {
      const away = caller ? getAway(battle, fighter, caller, draw) : null;
      const beats = away?.beats ?? doPlain(battle, fighter, 'dodge', 'action', draw);
      return { beats: [...beats, ...goOffTalked(battle, fighter, on)], isOver: true };
    }
    case 'desist':
      return { beats: doPlain(battle, fighter, 'dodge', 'action', draw), isOver: true };
    case 'grovel': {
      const beats = bring(battle, fighter, { is: 'prone' }, { name: on.name, by: on.from });
      return hasCondition(fighter, 'prone') ? { beats, isOver: true } : null;
    }
    default:
      return { beats: [], isOver: true };
  }
}

/** Walks a fighter toward another by the shortest way there is, as far as its feet take it. */
function comeTo(battle: Battle, fighter: Fighter, caller: Footing, draw: Draw): Followed {
  const { up: aim = 0 } = caller;
  const way = wayNear(battle, fighter, caller, aim);
  const feet = feetLeft(battle, fighter);
  if (!way || feet < FEET_A_CELL) return null;
  const beats = walk(battle, fighter, way, feet, draw, { aim });
  return { beats, isOver: feetBetween(battle.ground.grid, fighter, caller) <= FEET_A_CELL };
}

/**
 * The shortest way to as near another, or a place, as a fighter comes, or nothing where it comes no nearer: up in the air
 * to be so high up there, where it goes through that.
 */
export function wayNear(battle: Battle, fighter: Fighter, other: Footing, aim?: number): number[] | undefined {
  const { grid } = battle.ground;
  const reach = reachFor(battle, fighter, Infinity, 0, false, { aim });
  const spot = (cell: number) => ({ at: cell, span: fighter.span, up: reach.up(cell) });
  const off = (cell: number): number => Math.max(FEET_A_CELL, feetBetween(grid, spot(cell), other));
  const crow = (cell: number): number => crowBetween(grid, spot(cell), other);
  const isNearer = (cell: number, than: number): boolean =>
    (off(cell) - off(than) || reach.feet[cell] - reach.feet[than] || crow(cell) - crow(than)) < 0;
  let best = fighter.at;
  for (let cell = 0; cell < reach.feet.length; cell++) {
    if (reach.feet[cell] < Infinity && reach.stops(cell) && isNearer(cell, best)) best = cell;
  }
  return best === fighter.at && reach.up(best) === (fighter.up ?? 0) ? undefined : wayTo(reach, best);
}

/**
 * Has one drawn to another come to it as its turn starts (see `ConditionGiven.draws`): as far as its feet take it by
 * the shortest way, whatever blows it draws, till it is within five feet. It rolls its save again before it goes into
 * harm, and stops as soon as nothing draws it any more.
 */
export function beDrawn(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const on = fighter.effects.find((one) => one.draws);
  const source = on && fighterOf(battle, on.from);
  if (!on?.draws || !source || source.gone) return [];
  const feet = feetLeft(battle, fighter);
  if (feet < FEET_A_CELL) return [];
  const { up: aim = 0 } = source;
  const way = wayNear(battle, fighter, source, aim);
  if (!way) return [];
  const { name, from, draws } = on;
  const harms = harmLying(battle, fighter);
  const before = (next: number): { beats: Beat[]; ends: boolean } | undefined => {
    if (!fighter.effects.includes(on)) return { beats: [], ends: true };
    if (!harms(next) || harms(fighter.at)) return undefined;
    const save = rollSave(battle, fighter, draws.ability, draws.dc, { name, by: from, brings: ['charmed'] }, draw);
    const over = save.made ? endSaved(fighter, (one) => one === on) : [];
    return { beats: [save.beat, ...over], ends: save.made };
  };
  return [{ is: 'drawn', who: fighter.id, from, name }, ...walk(battle, fighter, way, feet, draw, { before, aim })];
}

/**
 * Has a fighter get as far from another as it can in its turn, dashing with its action, and with its bonus action as
 * well where it may.
 */
function getAway(battle: Battle, fighter: Fighter, caller: Fighter, draw: Draw): Followed {
  const runs = (use: Use): boolean => use.action.kind === 'move';
  const more = usesOf(battle, fighter, 'bonus').find(runs);
  const speed = speedOf(battle, fighter);
  const further = more?.action.kind === 'move' ? (more.action.feet ?? Math.floor(speed * (more.action.move ?? 1))) : 0;
  const feet = feetLeft(battle, fighter) + (fighter.spent.action ? 0 : speed) + further;
  const way = wayAway(battle, fighter, caller, feet, true);
  if (!way) return null;
  const beats = [
    ...doPlain(battle, fighter, 'dash', 'action', draw),
    ...(more ? perform(battle, fighter, more, {}, draw) : []),
  ];
  return { beats: [...beats, ...walk(battle, fighter, way, feet, draw)], isOver: true };
}

/**
 * Has one that wavers for what a spell laid on it roll its save as its turn starts (see `BoonGiven.wavers`), and lose
 * its action where it fails: doing nothing with it, or taking the Dodge action.
 */
export function waver(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const on = fighter.effects.find((one) => one.boon?.wavers && one.dc !== undefined);
  const does = on?.boon?.wavers;
  if (!on || !does || on.dc === undefined || !canAct(fighter) || fighter.spent.action) return [];
  const save = rollSave(battle, fighter, 'wis', on.dc, { name: on.name, by: on.from, spell: true }, draw);
  if (save.made) return [save.beat];
  const beats: Beat[] = [save.beat, { is: 'waver', who: fighter.id, name: on.name, does }];
  if (does === 'dodge') return [...beats, ...doPlain(battle, fighter, 'dodge', 'action', draw)];
  fighter.spent.action = true;
  return beats;
}
