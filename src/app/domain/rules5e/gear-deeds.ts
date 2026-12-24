import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import {
  anchor,
  hookOdds,
  isAnchored,
  mayAnchor,
  mayHook,
  throwHook,
  unanchor,
} from '@axe/domain/rules5e/climbing-gear';
import {
  devicesToMake,
  devicesToMend,
  devicesToPlay,
  dismantle,
  makeDevice,
  mendDevice,
  ownKinds,
  putDownToy,
  secondsToMake,
  takesOf,
} from '@axe/domain/rules5e/clockwork';
import { DRAW_MINUTES, drawOdds, drawVenom, venomsToDraw } from '@axe/domain/rules5e/drawing-venom';
import { envenom, envenomLaid, mayEnvenom } from '@axe/domain/rules5e/envenoming';
import { giveAid, isDying } from '@axe/domain/rules5e/first-aid';
import { bind, bindingOdds, mayBind, mayUnbind, tiesLeft, unbind } from '@axe/domain/rules5e/gear-binding';
import { firstLeft, goodsLeft, hasGoodsAtHand } from '@axe/domain/rules5e/gear-held';
import { gearBehind, type GearDeed, gearName } from '@axe/domain/rules5e/gear-names';
import { thrownGear } from '@axe/domain/rules5e/gear-thrown';
import { washWithHolyWater } from '@axe/domain/rules5e/holy-water';
import {
  BEARINGS_LAID,
  CALTROPS_LAID,
  JAMS,
  OIL_POURED,
  TIES,
  TOY_LAID,
  TRAP_SET,
} from '@axe/domain/rules5e/laid-gear';
import {
  cellsUnder,
  isLaid,
  jam,
  lay,
  lightAt,
  mayJamAt,
  mayLayAt,
  mayLightAt,
  maySmearAt,
  mayTakeUpAt,
  smear,
  takeUp,
} from '@axe/domain/rules5e/laid-things';
import { BASIC_POISON, wayOfPoison } from '@axe/domain/rules5e/poison-vials';
import { poisonOf } from '@axe/domain/rules5e/poisons';
import type { CreatureAction, SaveAction, SmallAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isFastOfHand } from '@axe/domain/rules5e/thieving';
import { goesWithCare } from '@axe/domain/rules5e/trodden-ground';

/**
 * What a fighter does with the gear its party has: what there is to do with each thing, what of a turn that takes by
 * each book, whom or where it is done to, and what comes of it, but for what is thrown (see `thrownGear`).
 */

/** Whom or where something is done to with gear, for a hand to be asked for that. */
export type GearAsks = 'nothing' | 'ally' | 'anyone' | 'place';

const COMMON = { kind: 'gear', text: '' } as const;
/** How far off something done to somebody beside one is done, in feet. */
const TOUCH_FEET = 5;
/** The seconds it takes to pick up everything small that was strewn about. */
const GATHER_S = 600;

function deed(id: string, does: GearDeed, more: Partial<SmallAction> = {}): SmallAction {
  return { ...COMMON, name: gearName(id, does), gear: id, gearDoes: does, ...more };
}

/** What each book has done with a bonus action that the other has done with an action, by the thing and the deed. */
function isQuick({ edition }: Battle, name: string): boolean {
  if (edition === '5.1') return false;
  const { id, deed: does } = gearBehind(name) ?? {};
  if (id === 'climbers-kit') return does === 'unhook';
  return does === 'drink' || does === 'coat' || (id === 'oil' && does === 'light');
}

/** What is laid on the ground by the name of that, and whether it is used up by that (see `goodsLeft`). */
const LAID: readonly { readonly id: string; readonly name: string; readonly isSpent: boolean }[] = [
  { id: 'caltrops', name: CALTROPS_LAID, isSpent: true },
  { id: 'ball-bearings', name: BEARINGS_LAID, isSpent: true },
  { id: 'hunting-trap', name: TRAP_SET, isSpent: false },
  { id: 'device-toy', name: TOY_LAID, isSpent: false },
  ...TIES.map((id) => ({ id, name: gearName(id, 'lay'), isSpent: false })),
];

function laying(battle: Battle, fighter: Fighter): SmallAction[] {
  const has = (id: string): boolean => goodsLeft(battle, id) > 0;
  return [
    ...LAID.filter(({ id }) => !TIES.some((one) => one === id) && id !== 'device-toy' && has(id)).map(
      ({ id, isSpent }) => deed(id, 'lay', isSpent ? {} : { keepsGear: true })
    ),
    ...(has('oil') ? [deed('oil', 'pour')] : []),
    ...jamming(battle, fighter),
    ...(has('tinderbox') && isLaid(battle, OIL_POURED)
      ? [deed('oil', 'light', { gear: 'tinderbox', keepsGear: true })]
      : []),
  ];
}

/** Hammering a spike into the frame of a door beside one, where there is one it may do that to. */
function jamming(battle: Battle, fighter: Fighter): SmallAction[] {
  const spike = firstLeft(battle, JAMS);
  const isThere = spike !== undefined && battle.ground.cells.some((_, cell) => mayJamAt(battle, fighter, cell));
  return isThere ? [deed(spike, 'jam')] : [];
}

/**
 * Taking up again what lies about: what was strewn takes ten minutes to find all of, and what is one thing does not.
 */
function gathering(battle: Battle): SmallAction[] {
  return LAID.flatMap(({ id, name, isSpent }) => {
    if (!isLaid(battle, name) || (isSpent && !battle.leisure)) return [];
    return [deed(id, 'gather', { keepsGear: true, ...(isSpent ? { seconds: GATHER_S } : {}) })];
  });
}

/** What a dose of each poison the party has is used for: put on a weapon, on a door, in somebody, or blown at them. */
function poisoning(battle: Battle, fighter: Fighter): CreatureAction[] {
  const { goods = {} } = battle;
  return Object.keys(goods).flatMap((id): CreatureAction[] => {
    if (goodsLeft(battle, id) < 1) return [];
    if (id === BASIC_POISON) return mayEnvenom(battle, fighter, id) ? [deed(id, 'coat')] : [];
    const way = wayOfPoison(id);
    const asked = way && poisonOf(battle, id);
    if (!asked) return [];
    switch (way) {
      case 'injury':
        return mayEnvenom(battle, fighter, id) ? [deed(id, 'coat')] : [];
      case 'contact':
        return [deed(id, 'smear')];
      case 'ingested':
        return [{ ...dosing(id, asked), name: gearName(id, 'feed'), needs: ['incapacitated'] }];
      case 'inhaled':
        return [{ ...dosing(id, asked), name: gearName(id, 'blow') }];
    }
  });
}

/** Getting a dose of poison into somebody beside one, or blowing it over them. */
function dosing(id: string, asked: NonNullable<ReturnType<typeof poisonOf>>): Omit<SaveAction, 'name'> {
  return { kind: 'save', text: '', gear: id, range: TOUCH_FEET, targets: 1, ...asked, dc: asked.dc ?? 10 };
}

/** What a fighter does with the gear of its party for somebody else or itself, or to somebody that can do little. */
function handling(battle: Battle, fighter: Fighter): SmallAction[] {
  const has = (id: string): boolean => goodsLeft(battle, id) > 0;
  const { fighters, edition } = battle;
  const isEarlier = edition === '5.1';
  return [
    ...(has('healers-kit') && fighters.some(isDying) ? [deed('healers-kit', 'steady', { range: TOUCH_FEET })] : []),
    ...(has('antitoxin') ? [antitoxin(isEarlier)] : []),
    ...(has('perfume') && !isEarlier ? [perfume()] : []),
    ...(has('holy-water') && fighters.some((one) => isWashedBy(one, fighter))
      ? [deed('holy-water', 'splash', { range: TOUCH_FEET })]
      : []),
    ...tiesLeft(battle)
      .filter((id) => fighters.some((one) => mayBind(fighter, one, id)))
      .map((id) => deed(id, 'bind', { range: TOUCH_FEET, keepsGear: true })),
    ...(mayAnchor(battle, fighter) ? [deed('climbers-kit', 'anchor', { keepsGear: true })] : []),
    ...(isAnchored(fighter) ? [deed('climbers-kit', 'unhook', { keepsGear: true })] : []),
    ...(mayHook(battle, fighter) ? [deed('grappling-hook', 'hook', { keepsGear: true })] : []),
    ...(fighters.some((one) => mayUnbind(battle, fighter, one))
      ? [{ ...COMMON, name: gearName('bonds', 'unhook'), gearDoes: 'unhook', range: TOUCH_FEET } as const]
      : []),
  ];
}

/**
 * What there is to do with clockwork devices, by what of a turn that takes: making one and seeing to one, with time for
 * that; playing with one, or putting a toy down, which is no more than handling a thing where the book says nothing of
 * it, and takes an action once one has handled another; and taking one of one’s own to pieces.
 */
function tinkering(battle: Battle, fighter: Fighter, as: 'action' | 'bonus' | 'free'): SmallAction[] {
  const isAt = (takes: ReturnType<typeof takesOf>): boolean =>
    as === (takes === 'free' && (fighter.spent.handled || battle.leisure) ? 'action' : takes);
  const handled = as === 'free' ? ({ keepsGear: true, free: true } as const) : ({ keepsGear: true } as const);
  const played = devicesToPlay(battle, fighter).filter((id) => isAt(takesOf(battle, id)));
  const toy = goodsLeft(battle, 'device-toy') > 0 && isAt('free') ? [deed('device-toy', 'lay', handled)] : [];
  const all = [...played.map((id) => deed(id, 'touch', handled)), ...toy];
  const taken = ownKinds(fighter).map((id) => deed(id, 'dismantle', { keepsGear: true }));
  if (as === 'bonus' && battle.edition !== '5.1' && isFastOfHand(fighter) && !battle.leisure) return [...all, ...taken];
  if (as !== 'action') return all;
  const makes = devicesToMake(battle, fighter);
  const seconds = secondsToMake(battle);
  return [
    ...all,
    ...(makes.length > 0 ? [deed('device', 'make', { keepsGear: true, makes, seconds })] : []),
    ...devicesToMend(battle, fighter).map((id) => deed(id, 'mend', { keepsGear: true, seconds })),
    ...taken,
  ];
}

/** The kinds of creature an antitoxin does nothing for by the older rules. */
const UNTOUCHED = ['undead', 'construct'];

/**
 * Drinking an antitoxin, or having somebody beside one do it by the older rules, where it is no more than an action.
 */
function antitoxin(isEarlier: boolean): SmallAction {
  return {
    kind: 'gives',
    text: '',
    name: gearName('antitoxin', 'drink'),
    gear: 'antitoxin',
    ...(isEarlier ? { range: TOUCH_FEET, spares: UNTOUCHED } : {}),
    lasts: 600,
    gives: { savesWellAgainst: isEarlier ? ['poison'] : ['poisoned'] },
  };
}

/** Dabbing on perfume, which makes one the better to listen to for an hour (see `urgingCheckOf`). */
function perfume(): SmallAction {
  return {
    kind: 'gives',
    text: '',
    name: gearName('perfume', 'dab'),
    gear: 'perfume',
    lasts: 600,
    gives: { scented: true },
  };
}

function isWashedBy({ dead, gone, side, effects }: Fighter, by: Fighter): boolean {
  return !dead && !gone && side === by.side && effects.some(({ washes }) => washes === true);
}

/** A check something done with gear takes, and how likely it is to be made. */
type GearOdds = NonNullable<ReturnType<typeof bindingOdds>> | ReturnType<typeof hookOdds> | ReturnType<typeof drawOdds>;

/**
 * What a fighter may do one way now with the gear its party has about it (see `hasGoodsAtHand`). One fast of hand does
 * with a bonus action what takes others an action to use, but for what takes the place of an attack.
 */
export function gearDeeds(battle: Battle, fighter: Fighter, as: 'action' | 'bonus'): CreatureAction[] {
  if (!hasGoodsAtHand(battle, fighter)) return [];
  const all: CreatureAction[] = [
    ...thrownGear(battle, fighter),
    ...laying(battle, fighter),
    ...gathering(battle),
    ...poisoning(battle, fighter),
    ...venomsToDraw(battle, fighter).map((id) =>
      deed(id, 'draw', { gear: 'poisoners-kit', keepsGear: true, minutes: DRAW_MINUTES })
    ),
    ...handling(battle, fighter),
  ];
  const own = tinkering(battle, fighter, as);
  const isFast = isFastOfHand(fighter);
  const others = all.filter((one) => {
    if (isQuick(battle, one.name)) return as === 'bonus';
    return as === 'action' || (isFast && !one.replacesAttack && !battle.leisure);
  });
  return [...others, ...own];
}

/** What of the gear may take the place of one attack of the Attack action (see `ActionBase.replacesAttack`). */
export function gearForAttack(battle: Battle, fighter: Fighter): CreatureAction[] {
  if (!hasGoodsAtHand(battle, fighter)) return [];
  const { tossed = [] } = fighter.spent;
  return thrownGear(battle, fighter).filter(
    ({ replacesAttack, gear = '' }) => replacesAttack && !tossed.includes(gear)
  );
}

/** What a fighter may do with gear that takes nothing of its turn. */
export function freeGearDeeds(battle: Battle, fighter: Fighter): SmallAction[] {
  return [...hurrying(battle, fighter), ...(hasGoodsAtHand(battle, fighter) ? tinkering(battle, fighter, 'free') : [])];
}

/**
 * Hurrying over what somebody strewed about, for one who would go through it with care otherwise (see
 * `StaysAsked.careful`), which takes nothing of its turn.
 */
function hurrying(battle: Battle, fighter: Fighter): SmallAction[] {
  if (battle.leisure || !battle.standing.some((one) => goesWithCare(battle, one, fighter))) return [];
  return [{ ...COMMON, name: gearName('strewn', 'hurry'), gearDoes: 'hurry', free: true }];
}

/** Whether something is done with what a party has of gear, to be offered as such a thing is (see `HandUse.sort`). */
export function isOfGear(action: CreatureAction): boolean {
  if (action.kind === 'covers') return action.lamp !== undefined;
  return action.gear !== undefined || (action.kind === 'gear' && action.gearDoes !== 'hurry');
}

/** What is done with something by taking up one of those there are, whether or not it is used up by that. */
const TAKES_ONE: readonly GearDeed[] = ['throw', 'lay', 'bind', 'anchor'];

/** How many times more something may be done with what the party has of it; nothing for what takes none of that. */
export function leftOfGear(battle: Battle, action: CreatureAction): { left?: number } {
  const { name, gear, keepsGear } = action;
  if (action.kind === 'covers') {
    return action.lamp?.does === 'lights' ? { left: goodsLeft(battle, action.lamp.id) } : {};
  }
  const { deed: does } = gearBehind(name) ?? {};
  const isOne = !keepsGear || TAKES_ONE.some((one) => one === does);
  return gear === undefined || !isOne ? {} : { left: goodsLeft(battle, gear) };
}

/** Whom or where something done with gear is done to. */
export function asksOfGear({ gear, gearDoes }: SmallAction): GearAsks {
  switch (gearDoes) {
    case 'lay':
    case 'pour':
    case 'light':
    case 'gather':
    case 'smear':
    case 'jam':
      return 'place';
    case 'splash':
      return 'ally';
    case 'steady':
    case 'bind':
      return 'anyone';
    case 'unhook':
      return gear === undefined ? 'anyone' : 'nothing';
    default:
      return 'nothing';
  }
}

/** Whether something done with gear is meant for somebody, however far off. */
export function isGearFor(
  battle: Battle,
  fighter: Fighter,
  target: Fighter,
  { gear = '', gearDoes }: SmallAction
): boolean {
  switch (gearDoes) {
    case 'steady':
      return isDying(target);
    case 'splash':
      return isWashedBy(target, fighter);
    case 'bind':
      return mayBind(fighter, target, gear);
    case 'unhook':
      return mayUnbind(battle, fighter, target);
    default:
      return false;
  }
}

/** The places something is done with gear at. */
export function gearPlaces(
  battle: Battle,
  fighter: Fighter,
  { gearDoes, name }: SmallAction
): (cell: number) => boolean {
  switch (gearDoes) {
    case 'lay':
    case 'pour':
      return (cell) => mayLayAt(battle, fighter, name, cell);
    case 'light':
      return (cell) => mayLightAt(battle, fighter, cell);
    case 'gather':
      return (cell) => mayTakeUpAt(battle, fighter, laidBy(name), cell);
    case 'smear':
      return (cell) => maySmearAt(battle, fighter, cell);
    case 'jam':
      return (cell) => mayJamAt(battle, fighter, cell);
    default:
      return () => false;
  }
}

/** The cells something done with gear at a cell takes in. */
export function cellsOfGear(battle: Battle, { gearDoes, name }: SmallAction, at: number): number[] {
  return gearDoes === 'lay' ? cellsUnder(battle, name, at) : [at];
}

/** What something that is gathered up lies there as. */
function laidBy(name: string): string {
  const { id = '' } = gearBehind(name) ?? {};
  return LAID.find((one) => one.id === id)?.name ?? '';
}

/** The check something done with gear takes, and how likely that is to come off, where it takes any. */
export function gearOdds(battle: Battle, fighter: Fighter, { gear = '', gearDoes }: SmallAction): GearOdds | undefined {
  if (gearDoes === 'hook') return hookOdds(battle, fighter);
  if (gearDoes === 'draw') return drawOdds(battle, fighter);
  return gearDoes === 'bind' ? bindingOdds(battle, fighter, gear) : undefined;
}

/** What comes of something a fighter does with gear, what it takes of that counted off already. */
export function doWithGear(
  battle: Battle,
  fighter: Fighter,
  action: SmallAction,
  { target, at, makes }: { readonly target?: Fighter; readonly at?: number; readonly makes?: string },
  draw: Draw
): Beat[] {
  const { gear = '', gearDoes, name, free } = action;
  if (gearDoes === 'hurry') fighter.spent.hasty = true;
  else if (free) fighter.spent.handled = true;
  if (gearDoes === 'make' && makes) makeDevice(battle, fighter, makes);
  if (gearDoes === 'mend') mendDevice(battle, fighter, gear);
  if (gearDoes === 'dismantle') return dismantle(battle, fighter, gear);
  if (gearDoes === 'coat') return envenom(battle, fighter, gear, draw);
  if (gearDoes === 'anchor') return anchor(battle, fighter, draw);
  if (gearDoes === 'hook') return throwHook(battle, fighter, draw);
  if (gearDoes === 'draw') return drawVenom(battle, fighter, gearBehind(name)?.id ?? '', draw);
  if (gearDoes === 'unhook' && gear !== '') return unanchor(fighter);
  if (at !== undefined) {
    switch (gearDoes) {
      case 'lay':
      case 'pour':
        if (name === TOY_LAID) putDownToy(battle, at);
        else lay(battle, fighter, name, at);
        if (name === TRAP_SET || name === CALTROPS_LAID) envenomLaid(fighter, battle.standing.at(-1)!);
        return [];
      case 'light':
        return lightAt(battle, fighter, at);
      case 'gather':
        return takeUp(
          battle,
          fighter,
          laidBy(name),
          at,
          LAID.some((one) => one.id === gear && one.isSpent)
        );
      case 'smear':
        smear(battle, fighter, gear, at);
        return [];
      case 'jam':
        jam(battle, fighter, name, at);
        return [];
    }
  }
  if (!target) return [];
  switch (gearDoes) {
    case 'steady':
      return giveAid(battle, fighter, target, draw, { isSure: true });
    case 'splash':
      return washWithHolyWater(target);
    case 'bind':
      return bind(battle, fighter, target, gear, draw);
    case 'unhook':
      return unbind(battle, fighter, target);
    default:
      return [];
  }
}
