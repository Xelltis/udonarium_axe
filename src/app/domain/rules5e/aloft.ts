import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import {
  boonsOf,
  canAct,
  flies,
  hasBoon,
  hasCondition,
  isAble,
  isUp,
  othersAbout,
  settleBack,
} from '@axe/domain/rules5e/battle';
import { type Footing, footprintOf, gaitOn, GROUND, isLevelWith } from '@axe/domain/rules5e/battle-ground';
import { breakSurface } from '@axe/domain/rules5e/breaking-surface';
import { clingsOn } from '@axe/domain/rules5e/climbing';
import { lowestOf } from '@axe/domain/rules5e/climbing-gear';
import { hostOf } from '@axe/domain/rules5e/clinging';
import { feetLeft, speedOf } from '@axe/domain/rules5e/conditions';
import { catchFalling, hasSunk, landSoftly, sinksBy, sinkTo } from '@axe/domain/rules5e/feather-falls';
import { isInStrongWind } from '@axe/domain/rules5e/foul-weather';
import { mayShare, moverOf } from '@axe/domain/rules5e/gait';
import { bring, hurt } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { slowFall } from '@axe/domain/rules5e/lessening';
import { mountOf } from '@axe/domain/rules5e/mounted';
import { comeOff } from '@axe/domain/rules5e/riding';
import { type Draw, rollDice } from '@axe/domain/rules5e/rules-dice';
import { isAllIn, shellsUnder } from '@axe/domain/rules5e/shells';
import { bearsSphere } from '@axe/domain/rules5e/shutting';
import { depthUnder, fallIn, pitUnder } from '@axe/domain/rules5e/snares';
import { isMagicOn } from '@axe/domain/rules5e/stilled-magic';
import { heightBy, topUnder } from '@axe/domain/rules5e/wall-heights';

/** What a fall is told as, as no book has a name for it. */
export const FALLING: HouseName = 'falling';

/** The feet of a fall each die of its harm is rolled for. */
const FEET_A_DIE = 10;

/** The most dice the harm of a fall comes to. */
const MOST_DICE = 20;

/**
 * Those held up off the ground that nothing holds up any more falling to it (see `EffectOn.holdsUp`), or to the floor
 * of the open pit they are over. One that flies stays as high as it is till it moves, where it may move and is not
 * prone or it hovers, and one on the wall of a pit as long as it holds on to it; those out of the fight stay where they
 * went till they come back. Those that force hanging in the air shuts in come down on the floor of that, and those over
 * a wall hung flat on that, and go about on it; and whoever has come down on top of a wall, of a spell or not, or on
 * somebody else, is put off beside it. Whoever is on the back of one that falls comes off that and falls with it.
 */
export function letFall(battle: Battle, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const one of battle.fighters) {
    if (pitUnder(battle, one)) continue;
    one.climbing = undefined;
    if ((one.up ?? 0) < 0) one.up = undefined;
  }
  for (const one of battle.fighters) {
    if (one.effects.some(({ holdsUp }) => holdsUp)) continue;
    const floor = floorUnder(battle, one);
    one.overhead = (floor > 0 && one.up === floor) || undefined;
    if (!one.up && isInWall(battle, one)) beats.push(...settleBack(battle, one));
  }
  const loose = battle.fighters.filter((one) => isLoose(battle, one));
  const falling = loose.map((one) => ({ one, dice: harmOfFall(one, (one.up ?? 0) - endUnder(battle, one)) }));
  beats.push(...catchFalling(battle, falling, draw));
  for (const one of loose) if (one.riding) beats.push(...comeOff(battle, one, 'parted', one.at));
  return [...beats, ...loose.flatMap((one) => fall(battle, one, draw))];
}

/**
 * How high up what somebody would come down on is: the floor of what hangs there that shuts it in, a wall hung flat
 * under it, the ground, or, less than nothing, the bottom of the open pit it is over. One over a wall closed on top
 * comes down on the ground beside that.
 */
export function floorUnder(battle: Battle, one: Fighter | Footing): number {
  const { grid, shells = [] } = battle.ground;
  const hung = shells.find((shell) => shell.hangs && isAllIn(grid.cols, shell, one))?.up ?? 0;
  const top = topUnder(battle.ground, one);
  if (top && top.high > hung) return top.roof ? 0 : top.high;
  return hung > 0 ? hung : 0 - depthUnder(battle, one);
}

/**
 * How high up somebody would come to the end of a fall: on what is under it, or as low as where it anchored itself lets
 * it.
 */
function endUnder(battle: Battle, one: Fighter): number {
  return Math.max(floorUnder(battle, one), lowestOf(one));
}

/** Whether somebody has come down on a wall a spell raised, one that goes through walls on nothing but force. */
function isInWall({ ground: { grid, cells, raised = [] } }: Battle, one: Fighter): boolean {
  if (raised.length < 1 || one.gone) return false;
  const shut = moverOf(one).phases ? GROUND.force : GROUND.solid;
  return footprintOf(grid, one).some((cell) =>
    raised.some(({ marks, high, low }) => {
      if (((marks.get(cell) ?? 0) & shut) === 0) return false;
      return low ? heightBy(one, high, low) === 'level' : (cells[cell] & shut) !== 0;
    })
  );
}

/**
 * Whether there is no room for somebody that has come down where it is, for a wall there, a door shut, or anything else
 * of the ground that nobody is in.
 */
function isOnBlock({ ground }: Battle, one: Fighter): boolean {
  return !one.up && !gaitOn(ground, { ...moverOf(one), flies: true, opens: false }).isOpen(one.at);
}

/** Whether somebody has come down on somebody else, in whose space it may not stop (see `mayShare`). */
function isOnSomebody(battle: Battle, one: Fighter): boolean {
  const { grid } = battle.ground;
  const cells = footprintOf(grid, one);
  return othersAbout(battle, one).some(
    (other) =>
      isLevelWith(one, other) && !mayShare(one, other) && footprintOf(grid, other).some((cell) => cells.includes(cell))
  );
}

/**
 * Whether one is up off what is under it with nothing holding it up there, nor its own wings or hands, nor a mount, or
 * anybody else, that is not falling itself (see {@link isBorne}); `but` those already asked about.
 */
function isLoose(battle: Battle, one: Fighter, but: readonly Fighter[] = []): boolean {
  const mount = mountOf(battle, one);
  if (mount) return isLoose(battle, mount, but);
  if ((one.up ?? 0) <= endUnder(battle, one) || one.gone) return false;
  if (one.effects.some(({ holdsUp, boon }) => holdsUp || boon?.lofted) || hasSunk(battle, one)) return false;
  if (isBorne(battle, one, but)) return false;
  if (one.dead || !flies(one)) return !clingsOn(battle, one);
  return !hovers(battle, one) && (hasCondition(one, 'prone') || speedOf(battle, one) === 0 || isDazed(battle, one));
}

/**
 * Whether one is borne up by another that is on the wing or up off the ground and does not fall itself: by whoever holds
 * it or carries it, or whom it is fastened on.
 */
function isBorne(battle: Battle, one: Fighter, but: readonly Fighter[]): boolean {
  const host = hostOf(battle, one);
  return battle.fighters.some((by) => {
    if (by === one || but.includes(by) || by.dead || by.gone || !(flies(by) || (by.up ?? 0) > 0)) return false;
    const holds = one.effects.some(
      ({ condition, carried, from }) => (condition === 'grappled' || carried) && from === by.id
    );
    return (holds || by === host || bearsSphere(battle, by, one)) && !isLoose(battle, by, [...but, one]);
  });
}

/**
 * Whether one that flies stays up in the air whatever befalls it: as it hovers, or, by the older rules, as magic has it
 * fly.
 */
function hovers(battle: Battle, one: Fighter): boolean {
  if (one.creature.speed.hover || hasBoon(one, 'drifts') || hasBoon(one, 'hovers')) return true;
  return battle.edition === '5.1' && one.effects.some((effect) => effect.boon?.fly && isMagicOn(battle, effect));
}

/** Whether one that flies is too far gone to keep itself up: incapacitated, by the newer rules alone. */
function isDazed({ edition }: Battle, one: Fighter): boolean {
  return edition !== '5.1' && !isAble(one);
}

/**
 * Has one that flies in a strong wind as its turn ends be down on the ground again (see `isInStrongWind`): it lands
 * there where it has as much of its speed left as that takes, and falls where it has not.
 */
export function blowDown(battle: Battle, one: Fighter, draw: Draw): Beat[] {
  const isHeld = one.effects.some(({ holdsUp, boon }) => holdsUp || boon?.lofted);
  const floor = floorUnder(battle, one);
  const high = (one.up ?? 0) - floor;
  if (high <= 0 || one.gone || isHeld || !isInStrongWind(battle, one)) return [];
  if (feetLeft(battle, one) < high) return fall(battle, one, draw);
  one.spent.feet += high;
  return comeDown(battle, one, floor);
}

/**
 * Has everybody up in the air come down to the ground at their ease, as nothing keeps them up there any more once a
 * fight is over, and those over what nobody comes to rest on be beside it.
 */
export function landAll(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) => (one.gone || (one.up ?? 0) <= 0 ? [] : comeDown(battle, one, 0)));
}

/** Has somebody be on what is under it, so high up, and off beside what it may not be on (see `isOnBlock`). */
function comeDown(battle: Battle, one: Fighter, floor: number): Beat[] {
  one.up = floor > 0 ? floor : undefined;
  one.overhead = floor > 0 || undefined;
  return isOnBlock(battle, one) || isOnSomebody(battle, one) ? settleBack(battle, one) : [];
}

/**
 * One falling to the floor of the pit it is over (see `fallIn`), or to the ground: harmed by a die for each ten feet of
 * it, twenty at most, less where it goes well into water (see `breakSurface`), and lying prone where it is harmed at
 * all and still up. One that a spell has fall slowly comes down so far in a round of a fight and no farther (see
 * `BoonGiven.sinks`).
 */
function fall(battle: Battle, one: Fighter, draw: Draw): Beat[] {
  const { grid, shells = [] } = battle.ground;
  const roof = topUnder(battle.ground, one)?.roof ?? shellsUnder(grid.cols, shells, one);
  const slid = roof ? settleBack(battle, one, roof) : [];
  const floor = floorUnder(battle, one);
  const pit = floor > 0 ? undefined : pitUnder(battle, one);
  const deep = (one.up ?? 0) - floor;
  const sinks = sinksBy(one);
  if (sinks !== undefined && deep > sinks && battle.turn !== '') {
    sinkTo(battle, one, (one.up ?? 0) - sinks);
    return [...slid, { is: 'fall', who: one.id, feet: sinks }];
  }
  if (lowestOf(one) > floor) return [...slid, ...hangFrom(battle, one, draw)];
  if (pit) return [...slid, { is: 'fall', who: one.id, feet: deep }, ...fallIn(battle, pit, one, draw, true)];
  const beside = comeDown(battle, one, floor);
  const dice = harmOfFall(one, deep);
  return [
    ...slid,
    { is: 'fall', who: one.id, feet: deep },
    ...beside,
    ...landSoftly(one),
    ...strikeEnd(battle, one, dice, draw),
  ];
}

/**
 * Somebody who anchored itself falling as far as that lets it and no farther, to hang there: harmed as by any fall so
 * long, and lying nowhere, as it has come down on nothing.
 */
export function hangFrom(battle: Battle, one: Fighter, draw: Draw): Beat[] {
  const low = lowestOf(one);
  const feet = (one.up ?? 0) - low;
  one.up = low || undefined;
  one.climbing = true;
  return [
    { is: 'fall', who: one.id, feet },
    ...landSoftly(one),
    ...strikeEnd(battle, one, harmOfFall(one, feet), draw, 'harness'),
  ];
}

/** What a fall is stopped by: the ground, the ceiling, or what somebody anchored itself with. */
export type FallsTo = 'ground' | 'ceiling' | 'harness';

/**
 * One coming to the end of a fall of so many dice of harm, against the ground or something else: harmed by
 * them, less where it slows itself or goes well into water, and lying prone where it is harmed at all and still up, but
 * for one that hangs.
 */
export function strikeEnd(battle: Battle, one: Fighter, dice: number, draw: Draw, against: FallsTo = 'ground'): Beat[] {
  if (one.dead || dice === 0) return [];
  const beats: Beat[] = [];
  const thrown = rollDice(`${dice}d6`, draw);
  const slowed = slowFall(battle, one, thrown.total);
  const broken = against !== 'ground' ? NOT_BROKEN : breakSurface(battle, one, thrown.total - slowed.off, draw);
  const amount = thrown.total - slowed.off - broken.off;
  const before = one.hp + one.tempHp;
  beats.push(...slowed.beats, ...broken.beats);
  beats.push(...hurt(battle, one, [{ type: 'bludgeoning', amount, thrown }], { name: FALLING }, draw));
  const harmed = one.hp + one.tempHp < before;
  if (harmed && against !== 'harness' && isUp(one) && !hasCondition(one, 'prone')) {
    beats.push(...bring(battle, one, { is: 'prone' }, { name: FALLING, by: one.id }));
  }
  return beats;
}

/** What water takes off the harm of a fall where there is none at the end of it. */
const NOT_BROKEN = { off: 0, beats: [] };

/** How many d6 a fall of so many feet harms by: one for each ten feet of it, twenty at most. */
export function diceOfFall(feet: number): number {
  return Math.min(MOST_DICE, Math.floor(feet / FEET_A_DIE));
}

/**
 * How many d6 a fall of so many feet harms somebody by: none one who falls so far unhurt (see `BoonGiven.fallsWell`),
 * or slowly (see `BoonGiven.sinks`).
 */
export function harmOfFall(one: Fighter, feet: number): number {
  if (sinksBy(one) !== undefined) return 0;
  const well = Math.max(0, ...boonsOf(one).map(({ fallsWell }) => fallsWell ?? 0));
  return feet <= well && canAct(one) ? 0 : diceOfFall(feet);
}
