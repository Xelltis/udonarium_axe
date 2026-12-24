import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import {
  canAct,
  canReact,
  flies,
  hasCondition,
  isHere,
  isUp,
  orderIn,
  othersAbout,
  takeReaction,
} from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  hasRoom,
  isUnshut,
} from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { dropEffects, halfSpeedOf, ownFeetLeft, speedOf } from '@axe/domain/rules5e/conditions';
import { bring, inflict } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { MOUNT, mountOf, onFoot, thoseOn } from '@axe/domain/rules5e/mounted';
import { CELLS_OF_SIZE, type Creature, CREATURE_SIZES } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { fallIn, pitUnder, type Snare } from '@axe/domain/rules5e/snares';
import { rightAfter } from '@axe/domain/rules5e/summons';
import { isSaddledToRide } from '@axe/domain/rules5e/tack';
import { placeOf, toldMoved } from '@axe/domain/rules5e/trails';
import { beginLed } from '@axe/domain/rules5e/turn-bounds';

/** What it takes to keep one's seat, by both books. */
export const SEAT_DC = 10;

/** What keeping it is told of as. */
const SEAT: HouseName = 'seat';
/** What letting somebody on its back, and landing on one's feet as a mount falls, are told of as to be picked. */
const BEARS: HouseName = 'bears-rider';
const LANDS: HouseName = 'lands-on-feet';

/** How many ride one mount: whoever is in front, and one behind. */
const MOST_ON = 2;

/** The kinds of creatures that bear others: those that go on four legs or have a back to sit on, all but swarms. */
const BEARING: ReadonlySet<string> = new Set(['beast', 'dragon', 'monstrosity']);

/** Those with a back to sit on that are of other kinds, or may be as a spell calls them up, by their ids. */
const BEARERS: ReadonlySet<string> = new Set([
  'elk',
  'nightmare',
  'otherworldly-steed',
  'pegasus',
  'unicorn',
  'warhorse-skeleton',
]);

/** Those taken to be trained to bear a rider: the tame ones that are sold to be ridden. */
const TRAINED: ReadonlySet<string> = new Set([
  'camel',
  'draft-horse',
  'elephant',
  'mastiff',
  'mule',
  'pony',
  'riding-horse',
  'warhorse',
]);

/** The spells that call up a steed which goes as whoever called it has it go, whatever creature it is. */
const STEEDS: ReadonlySet<string> = new Set(['figurine-of-the-obsidian-steed', 'find-steed', 'phantom-steed']);

/** Whether a creature has a back to sit on, for whoever is small enough. */
export function hasBack({ id, type, swarm, tags = [] }: Pick<Creature, 'id' | 'type' | 'swarm' | 'tags'>): boolean {
  if (swarm) return false;
  return BEARING.has(type) || BEARERS.has(id) || TRAINED.has(id) || tags.includes(MOUNT);
}

/** Whether a creature has a body somebody of a size may sit on: one at least a size larger, with a back to it. */
export function bears({ creature }: Pick<Fighter, 'creature'>, rider: Pick<Fighter, 'creature'>): boolean {
  return CREATURE_SIZES.indexOf(creature.size) > CREATURE_SIZES.indexOf(rider.creature.size) && hasBack(creature);
}

/** Whether a creature is a steed a spell has called up, which comes as it is to be ridden. */
function isSteed({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(({ binds, name }) => binds === true && STEEDS.has(name));
}

/** Whether a creature is what a figurine has become for a while, which obeys whoever threw that down. */
function isFigurine({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(({ binds, name }) => binds === true && name.startsWith('figurine-of-'));
}

/** Whether a creature heeds nobody (see `BoonGiven.unruly`). */
function isUnruly({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(({ boon }) => boon?.unruly === true);
}

/** Whether a creature has on what it takes for anybody to ride it (see `isSaddledToRide`), as a steed called up has. */
export function isFitToRide(mount: Fighter): boolean {
  return isSteed(mount) || isSaddledToRide(mount);
}

/** Whether a creature lets another ride it: a friend of its, while it has its wits about it. */
export function isWillingToBear(mount: Fighter, rider: Fighter): boolean {
  return mount.side === rider.side && mount.home === rider.home;
}

/**
 * Whether a creature goes as somebody riding it has it go: one trained to bear a rider, or the steed that one has called
 * up. One that only has the shape of such a beast, and wits of its own, does not.
 */
export function mayLead(mount: Fighter, rider: Fighter): boolean {
  if (mount.unshaped || mount.unshifted) return false;
  if (mount.calledBy === rider.id && (isSteed(mount) || isFigurine(mount))) return !isUnruly(mount);
  return TRAINED.has(mount.creature.id) || mount.creature.tags?.includes(MOUNT) === true;
}

/**
 * Whether somebody has the feet left to get on or off, which takes half its speed, and by the older rules has done
 * neither yet this turn; with no fight on it always has.
 */
function hasTimeForSeat(battle: Battle, rider: Fighter): boolean {
  if (!canAct(rider) || hasCondition(rider, 'prone') || speedOf(battle, rider) <= 0) return false;
  if (battle.leisure) return true;
  if (battle.edition === '5.1' && rider.spent.seated) return false;
  return ownFeetLeft(battle, rider) >= halfSpeedOf(battle, rider);
}

/** Whether a creature would let somebody on its back as things stand, were that one beside it. */
export function isRideFor(battle: Battle, rider: Fighter, mount: Fighter): boolean {
  if (rider === mount || rider.riding || mount.riding || thoseOn(battle, rider).length > 0) return false;
  if (!isUp(mount) || !canAct(mount) || hasCondition(mount, 'prone') || !isWillingToBear(mount, rider)) return false;
  return bears(mount, rider) && thoseOn(battle, mount).length < MOST_ON;
}

/** Whether somebody stands where it might get on the back of a creature that bears it, had it the feet left to. */
function isBesideMount(battle: Battle, rider: Fighter, mount: Fighter): boolean {
  return isRideFor(battle, rider, mount) && feetBetween(battle.ground.grid, rider, mount) <= FEET_A_CELL;
}

/** Whether somebody may get on the back of a creature as things stand. */
export function mayGetOn(battle: Battle, rider: Fighter, mount: Fighter): boolean {
  return isBesideMount(battle, rider, mount) && isFitToRide(mount) && hasTimeForSeat(battle, rider);
}

/** Those somebody might get on the back of from where it stands, whether or not it has the feet left to this turn. */
export function mountsBeside(battle: Battle, rider: Fighter): Fighter[] {
  return battle.fighters.filter((one) => isBesideMount(battle, rider, one));
}

/** Whether somebody getting on a creature may lead it: one that is led by nobody yet. */
export function mayLeadNow(battle: Battle, rider: Fighter, mount: Fighter): boolean {
  return mayLead(mount, rider) && !thoseOn(battle, mount).some(({ riding }) => riding?.leads);
}

/**
 * Has somebody get on the back of a creature within five feet, for half its speed, to have it go as it is led or as it
 * likes. One that is led acts from then on in the turns of whoever leads it, this one among them, and comes right after
 * that one in the order.
 */
export function getOn(battle: Battle, rider: Fighter, mount: Fighter, leads: boolean, draw: Draw): Beat[] {
  if (!mayGetOn(battle, rider, mount)) return [];
  const isLed = leads && mayLeadNow(battle, rider, mount);
  const about = { is: 'bears', who: rider.id, name: SEAT } as const;
  if (!mayLead(mount, rider) && !decides(battle, mount, about, { id: 'bear', name: BEARS }, () => true)) return [];
  rider.spent.feet += halfSpeedOf(battle, rider);
  rider.spent.seated = true;
  const way = [rider.at, mount.at];
  rider.riding = { on: mount.id, at: mount.at, ...(isLed ? { leads: true as const } : {}) };
  sitOn(rider, mount);
  const beats: Beat[] = [
    { is: 'mounts', who: rider.id, on: mount.id, way, ...(isLed ? { leads: true as const } : {}) },
  ];
  if (isUnruly(mount)) return [...beats, ...carriedOff(battle, rider, mount, draw)];
  return isLed ? [...beats, ...takeLead(battle, rider, mount, 'anew', draw)] : beats;
}

/** Has one that heeds nobody take whoever got on it off to another plane, itself gone with that. */
function carriedOff(battle: Battle, rider: Fighter, mount: Fighter, draw: Draw): Beat[] {
  rider.riding = undefined;
  const name = mount.effects.find(({ binds }) => binds)?.name ?? '';
  const from = { name, by: mount.id, ownWay: name };
  const taken = inflict(battle, mount, rider, { away: true }, from, { magical: true }, draw);
  return [...taken, ...dropEffects(mount, ({ binds }) => binds === true)];
}

/**
 * Has a mount act from then on in the turns of whoever leads it, this one among them, and come right after that one;
 * what becomes of one that has had its turn of the round already is told (see `beginLed`).
 */
function takeLead(battle: Battle, rider: Fighter, mount: Fighter, gone: 'anew' | 'over', draw: Draw): Beat[] {
  if (battle.leisure) return [];
  const order = orderIn(battle);
  const hasGone = order.indexOf(mount.id) < order.indexOf(rider.id);
  const beats = beginLed(battle, rider, draw, hasGone ? gone : undefined);
  mount.initiative = rightAfter(rider);
  if (battle.order) battle.order = movedAfter(battle.order, mount.id, rider.id);
  return beats;
}

/** Whether somebody on the back of a creature may take the lead of it, or let it go as it likes where it leads it. */
export function mayTurnReins(battle: Battle, rider: Fighter): boolean {
  const mount = mountOf(battle, rider);
  return !!mount && canAct(rider) && (rider.riding?.leads === true || mayLeadNow(battle, rider, mount));
}

/**
 * Has somebody lead the creature it rides from now on, or let that go as it likes, in turns of its own. One led that has
 * had its turn of this round goes nowhere till the next: moving and acting all the same is for one just got on.
 */
export function turnReins(battle: Battle, rider: Fighter, draw: Draw): Beat[] {
  const mount = mountOf(battle, rider);
  if (!mount || !rider.riding || !mayTurnReins(battle, rider)) return [];
  const { leads: isLed, ...riding } = rider.riding;
  rider.riding = isLed ? riding : { ...riding, leads: true };
  const told: Beat = { is: 'reins', who: rider.id, on: mount.id, leads: !isLed };
  return [told, ...(isLed ? [] : takeLead(battle, rider, mount, 'over', draw))];
}

/** An order with one of those in it right after another. */
export function movedAfter(order: readonly string[], who: string, after: string): string[] {
  const rest = order.filter((one) => one !== who);
  const at = rest.indexOf(after);
  return at < 0 ? [...order] : [...rest.slice(0, at + 1), who, ...rest.slice(at + 1)];
}

/** Has somebody be just where the one is whose back it is on: a rider takes up the space of its mount. */
export function sitOn(rider: Fighter, mount: Fighter): void {
  rider.at = mount.at;
  rider.span = mount.span;
  rider.up = mount.up;
  rider.within = mount.within;
  rider.overhead = mount.overhead;
  rider.climbing = undefined;
  if (rider.riding) rider.riding = { ...rider.riding, at: mount.at, up: mount.up };
}

/** Brings those on the back of a creature along as it has come to be somewhere else. */
export function bringRiders(battle: Battle, mount: Fighter): Beat[] {
  return thoseOn(battle, mount).flatMap((rider) => bringRider(rider, mount));
}

function bringRider(rider: Fighter, mount: Fighter): Beat[] {
  const from = placeOf(rider);
  sitOn(rider, mount);
  return toldMoved(rider, from, 'along');
}

/**
 * Has those on the back of a creature be left where they are, as it goes from there by magic that takes none of them
 * along with it; and somebody off the back of its mount, as large as it is, as it goes from there so itself.
 */
export function partFromSeat(battle: Battle, fighter: Fighter, bringsRiders = false): Beat[] {
  const left = bringsRiders
    ? []
    : thoseOn(battle, fighter).flatMap((rider) => comeOff(battle, rider, 'parted', rider.at));
  if (!fighter.riding) return left;
  return [...left, ...comeOff(battle, fighter, 'parted', fighter.at)];
}

/**
 * The cells within five feet of a space somebody off its mount may come down on, the nearest of them first: none but
 * those of the pit where the two of them are down in one.
 */
function landings(battle: Battle, rider: Fighter, about: Footing): number[] {
  const { ground } = battle;
  const { grid } = ground;
  const pit = (about.up ?? 0) < 0 ? pitUnder(battle, about) : undefined;
  const isDown = (cell: number): boolean => !pit || (pit.over ?? pit.cells).includes(cell);
  const span = CELLS_OF_SIZE[rider.creature.size];
  const taken = new Set(othersAbout(battle, rider).flatMap((one) => footprintOf(grid, one)));
  const middle = (at: number, wide: number): [number, number] => [
    (at % grid.cols) + wide / 2,
    Math.floor(at / grid.cols) + wide / 2,
  ];
  const [x, y] = middle(about.at, about.span);
  const far = (at: number): number => Math.hypot(middle(at, span)[0] - x, middle(at, span)[1] - y);
  const found: number[] = [];
  for (let at = 0; at < ground.cells.length; at++) {
    const spot = { ...about, at, span };
    if (feetBetween(grid, spot, about) > FEET_A_CELL || footprintOf(grid, spot).length !== span ** 2) continue;
    if (footprintOf(grid, spot).some((cell) => taken.has(cell) || !isDown(cell))) continue;
    if (hasRoom(ground, spot, flies(rider) || pit !== undefined) && isUnshut(ground, about, spot)) found.push(at);
  }
  return found.sort((a, b) => far(a) - far(b) || a - b);
}

/** The cells somebody may get down from its mount to, for half its speed. */
export function cellsToGetOff(battle: Battle, rider: Fighter): number[] {
  if (!mountOf(battle, rider) || !hasTimeForSeat(battle, rider)) return [];
  return landings(battle, onFoot(rider), rider);
}

/** Has somebody get down from its mount to a cell beside it. */
export function getOff(battle: Battle, rider: Fighter, at: number): Beat[] {
  if (!cellsToGetOff(battle, rider).includes(at)) return [];
  rider.spent.feet += halfSpeedOf(battle, rider);
  rider.spent.seated = true;
  return comeOff(battle, rider, 'down', at);
}

/** How somebody comes off its mount: by getting down, thrown, onto its feet as that falls, or parted from it. */
export type ComesOff = 'down' | 'thrown' | 'feet' | 'parted';

/**
 * Has somebody be off its mount, on the free cell within five feet of where that is, or was, that is nearest, or on one
 * told; and lying there, where it is thrown.
 */
export function comeOff(battle: Battle, rider: Fighter, how: ComesOff, to?: number): Beat[] {
  const { riding } = rider;
  if (!riding) return [];
  const about: Footing = {
    at: rider.at,
    span: rider.span,
    up: rider.up,
    within: rider.within,
    overhead: rider.overhead,
  };
  rider.riding = undefined;
  const [nearest = rider.at] = to === undefined ? landings(battle, rider, about) : [to];
  rider.span = CELLS_OF_SIZE[rider.creature.size];
  rider.at = nearest;
  const beats: Beat[] = [{ is: 'dismounts', who: rider.id, from: riding.on, how, way: [about.at, nearest] }];
  if (how === 'thrown' && isUp(rider))
    beats.push(...bring(battle, rider, { is: 'prone' }, { name: SEAT, by: rider.id }));
  return beats;
}

/** Has somebody do what it takes to keep its seat, and answers whether it does. */
function keepSeat(battle: Battle, rider: Fighter, draw: Draw): { made: boolean; beats: Beat[] } {
  const { made, beat } = rollSave(battle, rider, 'dex', SEAT_DC, { name: SEAT, by: undefined }, draw);
  return { made, beats: [beat] };
}

/**
 * Has those riding come off whom nothing bears any more, or who do not keep their seats: whoever has been moved off its
 * mount by itself, or its mount from under it, or is no smaller than that now, or not borne willingly; whoever has no
 * hit points left; and, on a save, whoever is knocked prone. As a mount is knocked down, those on it get off onto their
 * feet by a reaction or are thrown by the older rules, and by the newer ones keep their seats on a save. The rest are
 * where their mounts are, and as large.
 */
export function settleRiding(battle: Battle, draw: Draw): Beat[] {
  return battle.fighters.flatMap((rider) => (rider.riding ? settleSeat(battle, rider, draw) : []));
}

function settleSeat(battle: Battle, rider: Fighter, draw: Draw): Beat[] {
  const mount = mountOf(battle, rider);
  if (!isHere(rider) && !rider.dead) {
    rider.riding = undefined;
    rider.span = CELLS_OF_SIZE[rider.creature.size];
    return [];
  }
  if (!mount || mount.gone || isMovedOff(rider, mount)) return comeOff(battle, rider, 'parted');
  if (!isUp(rider)) return comeOff(battle, rider, 'thrown');
  const pit = (rider.up ?? 0) < 0 ? undefined : pitUnder(battle, mount);
  if (pit && (mount.up ?? 0) < 0) return fallAfter(battle, rider, mount, pit, draw);
  if (isMovedUnder(battle, rider, mount)) return [...heldOn(battle, rider, draw), ...settleSeat(battle, rider, draw)];
  const hasFallen = !isUp(mount) || hasCondition(mount, 'prone');
  if (hasFallen && !rider.riding?.kept) return fallWith(battle, rider, mount, draw);
  if (!hasFallen && rider.riding?.kept) rider.riding = { ...rider.riding, kept: undefined };
  if (!bears(mount, rider) || !isWillingToBear(mount, rider)) return comeOff(battle, rider, 'parted');
  const beats = hasCondition(rider, 'prone') ? knockedOnIt(battle, rider, draw) : [];
  return rider.riding ? [...beats, ...bringRider(rider, mount)] : beats;
}

/** Whether somebody has been moved off the back of its mount, or is on another plane than that. */
function isMovedOff(rider: Fighter, mount: Fighter): boolean {
  const { at, up = 0 } = rider.riding ?? rider;
  return rider.at !== at || (rider.up ?? 0) !== up || rider.within !== mount.within;
}

/**
 * Whether a mount has been moved against its will from under somebody who has not come along yet: whatever moves it of
 * its own will brings those on its back along as it goes (see `bringRiders`), up into the air and down again excepted,
 * which it does so in a turn of its own.
 */
function isMovedUnder({ turn }: Battle, { riding }: Fighter, mount: Fighter): boolean {
  if (!riding) return false;
  if (mount.at !== riding.at) return true;
  return (mount.up ?? 0) !== (riding.up ?? 0) && turn !== mount.id && mount.ledIn?.by !== turn;
}

/** Has somebody whose mount is moved from under it come along with that, or fall off where it was. */
function heldOn(battle: Battle, rider: Fighter, draw: Draw): Beat[] {
  const { made, beats } = keepSeat(battle, rider, draw);
  const mount = mountOf(battle, rider);
  return [...beats, ...(made && mount ? bringRider(rider, mount) : comeOff(battle, rider, 'thrown'))];
}

/** Has somebody whose mount has gone down a pit under it fall in after that. */
function fallAfter(battle: Battle, rider: Fighter, mount: Fighter, pit: Snare, draw: Draw): Beat[] {
  const [at = mount.at] = landings(battle, onFoot(rider), mount);
  return [...comeOff(battle, rider, 'parted', at), ...fallIn(battle, pit, rider, draw)];
}

/** What becomes of somebody whose mount goes down under it. */
function fallWith(battle: Battle, rider: Fighter, mount: Fighter, draw: Draw): Beat[] {
  if (battle.edition === '5.1') {
    const about = { is: 'lands' as const, who: mount.id, name: SEAT };
    const mayLand =
      canReact(rider) && decides(battle, rider, about, { id: 'land', name: LANDS, reaction: true }, () => true);
    if (mayLand) takeReaction(rider);
    return comeOff(battle, rider, mayLand ? 'feet' : 'thrown');
  }
  const { made, beats } = keepSeat(battle, rider, draw);
  if (!made) return [...beats, ...comeOff(battle, rider, 'thrown')];
  if (!isUp(mount)) return [...beats, ...comeOff(battle, rider, 'feet')];
  if (rider.riding) rider.riding = { ...rider.riding, kept: true };
  return beats;
}

/** What becomes of somebody knocked prone on the back of its mount: it keeps its seat, and is up, or is thrown. */
function knockedOnIt(battle: Battle, rider: Fighter, draw: Draw): Beat[] {
  const { made, beats } = keepSeat(battle, rider, draw);
  if (!made) return [...beats, ...comeOff(battle, rider, 'thrown')];
  return [...beats, ...dropEffects(rider, ({ condition }) => condition === 'prone')];
}
