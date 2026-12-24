import type { Battle, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, isUp, spellLeft, wallStandsOn } from '@axe/domain/rules5e/battle';
import { feetBetween, hasLine, spaceOf } from '@axe/domain/rules5e/battle-ground';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { averageOf } from '@axe/domain/rules5e/rules-dice';
import { isAllIn } from '@axe/domain/rules5e/shells';
import { mayRollTo, rollingOf, shutInAt } from '@axe/domain/rules5e/shutting';
import { unmadeAt } from '@axe/domain/rules5e/unmaking';

/**
 * The share of its fight force takes out of a creature shut in with it, and out of one that strikes out between bars.
 */
const SHUT_AWAY = 0.9;
const BEHIND_BARS = 0.2;

/** The share of the fight of a side a wall of force between it and all its foes takes from each of it. */
export const CUT_OFF = 0.3;

/** How many more times what a caster has strike for it is taken to. */
const MORE_BLOWS = 2;

/** How much worse it is to have one of its own side shut in than it is good to have a foe so. */
export const OWN_SHUT = 1.2;

/** Whether a creature has anything to do to one a way off, that bars are in the way of no more than of a look. */
export function strikesFromAfar({ creature: { actions = [] } }: Fighter): boolean {
  return actions.some((one) => (one.kind === 'attack' ? one.to !== 'melee' : ['save', 'spells'].includes(one.kind)));
}

/** The worth of having a creature shut in with force, by what the whole of it is worth. */
export function worthOfShutting(one: Fighter, whole: number, bars: boolean): number {
  return whole * (bars && strikesFromAfar(one) ? BEHIND_BARS : SHUT_AWAY);
}

/**
 * Where a spell that shuts a cube in is best put: about as much as may be of some foes, by what each of them is worth,
 * with as little as may be of its caster’s side in it, and never its caster; nothing where that comes to nothing.
 */
export function bestPrison(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  foes: readonly Fighter[],
  wholeOf: (one: Fighter) => number
): { worth: number; at: number } | undefined {
  const { shell } = spell;
  if (shell?.feet === undefined) return undefined;
  const { cols } = battle.ground.grid;
  const span = Math.round(shell.feet / 5);
  const cells = new Set(
    foes.flatMap(({ at }) =>
      Array.from({ length: (2 * span - 1) ** 2 }, (_, nth) => {
        const [down, across] = [Math.floor(nth / (2 * span - 1)), nth % (2 * span - 1)];
        return at + (down - span + 1) * cols + across - span + 1;
      })
    )
  );
  let best: { worth: number; at: number } | undefined;
  for (const at of cells) {
    const shut = shutInAt(battle, caster, spell, at);
    if (!shut || shut.inside.includes(caster) || shut.across.includes(caster)) continue;
    const worth = shut.inside.reduce((sum, one) => {
      if (one.side === caster.side) return sum - wholeOf(one) * OWN_SHUT;
      return foes.includes(one) ? sum + worthOfShutting(one, wholeOf(one), shell.bars === true) : sum;
    }, 0);
    if (worth > (best?.worth ?? 0)) best = { worth, at };
  }
  return best;
}

/**
 * Where one in a sphere of force best rolls it to, to be near an enemy as it is over: nowhere where it is as near
 * already.
 */
export function rolledNearer(battle: Battle, fighter: Fighter, foes: readonly Fighter[]): number | undefined {
  const { grid, cells } = battle.ground;
  const reach = rollingOf(battle, fighter);
  if (!reach || foes.length < 1) return undefined;
  const offOf = (at: number): number =>
    Math.min(...foes.map((foe) => feetBetween(grid, { at, span: fighter.span }, foe)));
  let best: number | undefined;
  let least = offOf(fighter.at);
  for (const at of cells.keys()) {
    if (!mayRollTo(battle, fighter, at, reach) || offOf(at) >= least) continue;
    best = at;
    least = offOf(at);
  }
  return best;
}

/**
 * Where a spell that unmakes things is best aimed: at a creation of force a foe left that shuts in some of the caster’s
 * side, keeps that from every foe, or strikes at it, by what each of those is worth; nothing where there is none.
 */
export function bestUnmaking(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  wholeOf: (one: Fighter) => number
): { worth: number; at: number } | undefined {
  let best: { worth: number; at: number } | undefined;
  for (const left of battle.standing) {
    if (fighterOf(battle, left.from)?.side === caster.side) continue;
    const worth = worthOfEnding(battle, caster, left, wholeOf);
    if (worth <= (best?.worth ?? 0)) continue;
    const at = cellsOf(battle, left).find((cell) => {
      const aimed = unmadeAt(battle, caster, spell, cell);
      return aimed !== undefined && aimed.is !== 'ground' && aimed.of === left;
    });
    if (at !== undefined) best = { worth, at };
  }
  return best;
}

/** The cells what a spell left of force may be aimed at on. */
function cellsOf({ ground: { grid } }: Battle, { wall, shell, at }: StandingSpell): readonly number[] {
  if (wall) return wallStandsOn(wall);
  if (shell) return spaceOf(grid, shell);
  return at === undefined ? [] : [at];
}

/** The worth to a side of what a foe left of force being gone. */
function worthOfEnding(
  battle: Battle,
  { side }: Fighter,
  left: StandingSpell,
  wholeOf: (one: Fighter) => number
): number {
  const { ground, fighters } = battle;
  const { shell, wall } = left;
  const spell = spellLeft(battle.spellOf, left);
  const [ours, foes] = [true, false].map((isOurs) =>
    fighters.filter((one) => isUp(one) && (one.side === side) === isOurs)
  );
  if (shell) {
    const isIn = (one: Fighter): boolean => isAllIn(ground.grid.cols, shell, one);
    const freed = (ones: readonly Fighter[]): number =>
      ones.filter(isIn).reduce((sum, one) => sum + worthOfShutting(one, wholeOf(one), spell?.shell?.bars === true), 0);
    return freed(ours) - freed(foes);
  }
  if (wall) {
    const isCutOff = foes.length > 0 && !ours.some((one) => foes.some((foe) => hasLine(ground, one, foe)));
    return isCutOff ? ours.reduce((sum, one) => sum + wholeOf(one) * CUT_OFF, 0) : 0;
  }
  return (spell?.hit?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0) * MORE_BLOWS;
}
