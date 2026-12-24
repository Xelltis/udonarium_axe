import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { friendsOf, settleBack } from '@axe/domain/rules5e/battle';
import { ETHEREAL, feetBetween, isEthereal } from '@axe/domain/rules5e/battle-ground';
import { crossCircles } from '@axe/domain/rules5e/circle-crossing';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { grant, hurt, letGoAll, partFrom, tellOf } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { throwFor } from '@axe/domain/rules5e/inspired-dice';
import { type Ethereal, roundsOf, type SmallAction } from '@axe/domain/rules5e/rules-data';
import { type Draw } from '@axe/domain/rules5e/rules-dice';
import { catchBy } from '@axe/domain/rules5e/standing-spells';
import { getLoose } from '@axe/domain/rules5e/swallowing';

/** The name of the choosing of a space to come back to from the ethereal plane (see `wayBack`). */
const COMING_BACK: HouseName = 'coming-back';

/** What has somebody on the ethereal plane, and how it is to come back from there, where anything has it there. */
function etherealOn({ effects }: Fighter): (Ethereal & { name: string }) | undefined {
  for (const { name, boon, out } of effects) {
    if (out && boon?.flickers) return { name, returns: boon.flickers.returns };
    if (boon?.ethereal) return { name, ...(boon.ethereal === true ? {} : boon.ethereal) };
  }
  return undefined;
}

/**
 * Has those under what puts them on the ethereal plane go over to it (see `BoonGiven.ethereal`, `BoonGiven.flickers`), and
 * those no longer under any come back from there.
 */
export function settlePlanes(battle: Battle, draw: Draw): Beat[] {
  return battle.fighters.flatMap((one) => {
    const on = etherealOn(one);
    if (!on) return isEthereal(one) ? comeBack(battle, one, draw) : [];
    if (isEthereal(one) || one.gone) return [];
    const { isOver, beats } = crossCircles(battle, one, one, null, draw);
    return [...beats, ...(isOver ? crossOver(battle, one, on) : stayHere(one))];
  });
}

/** Has nothing put somebody on the ethereal plane that a circle holds here (see `crossCircles`). */
function stayHere(one: Fighter): Beat[] {
  flickerBack(one);
  return dropEffects(one, ({ boon }) => boon?.ethereal !== undefined);
}

/**
 * Has somebody go over to the ethereal plane, out of whatever it is inside of: nothing it leaves behind has hold of it any
 * more, nor it of anybody there, and what lasts only as long as two are on the same plane ends (see `partFrom`).
 */
function crossOver(battle: Battle, one: Fighter, on: Ethereal & { name: string }): Beat[] {
  const beats = getLoose(one);
  one.within = ETHEREAL;
  one.crossed = { ...on, from: one.at };
  if ((one.up ?? 0) < 0) one.up = undefined;
  return [...beats, { is: 'crosses', who: one.id, name: on.name }, ...partFrom(battle, one), ...letGoAll(battle)];
}

/**
 * Has somebody come back from the ethereal plane, as what took it there has it (see `Ethereal`): to the spot it is at, or to
 * the one it left; and where that is taken, to the nearest space free, as to the nearest out of a circle it fails to come
 * into (see `crossCircles`). What lies there catches it as one that comes in. Where there is no such space it stays
 * where it is, to come back once it may.
 */
function comeBack(battle: Battle, one: Fighter, draw: Draw): Beat[] {
  const { crossed } = one;
  const { name = '', from = one.at, returns, shunted } = crossed ?? {};
  const beats: Beat[] = [{ is: 'crosses', who: one.id, name, back: true }];
  one.within = undefined;
  one.crossed = undefined;
  const gone = one.at;
  if (returns !== undefined) one.at = from;
  const { isOver, shut, beats: asked } = crossCircles(battle, one, null, one, draw);
  if (!isOver && settleBack(battle, one, shut).length < 1) {
    Object.assign(one, { at: gone, within: ETHEREAL, crossed: { ...crossed, name, from, shut: true } });
    return crossed?.shut ? [] : asked;
  }
  beats.push(...asked);
  const was = one.at;
  const isMoved = !one.gone && !one.dead && settleBack(battle, one).length > 0;
  const way = [gone, one.at];
  if (one.at !== gone) beats.push({ is: 'walk', who: one.id, way, feet: 0, how: isMoved ? 'out' : 'step' });
  if (one.gone || one.dead) return beats;
  const feet = feetBetween(battle.ground.grid, { at: was, span: one.span }, { at: one.at, span: one.span });
  if (shunted && feet > 0) beats.push(...hurt(battle, one, [{ type: 'force', amount: feet * 2 }], { name }, draw));
  if (returns !== undefined && battle.turn === one.id)
    one.spent.opened = [{ name: COMING_BACK, back: { about: was, feet: returns } }];
  return [...beats, ...[...battle.standing].flatMap((standing) => catchBy(battle, standing, one, draw, 'enter'))];
}

/** The step to a space of its own picking one may take as it comes back from the ethereal plane, where it may. */
export function wayBack({ spent }: Fighter): SmallAction | undefined {
  const open = spent.opened?.find(({ back }) => back !== undefined);
  if (!open?.back) return undefined;
  const { name, back } = open;
  return { kind: 'step', name, text: '', free: true, opened: true, distance: back.feet, about: back.about };
}

/**
 * Has one that flickers between the planes roll for it as its turn ends (see `BoonGiven.flickers`): out to the ethereal
 * plane till its next turn begins, or, being there already as it would go, out of what has it do so.
 */
export function flicker(battle: Battle, one: Fighter, draw: Draw): Beat[] {
  const on = one.effects.find(({ boon }) => boon?.flickers !== undefined);
  const asked = on?.boon?.flickers;
  if (!on || !asked || one.dead || one.gone) return [];
  const { die, least } = asked;
  const beats: Beat[] = [];
  const face = throwFor(battle, one, `1d${die}`, on.name, draw, tellOf(beats)).total;
  beats.push({ is: 'flickers', who: one.id, name: on.name, face, die, least });
  if (face < least) return beats;
  if (isEthereal(one)) return [...beats, ...dropEffects(one, (effect) => effect === on)];
  on.out = true;
  return [...beats, ...settlePlanes(battle, draw)];
}

/** Has nothing keep one that flickers between the planes out on the ethereal one any more, as its turn begins. */
export function flickerBack({ effects }: Fighter): void {
  for (const one of effects) one.out = undefined;
}

/**
 * Has a creature go over to the ethereal plane by something it does, or come back from there where it is on that already,
 * with those it brings along. They stay there till something brings them back.
 */
export function cross(battle: Battle, fighter: Fighter, action: SmallAction, along: Fighter[], draw: Draw): Beat[] {
  const isBack = isEthereal(fighter);
  const from = { name: action.name, by: fighter.id, turns: roundsOf({ lasts: null }) };
  return [fighter, ...along].flatMap((one) => {
    if (isBack) return dropEffects(one, ({ boon }) => boon?.ethereal !== undefined);
    return grant(battle, one, { ethereal: true }, from, draw);
  });
}

/** Those a creature brings along over to the ethereal plane or back, of those it is to: willing ones near enough. */
export function broughtAlong(
  battle: Battle,
  fighter: Fighter,
  action: SmallAction,
  whom: readonly string[]
): Fighter[] {
  const { brings = 0, range = 0 } = action;
  const { grid } = battle.ground;
  return friendsOf(battle, fighter)
    .filter((one) => whom.includes(one.id) && feetBetween(grid, fighter, one) <= range)
    .slice(0, brings);
}
