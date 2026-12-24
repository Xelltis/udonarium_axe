import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { dropStanding, fighterOf, markAnew } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, footprintOf, GROUND, groundIs, hasLine } from '@axe/domain/rules5e/battle-ground';
import { lightOil } from '@axe/domain/rules5e/burning-webs';
import { doorAt } from '@axe/domain/rules5e/door-spells';
import { keepVenom } from '@axe/domain/rules5e/envenoming';
import type { GearId } from '@axe/domain/rules5e/gear-goods';
import { firstLeft, giveGoods } from '@axe/domain/rules5e/gear-held';
import { gearBehind, gearName } from '@axe/domain/rules5e/gear-names';
import { BEARINGS_LAID, difficultyOf, OIL_POURED, smearedWith, TIES } from '@axe/domain/rules5e/laid-gear';
import { poisonThem } from '@axe/domain/rules5e/poisons';
import { ROUNDS_WITHOUT_END } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { witnessesOf } from '@axe/domain/rules5e/trodden-ground';

/**
 * Laying things on the ground, taking them up again, putting a light to the oil among them, smearing poison on a door
 * and jamming one: where each may be done, and what is left there (see `laidGearOf`).
 */

/** How many cells across the ground is that something laid covers: all but the bearings, those of one. */
const spanOf = (name: string): number => (name === BEARINGS_LAID ? 2 : 1);
/** How far off the newer rules let the bearings be spilt, in feet, everything else being laid beside one. */
const BEARINGS_FEET = 10;

/** How far off from whoever lays it something may be laid, in feet. */
function reachOf({ edition }: Pick<Battle, 'edition'>, name: string): number {
  return name === BEARINGS_LAID && edition !== '5.1' ? BEARINGS_FEET : FEET_A_CELL;
}

/** Whether a cell is level ground things may lie on. */
function isLevel({ ground }: Battle, at: number): boolean {
  return !groundIs(ground, at, GROUND.solid | GROUND.gap | GROUND.door);
}

/** Whether somebody has a cell within so many feet, with nothing solid in between. */
function isWithin({ ground }: Battle, fighter: Fighter, at: number, feet: number): boolean {
  const spot = { at, span: 1 };
  return (
    at >= 0 &&
    at < ground.cells.length &&
    feetBetween(ground.grid, fighter, spot) <= feet &&
    hasLine(ground, fighter, spot)
  );
}

/** The level cells something laid at a cell comes to lie on. */
export function cellsUnder(battle: Battle, name: string, at: number): number[] {
  return footprintOf(battle.ground.grid, { at, span: spanOf(name) }).filter((cell) => isLevel(battle, cell));
}

/** Whether a fighter may lay something at a cell: near enough, on level ground, where none of the same lies yet. */
export function mayLayAt(battle: Battle, fighter: Fighter, name: string, at: number): boolean {
  if (!isLevel(battle, at) || !isWithin(battle, fighter, at, reachOf(battle, name))) return false;
  return !battle.standing.some(({ spell, cells }) => spell === name && cells?.includes(at));
}

/** Leaves something lying where it was laid, that nothing dispels and that stays till it is taken up or used up. */
export function layDown(battle: Battle, fighter: Fighter, name: string, cells: number[], turns?: number): void {
  battle.standing.push(laidBy(battle, fighter, name, cells, turns));
}

/** What something lies there as that somebody laid over some cells. */
function laidBy(battle: Battle, fighter: Fighter, name: string, cells: number[], turns?: number): StandingSpell {
  const isHidden = battle.spellOf(name)?.camouflaged === true;
  return {
    spell: name,
    from: fighter.id,
    cells,
    centre: cells[0],
    level: 0,
    dc: difficultyOf(name),
    bonus: 0,
    plus: 0,
    turns: turns ?? ROUNDS_WITHOUT_END,
    forGood: true,
    ...(isHidden ? { knownTo: witnessesOf(battle, fighter, cells) } : {}),
  };
}

/** Has a fighter lay something at a cell, over as much level ground as it covers. */
export function lay(battle: Battle, fighter: Fighter, name: string, at: number): void {
  layDown(battle, fighter, name, cellsUnder(battle, name, at));
}

/**
 * Has what held somebody lie where that one is, now that it is out of it whole: a net, or what it was bound with. What
 * is anything else is left as it is.
 */
export function leaveLying(battle: Battle, by: Fighter, name: string, at: number): void {
  const { id } = gearBehind(name) ?? {};
  if (battle.goods && TIES.some((one) => one === id)) layDown(battle, by, gearName(id!, 'lay'), [at]);
}

/** What somebody laid, of a kind, that a fighter has within its reach at a cell, and nobody is held by. */
function takenUpAt(battle: Battle, fighter: Fighter, name: string, at: number): StandingSpell | undefined {
  if (!isWithin(battle, fighter, at, FEET_A_CELL)) return undefined;
  const isHolding = (one: StandingSpell): boolean =>
    battle.fighters.some(
      ({ dead, effects }) => !dead && effects.some((on) => on.name === name && on.from === one.from)
    );
  return battle.standing.find((one) => one.spell === name && one.cells?.includes(at) && !isHolding(one));
}

/** Whether a fighter may take up what lies at a cell. */
export function mayTakeUpAt(battle: Battle, fighter: Fighter, name: string, at: number): boolean {
  return takenUpAt(battle, fighter, name, at) !== undefined;
}

/** Whether there is anything of a kind on the ground that somebody laid. */
export function isLaid({ standing }: Pick<Battle, 'standing'>, name: string): boolean {
  return standing.some(({ spell }) => spell === name);
}

/**
 * Has a fighter take up what somebody laid, which the party has again. What is in use for as long as it lies there was
 * never taken out of what the party has (see `goodsLeft`).
 */
export function takeUp(battle: Battle, fighter: Fighter, name: string, at: number, isSpent: boolean): Beat[] {
  const taken = takenUpAt(battle, fighter, name, at);
  if (!taken) return [];
  if (isSpent) giveGoods(battle, gearBehind(name)?.id ?? '');
  keepVenom(fighter, taken);
  return dropStanding(battle, (one) => one !== taken);
}

/** Whether a fighter may put a light to the oil that lies at a cell. */
export function mayLightAt(battle: Battle, fighter: Fighter, at: number): boolean {
  return mayTakeUpAt(battle, fighter, OIL_POURED, at);
}

/** Has a fighter put a light to the oil somebody poured out at a cell. */
export function lightAt(battle: Battle, fighter: Fighter, at: number): Beat[] {
  const oil = takenUpAt(battle, fighter, OIL_POURED, at);
  return oil ? lightOil(battle, oil) : [];
}

/** Whether a fighter may smear something on a door at a cell: a shut one beside it, with nothing on it yet. */
export function maySmearAt(battle: Battle, fighter: Fighter, at: number): boolean {
  const { ground, standing } = battle;
  if (!groundIs(ground, at, GROUND.door) || feetBetween(ground.grid, fighter, { at, span: 1 }) > FEET_A_CELL)
    return false;
  return !standing.some(({ spell, cells }) => smearedWith(spell) !== undefined && cells?.includes(at));
}

/** Has a fighter smear a poison that works by touch on a door. */
export function smear(battle: Battle, fighter: Fighter, id: string, at: number): void {
  layDown(battle, fighter, gearName(id, 'smear'), [at]);
}

/** What of the party’s a spike is hammered in with where nobody has a blunt weapon in hand. */
const HAMMERS = ['hammer', 'sledgehammer'] as const satisfies readonly GearId[];

/** Whether a fighter has something blunt to hammer a spike in with: a weapon of its own, or a hammer of the party’s. */
function hasHammer(battle: Battle, { creature: { actions = [] } }: Fighter): boolean {
  if (firstLeft(battle, HAMMERS)) return true;
  return actions.some(
    (one) =>
      one.kind === 'attack' &&
      (one.arm !== undefined || one.weapon === true) &&
      (one.hit?.damage ?? []).some(({ type }) => type === 'bludgeoning')
  );
}

/** Whether a fighter may jam a door at a cell: a shut one of wood beside it, with nothing keeping it shut yet. */
export function mayJamAt(battle: Battle, fighter: Fighter, at: number): boolean {
  const { ground } = battle;
  if (!groundIs(ground, at, GROUND.door) || !groundIs(ground, at, GROUND.opaque) || ground.bolted?.has(at))
    return false;
  return feetBetween(ground.grid, fighter, { at, span: 1 }) <= FEET_A_CELL && hasHammer(battle, fighter);
}

/** Has a fighter jam a door with a spike, which nobody but the party gets open then without breaking it. */
export function jam(battle: Battle, fighter: Fighter, name: string, at: number): void {
  const left = laidBy(battle, fighter, name, doorAt(battle, at));
  battle.standing.push({ ...left, bolts: true });
  markAnew(battle, [{ ...left, bolts: true }]);
}

/** Takes the spikes some doors were jammed with out again, as one of the party opens those. */
export function unjam(battle: Battle, doors: readonly number[]): Beat[] {
  const jams = battle.standing.filter(
    ({ spell, cells = [] }) => gearBehind(spell)?.deed === 'jam' && cells.some((cell) => doors.includes(cell))
  );
  for (const { spell } of jams) giveGoods(battle, gearBehind(spell)?.id ?? '');
  return dropStanding(battle, (one) => !jams.includes(one));
}

/** What the poison smeared on some doors does to whoever opens them with its hands, which has it off them. */
export function touchDoors(battle: Battle, fighter: Fighter, doors: readonly number[], draw: Draw): Beat[] {
  return battle.standing
    .filter(({ spell, cells = [] }) => smearedWith(spell) !== undefined && cells.some((cell) => doors.includes(cell)))
    .filter(({ knownTo }) => !knownTo?.includes(fighter.id))
    .flatMap((one) => {
      const id = smearedWith(one.spell) ?? '';
      const by = fighterOf(battle, one.from) ?? fighter;
      return [...dropStanding(battle, (other) => other !== one), ...poisonThem(battle, by, [fighter], id, draw)];
    });
}
