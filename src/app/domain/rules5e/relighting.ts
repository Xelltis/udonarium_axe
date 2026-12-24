import { type Battle, type Beat, type Fighter, fighterOf, type StandingSpell } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { strayPlaces } from '@axe/domain/rules5e/places';

/**
 * How a caster moves the lights a spell of it put up: all of them the same way, or each of them where it will, those
 * it says nothing of staying where they are.
 */
export const LIGHTS_AS_ONE = 'as-one';
export const LIGHTS_EACH = 'each';

/** The ways a caster may move what a spell of it put up: one alone has no two of them (see {@link LIGHTS_EACH}). */
export function lightWaysOf({ points }: StandingSpell): (string | undefined)[] {
  return points && points.length > 1 ? [LIGHTS_AS_ONE, LIGHTS_EACH] : [undefined];
}

/**
 * Every cell one of the lights a spell put up may be moved to by itself: as many feet from where any of them is as the
 * spell moves them, within its range of its caster, and in no wall.
 */
export function relightSpots(battle: Battle, standing: StandingSpell): number[] {
  const { ground } = battle;
  const { grid } = ground;
  const spell = battle.spellOf(standing.spell);
  const caster = fighterOf(battle, standing.from);
  const feet = spell?.stays?.moves?.feet;
  if (!caster || !standing.points || feet === undefined) return [];
  const far = (at: number, cell: number): number => feetBetween(grid, { at, span: 1 }, { at: cell, span: 1 });
  return [...ground.cells.keys()].filter(
    (cell) =>
      !groundIs(ground, cell, GROUND.solid) &&
      feetBetween(grid, caster, { at: cell, span: 1 }) <= (spell?.range ?? 0) &&
      standing.points?.some((at) => far(at, cell) <= feet)
  );
}

/** Where the lights a spell put up are to be, in the order they are in, with how far the one that goes furthest goes. */
interface Relit {
  readonly points: number[];
  readonly feet: number;
  /** Those of them that lie too far from every other. */
  readonly stray: number[];
}

/**
 * Where the lights a spell put up come to be with some of them moved to cells chosen for them, each by the one that
 * makes for the shortest going in all and leaves none away from the others; undefined where there are more cells than
 * lights, two lights in one cell, or one no light gets to.
 */
export function relitAt(battle: Battle, standing: StandingSpell, chosen: readonly number[]): Relit | undefined {
  const { points } = standing;
  const spell = battle.spellOf(standing.spell);
  const spots = new Set(relightSpots(battle, standing));
  if (!points || !spell || chosen.length > points.length || new Set(chosen).size < chosen.length) return undefined;
  if (!chosen.every((cell) => spots.has(cell))) return undefined;
  const { grid } = battle.ground;
  const most = spell.stays?.moves?.feet ?? 0;
  let best: (Relit & { going: number }) | undefined;
  const put = (nth: number, now: readonly number[], moved: readonly number[], going: number, feet: number): void => {
    if (nth === chosen.length) {
      if (new Set(now).size < now.length) return;
      const stray = strayPlaces(grid, spell, standing.level, now);
      const nearer = best ? stray.length - best.stray.length || going - best.going : -1;
      if (nearer < 0) best = { points: [...now], feet, stray, going };
      return;
    }
    points.forEach((from, light) => {
      if (moved.includes(light)) return;
      const far = feetBetween(grid, { at: from, span: 1 }, { at: chosen[nth], span: 1 });
      if (far > most) return;
      const then = now.map((at, one) => (one === light ? chosen[nth] : at));
      put(nth + 1, then, [...moved, light], going + far, Math.max(feet, far));
    });
  };
  put(0, points, [], 0, 0);
  return best;
}

/** Whether some of the lights a spell put up may be moved to cells chosen for them: one at the least, and none astray. */
export function mayRelight(battle: Battle, standing: StandingSpell, chosen: readonly number[]): boolean {
  return chosen.length > 0 && relitAt(battle, standing, chosen)?.stray.length === 0;
}

/** Moves some of the lights a spell put up to the cells chosen for them, the others staying where they are. */
export function relight(battle: Battle, caster: Fighter, standing: StandingSpell, chosen: readonly number[]): Beat[] {
  const relit = mayRelight(battle, standing, chosen) ? relitAt(battle, standing, chosen) : undefined;
  if (!relit) return [];
  standing.points = relit.points;
  standing.centre = relit.points[0];
  return [{ is: 'shift', who: caster.id, spell: standing.spell, feet: relit.feet }];
}
