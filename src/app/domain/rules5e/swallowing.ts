import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, fighterOf, hasBoon, settleBack } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, isInside } from '@axe/domain/rules5e/battle-ground';
import { dropEffects, feetLeft, isChained, isProofAgainst, letGo } from '@axe/domain/rules5e/conditions';
import type { SaveAsked, Swallowing } from '@axe/domain/rules5e/rules-data';
import { CREATURE_SIZES } from '@axe/domain/rules5e/rules-data';
import { placeOf, toldMoved } from '@axe/domain/rules5e/trails';

/** What lies on somebody for being inside of a creature, by that one's id (see `EffectOn.swallowed`). */
type Swallowed = EffectOn & { swallowed: Swallowing };

function isSwallowed(one: EffectOn): one is Swallowed {
  return one.swallowed !== undefined;
}

/** What keeps somebody inside of a creature, for one that is inside of any. */
export function swallowedOn({ within, effects }: Fighter): Swallowed | undefined {
  return within === undefined ? undefined : effects.filter(isSwallowed).find(({ from }) => from === within);
}

/** Those a creature has inside of it, the dead among them. */
export function heldInside(battle: Battle, holder: Fighter): Fighter[] {
  return battle.fighters.filter(({ within }) => within === holder.id);
}

/** How much of the room inside of whoever swallows them somebody takes up, of as many as there may be in it. */
function roomOf({ creature: { size } }: Fighter, { large }: Swallowing): number {
  return large !== undefined && CREATURE_SIZES.indexOf(size) >= CREATURE_SIZES.indexOf('large') ? large : 1;
}

/** Whether a creature has room inside for somebody besides those it has in there already. */
export function hasRoomFor(battle: Battle, by: Fighter, target: Fighter, asked: Swallowing): boolean {
  const taken = heldInside(battle, by).reduce((sum, one) => sum + roomOf(one, asked), 0);
  return taken + roomOf(target, asked) <= (asked.most ?? Infinity);
}

/** What a creature takes those inside of it who come into its space, by the name of it (see `CreatureTrait.takesIn`). */
export function takingInOf({ creature }: Fighter): { name: string; asks: SaveAsked; swallows: Swallowing } | undefined {
  const name = creature.traits?.find(({ takesIn }) => takesIn !== undefined)?.takesIn;
  const does = name === undefined ? undefined : creature.actions?.find((one) => one.name === name);
  const asks = does?.kind === 'goes' ? does.goes?.tramples?.asks : undefined;
  const swallows = asks?.fail?.swallows;
  return name !== undefined && asks && swallows ? { name, asks, swallows } : undefined;
}

/** Whether a creature takes somebody inside of it by something it does (see `Swallowing`). */
export function mayTakeIn(battle: Battle, by: Fighter, target: Fighter, asked: Swallowing): boolean {
  const { noLarger, ifHeld } = asked;
  if (noLarger && CREATURE_SIZES.indexOf(target.creature.size) > CREATURE_SIZES.indexOf(noLarger)) return false;
  if (ifHeld && !target.effects.some((one) => one.condition === 'grappled' && one.from === by.id)) return false;
  return by.within !== target.id && hasRoomFor(battle, by, target, asked);
}

/**
 * Has a creature take somebody inside of it, where it may (see {@link mayTakeIn}): out of its grip and out of that of
 * everybody else, with nothing outside coming at it any more (see `Footing.within`), under what it is to be in there.
 */
export function swallow(battle: Battle, by: Fighter, target: Fighter, asked: Swallowing, name: string): Beat[] {
  if (!mayTakeIn(battle, by, target, asked)) return [];
  const { gives, conditions = [], escape, escapes } = asked;
  const beats: Beat[] = [
    { is: 'swallowed', who: target.id, by: by.id, name, ...(asked.clear ? { clear: true as const } : {}) },
    ...dropEffects(target, (one) => one.condition === 'grappled' && one.from === by.id),
    ...dropEffects(by, (one) => one.condition === 'grappled' && one.from === target.id),
  ];
  target.within = by.id;
  target.hidden = undefined;
  target.effects.push({
    name,
    from: by.id,
    swallowed: asked,
    boon: { ...gives, conditions: conditions.filter((is) => !isProofAgainst(battle, target, is, by.id)) },
    ...(battle.turn === by.id ? { fresh: true } : {}),
    ...(escape === undefined ? {} : { escape }),
    ...(escapes ? { escapes } : {}),
  });
  beats.push(...carryInside(battle));
  for (const one of battle.fighters) if (!one.dead && !one.gone) beats.push(...letGo(battle, one));
  return beats;
}

/** Keeps those inside of creatures where these are, with their pieces on theirs. */
export function carryInside(battle: Battle): Beat[] {
  const { cols } = battle.ground.grid;
  return battle.fighters.flatMap((one): Beat[] => {
    const holder = isInside(one) ? fighterOf(battle, one.within ?? '') : undefined;
    if (!holder) return [];
    const by = Math.max(0, Math.floor((holder.span - one.span) / 2));
    const from = placeOf(one);
    one.at = holder.at + by * (cols + 1);
    one.up = holder.up;
    return toldMoved(one, from, 'along');
  });
}

/** How somebody inside of a creature comes out of it: thrown up, by its own feet out of a dead one, or broken loose. */
export type ComingOut = Extract<Beat, { is: 'comesOut' }>['how'];

/** Has somebody not be inside of a creature any more, wherever it is to be now. */
export function getLoose(one: Fighter, how: ComingOut = 'loose'): Beat[] {
  const { within } = one;
  if (within === undefined || !isInside(one)) return [];
  one.within = undefined;
  return [{ is: 'comesOut', who: one.id, by: within, how }, ...dropEffects(one, isSwallowed)];
}

/** Has somebody come out of the creature it is inside of, to the nearest space about it, prone unless it broke loose. */
export function comeOut(battle: Battle, one: Fighter, how: ComingOut): Beat[] {
  const { within } = one;
  if (within === undefined) return [];
  const holder = fighterOf(battle, within);
  const beats = [...getLoose(one, how), ...settleBack(battle, one)];
  if (how === 'loose' || one.dead || isProofAgainst(battle, one, 'prone', holder?.id ?? '')) return beats;
  one.effects.push({ name: 'prone', from: within, condition: 'prone' });
  return [...beats, { is: 'condition', who: one.id, name: 'prone', condition: 'prone', on: true }];
}

/** Whether a creature still does what it is known to do by a name, being in the shape it does that in. */
function stillDoes({ creature }: Fighter, name: string): boolean {
  const { actions = [], bonus = [], traits = [] } = creature;
  return [...actions, ...bonus, ...traits].some((one: { name: string }) => one.name === name);
}

/**
 * Settles who is still inside of creatures as things are: those nothing keeps in there any more come out, as they do of
 * one that is out of the fight, or in a shape that takes nobody in; a dead one holds them no more, but they are to get
 * out of it by themselves where that takes any moving (see {@link crawlOut}).
 */
export function settleInside(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one): Beat[] => {
    if (!isInside(one)) return [];
    const on = swallowedOn(one);
    const holder = fighterOf(battle, one.within ?? '');
    if (!on || !holder || holder.gone || !stillDoes(holder, on.name)) return comeOut(battle, one, 'loose');
    if (!holder.dead) return [];
    if (holder.called || on.swallowed.exit === undefined) return comeOut(battle, one, 'loose');
    return holdLoosely(one, on);
  });
}

/** Has what keeps somebody inside of a creature not hold it fast any more, that one being dead. */
function holdLoosely(one: Fighter, on: Swallowed): Beat[] {
  const { conditions = [], ...boon } = on.boon ?? {};
  if (!conditions.includes('restrained')) return [];
  const loose: EffectOn = { ...on, boon: { ...boon, conditions: conditions.filter((is) => is !== 'restrained') } };
  one.effects.push(loose);
  return dropEffects(one, (each) => each === on);
}

/** The feet of moving a fighter has left to get out of the dead creature it is inside of, where it is inside of one. */
export function feetOut(battle: Battle, fighter: Fighter): number | undefined {
  const on = swallowedOn(fighter);
  return on && fighterOf(battle, on.from)?.dead ? (on.swallowed.exit ?? 0) - (on.crawled ?? 0) : undefined;
}

/** Whether a fighter has any feet left to get out of the dead creature it is inside of with. */
export function mayCrawlOut(battle: Battle, fighter: Fighter): boolean {
  return feetOut(battle, fighter) !== undefined && canAct(fighter) && feetLeft(battle, fighter) >= FEET_A_CELL;
}

/** Has a fighter make as much of its way out of a dead creature as its feet take it, to come out of it prone at the end. */
export function crawlOut(battle: Battle, fighter: Fighter): Beat[] {
  const on = swallowedOn(fighter);
  if (!on || !mayCrawlOut(battle, fighter)) return [];
  const left = feetOut(battle, fighter) ?? 0;
  const feet = Math.min(left, Math.floor(feetLeft(battle, fighter) / FEET_A_CELL) * FEET_A_CELL);
  fighter.spent.feet += feet;
  if (feet >= left) return comeOut(battle, fighter, 'crawled');
  on.crawled = (on.crawled ?? 0) + feet;
  return [{ is: 'crawls', who: fighter.id, by: on.from, feet, left: left - feet }];
}

/** Whether what a creature does by a name is not done while it has somebody inside of it (see `Swallowing.bars`). */
export function isMouthFull(battle: Battle, fighter: Fighter, name: string): boolean {
  return heldInside(battle, fighter).some((one) => swallowedOn(one)?.swallowed.bars?.includes(name));
}

/**
 * Whether a fighter may not teleport for being where it is (see `Swallowing.rooted`), for what holds it (see
 * `ConditionGiven.rooted`), or for its chains.
 */
export function isRooted(fighter: Fighter): boolean {
  const isHeld = fighter.effects.some(({ rooted }) => rooted === true);
  return (
    isHeld || swallowedOn(fighter)?.swallowed.rooted === true || isChained(fighter) || hasBoon(fighter, 'planebound')
  );
}
