import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, isUp } from '@axe/domain/rules5e/battle';
import {
  cellsOfArea,
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
  NEIGHBOURS,
} from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { areaOfSpell, scaled } from '@axe/domain/rules5e/blows';
import { stopHolding } from '@axe/domain/rules5e/conditions';
import { askSaves } from '@axe/domain/rules5e/harm';
import type { EffectArea, SaveAsked, StaysAsked, ZoneTime } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** When a lasting area asks its save of a creature: as the creature enters it, starts or ends its turn in it, or as the area comes over it. */
export type ZoneAsk = ZoneTime | 'meet';

/** The cells a standing spell lies on right now: none for what lies nowhere, as a weapon or a storm overhead. */
export function cellsOfStanding(battle: Battle, standing: StandingSpell): ReadonlySet<number> {
  if (standing.cells) return new Set(standing.cells);
  const spell = battle.spellOf(standing.spell);
  const source = fighterOf(battle, standing.from);
  const area = spell?.stays?.as === 'zone' ? areaOfSpell(spell, standing.level) : undefined;
  if (!area || !source) return new Set();
  return new Set(cellsOfArea(battle.ground, area, source, source.at));
}

/** Whether a standing spell touches a fighter at all: those about a caster leave its friends alone. */
function touches(battle: Battle, standing: StandingSpell, fighter: Fighter): boolean {
  if (standing.at !== undefined) return false;
  const source = fighterOf(battle, standing.from);
  return standing.cells !== undefined || source?.side !== fighter.side;
}

/** Whether a space lies in a standing spell: any of it, or, for one asking of those wholly in it, all of it. */
function liesIn(battle: Battle, standing: StandingSpell, footing: Footing): boolean {
  const cells = cellsOfStanding(battle, standing);
  const feet = footprintOf(battle.ground.grid, footing);
  return battle.spellOf(standing.spell)?.stays?.whole === true
    ? feet.every((cell) => cells.has(cell))
    : feet.some((cell) => cells.has(cell));
}

/** Whether a lasting area asks its save at a time. */
function asksAt(stays: StaysAsked, when: ZoneAsk): boolean {
  return when === 'meet' ? stays.meets === true : (stays.on ?? []).includes(when);
}

/** Whether a standing spell makes a cell slow going for a fighter. */
export function slowsHere(battle: Battle, fighter: Fighter, cell: number): boolean {
  return battle.standing.some(
    (standing) =>
      battle.spellOf(standing.spell)?.slows === true &&
      touches(battle, standing, fighter) &&
      cellsOfStanding(battle, standing).has(cell)
  );
}

/** What the spells a fighter steps into do to it: those whose area it was not in where it stood a step before. */
export function enterStanding(battle: Battle, fighter: Fighter, from: number, draw: Draw): Beat[] {
  return [...battle.standing].flatMap((standing) =>
    liesIn(battle, standing, { at: from, span: fighter.span }) ? [] : catchBy(battle, standing, fighter, draw, 'enter')
  );
}

/**
 * What the spells left lying do to those that something moved otherwise than by walking, pushed or
 * pulled or stepping by magic from one place to another, as each comes into an area along the way it
 * was moved, just as for one walking in (see `enterStanding`).
 */
export function enterWhereMoved(battle: Battle, beats: readonly Beat[], draw: Draw): Beat[] {
  const more: Beat[] = [];
  for (const beat of beats) {
    if (beat.is !== 'walk' || (beat.how !== 'pushed' && beat.how !== 'step')) continue;
    const fighter = fighterOf(battle, beat.who);
    if (!fighter) continue;
    const end = fighter.at;
    for (let step = 1; step < beat.way.length; step++) {
      fighter.at = beat.way[step];
      more.push(...enterStanding(battle, fighter, beat.way[step - 1], draw));
    }
    fighter.at = end;
  }
  return more;
}

/** What the lasting areas a fighter is in do to it as its turn starts or ends. */
export function standIn(battle: Battle, fighter: Fighter, when: 'start' | 'end', draw: Draw): Beat[] {
  return [...battle.standing].flatMap((standing) => catchBy(battle, standing, fighter, draw, when));
}

/**
 * What a standing spell does to a fighter in it at a time it asks its save (see `StaysAsked`).
 *
 * One that asks `once` asks a creature but once a turn, whatever brings it on, and any other asks as a
 * creature enters it but the first time on a turn, unless it asks at each entry. One holding a spell in
 * an area that has it keep hold rolls for that first.
 */
export function catchBy(battle: Battle, standing: StandingSpell, fighter: Fighter, draw: Draw, when: ZoneAsk): Beat[] {
  const spell = battle.spellOf(standing.spell);
  const source = fighterOf(battle, standing.from);
  const stays = spell?.stays;
  if (!spell?.save || !source || !stays || !asksAt(stays, when)) return [];
  if (!isUp(fighter) || !touches(battle, standing, fighter)) return [];
  const counted = stays.once === true || (when === 'enter' && stays.eachEntry !== true);
  if (counted && standing.caught?.includes(fighter.id)) return [];
  if (!liesIn(battle, standing, fighter)) return [];
  if (counted) (standing.caught ??= []).push(fighter.id);
  const asked: SaveAsked = {
    ...spell,
    save: spell.save,
    dc: standing.dc,
    fail: scaled(source, { spell, known: { spell: spell.id }, level: standing.level, dc: 0, bonus: 0, plus: 0 }).fail,
  };
  return [
    ...keepHold(battle, standing, stays, fighter, draw),
    ...askSaves(
      battle,
      source,
      [fighter],
      asked,
      { name: spell.id, spell: true, dc: standing.dc, turns: standing.turns, held: standing.held },
      draw
    ),
  ];
}

/** Has one holding a spell in an area that asks it to keep hold roll a constitution save against the area, or let the spell go. */
function keepHold(battle: Battle, standing: StandingSpell, stays: StaysAsked, fighter: Fighter, draw: Draw): Beat[] {
  if (stays.holdSave !== true || fighter.holding === undefined) return [];
  const save = rollSave(battle, fighter, 'con', standing.dc, { name: fighter.holding }, draw);
  return save.made ? [save.beat] : [save.beat, ...stopHolding(battle, fighter)];
}

/**
 * Rolls the areas a caster's spells leave that drift away from it as its turn starts, so many feet:
 * straight away from it, or, for one it steers, and for one whose middle it stands on, the way away
 * from it that covers the most of its foes past its friends. An area stops at a wall or the edge of the
 * ground. Those it comes over are asked its save where it meets them.
 */
export function driftStanding(battle: Battle, caster: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const standing of [...battle.standing]) {
    const spell = battle.spellOf(standing.spell);
    const feet = spell?.stays?.drifts;
    const area = spell ? areaOfSpell(spell, standing.level) : undefined;
    if (standing.from !== caster.id || !feet || !area || standing.centre === undefined || !standing.cells) continue;
    const centre = driftedTo(battle, caster, standing.centre, area, feet, spell?.stays?.steered === true);
    if (centre === standing.centre) continue;
    const before = battle.fighters.filter((one) => liesIn(battle, standing, one));
    const moved = feetBetween(battle.ground.grid, { at: standing.centre, span: 1 }, { at: centre, span: 1 });
    standing.centre = centre;
    standing.cells = cellsOfArea(battle.ground, area, caster, centre);
    beats.push({ is: 'drift', who: caster.id, spell: standing.spell, feet: moved });
    for (const one of battle.fighters) {
      if (!before.includes(one)) beats.push(...catchBy(battle, standing, one, draw, 'meet'));
    }
  }
  return beats;
}

/** Where the middle of a drifting area comes to, rolling so many feet a cell at a time. */
function driftedTo(
  battle: Battle,
  caster: Fighter,
  centre: number,
  area: EffectArea,
  feet: number,
  steered: boolean
): number {
  const { grid } = battle.ground;
  const away = awayFrom(battle, caster, centre);
  const ways = steered || !away ? [...(away ? [away] : []), ...NEIGHBOURS] : [away];
  const far = (at: number) => feetBetween(grid, caster, { at, span: 1 });
  const going = ways
    .map((way) => roll(battle, centre, way, feet / FEET_A_CELL))
    .filter((at, index, all) => all.indexOf(at) === index && far(at) > far(centre));
  if (going.length < 2) return going[0] ?? centre;
  const worth = (at: number) =>
    coveredBy(battle, area, caster, at).reduce((sum, one) => sum + (one.side === caster.side ? -1 : 1), 0);
  let best = going[0];
  let most = worth(best);
  for (const at of going.slice(1)) {
    const gain = worth(at);
    if (gain > most) [best, most] = [at, gain];
  }
  return best;
}

/** The way straight away from a caster, a cell at a time, or nothing where it stands on the middle. */
function awayFrom(battle: Battle, caster: Fighter, centre: number): readonly [number, number] | null {
  const { cols } = battle.ground.grid;
  const dx = (centre % cols) + 0.5 - ((caster.at % cols) + caster.span / 2);
  const dy = Math.floor(centre / cols) + 0.5 - (Math.floor(caster.at / cols) + caster.span / 2);
  const far = Math.max(Math.abs(dx), Math.abs(dy));
  if (far < 0.5) return null;
  return [Math.round(dx / far), Math.round(dy / far)];
}

/** Where a middle comes to, rolled some cells one way, stopping short of a wall or the edge. */
function roll(battle: Battle, centre: number, [dx, dy]: readonly [number, number], cells: number): number {
  const { grid } = battle.ground;
  let at = centre;
  for (let step = 0; step < cells; step++) {
    const col = (at % grid.cols) + dx;
    const row = Math.floor(at / grid.cols) + dy;
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) break;
    const next = row * grid.cols + col;
    if (groundIs(battle.ground, next, GROUND.solid)) break;
    at = next;
  }
  return at;
}

/** The fighters still up that an area with its middle at a cell would lie on. */
function coveredBy(battle: Battle, area: EffectArea, caster: Fighter, centre: number): Fighter[] {
  const cells = new Set(cellsOfArea(battle.ground, area, caster, centre));
  return battle.fighters.filter(
    (one) => isUp(one) && footprintOf(battle.ground.grid, one).some((cell) => cells.has(cell))
  );
}
