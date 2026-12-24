import { type Battle, type Beat, type Fighter, fighterOf, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing, footprintOf, hasLine } from '@axe/domain/rules5e/battle-ground';
import { kindledWith } from '@axe/domain/rules5e/clockwork';
import { countOf } from '@axe/domain/rules5e/gear-goods';
import { hasGoodsAtHand } from '@axe/domain/rules5e/gear-held';
import { proficiencyOf } from '@axe/domain/rules5e/gear-kit';
import { type GearDeed, gearName } from '@axe/domain/rules5e/gear-names';
import { armsOfOwn, gripOf } from '@axe/domain/rules5e/grips';
import { AS_IT_IS, handleWeapons, handsLeft, planToFree } from '@axe/domain/rules5e/hands';
import { lampsToLight, putOutHeld, putOutLying, takeLamp, takeUpLamp } from '@axe/domain/rules5e/lamp-stock';
import {
  burnsOil,
  hasHood,
  isThrown,
  type Lamp,
  type LampId,
  lampsBurning,
  letLampGo,
  type LyingLamp,
  toldOf,
  turnLamp,
} from '@axe/domain/rules5e/lamps';
import { type AttackAction, modifierOf, type RulesEdition, type SmallAction } from '@axe/domain/rules5e/rules-data';
import { handsToStrike } from '@axe/domain/rules5e/weapons';

/**
 * What somebody does with a light that burns with a flame: with the one in its hand, or, where that is told, with the
 * one of that number among those on the floor.
 */
export interface LampDeed {
  readonly does: 'lights' | 'putsOut' | 'lowers' | 'raises' | 'lays' | 'takes' | 'turns';
  readonly id: LampId;
  readonly lying?: number;
}

/** What a deed takes: an action, a bonus action, what may be handled in a turn at no cost, or nothing at all. */
type Cost = 'action' | 'bonus' | 'handling' | 'nothing';

const NAME_OF: Readonly<Record<LampDeed['does'], GearDeed>> = {
  lights: 'light',
  putsOut: 'putOut',
  lowers: 'hoodDown',
  raises: 'hoodUp',
  lays: 'lay',
  takes: 'takeUp',
  turns: 'turn',
};

/** What there is to strike a light with, and how long anything but a torch takes to catch by the older rules. */
const TINDERBOX = 'tinderbox';
const MINUTE_S = 60;
/** The lights a clockwork device lights in place of a tinderbox. */
const KINDLED: readonly LampId[] = ['torch', 'candle'];

/**
 * What a deed takes by the rules: by the older ones a torch is lit, and a hood lowered or raised, with an action, a
 * flame put out as one of the small things done in a turn, and a light let fall at no cost; by the newer ones a light is
 * lit and a hood moved with a bonus action, and oil put out with an action.
 */
function costOf(edition: RulesEdition, { does, id }: LampDeed): Cost {
  const isOld = edition === '5.1';
  switch (does) {
    case 'lights':
    case 'lowers':
    case 'raises':
      return isOld ? 'action' : 'bonus';
    case 'putsOut':
      return !isOld && burnsOil(id) ? 'action' : 'handling';
    case 'lays':
      return isOld ? 'nothing' : 'handling';
    case 'takes':
      return 'handling';
    case 'turns':
      return 'nothing';
  }
}

/** The lights on the floor somebody can lay its hands on, each with the number it goes by. */
function lyingBeside(battle: Battle, fighter: Fighter): [number, LyingLamp][] {
  const { lights, ground } = battle;
  const isBeside = (spot: Footing): boolean =>
    feetBetween(ground.grid, fighter, spot) <= FEET_A_CELL && hasLine(ground, fighter, spot);
  return [...(lights?.lying ?? []).entries()].filter(([, { at }]) => isBeside({ at, span: 1 }));
}

/** Whether somebody has something to light a wick with: a tinderbox, or a flame that burns beside it. */
function hasFlame(battle: Battle, fighter: Fighter): boolean {
  if (countOf(battle.goods, TINDERBOX) > 0) return true;
  const { grid } = battle.ground;
  return lampsBurning(battle).some(({ spot }) => feetBetween(grid, fighter, spot) <= FEET_A_CELL);
}

/** Whether somebody may light something with a device it plays with, for which it takes no more than an action. */
function isKindled(battle: Battle, fighter: Fighter, id: LampId): boolean {
  return KINDLED.includes(id) && kindledWith(battle, fighter) !== undefined;
}

/** Whether somebody has a hand to take a light in, or may have one, as its turn stands. */
function hasHandForLamp(battle: Battle, fighter: Fighter): boolean {
  if (fighter.lamp) return false;
  return armsOfOwn(fighter) ? planToFree(battle, fighter) !== null : handsLeft(battle, fighter) > 0;
}

/** Everything somebody may do with the lights in its reach, and with those the party has yet to light. */
function deedsWithLamps(battle: Battle, fighter: Fighter): LampDeed[] {
  if (!battle.lights || !hasGoodsAtHand(battle, fighter)) return [];
  const { lamp } = fighter;
  const deedsWith = ({ id, low }: Lamp): LampDeed[] => [
    { does: 'putsOut', id },
    ...(hasHood(id) ? [{ does: low ? ('raises' as const) : ('lowers' as const), id }] : []),
  ];
  const own: LampDeed[] = lamp
    ? [
        ...deedsWith(lamp),
        { does: 'lays', id: lamp.id },
        ...(isThrown(lamp.id) ? [{ does: 'turns' as const, id: lamp.id }] : []),
      ]
    : [];
  const isFree = hasHandForLamp(battle, fighter);
  const lying = lyingBeside(battle, fighter).flatMap(([nth, one]) =>
    [...(isFree ? [{ does: 'takes' as const, id: one.id }] : []), ...deedsWith(one)].map((deed) => ({
      ...deed,
      lying: nth,
    }))
  );
  const canLight = hasFlame(battle, fighter);
  const toLight = isFree ? lampsToLight(battle).filter((id) => canLight || isKindled(battle, fighter, id)) : [];
  return [...own, ...lying, ...toLight.map((id): LampDeed => ({ does: 'lights', id }))];
}

/**
 * What somebody may do with the lights of the party as its turn stands, of what takes an action, a bonus action or
 * nothing. What it may handle in its turn at no cost takes its action once it has done so. Of several it may do the same
 * with, the one in its own hand comes first.
 */
export function lampDeeds(battle: Battle, fighter: Fighter, as: 'action' | 'bonus' | 'free'): SmallAction[] {
  const { edition, leisure } = battle;
  const isIn = (cost: Cost): boolean => {
    if (cost === 'handling') return as === (fighter.spent.handled ? 'action' : 'free');
    return as === (cost === 'nothing' ? 'free' : cost);
  };
  const deeds = deedsWithLamps(battle, fighter).flatMap((lamp): SmallAction[] => {
    const cost = costOf(edition, lamp);
    const takesLong = edition === '5.1' && lamp.does === 'lights' && lamp.id !== 'torch';
    const isSlow = takesLong && !isKindled(battle, fighter, lamp.id);
    if (!isIn(cost) || (isSlow && !leisure)) return [];
    return [
      {
        kind: 'covers',
        name: gearName(lamp.id, NAME_OF[lamp.does]),
        text: '',
        ...(as === 'free' ? { free: true as const } : {}),
        ...(isSlow ? { seconds: MINUTE_S } : {}),
        lamp,
      },
    ];
  });
  return deeds.filter(({ name }, nth) => deeds.findIndex((one) => one.name === name) === nth);
}

/** Has somebody do something with a light, where it may as things stand; toward a cell, for one it turns. */
export function handleLamp(battle: Battle, fighter: Fighter, { lamp: deed, free }: SmallAction, at?: number): Beat[] {
  if (!deed || !deedsWithLamps(battle, fighter).some((one) => isSame(one, deed))) return [];
  if (free && costOf(battle.edition, deed) === 'handling') fighter.spent.handled = true;
  const lying = deed.lying === undefined ? undefined : battle.lights?.lying[deed.lying];
  switch (deed.does) {
    case 'lights':
      return light(battle, fighter, deed.id);
    case 'putsOut':
      return lying ? putOutLying(battle, lying, fighter.id) : putOutHeld(battle, fighter);
    case 'lowers':
    case 'raises':
      return hood(battle, fighter, lying, deed.does === 'lowers');
    case 'lays':
      return letLampGo(battle, fighter, 'laid');
    case 'takes':
      return lying ? [...freeHand(battle, fighter), ...takeUpLamp(battle, fighter, lying)] : [];
    case 'turns': {
      const { lamp } = fighter;
      if (!lamp || at === undefined) return [];
      turnLamp(battle, fighter, at);
      return [toldOf(fighter.id, lamp, 'turned')];
    }
  }
}

function isSame(one: LampDeed, { does, id, lying }: LampDeed): boolean {
  return one.does === does && one.id === id && one.lying === lying;
}

function freeHand(battle: Battle, fighter: Fighter): Beat[] {
  return handleWeapons(battle, fighter, planToFree(battle, fighter) ?? AS_IT_IS);
}

/** Has somebody have a light of a kind burn in its hand, one that goes only one way thrown toward its nearest foe. */
export function light(battle: Battle, fighter: Fighter, id: LampId): Beat[] {
  const taken = takeLamp(battle, id);
  if (!taken) return [];
  const beats = freeHand(battle, fighter);
  fighter.lamp = taken;
  turnLamp(battle, fighter, nearestFoeOf(battle, fighter)?.at ?? eastOf(battle, fighter));
  return [...beats, toldOf(fighter.id, taken, 'lit')];
}

function nearestFoeOf(battle: Battle, fighter: Fighter): Fighter | undefined {
  const { grid } = battle.ground;
  return battle.fighters
    .filter((one) => one.side !== fighter.side && isUp(one))
    .sort((a, b) => feetBetween(grid, fighter, a) - feetBetween(grid, fighter, b))[0];
}

function eastOf({ ground: { grid } }: Battle, { at, span }: Fighter): number {
  return at % grid.cols === grid.cols - 1 ? at - 1 : at + span;
}

function hood(battle: Battle, fighter: Fighter, lying: LyingLamp | undefined, isLow: boolean): Beat[] {
  const lamp = lying ?? fighter.lamp;
  if (!lamp) return [];
  const low = isLow ? (true as const) : undefined;
  if (!lying) fighter.lamp = { ...lamp, low };
  else if (battle.lights) {
    const others = battle.lights.lying.map((one) => (one === lying ? { ...lying, low } : one));
    battle.lights = { ...battle.lights, lying: others };
  }
  return [toldOf(fighter.id, lamp, isLow ? 'lowered' : 'raised')];
}

/** Whether somebody may turn the light in its hand toward a cell: anywhere but where it stands. */
export function mayTurnLampTo({ ground }: Battle, fighter: Fighter, at: number): boolean {
  return !footprintOf(ground.grid, fighter).includes(at);
}

/**
 * The blow of one with a burning torch in its hand: with something that comes to hand by the older rules, which nobody
 * is practised with, and by the newer ones with a simple weapon.
 */
export function torchBlowsOf({ edition }: Pick<Battle, 'edition'>, fighter: Fighter): AttackAction[] {
  if (fighter.lamp?.id !== 'torch') return [];
  const { creature } = fighter;
  const bonus = modifierOf(creature.scores[0]) + (edition === '5.1' ? 0 : proficiencyOf(creature));
  return [
    {
      kind: 'attack',
      name: gearName('torch'),
      text: '',
      anybodys: true,
      to: 'melee',
      reach: 5,
      by: 'str',
      bonus,
      hit: { damage: [{ dice: '1', type: 'fire' }] },
    },
  ];
}

/**
 * Has one of a party have a light burning as it sets out, of what it has with it: the last of them with a hand for one
 * beside what it goes about with, and else with a hand for one in place of that.
 */
export function setOutLit(battle: Battle): Beat[] {
  const [id] = lampsToLight(battle);
  const able = battle.fighters.filter((one) => isUp(one) && hasGoodsAtHand(battle, one) && !one.lamp).reverse();
  if (id === undefined || battle.fighters.some(({ lamp }) => lamp)) return [];
  const handsFull = (one: Fighter): number =>
    gripOf(battle, one).reduce((sum, name) => sum + handsToStrike(battle.edition, name), 0);
  const isFree = (one: Fighter): boolean => handsLeft(battle, one) > handsFull(one);
  const bearer = able.find(isFree) ?? able.find((one) => handsLeft(battle, one) > 0);
  return bearer ? light(battle, bearer, id) : [];
}

/**
 * Has a party take up again the lights it left on the floor once a fight is over: each of them the one it left itself,
 * where it has a hand for it, and whoever is up any other.
 */
export function gatherLamps(battle: Battle): Beat[] {
  const beats: Beat[] = [];
  for (const lying of battle.lights?.lying ?? []) {
    const own = fighterOf(battle, lying.by);
    const some = battle.fighters.filter((one) => one !== own);
    const taker = [...(own ? [own] : []), ...some].find((one) => isUp(one) && !one.gone && mayTakeAfter(battle, one));
    if (!taker) continue;
    beats.push(...takeUpLamp(battle, taker, lying));
  }
  return beats;
}

function mayTakeAfter(battle: Battle, fighter: Fighter): boolean {
  return !fighter.lamp && hasGoodsAtHand(battle, fighter) && handsLeft(battle, fighter) > 0;
}
