import type { Battle, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { canAct, fighterOf, spellLeft, traitBoonsOf, traitCounts, wallStandsOn } from '@axe/domain/rules5e/battle';
import {
  cellsOfArea,
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  GROUND,
  groundIs,
  hasSight,
  screenedBy,
} from '@axe/domain/rules5e/battle-ground';
import { isFreezing } from '@axe/domain/rules5e/exposure';
import { lampsBurning, lampShinesOn } from '@axe/domain/rules5e/lamps';
import { type BoonGiven, type CreatureTrait, endsByLevel, type Shed, type Spell } from '@axe/domain/rules5e/rules-data';
import { openCells } from '@axe/domain/rules5e/wards';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/**
 * Where a spell left is now: the cells of a wall it raised, those of the lights it put up, the space of whoever
 * carries what it was cast on, as long as they are anywhere on the ground of the board, or the cell it was put at.
 */
export function placesOf(battle: Battle, standing: StandingSpell): Footing[] {
  if (standing.wall) return wallStandsOn(standing.wall).map((at) => ({ at, span: 1 }));
  if (standing.points) return standing.points.map((at) => ({ at, span: 1 }));
  if (standing.carried !== undefined) {
    const carrier = fighterOf(battle, standing.carried);
    return carrier && !carrier.gone && carrier.within === undefined ? [{ at: carrier.at, span: carrier.span }] : [];
  }
  return standing.centre === undefined ? [] : [{ at: standing.centre, span: 1 }];
}

/**
 * The light a spell left sheds: that of the wall it raised, its own, or that of the things it outlines, as long as nobody
 * has let go of it, nor covered what it is on. A glyph sheds none before it goes off.
 */
export function shedOf(battle: Battle, standing: StandingSpell): Shed | undefined {
  if (standing.letGo || standing.covered || standing.glyph) return undefined;
  const spell = spellLeft(battle.spellOf, standing);
  return standing.wall ? spell?.wall?.lights : (spell?.sheds ?? spell?.outlines);
}

/** Whether a thing that stands somewhere is outlined in light by a spell (see `Spell.outlines`). */
export function isOutlinedAt(battle: Battle, spot: Footing): boolean {
  const cells = footprintOf(battle.ground.grid, spot);
  return battle.standing.some(
    ({ spell, points }) => battle.spellOf(spell)?.outlines && points?.some((cell) => cells.includes(cell))
  );
}

/**
 * What sheds magical light: what a spell left, or a creature that something laid on it or something magic in its hand has
 * shed light (see `BoonGiven.sheds`), with what spell or thing the light is of, and whose.
 */
export interface Glow {
  spell: string;
  from: string;
  /**
   * The level of the spell the light is of, for what ends lights by their level; none for what is no spell (see
   * `endsByLevel`).
   */
  level?: number;
  shed: Shed;
  /** Where it sheds its light from. */
  places: Footing[];
  /** The cells its light fills, for light that fills where it lies. */
  cells?: readonly number[];
  /**
   * What it is: the spell left, or what was laid on the creature that sheds the light, or the trait by which that does
   * so, and that creature.
   */
  standing?: StandingSpell;
  effect?: EffectOn;
  trait?: CreatureTrait;
  on?: Fighter;
}

/**
 * Everything that sheds magical light now (see `Glow`): nothing of a creature's aura while it is incapacitated (see
 * `Spell.aura`).
 */
export function glowsOf(battle: Battle): Glow[] {
  const left = battle.standing.flatMap((standing) => {
    const glow = glowOf(battle, standing);
    return glow ? [glow] : [];
  });
  const laid = battle.fighters.flatMap((on) => {
    if (on.gone || on.within !== undefined) return [];
    const where = (): Pick<Glow, 'places' | 'cells'> => ({
      places: [{ at: on.at, span: on.span }],
      cells: footprintOf(battle.ground.grid, on),
    });
    const given = on.effects.flatMap((effect): Glow[] => {
      const own = effect.boon?.sheds;
      if (!own) return [];
      const shed = lightOfLantern(on, own);
      const spell = battle.spellOf(effect.name);
      if (spell?.aura && !canAct(on)) return [];
      const level = spell && endsByLevel(spell) ? { level: effect.level ?? spell.level } : {};
      return [{ spell: effect.name, from: effect.from, ...level, shed, ...where(), effect, on }];
    });
    const held = traitBoonsOf(on.creature).flatMap((trait): Glow[] => {
      const { sheds: shed } = trait.boon;
      if (shed?.freezing && !isFreezing(battle)) return [];
      return shed && traitCounts(on, trait) ? [{ spell: trait.name, from: on.id, shed, ...where(), trait, on }] : [];
    });
    return [...given, ...held];
  });
  return [...left, ...laid];
}

/** Whether somebody stands in bright light that has what is invisible be seen (see `Shed.reveals`). */
export function isRevealed(battle: Battle, one: Footing): boolean {
  if (!battle.fighters.some(({ effects }) => effects.some(({ boon }) => boon?.sheds?.reveals))) return false;
  const cells = footprintOf(battle.ground.grid, one);
  return glowsOf(battle).some((glow) => glow.shed.reveals && cells.some((cell) => shinesOn(battle, glow, cell, true)));
}

/** The light of a lantern about somebody, but for a little of it where that is covered (see `BoonGiven.hooded`). */
function lightOfLantern(on: Fighter, shed: Shed): Shed {
  return shed.reveals && on.effects.some(({ boon }) => boon?.hooded) ? { bright: 0, dim: 5 } : shed;
}

/** The light a spell left sheds, as a `Glow`; nothing for one that sheds none. */
export function glowOf(battle: Battle, standing: StandingSpell): Glow | undefined {
  const shed = shedOf(battle, standing);
  if (!shed) return undefined;
  const { spell, from, level } = standing;
  const places = placesOf(battle, standing).filter(({ at }) => openCells(battle, standing, [at]).length > 0);
  const cells = standing.cells ? { cells: openCells(battle, standing) } : {};
  return { spell, from, level, shed, places, ...cells, standing };
}

/** Whether what sheds light is still there: the spell left, or what a creature sheds it by still on it, or its own. */
export function glowsStill(battle: Battle, { standing, effect, trait, on }: Glow): boolean {
  if (trait) return on?.creature.traits?.includes(trait) === true && traitCounts(on, trait);
  return standing ? battle.standing.includes(standing) : effect !== undefined && on?.effects.includes(effect) === true;
}

/**
 * Whether something sheds light on a cell, bright light alone where that is asked: over all of where it lies where
 * its light fills that, or so many feet from where it is, in sight of it, walls keeping it out; none where it sheds
 * none.
 */
export function shinesOn(battle: Battle, glow: Glow, cell: number, bright = false): boolean {
  const { shed } = glow;
  if ('fills' in shed) return (!bright || shed.fills === 'bright') && glow.cells?.includes(cell) === true;
  const feet = bright ? shed.bright : shed.bright + shed.dim;
  if (feet <= 0) return false;
  const spot = { at: cell, span: 1 };
  const { ground } = battle;
  return glow.places.some((from) => feetBetween(ground.grid, from, spot) <= feet && hasSight(ground, from, spot));
}

/** Whether any magical light shines on a cell. */
export function isLitBySpell(battle: Battle, cell: number): boolean {
  return glowsOf(battle).some((glow) => shinesOn(battle, glow, cell));
}

/**
 * The light, no magic of it, that a creature sheds about it: what it last set itself to shed, or what it does by
 * nature; none for the dead, and none that comes out of whatever one is inside of, or over from the ethereal plane.
 */
export function gleamOf({ dead, gone, within, effects, creature }: Fighter): BoonGiven['gleams'] {
  if (dead || gone || within !== undefined) return undefined;
  const set = effects.filter(({ boon }) => boon?.gleams).at(-1);
  return set?.boon?.gleams ?? creature.traits?.find(({ boon }) => boon?.gleams)?.boon?.gleams;
}

/**
 * Whether any creature's own light, or that of a flame somebody holds or left on the floor, shines on a cell, bright
 * light alone where that is asked.
 */
function gleamsOn(battle: Battle, cell: number, bright = false): boolean {
  const { ground, fighters } = battle;
  if (lampsBurning(battle).some((burning) => lampShinesOn(battle, burning, cell, bright))) return true;
  const spot = { at: cell, span: 1 };
  return fighters.some((one) => {
    const gleam = gleamOf(one);
    const feet = !gleam ? 0 : bright ? gleam.bright : gleam.bright + gleam.dim;
    return feet > 0 && feetBetween(ground.grid, one, spot) <= feet && hasSight(ground, one, spot);
  });
}

/** Whether there is light to see by on any of a space: the board's own there, a spell's, or a creature's. */
export function isLit(battle: Battle, spot: Footing): boolean {
  const { ground } = battle;
  return footprintOf(ground.grid, spot).some(
    (cell) => !groundIs(ground, cell, GROUND.dark) || isLitBySpell(battle, cell) || gleamsOn(battle, cell)
  );
}

/** Whether a creature is in bright light (see `isBright`). */
export function isInBrightLight(battle: Battle, fighter: Fighter): boolean {
  return !fighter.gone && isBright(battle, fighter);
}

/** Whether any of a space is in bright light, and in no magical darkness. */
export function isBright(battle: Battle, spot: Footing): boolean {
  return isAnyBright(battle, footprintOf(battle.ground.grid, spot));
}

/** Whether there is bright light anywhere within so many feet of a space, and no magical darkness on it there. */
export function isBrightWithin(battle: Battle, spot: Footing, feet: number): boolean {
  const { grid } = battle.ground;
  const near = cellsWithin(grid, spot, feet).filter((at) => feetBetween(grid, spot, { at, span: 1 }) <= feet);
  return isAnyBright(battle, near);
}

/** Whether any of some cells is in bright light, and in no magical darkness. */
function isAnyBright(battle: Battle, cells: readonly number[]): boolean {
  const { ground } = battle;
  const dark = magicDarkness(battle);
  const glows = glowsOf(battle);
  return cells.some(
    (cell) =>
      !dark.has(cell) &&
      (!groundIs(ground, cell, GROUND.dark | GROUND.dim) ||
        gleamsOn(battle, cell, true) ||
        glows.some((glow) => shinesOn(battle, glow, cell, true)))
  );
}

/** The cells something sheds its light on, bright light alone where that is asked (see `shinesOn`). */
export function litBy(battle: Battle, glow: Glow, bright = false): number[] {
  const { shed } = glow;
  if ('fills' in shed) return (!bright || shed.fills === 'bright') && glow.cells ? [...glow.cells] : [];
  const feet = bright ? shed.bright : shed.bright + shed.dim;
  const near = new Set(glow.places.flatMap((from) => cellsWithin(battle.ground.grid, from, feet)));
  return [...near].filter((cell) => shinesOn(battle, glow, cell, bright));
}

/** The cells of the board within so many feet of a space, a step across a corner counting as one along a side. */
export function cellsWithin(grid: CellGrid, { at, span }: Footing, feet: number): number[] {
  const reach = Math.floor(feet / FEET_A_CELL);
  const col = at % grid.cols;
  const row = Math.floor(at / grid.cols);
  const found: number[] = [];
  for (let y = Math.max(0, row - reach); y <= Math.min(grid.rows - 1, row + span - 1 + reach); y++) {
    for (let x = Math.max(0, col - reach); x <= Math.min(grid.cols - 1, col + span - 1 + reach); x++) {
      found.push(y * grid.cols + x);
    }
  }
  return found;
}

/**
 * The cells the area of a spell of light or darkness left covers now: those it was put over, or about whatever it
 * was put at, or about whoever carries it, going from every side of them as they go; none while what it is on is covered.
 */
export function coverOf(battle: Battle, standing: StandingSpell, spell?: Spell): number[] {
  if (standing.covered) return [];
  if (standing.cells) return [...openCells(battle, standing)];
  const area = (spell ?? spellLeft(battle.spellOf, standing))?.area;
  const [place] = placesOf(battle, standing);
  if (!area || !place || standing.wall) return [];
  const about = standing.carried === undefined ? area : { ...area, shape: 'near' as const, span: place.span };
  return [...openCells(battle, standing, cellsOfArea(battle.ground, { ...about, spell: true }, place, place.at))];
}

/** The cells a spell of magical darkness left darkens (see `Spell.dark`); none for any other spell. */
export function darkenedBy(battle: Battle, standing: StandingSpell): number[] {
  const spell = spellLeft(battle.spellOf, standing);
  return spell?.dark ? coverOf(battle, standing, spell) : [];
}

/**
 * The cells magical darkness lies on, but for those magical light shines into where no darkness that no light shines
 * into lies (see `Spell.unlit`).
 */
export function magicDarkness(battle: Battle): ReadonlySet<number> {
  const dark = new Set(battle.standing.flatMap((standing) => darkenedBy(battle, standing)));
  if (dark.size < 1) return dark;
  const unlit = new Set(
    battle.standing.flatMap((standing) =>
      spellLeft(battle.spellOf, standing)?.unlit ? darkenedBy(battle, standing) : []
    )
  );
  const glows = glowsOf(battle);
  for (const cell of [...dark]) {
    if (!unlit.has(cell) && glows.some((glow) => shinesOn(battle, glow, cell))) dark.delete(cell);
  }
  return dark;
}

/**
 * The sunlight a creature is in (see `Shed.sun`): the light that is sunlight, bright or dim, shining on any of its
 * space that magical darkness does not keep it out of; none for one who is gone, or out of all of it.
 */
export function sunOn(battle: Battle, fighter: Fighter): Glow | undefined {
  if (fighter.gone) return undefined;
  const suns = glowsOf(battle).filter((glow) => glow.shed.sun === true);
  if (suns.length === 0) return undefined;
  const dark = magicDarkness(battle);
  const cells = footprintOf(battle.ground.grid, fighter).filter((cell) => !dark.has(cell));
  return suns.find((glow) => cells.some((cell) => shinesOn(battle, glow, cell)));
}

/** Whether magical darkness lies on either of two spaces, or between them, so that neither sees the other. */
export function isDarkBetween(battle: Battle, from: Footing, to: Footing): boolean {
  return screenedBy(battle.ground.grid, from, to, magicDarkness(battle));
}
