import { ANIMATED_IMMUNE } from '@axe/domain/rules5e/animated-things';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, isDown, isUp, othersAbout } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  feetBetween,
  type Footing,
  footprintOf,
  hasRoom,
  reachOf,
  wayTo,
} from '@axe/domain/rules5e/battle-ground';
import { type Creature, DAMAGE_KINDS, type SmallAction } from '@axe/domain/rules5e/rules-data';

/** What serves whoever called it by a spell and is no creature of the books: a force that fetches, and one that carries. */
export const HELPERS = ['unseen-servant', 'floating-disk'] as const;
export type Helper = (typeof HELPERS)[number];

/** How many feet a servant moves at a word of whoever called it. */
const SERVANT_FEET = 15;
/** How far off whoever called it a disk may be before it comes after that one, in feet. */
const DISK_WITHIN = 20;

const COMMANDS: SmallAction = {
  kind: 'companion',
  name: 'Command Servant',
  text: 'Its unseen servant moves up to 15 feet, and can do something simple with an object there. The spell ends if that takes it more than 60 feet away.',
  bids: 'moves',
  range: SERVANT_FEET,
};

export function isHelper(id: string): id is Helper {
  return (HELPERS as readonly string[]).includes(id);
}

/** The stat block of what serves whoever called it: a servant nobody sees, or a disk nothing harms. */
export function helperNamed(id: Helper): Creature {
  const shared = {
    id,
    type: 'construct',
    alignment: 'unaligned',
    ac: 10,
    hp: 1,
    hitDice: '',
    initiative: 0,
    passivePerception: 5,
    conditionImmune: [...ANIMATED_IMMUNE],
    cr: 0,
    xp: 0,
  } as const satisfies Partial<Creature>;
  if (id === 'floating-disk') {
    return {
      ...shared,
      name: 'Floating Disk',
      size: 'small',
      speed: { walk: 30, hover: true },
      scores: [10, 10, 10, 1, 1, 1],
      saves: [0, 0, 0, -5, -5, -5],
      immune: [...DAMAGE_KINDS],
    };
  }
  return {
    ...shared,
    name: 'Unseen Servant',
    size: 'medium',
    speed: { walk: 30 },
    scores: [2, 10, 10, 1, 1, 1],
    saves: [-4, 0, 0, -5, -5, -5],
    traits: [{ name: 'Invisibility', text: 'It is invisible.', boon: { conditions: ['invisible'] } }],
  };
}

/** Whether somebody called up is a thing of a kind that serves (see {@link HELPERS}), and still there. */
function helpersOf({ fighters, about = [] }: Battle, kind: Helper, by?: string): Fighter[] {
  return [...fighters, ...about].filter(
    (one) =>
      one.creature.id === kind && one.calledBy !== undefined && isUp(one) && (by === undefined || one.calledBy === by)
  );
}

/** What somebody may have a servant it has called do, with a bonus action in a fight; with none on, a hand moves it. */
export function servantDeeds(battle: Battle, caller: Fighter): SmallAction[] {
  return !battle.leisure && helpersOf(battle, 'unseen-servant', caller.id).length > 0 ? [COMMANDS] : [];
}

/** The way a helper would go to a cell with so many feet, which nobody stands on; nothing where it does not get there. */
function wayOf(battle: Battle, helper: Fighter, to: number, feet: number): number[] | undefined {
  if (to === helper.at || !isFree(battle, helper, to)) return undefined;
  const reach = reachOf(battle.ground, { at: helper.at, span: helper.span }, feet);
  return Number.isFinite(reach.feet[to]) && reach.feet[to] <= feet ? wayTo(reach, to) : undefined;
}

function isFree(battle: Battle, helper: Fighter, at: number): boolean {
  const { ground } = battle;
  const spot: Footing = { at, span: helper.span };
  if (!hasRoom(ground, spot)) return false;
  const cells = new Set(footprintOf(ground.grid, spot));
  return !othersAbout(battle, helper).some((one) => footprintOf(ground.grid, one).some((cell) => cells.has(cell)));
}

/** Whether somebody may send its servant to a cell now. */
export function maySendServant(battle: Battle, caller: Fighter, to: number): boolean {
  return helpersOf(battle, 'unseen-servant', caller.id).some(
    (one) => wayOf(battle, one, to, SERVANT_FEET) !== undefined
  );
}

/** Sends the servant of somebody that gets to a cell there. */
export function sendServant(battle: Battle, caller: Fighter, to: number | undefined): Beat[] {
  if (to === undefined) return [];
  for (const servant of helpersOf(battle, 'unseen-servant', caller.id)) {
    const way = wayOf(battle, servant, to, SERVANT_FEET);
    if (way) return [goAlong(battle.ground, servant, way)];
  }
  return [];
}

function goAlong({ grid }: BattleGround, one: Fighter, way: number[]): Beat {
  const from = one.at;
  one.at = way.at(-1)!;
  return { is: 'walk', who: one.id, way, feet: feetBetween(grid, { at: from, span: one.span }, one), how: 'along' };
}

/**
 * Has the disks that have been left more than 20 feet behind come after whoever called them, as far as they find a way,
 * with whoever lies on them, fallen or dead.
 */
export function trailBehind(battle: Battle): Beat[] {
  return helpersOf(battle, 'floating-disk').flatMap((disk): Beat[] => {
    const caller = fighterOf(battle, disk.calledBy!);
    const { ground } = battle;
    const feetTo = (at: number): number => feetBetween(ground.grid, { at, span: disk.span }, caller!);
    if (!caller || feetTo(disk.at) <= DISK_WITHIN) return [];
    const reach = reachOf(ground, { at: disk.at, span: disk.span }, Infinity);
    const [near] = [...ground.cells.keys()]
      .filter(
        (cell) => Number.isFinite(reach.feet[cell]) && feetTo(cell) < feetTo(disk.at) && isFree(battle, disk, cell)
      )
      .sort(
        (a, b) =>
          Math.max(0, feetTo(a) - DISK_WITHIN) - Math.max(0, feetTo(b) - DISK_WITHIN) || reach.feet[a] - reach.feet[b]
      );
    if (near === undefined) return [];
    const way = wayTo(reach, near);
    const lying = battle.fighters.filter((one) => one !== disk && one.at === disk.at && (isDown(one) || one.dead));
    return [disk, ...lying].map((one) => goAlong(ground, one, [...way]));
  });
}
