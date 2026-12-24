import {
  type Battle,
  type Beat,
  type Fighter,
  markAnew,
  type Passage,
  spellLeft,
  type StandingSpell,
} from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, GROUND, groundIs, hasLine } from '@axe/domain/rules5e/battle-ground';
import { canSeeAt } from '@axe/domain/rules5e/conditions';
import { openPassage, passageAimedAt } from '@axe/domain/rules5e/passages';
import { ROUNDS_WITHOUT_END, type Spell } from '@axe/domain/rules5e/rules-data';
import { lidAt, shutLid } from '@axe/domain/rules5e/snares';
import type { Lock } from '@axe/domain/rules5e/thieving';
import { cellCount } from '@axe/domain/tabletop/fog/cell-grid';

/**
 * What a spell does to a door or a wall it is pointed at: undoes the lock, or whatever else holds a door shut; keeps a
 * shut door from everybody but the party, or the lid of a pit from giving way under anybody; runs the stone about a door
 * together so that nobody gets it open; opens a way through a wall no thicker than a cell for good; or has a hand of its
 * own open or pull what is no nearer.
 */
export type DoorWork = 'unlocks' | 'bolts' | 'seals' | 'tunnels' | 'handles';

/** What came of such a spell, on a door or a wall, or on the lid of a pit. */
export type DoorWrought = 'unlocked' | 'unlidded' | 'bolted' | 'lidHeld' | 'sealed' | 'tunnelled' | 'handled';

export const DOOR_WORKS: readonly DoorWork[] = ['unlocks', 'bolts', 'seals', 'tunnels', 'handles'];

/** Whether a cell is one such a spell may be pointed at by its caster from where it stands. */
export function mayWorkAt(battle: Battle, caster: Fighter, spell: Spell, does: DoorWork, at: number): boolean {
  if (at < 0 || at >= cellCount(battle.ground.grid)) return false;
  if (does === 'tunnels') return tunnelAt(battle, caster, spell, at) !== undefined;
  if (feetTo(battle, caster, at) > (spell.range ?? FEET_A_CELL) || !hasLine(battle.ground, caster, spotAt(at))) {
    return false;
  }
  if (spell.sighted && !canSeeAt(battle, caster, spotAt(at))) return false;
  if (does === 'handles') return isHandy(battle, at);
  const lock = lockAt(battle, at);
  const lid = lidAt(battle, at);
  if (does === 'unlocks') return lid ? lid.shut === true : lock !== undefined && !lock.sealed;
  if (does === 'bolts' && lid) return !isBolted(battle, at);
  const cells = doorAt(battle, at);
  return cells.length > 0 && (does === 'seals' ? lock?.sealed !== true : !isBolted(battle, at));
}

/** Has such a spell do what it does at the cell it is pointed at, with what it `left` standing where that lasts. */
export function workAt(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  does: DoorWork,
  at: number,
  left: StandingSpell
): Beat[] {
  if (!mayWorkAt(battle, caster, spell, does, at)) return [];
  const forGood = { ...left, turns: ROUNDS_WITHOUT_END, forGood: true as const };
  const lid = lidAt(battle, at);
  const wrought = (is: DoorWrought): Beat => {
    return { is: 'works', who: caster.id, name: spell.id, wrought: { is, at } };
  };
  switch (does) {
    case 'unlocks':
      if (lid) shutLid(battle, lid, false);
      else undoLock(battle, at);
      return [wrought(lid ? 'unlidded' : 'unlocked')];
    case 'bolts': {
      const one: StandingSpell = { ...left, cells: lid ? [...lid.cells] : doorAt(battle, at), bolts: true };
      battle.standing.push(one);
      markAnew(battle, [one]);
      return [wrought(lid ? 'lidHeld' : 'bolted')];
    }
    case 'seals': {
      const cells = doorAt(battle, at);
      battle.standing.push({ ...forGood, cells });
      shut(battle, cells);
      return [wrought('sealed')];
    }
    case 'tunnels': {
      const passage = tunnelAt(battle, caster, spell, at);
      if (passage) openPassage(battle, { ...forGood, passage });
      return [wrought('tunnelled')];
    }
    case 'handles':
      return [wrought('handled')];
  }
}

/** The locks of a floor, those of doors marked that a spell ran the stone together about (see `Lock.sealed`). */
export function withSeals({ standing, spellOf }: Pick<Battle, 'standing' | 'spellOf'>, locks: Lock[]): Lock[] {
  const sealed = standing.flatMap((one) => (seals(one, spellOf) ? (one.cells ?? []) : []));
  return locks.map((lock) => (lock.cells.some((cell) => sealed.includes(cell)) ? { ...lock, sealed: true } : lock));
}

function seals(one: StandingSpell, spellOf: Battle['spellOf']): boolean {
  return spellLeft(spellOf, one)?.works?.does === 'seals';
}

function spotAt(at: number): { at: number; span: number } {
  return { at, span: 1 };
}

function feetTo({ ground: { grid } }: Battle, caster: Fighter, at: number): number {
  return feetBetween(grid, caster, spotAt(at));
}

function lockAt({ locks = [] }: Battle, at: number): Lock | undefined {
  return locks.find(({ cells, picked }) => !picked && cells.includes(at));
}

/**
 * The cells of the shut door a cell is of, all the leaves of it, locked or not; none for one that is of no shut door.
 */
export function doorAt(battle: Battle, at: number): number[] {
  const { ground } = battle;
  const lock = lockAt(battle, at);
  if (lock) return [...lock.cells];
  const isDoor = (cell: number): boolean => groundIs(ground, cell, GROUND.door);
  if (!isDoor(at)) return [];
  const doors = [...ground.cells.keys()].filter(isDoor);
  const door = [at];
  for (const cell of door) {
    const isBeside = (one: number): boolean => feetBetween(ground.grid, spotAt(cell), spotAt(one)) <= FEET_A_CELL;
    door.push(...doors.filter((one) => !door.includes(one) && isBeside(one)));
  }
  return door.sort((a, b) => a - b);
}

function isBolted({ ground: { bolted } }: Battle, at: number): boolean {
  return bolted?.has(at) === true;
}

/** Whether a hand of magic may open or pull something at a cell: a door that is not locked, or a thing for that. */
function isHandy(battle: Battle, at: number): boolean {
  if (groundIs(battle.ground, at, GROUND.door)) return true;
  return battle.floor?.things().some(({ handy, cells }) => handy === true && cells.includes(at)) === true;
}

/** Undoes the lock of a door, so that it is only shut. */
export function undoLock(battle: Battle, at: number): void {
  const lock = lockAt(battle, at);
  if (!lock) return;
  lock.picked = true;
  const cells = battle.ground.cells.slice();
  for (const cell of lock.cells) cells[cell] = (cells[cell] & ~GROUND.solid) | GROUND.door;
  battle.ground = { ...battle.ground, cells };
}

/** Has nobody get a door open any more, by its cells. */
function shut(battle: Battle, door: readonly number[]): void {
  const cells = battle.ground.cells.slice();
  for (const cell of door) cells[cell] = (cells[cell] & ~GROUND.door) | GROUND.solid | GROUND.opaque;
  battle.ground = { ...battle.ground, cells };
  const others = (battle.locks ?? []).filter((one) => !one.cells.some((cell) => door.includes(cell)));
  battle.locks = [...others, { cells: [...door], sealed: true }];
}

/** The way through a wall no thicker than a cell that a touch at one of its cells opens, where it does. */
function tunnelAt(battle: Battle, caster: Fighter, spell: Spell, at: number): Passage | undefined {
  const { ground } = battle;
  if (ground.land === 'snowy' || doorAt(battle, at).length > 0) return undefined;
  const { cols, rows } = ground.grid;
  const aimed = passageAimedAt(battle, caster, spell, at, ({ cells, mouth }) => {
    const [col, row] = [2 * (at % cols) - (mouth % cols), 2 * Math.floor(at / cols) - Math.floor(mouth / cols)];
    if (cells.length > 1 || col < 0 || row < 0 || col >= cols || row >= rows) return false;
    return !groundIs(ground, row * cols + col, GROUND.solid);
  });
  return aimed && 'passage' in aimed ? aimed.passage : undefined;
}
