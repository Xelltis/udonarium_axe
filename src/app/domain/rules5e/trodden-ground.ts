import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { flies, hasBoon, homeOf, isUp } from '@axe/domain/rules5e/battle';
import { type Footing, footprintOf, hasSight } from '@axe/domain/rules5e/battle-ground';
import { canSeeAt, checkBonusOf, isDimTo } from '@axe/domain/rules5e/conditions';
import { walksOnWater } from '@axe/domain/rules5e/immersion';
import { averageOf, type Draw } from '@axe/domain/rules5e/rules-dice';
import { openCells } from '@axe/domain/rules5e/wards';

/** Whether a creature is up in the air, by its wings or held there, with no need of anything under it. */
export function isHeldUp(fighter: Fighter): boolean {
  return flies(fighter) || (fighter.up ?? 0) > 0;
}

/** Whether a creature is up off the ground, be it by a hand’s breadth, out of what lies on that alone. */
export function isOffGround(fighter: Fighter): boolean {
  return isHeldUp(fighter) || hasBoon(fighter, 'floats');
}

/**
 * Those who know from the first where a spell whose area does not show lies (see `Spell.camouflaged`): its caster, and
 * whoever sees any of it as it is cast.
 */
export function witnessesOf(battle: Battle, caster: Fighter, cells: readonly number[]): string[] {
  const sees = (one: Fighter): boolean => cells.some((at) => canSeeAt(battle, one, { at, span: 1 }));
  return battle.fighters.filter((one) => one === caster || (isUp(one) && sees(one))).map(({ id }) => id);
}

/** Whether a creature knows of what a spell left, which it does but of one that does not show, as no glyph does. */
export function knowsOf(battle: Battle, standing: StandingSpell, { id }: Pick<Fighter, 'id'>): boolean {
  const isHidden = standing.glyph !== undefined || battle.spellOf(standing.spell)?.camouflaged === true;
  return !isHidden || standing.knownTo?.includes(id) === true;
}

/**
 * Whether a creature goes with care, at half its speed, through what lies there and is gone through so (see
 * `StaysAsked.careful`): one that knows of it and sees any of it, unless it hurries.
 */
export function goesWithCare(battle: Battle, standing: StandingSpell, fighter: Fighter): boolean {
  if (battle.spellOf(standing.spell)?.stays?.careful !== true || fighter.spent.hasty || !standing.cells) return false;
  return knowsOf(battle, standing, fighter) && standing.cells.some((at) => canSeeAt(battle, fighter, { at, span: 1 }));
}

/** What spells left a creature does not know of (see {@link knowsOf}). */
export function unknownTo(battle: Battle, fighter: Fighter): StandingSpell[] {
  return battle.standing.filter((standing) => !knowsOf(battle, standing, fighter));
}

/** Has a creature know of what a spell left from now on. */
export function learnOf(battle: Battle, standing: StandingSpell, fighter: Fighter): void {
  if (!knowsOf(battle, standing, fighter)) standing.knownTo = [...(standing.knownTo ?? []), fighter.id];
}

/**
 * Has a creature about to come onto ground that is not what it looks look for what is wrong with it: by the older
 * rules, a check of perception against the difficulty of the spell, and the worse where it is hard to make out. By the
 * newer nobody does who does not take the time to search, nor by either for a glyph.
 */
export function lookBefore(battle: Battle, fighter: Fighter, next: number, draw: Draw): Beat[] {
  if (battle.edition !== '5.1' || isOffGround(fighter)) return [];
  const { grid } = battle.ground;
  const comesOn = (cells: readonly number[], at: number): boolean =>
    footprintOf(grid, { at, span: fighter.span }).some((cell) => cells.includes(cell));
  return unknownTo(battle, fighter).flatMap((standing) => {
    const { cells = [], dc, spell, glyph } = standing;
    if (glyph || comesOn(cells, fighter.at) || !comesOn(cells, next)) return [];
    const worse = isDimTo(battle, fighter, { at: next, span: fighter.span }) ? 1 : 0;
    const roll = rollCheck(battle, fighter, { ability: 'wis', skill: 'perception', worse }, draw);
    const made = roll.total >= dc;
    if (made) learnOf(battle, standing, fighter);
    return [{ is: 'save', who: fighter.id, name: spell, ability: 'wis', dc, roll, made, check: true }];
  });
}

/**
 * Has a creature that searches know of the areas in sight of it that do not show, where what it notices of any of their
 * ground comes to the difficulty of the spell. By the older rules a glyph is found by a check of intelligence
 * (investigation), so what it notices counts as though that had been rolled.
 */
export function findTrodden(battle: Battle, fighter: Fighter, noticed: (spot: Footing) => number): Beat[] {
  const read = checkBonusOf(fighter, 'int', 'investigation') - checkBonusOf(fighter, 'wis', 'perception');
  return unknownTo(battle, fighter).flatMap((standing): Beat[] => {
    const { cells = [], spell, glyph } = standing;
    const dc = standing.dc - (glyph && battle.edition === '5.1' ? read : 0);
    const spots = cells.map((at) => ({ at, span: 1 })).filter((spot) => hasSight(battle.ground, fighter, spot));
    if (!spots.some((spot) => noticed(spot) >= dc)) return [];
    learnOf(battle, standing, fighter);
    return [{ is: 'spotted', who: fighter.id, name: spell, cells }];
  });
}

/** What a step into filth counts for with one of the party, in feet out of its way. */
export const FILTH_DREAD = 60;
/** What a step onto fire that runs over the ground counts for with one that walks on top of it, for the heat of that. */
export const FIRE_DREAD = 60;

/** The cells one of the party goes round as long as it can for the filth there, where it sets foot on any. */
export function cellsOfFilth({ snares = [] }: Pick<Battle, 'snares'>, fighter: Fighter): Set<number> {
  if (homeOf(fighter) !== 'party' || isOffGround(fighter)) return new Set();
  return new Set(snares.flatMap(({ kind, cells }) => (kind === 'filth' ? cells : [])));
}

/**
 * What going over the ground a step at a time costs a creature in hit points for the spells it knows lie there and harm
 * whoever treads it (see `StaysAsked.treads`), with what one of the party minds filth and what one that walks on top of
 * fire minds the heat of it, or nothing where it knows of none, or is up off the ground.
 */
export function harmOfTreading(battle: Battle, fighter: Fighter): ((to: number) => number) | undefined {
  if (isHeldUp(fighter)) return undefined;
  const { fires } = battle.ground;
  const zones = isOffGround(fighter) ? [] : zonesTrodden(battle, fighter);
  if (fires && walksOnWater(fighter)) zones.push({ cells: fires, harm: FIRE_DREAD });
  if (zones.length === 0) return undefined;
  return (to) => {
    const under = footprintOf(battle.ground.grid, { at: to, span: fighter.span });
    return zones.reduce((sum, { cells, harm }) => sum + (under.some((cell) => cells.has(cell)) ? harm : 0), 0);
  };
}

/** Some cells that harm whoever treads them, and what one step there costs in hit points. */
interface ZoneTrodden {
  readonly cells: ReadonlySet<number>;
  readonly harm: number;
}

/** What a creature on the ground knows to lie there that harms whoever treads it, filth one of the party minds with it. */
function zonesTrodden(battle: Battle, fighter: Fighter): ZoneTrodden[] {
  const zones = battle.standing.flatMap((standing): ZoneTrodden[] => {
    const stays = battle.spellOf(standing.spell)?.stays;
    if (!stays?.treads || !standing.cells || standing.sprung || !knowsOf(battle, standing, fighter)) return [];
    if (goesWithCare(battle, standing, fighter)) return [];
    const harm = (stays.fail?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), stays.dreaded ?? 0);
    return [{ cells: new Set(openCells(battle, standing)), harm }];
  });
  const filth = cellsOfFilth(battle, fighter);
  if (filth.size > 0) zones.push({ cells: filth, harm: FILTH_DREAD });
  return zones;
}
