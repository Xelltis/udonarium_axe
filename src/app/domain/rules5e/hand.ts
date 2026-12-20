import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, freshTurn, isDown, isUp } from '@axe/domain/rules5e/battle';
import {
  feetBetween,
  footprintOf,
  hasLine,
  hasRoom,
  isThrownArea,
  type Reach,
  wayTo,
} from '@axe/domain/rules5e/battle-ground';
import {
  areaOfSpell,
  attackOfSpell,
  castsMagic,
  caughtIn,
  choosesWhom,
  isOfKind,
  isPotent,
  mayPutAreaAt,
  rangeOfSpell,
  scaled,
  takesHoldOf,
  type Use,
} from '@axe/domain/rules5e/blows';
import { bestAim, dreadOf, outlookOf, saveOutlook, standingAt, temperOf } from '@axe/domain/rules5e/choose';
import { canAct, feetLeft, hasCondition } from '@axe/domain/rules5e/conditions';
import { againstOf } from '@axe/domain/rules5e/harm';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import type { CreatureAction, EffectArea, PlainAction, SaveAsked, ShapeAsked } from '@axe/domain/rules5e/rules-data';
import { averageOf, type Draw } from '@axe/domain/rules5e/rules-dice';
import { blastsFrom, isFiery, kegsInReach, standingOn } from '@axe/domain/rules5e/snares';
import { shiftReachOf, whereShifted } from '@axe/domain/rules5e/standing-spells';
import {
  actionNamed,
  doPlain,
  holdOn,
  isOffHand,
  perform,
  PLAIN_NAMES,
  standUp,
  usesOf,
} from '@axe/domain/rules5e/uses';
import { othersInTheWay, reachFor, walk } from '@axe/domain/rules5e/walking';

/** What has to be pointed at before a use is done. */
export const HAND_ASKS = ['nothing', 'foe', 'ally', 'anyone', 'around', 'place'] as const;
/**
 * Nobody; one of the other side; one of the own side; one of either; the ground about the fighter itself, to
 * see whom it takes in; a cell.
 */
export type HandAsks = (typeof HAND_ASKS)[number];

/** Something a hand may have a fighter do in its turn. */
export interface HandUse {
  /** What tells it from everything else the fighter can do, the same wherever the same fight is read. */
  readonly key: string;
  readonly as: 'action' | 'bonus';
  readonly sort: 'blow' | 'spell' | 'deed' | 'item' | 'plain';
  /** The English name of it, the id of the spell, or what something out of the pouch goes by. */
  readonly name: string;
  /** The spell of a scroll, by its id. */
  readonly scroll?: string;
  readonly asks: HandAsks;
  /** The most it may be turned on at once. */
  readonly most: number;
  /** How many blows it comes to. */
  readonly times: number;
  /** How often it may still be done before a rest, where that is counted. */
  readonly left?: number;
  /** The level of the slot a spell takes. */
  readonly slot?: number;
  /** The way of a spell's it is cast, where the spell has several. */
  readonly way?: string;
  /** Whether it is a blow struck from afar and nothing else. */
  readonly isFar?: boolean;
  /** Whether it takes neither the action of the turn nor the bonus action. */
  readonly isFree?: boolean;
  /** Whether it can be done now; one whose action is spent, or that is used up, is still told of. */
  readonly isReady: boolean;
  /** What it only waits for before it can be done: a blow of a light weapon, or the action of the turn. */
  readonly after?: 'blow' | 'action';
}

/** What a hand asks of a fighter whose turn it is. */
export interface HandOrder {
  /** The use of {@link HandUse.key}, or a walk and no more, or getting up. */
  readonly key: string;
  /** Whom it is turned on. */
  readonly targets?: readonly string[];
  /** The cell it is turned on. */
  readonly at?: number;
  /** The cell to walk to first. */
  readonly to?: number;
}

export const HAND_WALK = 'walk';
export const HAND_STAND = 'stand';

/** What a use has to look forward to against one it is turned on. */
export interface Prospect {
  readonly who: string;
  /** The cell to do it from, which is where the fighter stands unless it has to walk there first. */
  readonly from: number;
  /** The feet of that walk. */
  readonly feet: number;
  /** Whether the walk draws a blow from somebody left behind. */
  readonly isDaring: boolean;
  /** What the two numbers stand for: a blow landing, a save failed, what never misses, what is healed, or neither. */
  readonly is: 'hit' | 'fails' | 'sure' | 'heals' | 'helps';
  /** How likely it is, from nought to one. */
  readonly chance: number;
  /** The hit points it comes to on the average, once it does, each time it does. */
  readonly amount: number;
  /** How many times over it comes to that with nobody else it is turned on, as rays and darts do. */
  readonly times: number;
}

/** What something is likely to come to against somebody, wherever it is done from. */
type Outlook = Pick<Prospect, 'is' | 'chance' | 'amount' | 'times'>;

/** What a use turned on a cell takes in. */
export interface Taken {
  readonly cells: readonly number[];
  readonly caught: readonly { readonly who: string; readonly isFriend: boolean }[];
}

/** Where a hand may walk a fighter to. */
export interface HandReach {
  /** Every cell it can stop on within the feet it has left. */
  readonly cells: readonly number[];
  readonly feetTo: (cell: number) => number;
  /** The way to a cell, round whoever would strike at it where there are feet enough for that. */
  readonly wayTo: (cell: number) => number[];
  /** Whether the way to a cell draws a blow. */
  readonly isDaring: (cell: number) => boolean;
}

/** One use found behind a key: the attack of several it has to be begun by, and itself. */
interface Found {
  readonly first?: Use;
  readonly use?: Use;
  readonly plain?: PlainAction;
}

const PLAIN: readonly PlainAction[] = ['dodge', 'slip', 'dash', 'hide', 'help', 'escape'];
/** Spells nobody casts in their own turn by a hand: what breaks another off, and what only words tell of. */
const UNASKED = ['counter', 'text', 'dispel'];

/**
 * Everything a hand may have a fighter do in its turn, whether or not it still can: its blows, its spells
 * at every level it has a slot for, what else it knows, and what anybody may do.
 */
export function handUsesOf(battle: Battle, fighter: Fighter): HandUse[] {
  const now = foundIn(battle, fighter);
  return [...everythingIn(battle, fighter, now)].map(([key, found]) => told(battle, fighter, key, found, now.has(key)));
}

/** What is behind a key of {@link handUsesOf}, whether or not it can still be done, for it to be told of. */
export function useBehind(battle: Battle, fighter: Fighter, key: string): Use | undefined {
  return everythingIn(battle, fighter, foundIn(battle, fighter)).get(key)?.use;
}

/** What a fighter can do as it is now, and what it could have done with its whole turn before it. */
function everythingIn(battle: Battle, fighter: Fighter, now: Map<string, Found>): Map<string, Found> {
  const fresh = { ...freshTurn(), light: true };
  const whole = foundIn(battle, { ...fighter, spent: fresh, used: {} });
  const acted = foundIn(battle, { ...fighter, spent: { ...fresh, action: true }, used: {} });
  const later = [...acted].filter(([, { use }]) => use?.action.kind === 'surge');
  return new Map([...whole, ...later, ...now]);
}

/** What something that cannot be done yet only waits for, if it is not that it has been done or is used up. */
function awaited({ spent }: Fighter, { action, as }: Use, left: number | undefined): Pick<HandUse, 'after'> {
  if (left === 0 || spent.action) return {};
  if (action.kind === 'surge') return { after: 'action' };
  return isOffHand(action) && !(as === 'bonus' && spent.bonus) ? { after: 'blow' } : {};
}

/** Every use there is for a fighter as it is now, by what it goes by. */
function foundIn(battle: Battle, fighter: Fighter): Map<string, Found> {
  const found = new Map<string, Found>();
  if (!canAct(fighter)) return found;
  for (const as of ['action', 'bonus'] as const) {
    const uses = usesOf(battle, fighter, as);
    const several = uses.filter(({ action }) => action.kind === 'multi');
    for (const use of uses) {
      const key = keyOf(use);
      if (use.action.kind === 'multi' || (use.cast && UNASKED.includes(use.cast.spell.kind)) || found.has(key))
        continue;
      const first = use.cast || use.pending ? undefined : mostBlows(several, use.action.name);
      found.set(key, first ? { first, use } : { use });
    }
    for (const { steps = [] } of several) {
      for (const name of steps.flatMap(({ of }) => of)) {
        const action = actionNamed(fighter, name);
        const key = action && keyOf({ as, action });
        if (!action || !key || action.kind === 'multi' || action.kind === 'spells' || found.has(key)) continue;
        if (isOffHand(action) && !fighter.spent.light) continue;
        found.set(key, { first: mostBlows(several, name), use: { as, action } });
      }
    }
  }
  if (!fighter.spent.action) {
    for (const plain of PLAIN) {
      if (plain !== 'escape' || holdOn(fighter)) found.set(`action/plain/${plain}`, { plain });
    }
  }
  return found;
}

function keyOf({ as, action, cast, standing }: Use): string {
  if (action.pouch) return `${as}/pouch/${action.name}`;
  if (standing) return `${as}/standing/${standing.spell}`;
  if (cast) return `${as}/spell/${cast.spell.id}/${cast.slot ?? 0}${cast.way ? `/${cast.way}` : ''}`;
  return `${as}/${action.kind === 'attack' ? 'blow' : 'deed'}/${action.name}`;
}

/** The attack of several that has the most blows of a name to it. */
function mostBlows(several: readonly Use[], name: string): Use | undefined {
  const count = (use: Use): number => timesOf(use, name);
  return several.filter((use) => count(use) > 0).sort((a, b) => count(b) - count(a))[0];
}

function timesOf({ steps = [] }: Use, name: string): number {
  return steps.reduce((sum, { times, of }) => sum + (of.includes(name) ? times : 0), 0);
}

function told(battle: Battle, fighter: Fighter, key: string, { first, use, plain }: Found, isReady: boolean): HandUse {
  if (plain || !use) {
    const name = plain ? PLAIN_NAMES[plain] : '';
    return {
      key,
      as: 'action',
      sort: 'plain',
      name,
      asks: plain === 'help' ? 'foe' : 'nothing',
      most: 1,
      times: 1,
      isReady,
    };
  }
  const { action, cast, standing } = use;
  const as = use.as === 'bonus' ? 'bonus' : 'action';
  const pending = fighter.spent.pending ?? [];
  const times = use.pending
    ? timesOf({ ...use, steps: pending }, action.name)
    : first
      ? timesOf(first, action.name)
      : 1;
  const left = action.pouch
    ? { left: battle.pouch?.[action.name] ?? 0 }
    : leftOf(fighter, action, standing ? undefined : cast);
  return {
    key,
    as,
    sort: action.pouch ? 'item' : cast ? 'spell' : action.kind === 'attack' ? 'blow' : 'deed',
    name: cast && !action.pouch ? cast.spell.id : action.name,
    ...(cast && action.pouch && magicItemOf(action.name)?.sort === 'scroll' ? { scroll: cast.spell.id } : {}),
    ...askedBy(fighter, use),
    times: Math.max(1, times),
    ...left,
    ...(cast?.slot && !standing ? { slot: cast.slot } : {}),
    ...(cast?.way && !standing ? { way: cast.way } : {}),
    ...(action.kind === 'attack' && action.to === 'ranged' ? { isFar: true } : {}),
    ...(action.free ? { isFree: true } : {}),
    isReady,
    ...(isReady ? {} : awaited(fighter, use, left.left)),
  };
}

function leftOf(fighter: Fighter, action: CreatureAction, cast: Use['cast']): { left?: number } {
  if (cast?.known.perDay !== undefined) {
    return { left: cast.known.perDay - (fighter.used[`spell:${cast.spell.id}`] ?? 0) };
  }
  if (cast?.slot && action.kind === 'spells') {
    return { left: (action.slots?.[cast.slot] ?? 0) - (fighter.used[`slot:${cast.slot}`] ?? 0) };
  }
  if (cast || action.perDay === undefined) return {};
  return { left: action.perDay - (fighter.used[action.pool ?? action.name] ?? 0) };
}

function askedBy(fighter: Fighter, use: Use): { asks: HandAsks; most: number } {
  const { action, cast, standing } = use;
  if (cast && !standing) {
    const { spell } = cast;
    const size = scaled(fighter, cast);
    const area = areaOfSpell(spell, cast.level);
    if (spell.kind === 'step') return { asks: 'place', most: 1 };
    if (spell.kind === 'summon') return { asks: 'nothing', most: 1 };
    if (spell.kind === 'shape') return askedToShape(spell.shape?.on);
    if ((spell.kind === 'save' || spell.kind === 'sleep') && area) return { asks: asksOfArea(area), most: 1 };
    if (spell.on === 'self') return { asks: 'nothing', most: 1 };
    if (HELPING.includes(spell.kind)) return { asks: 'ally', most: size.targets };
    return { asks: 'foe', most: Math.max(size.targets, size.rays, size.darts) };
  }
  switch (action.kind) {
    case 'attack':
      return { asks: 'foe', most: 1 };
    case 'save':
      return action.area ? { asks: asksOfArea(action.area), most: 1 } : { asks: 'foe', most: action.targets ?? 1 };
    case 'heal':
      return { asks: action.on === 'self' ? 'nothing' : 'ally', most: 1 };
    case 'gives':
      return { asks: action.range === undefined ? 'nothing' : 'ally', most: 1 };
    case 'step':
    case 'shift':
      return { asks: 'place', most: 1 };
    default:
      return { asks: 'nothing', most: 1 };
  }
}

/** How many a spell turns into other shapes at once where it says any number of them. */
const MOST_SHAPED = 12;
const HELPING: readonly string[] = ['heal', 'gives', 'cure', 'raise', 'steady'];

/** Whom a spell that turns somebody into another shape is pointed at: nobody where it is its caster's own. */
function askedToShape(on: ShapeAsked['on'] | undefined): { asks: HandAsks; most: number } {
  if (on === 'allies') return { asks: 'ally', most: MOST_SHAPED };
  return on === 'one' ? { asks: 'anyone', most: 1 } : { asks: 'nothing', most: 1 };
}

function asksOfArea(area: EffectArea): HandAsks {
  return area.shape === 'emanation' && !(area.range ?? 0) ? 'around' : 'place';
}

/** Where a fighter may be walked to with the feet it has left. */
export function handReach(battle: Battle, fighter: Fighter): HandReach {
  const feet = feetLeft(battle, fighter);
  const bold = reachFor(battle, fighter, feet, 0);
  const calm = reachFor(battle, fighter, feet, dreadOf(battle, fighter));
  const best = (cell: number): Reach => (calm.feet[cell] < Infinity ? calm : bold);
  const cells: number[] = [];
  for (let cell = 0; cell < bold.feet.length; cell++) if (cell !== fighter.at && bold.stops(cell)) cells.push(cell);
  return {
    cells,
    feetTo: (cell) => best(cell).feet[cell],
    wayTo: (cell) => (cell === fighter.at ? [] : wayTo(best(cell), cell)),
    isDaring: (cell) => best(cell) === bold || calm.dread[cell] > 0,
  };
}

/**
 * Those a use may be turned on, each with what it has to look forward to there: from where the fighter
 * stands, or from the nearest cell it can walk to that brings them in reach.
 */
export function prospectsOf(battle: Battle, fighter: Fighter, key: string, reach: HandReach): Prospect[] {
  const found = foundIn(battle, fighter).get(key);
  if (!found) return [];
  const { asks } = told(battle, fighter, key, found, true);
  if (asks !== 'foe' && asks !== 'ally' && asks !== 'anyone') return [];
  const near = [...reach.cells].sort((a, b) => weightOf(reach, a) - weightOf(reach, b));
  return battle.fighters.flatMap((target): Prospect[] => {
    if (!isMeant(fighter, found, asks, target)) return [];
    const from = [fighter.at, ...near].find((cell) =>
      standingAt(fighter, cell, () => reaches(battle, fighter, found, target))
    );
    if (from === undefined) return [];
    const walks = from !== fighter.at;
    return [
      {
        who: target.id,
        from,
        feet: walks ? reach.feetTo(from) : 0,
        isDaring: walks && reach.isDaring(from),
        ...standingAt(fighter, from, () => outlook(battle, fighter, found, target)),
      },
    ];
  });
}

/** How far a walk is taken to be where a nearer one is sought: one that draws a blow only where no other will do. */
function weightOf(reach: HandReach, cell: number): number {
  return reach.feetTo(cell) + (reach.isDaring(cell) ? 1000 : 0);
}

/** Whether somebody is of those a use is meant for, however far off. */
function isMeant(fighter: Fighter, { use }: Found, asks: HandAsks, target: Fighter): boolean {
  if (target.gone || target.idle) return false;
  if (asks !== 'anyone' && (asks === 'foe') === (target.side === fighter.side)) return false;
  const forOthers = use?.action.kind === 'heal' || use?.action.kind === 'gives' ? use.action.on === 'others' : false;
  if (forOthers && target === fighter) return false;
  const spell = use?.standing ? undefined : use?.cast?.spell;
  if (spell?.kind === 'raise') return target.dead === true && !target.called;
  if (spell?.kind === 'steady') return isDown(target) && !target.steady;
  if (asks === 'foe' && !isUp(target)) return false;
  if (target.dead) return false;
  if (use?.action.kind === 'save') {
    const { needs, spares } = use.action;
    if (needs === 'grappled' && !hasCondition(target, 'grappled')) return false;
    if (spares?.some((kind) => isOfKind(target, kind))) return false;
  }
  return !spell || takesHoldOf(target, spell);
}

/** Whether a use reaches somebody from where the fighter stands. */
function reaches(battle: Battle, fighter: Fighter, { use }: Found, target: Fighter): boolean {
  const { ground } = battle;
  const within = (feet: number): boolean =>
    target === fighter || (feetBetween(ground.grid, fighter, target) <= feet && hasLine(ground, fighter, target));
  if (!use) return within(5);
  const { action, cast, standing } = use;
  if (standing?.at !== undefined) {
    const from = { at: standing.at, span: 1 };
    const feet = (cast?.spell.stays?.speed ?? 20) + 5;
    return feetBetween(ground.grid, from, target) <= feet && hasLine(ground, from, target);
  }
  if (cast) return within(Math.max(5, rangeOfSpell(cast.spell)));
  if (action.kind === 'attack') return outlookOf(battle, fighter, action, target).reaches;
  if (action.kind === 'save' || action.kind === 'heal' || action.kind === 'gives')
    return within(Math.max(5, action.range ?? 5));
  return false;
}

/** What a use comes to against somebody in reach of it. */
function outlook(battle: Battle, fighter: Fighter, { use }: Found, target: Fighter): Outlook {
  const helps = { is: 'helps', chance: 1, amount: 0, times: 1 } as const;
  if (!use) return helps;
  const { action, cast, standing } = use;
  const plus = cast?.spell.plusAbility ? cast.plus : 0;
  if (action.kind === 'attack') {
    const far = standing ? { ...action, reach: 1000 } : action;
    const { chance, harm } = outlookOf(battle, fighter, far, target, cast ? { magical: true, plus } : {});
    return { is: 'hit', chance, amount: harm, times: 1 };
  }
  if (action.kind === 'save') {
    return saved(battle, fighter, action, target, action.dc ?? 10, action);
  }
  if (action.kind === 'heal') return healed(target, averageOf(action.dice ?? '1'), action.upToHalf);
  if (!cast) return helps;
  const { spell } = cast;
  const size = scaled(fighter, cast);
  switch (spell.kind) {
    case 'attack': {
      const blow = attackOfSpell(fighter, cast, feetBetween(battle.ground.grid, fighter, target));
      const { chance, harm } = outlookOf(battle, fighter, blow, target, { magical: castsMagic(spell), plus });
      return { is: 'hit', chance, amount: harm, times: size.rays };
    }
    case 'darts':
      return { is: 'sure', chance: 1, amount: averageOf(spell.damage?.[0].dice ?? '1d4+1'), times: size.darts };
    case 'save': {
      const half = spell.half || isPotent(fighter, spell);
      const asked = { ...spell, save: spell.save ?? ('dex' as const), dc: cast.dc, fail: size.fail, half };
      return saved(battle, fighter, asked, target, cast.dc, { name: spell.id, spell: true, eased: spell.eased }, plus);
    }
    case 'heal':
      return healed(target, averageOf(size.dice ?? '1d8') + plus);
    default:
      return helps;
  }
}

function saved(
  battle: Battle,
  fighter: Fighter,
  asked: SaveAsked,
  target: Fighter,
  dc: number,
  from: Parameters<typeof againstOf>[1],
  plus = 0
): Outlook {
  const { fails, harm } = saveOutlook(battle, fighter, asked, target, dc, againstOf(asked, from), plus);
  return { is: 'fails', chance: fails, amount: harm, times: 1 };
}

function healed(target: Fighter, amount: number, upToHalf = false): Outlook {
  const most = upToHalf ? Math.floor(target.maxHp / 2) : target.maxHp;
  return { is: 'heals', chance: 1, amount: Math.max(0, Math.min(amount, most - target.hp)), times: 1 };
}

/**
 * What a use takes in when it is turned on a cell from where the fighter stands, with whatever kegs of powder it
 * sets off, or null where it cannot be.
 */
export function takenBy(battle: Battle, fighter: Fighter, key: string, at: number): Taken | null {
  const use = foundIn(battle, fighter).get(key)?.use;
  if (!use || at < 0 || at >= battle.ground.cells.length) return null;
  const { action, cast } = use;
  if (action.kind === 'shift' && use.standing) return shiftTaken(battle, fighter, use.standing, at);
  const steps = stepOf(use);
  if (steps !== null) return mayStepTo(battle, fighter, at, steps) ? { cells: [at], caught: [] } : null;
  const area = areaOf(use);
  if (!area || !mayBePutAt(battle, fighter, use, area, at)) return null;
  const isKeg = action.kind === 'save' && action.keg === true;
  const asked = cast ? (cast.spell.kind === 'sleep' ? {} : cast.spell) : (action as SaveAsked);
  const chooses = cast ? choosesWhom(fighter, cast.spell, area) : (action as SaveAsked).choosy === true;
  const own = isKeg ? { cells: [at], caught: [] } : caughtIn(battle, fighter, area, at, asked, chooses);
  const isFire = isFiery(cast ? scaled(fighter, cast).fail : (action as SaveAsked).fail);
  const burnt = isFire ? blastsFrom(battle, own.cells).flatMap(({ cells }) => cells) : [];
  const caught = new Set([...own.caught, ...standingOn(battle, burnt)]);
  return {
    cells: [...new Set([...own.cells, ...burnt])],
    caught: [...caught].map(({ id, side }) => ({ who: id, isFriend: side === fighter.side })),
  };
}

/** What moving what a spell left to a cell takes in: the cells it comes to lie on, and those on them. */
function shiftTaken(battle: Battle, fighter: Fighter, standing: StandingSpell, at: number): Taken | null {
  const shifted = whereShifted(battle, standing, at);
  const spell = battle.spellOf(standing.spell);
  const area = spell && areaOfSpell(spell, standing.level);
  if (!shifted || !spell || !area) return null;
  const { cells, caught } = caughtIn(battle, fighter, area, shifted.end, spell, false);
  return { cells, caught: caught.map(({ id, side }) => ({ who: id, isFriend: side === fighter.side })) };
}

function areaOf({ action, cast }: Use): EffectArea | undefined {
  return cast ? areaOfSpell(cast.spell, cast.level) : action.kind === 'save' ? action.area : undefined;
}

/**
 * Every cell a use may be put at from where the fighter stands, for one thrown out to a place or one
 * that takes the fighter there itself; none for one only turned this way or that, which any cell does for.
 */
export function cellsToPutAt(battle: Battle, fighter: Fighter, key: string): number[] {
  const use = foundIn(battle, fighter).get(key)?.use;
  if (!use) return [];
  const { cells } = battle.ground;
  const inReach = (isOne: (cell: number) => boolean): number[] => [...cells.keys()].filter(isOne);
  if (use.action.kind === 'shift' && use.standing) return [...shiftReachOf(battle, use.standing).cells];
  const steps = stepOf(use);
  if (steps !== null) return inReach((cell) => mayStepTo(battle, fighter, cell, steps));
  const area = areaOf(use);
  return area && isThrownArea(area) ? inReach((cell) => mayBePutAt(battle, fighter, use, area, cell)) : [];
}

/** The cell a use does the most good put at or turned toward, for a hand to begin from, or null where none does any. */
export function likeliestCell(battle: Battle, fighter: Fighter, key: string): number | null {
  const use = foundIn(battle, fighter).get(key)?.use;
  return (use && bestAim(battle, fighter, use, temperOf(fighter)).aim.at) ?? null;
}

/** How far a use takes the fighter itself at once, or null for one that does not. */
function stepOf({ action, cast }: Use): number | null {
  if (cast) return cast.spell.kind === 'step' ? rangeOfSpell(cast.spell) : null;
  return action.kind === 'step' ? (action.distance ?? 30) : null;
}

/** Whether an area may be put at a cell, or turned toward it. */
function mayBePutAt(
  battle: Battle,
  fighter: Fighter,
  { action, standing }: Use,
  area: EffectArea,
  at: number
): boolean {
  if (action.kind === 'save' && action.keg) return kegsInReach(battle, fighter).some(({ from }) => from === at);
  if (asksOfArea(area) === 'around') return true;
  if (!isThrownArea(area)) return at !== fighter.at;
  return mayPutAreaAt(battle, fighter, area, at, standing);
}

function mayStepTo(battle: Battle, fighter: Fighter, at: number, feet: number): boolean {
  const { ground } = battle;
  const spot = { at, span: fighter.span };
  if (at === fighter.at || feetBetween(ground.grid, fighter, spot) > feet || !hasLine(ground, fighter, spot))
    return false;
  const { taken } = othersInTheWay(battle, fighter);
  return hasRoom(ground, spot) && !footprintOf(ground.grid, spot).some((cell) => taken.has(cell));
}

/**
 * Has a fighter do what a hand asks of it, walking first where that is asked too, or null where it
 * cannot be done as the fight stands. A walk cut short by a blow leaves the rest undone.
 */
export function doByHand(battle: Battle, fighter: Fighter, order: HandOrder, draw: Draw): Beat[] | null {
  if (!canAct(fighter) || battle.turn !== fighter.id || fighter.home !== undefined) return null;
  if (order.key === HAND_STAND) return orNone(standUp(battle, fighter));
  if (order.key === HAND_WALK) return order.to === undefined ? null : walkTo(battle, fighter, order.to, draw);
  const found = foundIn(battle, fighter).get(order.key);
  if (!found || !isMetBy(battle, fighter, order, found)) return null;
  const walked = order.to === undefined || order.to === fighter.at ? [] : walkTo(battle, fighter, order.to, draw);
  if (!walked) return null;
  if (!canAct(fighter) || (order.to !== undefined && fighter.at !== order.to)) return walked;
  return [...walked, ...done(battle, fighter, order, found, draw)];
}

function orNone(beats: Beat[]): Beat[] | null {
  return beats.length > 0 ? beats : null;
}

function walkTo(battle: Battle, fighter: Fighter, cell: number, draw: Draw): Beat[] | null {
  const way = handReach(battle, fighter).wayTo(cell);
  if (way.length < 2) return null;
  return orNone(walk(battle, fighter, way, feetLeft(battle, fighter), draw));
}

/** Whether what an order names is there to be done, and whom or what it is turned on is in reach of it. */
function isMetBy(battle: Battle, fighter: Fighter, order: HandOrder, found: Found): boolean {
  const { key, targets = [], at, to = fighter.at } = order;
  const { asks, most } = told(battle, fighter, key, found, true);
  if (asks === 'nothing' || asks === 'around') return true;
  return standingAt(fighter, to, () => {
    if (asks === 'place') return at !== undefined && takenBy(battle, fighter, key, at) !== null;
    if (targets.length < 1 || targets.length > most) return false;
    return targets.every((id) => {
      const target = fighterOf(battle, id);
      return target && isMeant(fighter, found, asks, target) && reaches(battle, fighter, found, target);
    });
  });
}

function done(
  battle: Battle,
  fighter: Fighter,
  { targets = [], at, key }: HandOrder,
  { first, use, plain }: Found,
  draw: Draw
): Beat[] {
  if (plain) return doPlain(battle, fighter, plain, 'action', draw, targets[0]);
  if (!use) return [];
  const { asks } = askedBy(fighter, use);
  const aim = {
    targets: asks === 'nothing' ? [fighter.id] : [...targets],
    ...(asks === 'around' ? { at: fighter.at } : at === undefined ? {} : { at }),
  };
  if (!first) return perform(battle, fighter, use, aim, draw);
  const begun = perform(battle, fighter, first, {}, draw);
  const left = foundIn(battle, fighter);
  const blow = [left.get(key), ...left.values()].find(
    (one) => one?.use?.pending && one.use.action.name === use.action.name
  );
  return blow?.use ? [...begun, ...perform(battle, fighter, blow.use, aim, draw)] : begun;
}
