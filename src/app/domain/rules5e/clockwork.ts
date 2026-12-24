import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { dropEffects, traitOf } from '@axe/domain/rules5e/conditions';
import type { GearId } from '@axe/domain/rules5e/gear-goods';
import { goodsLeft } from '@axe/domain/rules5e/gear-held';
import { DEVICE, DEVICE_KINDS, deviceOf, gearName } from '@axe/domain/rules5e/gear-names';
import { TOY_LAID } from '@axe/domain/rules5e/laid-gear';
import { layDown } from '@axe/domain/rules5e/laid-things';
import { ROUNDS_A_DAY, ROUNDS_AN_HOUR } from '@axe/domain/rules5e/rounds';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';

/**
 * The tiny clockwork devices a rock gnome makes: how many it may have, what each of them does as it is played with, how
 * long they last, and the toy that goes about by itself where it was put down. Each is told on whoever made it for as
 * long as it goes, and is there for the party to use, as its goods are.
 */

const ROUND_S = 6;
/** How many of them one may have at a time. */
const MOST = 3;
/** The rounds one goes for, by each book, and those it takes to make it. */
const LASTS: Readonly<Record<RulesEdition, number>> = { '5.1': ROUNDS_A_DAY, '5.2.1': 8 * ROUNDS_AN_HOUR };
const MAKING: Readonly<Record<RulesEdition, number>> = { '5.1': ROUNDS_AN_HOUR, '5.2.1': ROUNDS_AN_HOUR / 6 };
/** What the older rules have one made with, and out of. */
const TOOLS = 'tinkers-tools' satisfies GearId;
const PARTS = 'clockwork-parts' satisfies GearId;

/** What a toy goes by among the goods. */
const TOY = `${DEVICE}toy`;

/** The devices of a fighter’s own making that still go. */
function madeBy({ id, effects }: Fighter): EffectOn[] {
  return effects.filter(({ name, from }) => from === id && deviceOf(name) !== undefined);
}

/**
 * What one may make a device do now, with nobody to fight: nothing for whoever knows nothing of them, or has enough.
 */
export function devicesToMake(battle: Battle, fighter: Fighter): readonly string[] {
  const { edition, leisure } = battle;
  if (!leisure || !traitOf(fighter, 'tinkers') || madeBy(fighter).length >= MOST) return [];
  const isSupplied = edition !== '5.1' || [TOOLS, PARTS].every((id) => goodsLeft(battle, id) > 0);
  return isSupplied ? DEVICE_KINDS[edition].map((kind) => `${DEVICE}${kind}`) : [];
}

/** The seconds it takes to make a device, or to see to one for it to go on for as long again. */
export const secondsToMake = ({ edition }: Pick<Battle, 'edition'>): number => MAKING[edition] * ROUND_S;

/** Has a fighter make a device, which goes for as long as it does from when it is done. */
export function makeDevice(battle: Battle, fighter: Fighter, id: string): void {
  if (!devicesToMake(battle, fighter).includes(id)) return;
  fighter.effects.push({ name: gearName(id), from: fighter.id, turns: lastingFrom(battle) });
}

function lastingFrom({ edition }: Battle): number {
  return LASTS[edition] + MAKING[edition];
}

/** The devices of its own a fighter may see to, by what they are: by the older rules, with its tools and an hour. */
export function devicesToMend(battle: Battle, fighter: Fighter): string[] {
  const { edition, leisure } = battle;
  if (edition !== '5.1' || !leisure || goodsLeft(battle, TOOLS) < 1) return [];
  return ownKinds(fighter);
}

/** The devices of its own a fighter may take to pieces, by what they are. */
export function ownKinds(fighter: Fighter): string[] {
  return [...new Set(madeBy(fighter).map(({ name }) => deviceOf(name)!))];
}

/** Has a fighter see to a device of its own, the one of those of a kind that has the least time left. */
export function mendDevice(battle: Battle, fighter: Fighter, id: string): void {
  const [one] = shortest(fighter, id);
  if (one) one.turns = lastingFrom(battle);
}

function shortest(fighter: Fighter, id: string): EffectOn[] {
  const those = madeBy(fighter).filter(({ name }) => deviceOf(name) === id);
  return those.sort((a, b) => (a.turns ?? 0) - (b.turns ?? 0));
}

/**
 * Has a fighter take a device of its own to pieces, what it was made of being there again (see `goodsLeft`), and
 * whatever lies about of it gone.
 */
export function dismantle(battle: Battle, fighter: Fighter, id: string): Beat[] {
  const [one] = shortest(fighter, id);
  const beats = dropEffects(fighter, (on) => on === one);
  sweepToys(battle);
  return beats;
}

/** What playing with a device takes of a turn: by the newer rules a bonus action, and by the older what it says. */
export function takesOf({ edition }: Pick<Battle, 'edition'>, id: string): 'action' | 'bonus' | 'free' {
  if (edition !== '5.1') return 'bonus';
  return id === `${DEVICE}fire-starter` ? 'action' : 'free';
}

/**
 * The devices somebody may play with: any there are, but for the fire starter of the older rules, its maker’s alone.
 */
export function devicesToPlay(battle: Battle, fighter: Fighter): string[] {
  const { edition, fighters } = battle;
  const all = [...new Set(fighters.flatMap(({ effects }) => effects.flatMap(({ name }) => deviceOf(name) ?? [])))];
  return all.filter((id) => {
    if (id === TOY || goodsLeft(battle, id) < 1) return false;
    return edition !== '5.1' || takesOf(battle, id) === 'free' || ownKinds(fighter).includes(id);
  });
}

/**
 * What of a turn it takes a fighter to light a candle or a torch with a device the party has, in place of a tinderbox;
 * nothing where there is none that does.
 */
export function kindledWith(battle: Battle, fighter: Fighter): 'action' | 'bonus' | undefined {
  const [id] = devicesToPlay(battle, fighter).filter((one) => LIGHTING.includes(one));
  if (id === undefined) return undefined;
  return takesOf(battle, id) === 'bonus' ? 'bonus' : 'action';
}

const LIGHTING: readonly string[] = [`${DEVICE}fire-starter`, `${DEVICE}ignites`];

/** Has a toy put down at a cell, to go about by itself from there on the turns of whoever made it. */
export function putDownToy(battle: Battle, at: number): void {
  const maker = makerOfToy(battle);
  if (maker) layDown(battle, maker, TOY_LAID, [at]);
}

/** Whoever made a toy that is not lying about anywhere yet. */
function makerOfToy({ fighters, standing }: Battle): Fighter | undefined {
  const count = <T>(all: readonly T[], is: (one: T) => boolean): number => all.filter(is).length;
  return fighters.find(
    ({ id, effects }) =>
      count(effects, ({ name }) => deviceOf(name) === TOY) >
      count(standing, ({ spell, from }) => spell === TOY_LAID && from === id)
  );
}

/** Takes away the toys that lie about and go no more: those whose makers have none that does. */
function sweepToys(battle: Battle): void {
  const left = new Map(battle.fighters.map(({ id, effects }) => [id, effects.filter(isToy).length]));
  battle.standing = battle.standing.filter(({ spell, from }) => {
    if (spell !== TOY_LAID) return true;
    const more = left.get(from) ?? 0;
    left.set(from, more - 1);
    return more > 0;
  });
}

const isToy = ({ name }: EffectOn): boolean => deviceOf(name) === TOY;

/** How hard such a toy is to hit, and the hit points it has, tiny as it is. */
export const TOY_BODY = { ac: 5, hp: 1 } as const;

const TOY_ID = /^toy:(\d+)$/;

/** What a toy that goes about by itself is named by as a target: where it is. */
export function toyIdOf(at: number): string {
  return `toy:${at}`;
}

/** Where the toy of a name is, or nothing for the name of anything else. */
export function toyAt(id: string): number | undefined {
  const found = TOY_ID.exec(id);
  return found ? Number(found[1]) : undefined;
}

/** The cells the toys that go about by themselves are at. */
export function toysAbout({ standing }: Battle): number[] {
  return standing.flatMap(({ spell, centre }) => (spell === TOY_LAID && centre !== undefined ? [centre] : []));
}

/** Has a toy that goes about at a cell be broken: its maker has one device less. */
export function breakToy(battle: Battle, at: number): Beat[] {
  const toy = battle.standing.find(({ spell, centre }) => spell === TOY_LAID && centre === at);
  const maker = battle.fighters.find(({ id }) => id === toy?.from);
  if (!toy) return [];
  battle.standing = battle.standing.filter((one) => one !== toy);
  const [on] = maker ? shortest(maker, TOY) : [];
  return maker && on ? dropEffects(maker, (one) => one === on) : [];
}

/**
 * Has the toys a fighter made go five feet across the ground some way or other where they were put down, as each of its
 * turns begins: a die says which way of those there are, and one with nowhere to go stays where it is.
 */
export function roveToys(battle: Battle, fighter: Fighter, draw: Draw): void {
  if (!battle.standing.some(({ spell }) => spell === TOY_LAID)) return;
  sweepToys(battle);
  for (const one of battle.standing) {
    if (one.spell !== TOY_LAID || one.from !== fighter.id || one.centre === undefined) continue;
    const open = cellsBeside(battle, one.centre);
    if (open.length < 1) continue;
    one.centre = open[rollDie(open.length, draw) - 1];
    one.cells = [one.centre];
  }
}

/** The level cells five feet away from one, in the order they stand in. */
function cellsBeside({ ground }: Battle, at: number): number[] {
  const { grid } = ground;
  const [col, row] = [at % grid.cols, Math.floor(at / grid.cols)];
  const from = { at, span: 1 };
  const near = [-1, 0, 1].flatMap((down) => [-1, 0, 1].map((across) => [col + across, row + down]));
  return near
    .filter(([x, y]) => x >= 0 && y >= 0 && x < grid.cols && y < grid.rows)
    .map(([x, y]) => y * grid.cols + x)
    .filter((cell) => cell !== at && feetBetween(grid, from, { at: cell, span: 1 }) <= FEET_A_CELL)
    .filter((cell) => !groundIs(ground, cell, GROUND.solid | GROUND.gap | GROUND.door));
}
