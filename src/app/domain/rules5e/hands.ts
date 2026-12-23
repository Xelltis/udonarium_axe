import type { Battle, Beat, Fighter, TurnSpent } from '@axe/domain/rules5e/battle';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { douseAsDrawn } from '@axe/domain/rules5e/frost-drawn';
import {
  armsOfOwn,
  countLeft,
  gripOf,
  hasShieldUp,
  heldThingsOf,
  sheetIn,
  weaponsOwned,
} from '@axe/domain/rules5e/grips';
import { isHastened } from '@axe/domain/rules5e/hastened';
import { emptyArms, isOfTheGrasp } from '@axe/domain/rules5e/imbued';
import { letLampGo } from '@axe/domain/rules5e/lamps';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import { handsToStrike, heldAs, IMPROVISED, isWeaponName, weaponNamed } from '@axe/domain/rules5e/weapons';

/** How many hands a creature has. */
export const HANDS = 2;

/** Taking hold of somebody by hand, as anybody may. */
export const GRAPPLE = 'Grapple';

/** Those a fighter holds with a hand of its own, as anybody may hold one (see `GRAPPLE`). */
export function heldByHand({ fighters }: Battle, { id }: Fighter): Fighter[] {
  return fighters.filter(
    (one) =>
      !one.dead &&
      !one.gone &&
      one.effects.some(({ name, condition, from }) => name === GRAPPLE && condition === 'grappled' && from === id)
  );
}

/** How many hands a fighter has left by the shield and the light it carries and those it holds, a weapon in one or no. */
export function handsLeft(battle: Battle, fighter: Fighter): number {
  const taken = (hasShieldUp(fighter) ? 1 : 0) + (fighter.lamp ? 1 : 0);
  return HANDS - taken - heldByHand(battle, fighter).length;
}

/** Whether a fighter has a hand free as it is, with nothing put away or let fall for it. */
export function hasHandFree(battle: Battle, fighter: Fighter): boolean {
  return handsLeft(battle, fighter) > gripOf(battle, fighter).length;
}

/** What a fighter does with the weapons in its hands to strike with another, or to have a hand free. */
export interface HandsPlan {
  /** Those it puts away, those it lets fall, and those it takes in hand, by the names of the blows. */
  readonly away: readonly string[];
  readonly falls: readonly string[];
  readonly draws: readonly string[];
  /** How often it handles something for it, of what it may in its turn. */
  readonly costs: number;
  /** Whether it lets the light it holds be on the floor. */
  readonly dims?: true;
}

/** Nothing done with the hands. */
export const AS_IT_IS: HandsPlan = { away: [], falls: [], draws: [], costs: 0 };

/** What a fighter is about to do with its hands: whether that is one of the attacks of its Attack action. */
interface Doing {
  readonly isAttack?: boolean;
}

/**
 * How often a fighter may yet take a weapon in hand or put one away as it goes on with its turn: once at no cost, and by
 * the newer rules once more with each attack of its Attack action, before or after that, the one it is about to make
 * among them. Never in the turn of anybody else, and as often as it likes with no fight on.
 */
export function handlesLeft(
  { edition, turn, leisure }: Battle,
  { id, spent }: Fighter,
  { isAttack = false }: Doing = {}
): number {
  if (leisure) return Infinity;
  if (turn !== id) return 0;
  const free = spent.handled ? 0 : 1;
  if (edition === '5.1') return free;
  return free + Math.max(0, (spent.swings ?? 0) + (isAttack ? 1 : 0) - (spent.swapped ?? 0));
}

/** Whether a blow of a fighter's would be one of the attacks of its Attack action as its turn stands. */
function isOfAttack(fighter: Fighter, { name, offHand }: AttackAction): boolean {
  const { spent } = fighter;
  if (spent.pending?.some(({ of }) => of.includes(name))) return true;
  return (!spent.action || isHastened(fighter)) && !offHand;
}

/** How many hands are to be freed beside some of what is held, and what is taken in them. */
interface Freeing {
  readonly grip: readonly string[];
  readonly draws: readonly string[];
  readonly over: number;
  readonly isFreeDraw: boolean;
}

/**
 * How a fighter frees so many hands beside some of what it holds (see {@link planWith}): with the light it holds left on
 * the floor where nothing else will do, which it handles once for, or by the older rules lets fall at no cost.
 */
function planFor(battle: Battle, fighter: Fighter, asked: Freeing, doing: Doing): HandsPlan | null {
  const left = handlesLeft(battle, fighter, doing);
  const plan = planWith(battle, fighter, asked, left);
  if (plan || !fighter.lamp || battle.turn !== fighter.id) return plan;
  const costs = battle.edition === '5.1' ? 0 : 1;
  if (left < costs) return null;
  const freed = planWith(battle, fighter, { ...asked, over: asked.over - 1 }, left - costs);
  return freed && { ...freed, costs: freed.costs + costs, dims: true };
}

/**
 * How a fighter frees so many hands as often as it may handle anything yet: what it has held the longest goes first, put
 * away, and by the older rules let fall for the rest, which costs nothing. Null where it may not.
 */
function planWith(
  battle: Battle,
  fighter: Fighter,
  { grip, draws, over, isFreeDraw }: Freeing,
  left: number
): HandsPlan | null {
  if (over < 1 && draws.length < 1) return AS_IT_IS;
  if (over > grip.length) return null;
  const goes = over > 0 ? grip.slice(-over) : [];
  const drawn = isFreeDraw ? 0 : draws.length;
  const isDropped = battle.edition === '5.1' && battle.turn === fighter.id;
  const away = Math.min(goes.length, left - drawn);
  if (away < 0 || (away < goes.length && !isDropped)) return null;
  return {
    away: goes.slice(goes.length - away),
    falls: goes.slice(0, goes.length - away),
    draws,
    costs: drawn + away,
  };
}

/** Some weapons without one of a name, where that is among them. */
function without(grip: readonly string[], name: string): string[] {
  const at = grip.indexOf(name);
  return at < 0 ? [...grip] : [...grip.slice(0, at), ...grip.slice(at + 1)];
}

/**
 * Whether the weapon of a blow with the other hand is another than the one struck with before it, as it has to be: of
 * another kind, or a second of the kind.
 */
function isAnother(battle: Battle, fighter: Fighter, { name, offHand }: AttackAction): boolean {
  if (!offHand) return true;
  const own = heldAs(name);
  return countLeft(battle, fighter, own) > (fighter.spent.lightWith === own ? 1 : 0);
}

/**
 * What a fighter who goes about with weapons of the tables does with its hands to strike a blow as it stands, from near
 * or from afar: nothing, where it holds what it takes; null where it cannot strike it. What is no weapon it picks up,
 * but for one to shoot with that it has in hand and strikes with from near. By the newer rules a weapon is
 * drawn as part of the attack it is thrown with. One of the attacks of its Attack action lets it handle a weapon more,
 * unless that has been counted already.
 */
export function planToStrike(
  battle: Battle,
  fighter: Fighter,
  action: AttackAction,
  isFar = action.to === 'ranged',
  isAttack = isOfAttack(fighter, action)
): HandsPlan | null {
  const { edition } = battle;
  if (!armsOfOwn(fighter)) return AS_IT_IS;
  if (action.name === IMPROVISED) {
    const isWithBow = gripOf(battle, fighter).some((one) => weaponNamed(edition, one)?.kind === 'ranged');
    return !isFar && isWithBow ? AS_IT_IS : planToTake(battle, fighter, IMPROVISED, { isAttack });
  }
  if (!isWeaponName(edition, action.name)) return AS_IT_IS;
  const name = heldAs(action.name);
  if (countLeft(battle, fighter, name) < 1 || !isAnother(battle, fighter, action)) return null;
  const grip = gripOf(battle, fighter);
  const isSecond = action.offHand === true && fighter.spent.lightWith === name;
  const isHeld = grip.filter((one) => one === name).length > (isSecond ? 1 : 0);
  const others = isHeld ? without(grip, name) : grip;
  const over = handsToStrike(edition, name, fighter.riding !== undefined) + others.length - handsLeft(battle, fighter);
  const isThrown = isFar && (action.returns === true || sheetIn(battle, action)?.thrown !== undefined);
  const isFreeDraw = edition === '5.2.1' && isThrown;
  return planFor(battle, fighter, { grip: others, draws: isHeld ? [] : [name], over, isFreeDraw }, { isAttack });
}

/**
 * What a fighter does with its hands to have a magic thing in one of them (see `heldThingsOf`), or whatever else there
 * is about to strike with; or null where it cannot.
 */
export function planToTake(battle: Battle, fighter: Fighter, name: string, doing: Doing = {}): HandsPlan | null {
  const grip = gripOf(battle, fighter);
  if (grip.includes(name)) return AS_IT_IS;
  if (countLeft(battle, fighter, name) < 1) return null;
  const over = 1 + grip.length - handsLeft(battle, fighter);
  return planFor(battle, fighter, { grip, draws: [name], over, isFreeDraw: false }, doing);
}

/** What a fighter who goes about with weapons of the tables does to have a hand free, or null where it cannot have one. */
export function planToFree(battle: Battle, fighter: Fighter, doing: Doing = {}): HandsPlan | null {
  if (!armsOfOwn(fighter)) return AS_IT_IS;
  const grip = gripOf(battle, fighter);
  const over = 1 + grip.length - handsLeft(battle, fighter);
  return planFor(battle, fighter, { grip, draws: [], over, isFreeDraw: false }, doing);
}

/**
 * Has a fighter do with its hands what it has to first, and tells of it: what it lets fall lies where it stands, and
 * what lasts no longer than its grasp of a weapon ends as it puts that away; what it draws may put out the flames about
 * it (see `douseAsDrawn`).
 */
export function handleWeapons(battle: Battle, fighter: Fighter, plan: HandsPlan): Beat[] {
  const { away, falls, draws, costs } = plan;
  const { id: who, spent, at } = fighter;
  if (away.length + falls.length + draws.length < 1 && !plan.dims) return [];
  const held = gripOf(battle, fighter);
  const dimmed = plan.dims ? letLampGo(battle, fighter, battle.edition === '5.1' ? 'falls' : 'laid') : [];
  const kept = [...away, ...falls].reduce<string[]>(without, held);
  fighter.grip = [...draws, ...kept];
  countHandled(battle, spent, costs);
  const lying = falls.filter((name) => name !== IMPROVISED);
  if (lying.length > 0) battle.dropped = [...(battle.dropped ?? []), ...lying.map((name) => ({ who, name, at }))];
  return [
    ...dimmed,
    ...away.map((name): Beat => ({ is: 'stow', who, name })),
    ...dropEffects(fighter, (one) => isOfTheGrasp(one, away)),
    ...falls.flatMap((name): Beat[] => [{ is: 'disarmed', who, name, at }, ...emptyArms(fighter, name)]),
    ...draws.map((name): Beat => ({ is: 'stow', who, name, draws: true })),
    ...douseAsDrawn(battle, fighter, draws),
  ];
}

/** Counts so many weapons taken in hand or put away: with the attacks made first, and then at no cost, once in a turn. */
export function countHandled({ edition }: Battle, spent: TurnSpent, costs: number): void {
  if (costs < 1) return;
  const { swings = 0, swapped = 0 } = spent;
  const withBlows = edition === '5.1' ? 0 : Math.min(costs, Math.max(0, swings - swapped));
  if (withBlows > 0) spent.swapped = swapped + withBlows;
  if (costs > withBlows) spent.handled = true;
}

/**
 * Whether a fighter has the hands to strike a blow with as it is, from near or from afar, or either where neither is
 * told: with what it holds in the turn of anybody else, and in its own with whatever it may take in hand for it.
 */
export function hasHandsFor(battle: Battle, fighter: Fighter, action: AttackAction, isFar?: boolean): boolean {
  const ways = isFar !== undefined ? [isFar] : action.to === 'either' ? [false, true] : [action.to === 'ranged'];
  return ways.some((one) => planToStrike(battle, fighter, action, one) !== null);
}

/**
 * Has a weapon leave the hands of whoever threw it, by what came of the blow, hit or miss: it lies where it came down
 * then (see `DroppedWeapon`), but for what is no weapon, which nobody keeps count of, and one that flies back to the
 * hand (see `AttackAction.returns`).
 */
export function letGoThrown(
  battle: Battle,
  fighter: Fighter,
  action: AttackAction,
  came: readonly Beat[],
  at: number
): void {
  const name = heldAs(action.struckWith ?? action.name);
  const isThrown = name === IMPROVISED || action.hurled || sheetIn(battle, action)?.thrown;
  if (!armsOfOwn(fighter) || action.returns || !isThrown) return;
  if (!came.some((one) => one.is === 'attack' && one.who === fighter.id && one.far)) return;
  fighter.grip = without(gripOf(battle, fighter), name);
  if (name === IMPROVISED) return;
  battle.dropped = [...(battle.dropped ?? []), { who: fighter.id, name, at }];
  if (fighter.spent.lightWith === name && !action.offHand) fighter.spent.lightWith = undefined;
}

/** Whether a fighter has both hands to one weapon it strikes with, having no other in hand nor anybody. */
export function hasBothHandsTo(battle: Battle, fighter: Fighter): boolean {
  return handsLeft(battle, fighter) >= HANDS && gripOf(battle, fighter).length < 2;
}

/** What a fighter may take in hand as its turn stands, and what it may put away, at no cost of an action. */
export function handleable(battle: Battle, fighter: Fighter): { draws: string[]; away: string[] } {
  const arms = armsOfOwn(fighter);
  if (!arms || handlesLeft(battle, fighter) < 1) return { draws: [], away: [] };
  const grip = gripOf(battle, fighter);
  const hasRoom = hasHandFree(battle, fighter);
  const countIn = (name: string): number => grip.filter((one) => one === name).length;
  return {
    draws: hasRoom
      ? [...new Set([...weaponsOwned(battle, fighter), ...heldThingsOf(fighter)])].filter(
          (name) => countLeft(battle, fighter, name) > countIn(name)
        )
      : [],
    away: [...new Set(grip)],
  };
}

/** Has a fighter take a weapon in hand, or put one away, where it may (see `handleable`); nothing where not. */
export function handleOne(battle: Battle, fighter: Fighter, name: string, isDrawn: boolean): Beat[] {
  const { draws, away } = handleable(battle, fighter);
  if (!(isDrawn ? draws : away).includes(name)) return [];
  const plan = { away: isDrawn ? [] : [name], falls: [], draws: isDrawn ? [name] : [], costs: 1 };
  return handleWeapons(battle, fighter, plan);
}
