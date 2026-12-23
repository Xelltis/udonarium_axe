import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { dropStanding, fighterOf, isUp, markAnew, spellLeft, wallStandsOn } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  hasSight,
  lineMeets,
} from '@axe/domain/rules5e/battle-ground';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { askSaves } from '@axe/domain/rules5e/harm';
import type { SaveAsked, WallLayer } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** The layers of the wall a spell left that are not broken yet, from the outside in; none for a wall of no layers. */
export function layersLeft(battle: Battle, standing: StandingSpell): readonly WallLayer[] {
  const layers = standing.wall ? spellLeft(battle.spellOf, standing)?.wall?.layers : undefined;
  return layers?.slice(standing.wall?.broken ?? 0) ?? [];
}

/**
 * Breaks the outermost layer left of a wall of layers, for the rest of the spell's time, so that what it stops goes
 * through; a wall left with no layer is gone, and the spell with it.
 */
export function breakLayer(battle: Battle, standing: StandingSpell): void {
  const { wall } = standing;
  if (!wall || layersLeft(battle, standing).length === 0) return;
  const were: StandingSpell = { ...standing, wall: { ...wall } };
  wall.broken = (wall.broken ?? 0) + 1;
  if (layersLeft(battle, standing).length > 0) markAnew(battle, [were]);
  else dropStanding(battle, (one) => one !== standing);
}

/** Where what a spell left on the board lays on somebody comes from, for its saves and how long it lasts. */
function fromStanding({ spell, dc, turns, held, level }: StandingSpell) {
  return { name: spell, spell: true, dc, turns, held, level };
}

/**
 * Whether a wall of layers lets somebody through it, and near it, unharmed: its caster, and whomever that told as it
 * was cast, or all of the caster's side where that told nobody.
 */
export function sparedBy(battle: Battle, standing: StandingSpell, fighter: Fighter): boolean {
  const spares = standing.wall?.spares;
  if (spares) return fighter.id === standing.from || spares.includes(fighter.id);
  const caster = fighterOf(battle, standing.from);
  return caster !== undefined && fighter.side === caster.side;
}

/**
 * Has somebody going into a wall of layers, or reaching into it or through it, go through each layer left of it one
 * at a time, from the outside in, making a dexterity save against each: failed, the layer lays on it what it does;
 * made, it takes half the damage of a layer that deals half, and nothing of any other. What a layer lays it may have
 * to make a save against again later, as the layer's `hold` says (`keepCount`, `holdAtTurnOf`). One brought down on
 * the way goes no further in.
 */
export function passLayers(battle: Battle, standing: StandingSpell, fighter: Fighter, draw: Draw): Beat[] {
  const layers = layersLeft(battle, standing);
  const caster = fighterOf(battle, standing.from);
  if (layers.length === 0 || !caster || sparedBy(battle, standing, fighter)) return [];
  const from = fromStanding(standing);
  const beats: Beat[] = [];
  for (const layer of layers) {
    if (!isUp(fighter)) break;
    const asked: SaveAsked = {
      save: 'dex',
      dc: standing.dc,
      fail: layer.fail,
      ...(layer.half ? { half: true } : {}),
      ...(layer.hold ? { hold: layer.hold } : {}),
    };
    beats.push(...askSaves(battle, caster, [fighter], asked, from, draw));
  }
  return beats;
}

/**
 * The walls of layers somebody reaches into or through with a blow from near at another: those on the line from its
 * middle to the other's, the other's own cells with them; not one it stands in itself, which it reaches out of.
 */
export function layersReached(battle: Battle, attacker: Footing, target: Footing): StandingSpell[] {
  const { grid } = battle.ground;
  const own = new Set(footprintOf(grid, attacker));
  return battle.standing.filter((standing) => {
    if (!standing.wall || layersLeft(battle, standing).length === 0) return false;
    const cells = new Set(standing.wall.cells.filter((cell) => !own.has(cell)));
    return lineMeets(grid, attacker, target, cells);
  });
}

/**
 * Has one who comes within the feet a wall glares over, from out of them (`was`), or starts its turn there
 * (`was` left out), make the save the glare asks, blinded for as long as it says where it fails: one that can see
 * the wall, which one blinded already cannot, and that the wall does not spare (`sparedBy`).
 */
export function glareOn(battle: Battle, standing: StandingSpell, fighter: Fighter, draw: Draw, was?: Footing): Beat[] {
  const glare = standing.wall ? spellLeft(battle.spellOf, standing)?.wall?.blinds : undefined;
  const caster = fighterOf(battle, standing.from);
  if (!glare || !standing.wall || !caster || !isUp(fighter) || sparedBy(battle, standing, fighter)) return [];
  const { up: low = 0, high } = standing.wall;
  const cells = wallStandsOn(standing.wall);
  const partsBy = ({ up = 0 }: Footing): Footing[] =>
    cells.map((at) => ({ at, span: 1, up: Math.max(low, Math.min(up, low + high - FEET_A_CELL)) }));
  const near = (spot: Footing): boolean =>
    partsBy(spot).some((part) => feetBetween(battle.ground.grid, spot, part) <= glare.feet);
  if (!near(fighter) || (was && near(was))) return [];
  const isSeen = partsBy(fighter).some((part) => hasSight(battle.ground, fighter, part));
  if (hasCondition(fighter, 'blinded') || !isSeen) return [];
  const asked: SaveAsked = {
    save: glare.save,
    dc: standing.dc,
    fail: { conditions: [{ is: 'blinded', until: glare.until }] },
  };
  const from = fromStanding(standing);
  return askSaves(battle, caster, [fighter], asked, from, draw);
}
