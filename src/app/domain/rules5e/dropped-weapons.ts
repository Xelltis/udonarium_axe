import type { Battle, Beat, DroppedWeapon, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import {
  feetAbove,
  feetBetween,
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
  mayBeCarried,
} from '@axe/domain/rules5e/battle-ground';
import { graspable, letDance } from '@axe/domain/rules5e/dancing-swords';
import { armsOfOwn, countLeft, gripOf, isMissedBy } from '@axe/domain/rules5e/grips';
import { countHandled, handlesLeft, handsLeft } from '@axe/domain/rules5e/hands';
import { isGlowing } from '@axe/domain/rules5e/heated';
import { emptyArms } from '@axe/domain/rules5e/imbued';
import { letLampGo } from '@axe/domain/rules5e/lamps';
import { timesThrough, waysThrough } from '@axe/domain/rules5e/many-blows';
import type { AttackAction, CreatureAction } from '@axe/domain/rules5e/rules-data';
import { averageOf } from '@axe/domain/rules5e/rules-dice';
import { lyingUp } from '@axe/domain/rules5e/upended';
import { heldAs, IMPROVISED, isWeaponName } from '@axe/domain/rules5e/weapons';
import { isWeaponRuined } from '@axe/domain/rules5e/wearing';

/** Whether an attack is made with a weapon of a book, by its name (see `isWeaponName`). */
export const isWeaponBlow = isWeaponName;

/** The weapons of a fighter that lie on the board, pulled out of its hands. */
export function droppedBy(battle: Battle, fighter: Pick<Fighter, 'id' | 'form'>): DroppedWeapon[] {
  return (battle.dropped ?? []).filter((one) => isMissedBy(fighter, one));
}

/**
 * The weapons a fighter holds, by the names of the attacks made with them, none twice: of one who goes about with weapons
 * of the tables those in its hands (see `gripOf`), and of any other all it has still.
 */
export function weaponsHeldBy(battle: Battle, fighter: Fighter): string[] {
  return armsOfOwn(fighter) ? [...new Set(gripOf(battle, fighter))] : weaponsOn(battle, fighter);
}

/** The weapons a fighter has about it still, in hand or put away, by the names of those (see `heldAs`). */
export function weaponsOn(battle: Battle, fighter: Fighter): string[] {
  const lost = lostBy(battle, fighter);
  const names = blowsOf(fighter).flatMap(({ name }) =>
    isWeaponBlow(battle.edition, name) && !lost.has(name) ? [armsOfOwn(fighter) ? heldAs(name) : name] : []
  );
  return [...new Set(names)];
}

/**
 * Whether a fighter is kept from an action by a weapon of its having been pulled out of its hands: from a blow with
 * it, and from an attack of several none of whose blows is with anything else.
 */
export function isLostWith(battle: Battle, fighter: Fighter, action: CreatureAction): boolean {
  return isNoneBut(lostBy(battle, fighter), action);
}

/** Whether a fighter is kept from an action by a weapon of its being ruined, as by one out of its hands (see `isLostWith`). */
export function isRuinedWith(fighter: Fighter, action: CreatureAction): boolean {
  return isNoneBut(new Set(ruinedOf(fighter)), action);
}

/** Whether an action is a blow with one of some weapons, or an attack of several all of whose blows are with those. */
function isNoneBut(lost: ReadonlySet<string>, action: CreatureAction): boolean {
  if (lost.size < 1) return false;
  if (action.kind === 'attack') return lost.has(action.name);
  if (action.kind !== 'multi' || !action.steps?.length) return false;
  return waysThrough(action).every((steps) => steps.every(({ of }) => of.every((name) => lost.has(name))));
}

/**
 * What a fighter deals in a turn on average by a blow of its: what one blow deals, as many times as an attack of
 * several of its strikes it the most.
 */
export function harmOfBlow(fighter: Fighter, name: string): number {
  const blow = blowsOf(fighter).find((one) => one.name === name);
  if (!blow) return 0;
  const each = (blow.hit?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0);
  const all = [...(fighter.creature.actions ?? []), ...(fighter.creature.bonus ?? [])];
  const times = all.flatMap((one) =>
    one.kind === 'multi' ? waysThrough(one).map((steps) => timesThrough(steps, name)) : []
  );
  return each * Math.max(1, ...times);
}

/** The weapons a fighter holds, the one it would miss the most first (see `harmOfBlow`). */
export function weaponsByHarm(battle: Battle, fighter: Fighter): string[] {
  return byHarm(fighter, weaponsHeldBy(battle, fighter));
}

/** Some weapons of a fighter's, the one it would miss the most first (see `harmOfBlow`). */
export function byHarm(fighter: Fighter, names: readonly string[]): string[] {
  return [...names].sort((a, b) => harmOfBlow(fighter, b) - harmOfBlow(fighter, a));
}

/** The weapon of those a fighter holds that it would miss the most, or nothing where it holds none. */
export function mostMissedOf(battle: Battle, fighter: Fighter): string | undefined {
  return weaponsByHarm(battle, fighter)[0];
}

/**
 * Whether a weapon may be put on a cell by one who moves it so many feet at most, as far as a spell of a range reaches
 * from that one: a cell of the board with nothing solid on it, that it may be carried to from the space of the one
 * who held it (see `mayBeCarried`). A drop is no bar to it.
 */
export function mayBeDroppedAt(
  battle: Battle,
  mover: Footing,
  from: Footing,
  feet: number,
  range: number,
  at: number
): boolean {
  if (groundIs(battle.ground, at, GROUND.solid)) return false;
  return mayBeCarried(battle.ground, mover, from, { at, span: 1 }, feet, range);
}

/**
 * Every cell a weapon of a fighter may be put on by one who moves it so many feet at most, as far as a spell of a
 * range reaches from that one (see `mayBeDroppedAt`), in the order of the board.
 */
export function dropCellsOf(battle: Battle, mover: Footing, target: Fighter, feet: number, range: number): number[] {
  return Array.from({ length: battle.ground.cells.length }, (_, at) => at).filter((at) =>
    mayBeDroppedAt(battle, mover, target, feet, range, at)
  );
}

/**
 * Pulls a weapon out of a fighter's hands for one who moves it so many feet at most, as far as a spell of a range
 * reaches from that one, and puts it on the cell it is told where it may be put there (see `mayBeDroppedAt`), and
 * else where the fighter stands. The weapon is the one named where the fighter holds it, and else the one it would
 * miss the most; nothing comes of it for one who holds none.
 */
export function disarm(
  battle: Battle,
  mover: Footing,
  target: Fighter,
  feet: number,
  range: number,
  to: { at: number; item?: string } | undefined
): Beat[] {
  const held = weaponsHeldBy(battle, target);
  const name = to?.item && held.includes(to.item) ? to.item : mostMissedOf(battle, target);
  if (!name) return [];
  const at = to && mayBeDroppedAt(battle, mover, target, feet, range, to.at) ? to.at : target.at;
  if (armsOfOwn(target)) target.grip = letGoOf(gripOf(battle, target), name);
  if (name === IMPROVISED) return [{ is: 'disarmed', who: target.id, name, at }];
  battle.dropped = [...(battle.dropped ?? []), { who: target.id, name, at }];
  const lost = isBeyondGrasp(battle, target, at);
  return [{ is: 'disarmed', who: target.id, name, at, ...(lost ? { lost } : {}) }, ...emptyArms(target, name)];
}

/** Has a weapon a fighter struck a creature with stay stuck to that one (see `CreatureTrait.atTouch`). */
export function stickTo(battle: Battle, fighter: Fighter, on: Fighter, blow: string): Beat[] {
  const name = armsOfOwn(fighter) ? heldAs(blow) : blow;
  if (on.dead || !weaponsHeldBy(battle, fighter).includes(name)) return [];
  if (armsOfOwn(fighter)) fighter.grip = letGoOf(gripOf(battle, fighter), name);
  battle.dropped = [...(battle.dropped ?? []), { who: fighter.id, name, at: on.at, on: on.id }];
  return [{ is: 'sticks', who: fighter.id, name, on: on.id }, ...emptyArms(fighter, name)];
}

/** Has what sticks to creatures go with them, and fall where they are once nothing holds it any more. */
export function carryStuck(battle: Battle): void {
  if (!battle.dropped?.some(({ on }) => on !== undefined)) return;
  battle.dropped = battle.dropped.map((one) => {
    const to = one.on === undefined ? undefined : fighterOf(battle, one.on);
    if (!to) return one;
    const isStuck = !to.gone && to.creature.traits?.some(({ atTouch }) => atTouch === 'only') === true;
    return { who: one.who, name: one.name, at: to.at, ...(isStuck ? { on: to.id } : {}) };
  });
}

/** What is in the hands of one who lets go of one weapon of a name. */
function letGoOf(grip: readonly string[], name: string): string[] {
  const at = grip.indexOf(name);
  return grip.filter((_, one) => one !== at);
}

/**
 * Has a fighter let go of everything it holds: its weapons, which lie where it stands till it picks them up again (see
 * `disarm`), a light, which burns on there, and what a spell put in its hand (see `Spell.inHand`). A shield is strapped on, and stays there: it takes an
 * action to put one off by either book.
 */
export function dropHeld(battle: Battle, fighter: Fighter): Beat[] {
  const held = armsOfOwn(fighter) ? gripOf(battle, fighter) : weaponsHeldBy(battle, fighter);
  const beats = held.flatMap((item) => disarm(battle, fighter, fighter, 0, 0, { at: fighter.at, item }));
  beats.push(...letLampGo(battle, fighter, 'falls'));
  for (const standing of inHandOf(battle, fighter)) {
    standing.letGo = true;
    beats.push({ is: 'disarmed', who: fighter.id, name: standing.spell, at: fighter.at, gone: true });
  }
  return beats;
}

/** What spells of a fighter's own put in its hand that it holds yet (see `Spell.inHand`). */
function inHandOf(battle: Battle, { id }: Fighter): StandingSpell[] {
  return battle.standing.filter(
    ({ from, spell, letGo }) => from === id && !letGo && battle.spellOf(spell)?.inHand === true
  );
}

/**
 * Where one who moves a weapon so many feet at most, as far as a spell of a range reaches from it, puts that of a
 * fighter to keep it longest out of the fighter's hands: in a drop, where it may, and else as far from the fighter as
 * it may.
 */
export function farthestDrop(battle: Battle, mover: Footing, target: Fighter, feet: number, range: number): number {
  const keep = (at: number): number =>
    (groundIs(battle.ground, at, GROUND.gap) ? 1000 : 0) + feetBetween(battle.ground.grid, target, { at, span: 1 });
  const cells = dropCellsOf(battle, mover, target, feet, range);
  return cells.reduce((best, at) => (keep(at) > keep(best) ? at : best), target.at);
}

/**
 * The weapons of its own a fighter may pick up where it stands: those that hover beside it (see `graspable`), and those lying in its space, but none that fell into a
 * drop it is not down in, or up where it is not, none once it has handled something in its turn, and none with no hand free where its hands are
 * counted (see `planToFree`).
 */
export function pickUpsOf(battle: Battle, fighter: Fighter): DroppedWeapon[] {
  if (armsOfOwn(fighter) ? !mayTakeUp(battle, fighter) : fighter.spent.handled) return [];
  const space = new Set(footprintOf(battle.ground.grid, fighter));
  const lying = droppedBy(battle, fighter).filter(
    ({ at, on }) => on === undefined && space.has(at) && !isBeyondGrasp(battle, fighter, at)
  );
  return [...lying, ...graspable(battle, fighter)];
}

/** Whether a fighter whose hands are counted has one free for a weapon, and may handle one yet as its turn stands. */
function mayTakeUp(battle: Battle, fighter: Fighter): boolean {
  return handlesLeft(battle, fighter) > 0 && gripOf(battle, fighter).length < handsLeft(battle, fighter);
}

/**
 * Whether what lies on a cell fell into a drop, out of the grasp of a fighter that is not down in it there itself, or up
 * where down is up, out of that of one that is not up there with it.
 */
function isBeyondGrasp(battle: Battle, fighter: Fighter, at: number): boolean {
  const { ground } = battle;
  const up = lyingUp(battle, at);
  if (up > 0) return feetAbove(fighter, { at, span: 1, up }) > 0;
  if (!groundIs(ground, at, GROUND.gap)) return false;
  return (fighter.up ?? 0) >= 0 || !footprintOf(ground.grid, fighter).includes(at);
}

/** Has a fighter pick up a weapon of its own it may (see `pickUpsOf`), to strike with it again; nothing where not. */
export function pickUp(battle: Battle, fighter: Fighter, name: string): Beat[] {
  const found = pickUpsOf(battle, fighter).find((one) => one.name === name);
  if (!found) return [];
  const grip = gripOf(battle, fighter);
  const caught = battle.dropped?.includes(found) ? [] : letDance(battle, fighter, name);
  battle.dropped = (battle.dropped ?? []).filter((one) => one !== found);
  if (armsOfOwn(fighter)) fighter.grip = [name, ...grip];
  countHandled(battle, fighter.spent, 1);
  return [...caught, { is: 'pickUp', who: fighter.id, name }];
}

/**
 * The weapon of its own a fighter is better off fetching: the one lying where it may be picked up that it would deal
 * the most with, where that is more than any blow it may strike as it is; but none that glows with heat, and none
 * where its hands are counted and full.
 */
export function worthFetching(battle: Battle, fighter: Fighter): DroppedWeapon | undefined {
  if (armsOfOwn(fighter) && gripOf(battle, fighter).length >= handsLeft(battle, fighter)) return undefined;
  const lying = droppedBy(battle, fighter).filter(
    ({ at, name, on }) => on === undefined && !isBeyondGrasp(battle, fighter, at) && !isGlowing(fighter, name)
  );
  const best = bestHarmWithout(fighter, lostBy(battle, fighter));
  return lying
    .filter(({ name }) => harmOfBlow(fighter, name) > best)
    .sort((a, b) => harmOfBlow(fighter, b.name) - harmOfBlow(fighter, a.name))[0];
}

/**
 * How much of what a fighter deals in a turn by its blows it would lose for a weapon of its more pulled out of its
 * hands, from nought to one: none where it deals as much with what it holds besides.
 */
export function shareLostWithout(battle: Battle, fighter: Fighter, name: string): number {
  const lost = lostBy(battle, fighter);
  const was = bestHarmWithout(fighter, lost);
  if (was <= 0) return 0;
  return Math.max(0, was - bestHarmWithout(fighter, new Set([...lost, name]))) / was;
}

/**
 * The names of the blows of a fighter with weapons that lie out of its hands, or hover out of them (see
 * `Spell.releases`), so that it has none of that kind left to strike with, and of those that are ruined.
 */
function lostBy(battle: Battle, fighter: Fighter): Set<string> {
  const names = blowsOf(fighter).flatMap(({ name }) =>
    isWeaponBlow(battle.edition, name) && countLeft(battle, fighter, name) < 1 ? [name] : []
  );
  return new Set([...names, ...ruinedOf(fighter)]);
}

/** The names of the weapons of a fighter that have corroded till they are of no more use. */
export function ruinedOf(fighter: Fighter): string[] {
  if (!fighter.corroded?.weapons) return [];
  return blowsOf(fighter).flatMap((one) => (isWeaponRuined(fighter, one) ? [one.name] : []));
}

/** The most a fighter deals in a turn on average by a blow, those of some names left out (see `harmOfBlow`). */
function bestHarmWithout(fighter: Fighter, lost: ReadonlySet<string>): number {
  return Math.max(0, ...blowsOf(fighter).flatMap(({ name }) => (lost.has(name) ? [] : [harmOfBlow(fighter, name)])));
}

/** Every blow a fighter may strike, as its action or its bonus action. */
function blowsOf({ creature }: Fighter): AttackAction[] {
  return [...(creature.actions ?? []), ...(creature.bonus ?? [])].filter(
    (one): one is AttackAction => one.kind === 'attack'
  );
}
