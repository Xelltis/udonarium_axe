import { diceOfFall } from '@axe/domain/rules5e/aloft';
import { isHedged } from '@axe/domain/rules5e/barriers';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { flies, foesOf, friendsOf } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, footprintOf, screenedBy } from '@axe/domain/rules5e/battle-ground';
import { chanceToSave } from '@axe/domain/rules5e/battle-rolls';
import { headroomOf } from '@axe/domain/rules5e/ceilings';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { isCaster } from '@axe/domain/rules5e/gear-kit';
import type { Creature, CreatureAction, Spell } from '@axe/domain/rules5e/rules-data';
import { averageOf } from '@axe/domain/rules5e/rules-dice';
import { isOffGround } from '@axe/domain/rules5e/trodden-ground';
import { isAnchored, isByFixed } from '@axe/domain/rules5e/upended';

/** An area a spell would leave lying on some cells, for what that is worth to its caster. */
export interface ZoneLaid {
  readonly battle: Battle;
  readonly fighter: Fighter;
  readonly spell: Spell;
  readonly cells: ReadonlySet<number>;
  /** The difficulty of its save, for one that asks any. */
  readonly dc?: number;
}

/** What a friend counts for against a foe where an area bears on either. */
const FRIENDS_WEIGH = 1.3;

/** What keeping one from what it does from afar for a turn or two is worth, a share of its weight in a fight. */
const SCREENED = 0.16;

/** What keeping one that casts from any spell that takes words is worth, till it is out of there. */
const HUSHED = 0.3;

/** What keeping the spells a creature casts from afar off those it casts them at is worth, for all of them. */
const SHUT_OUT = 0.35;

/** What keeping one that casts from any spell at all is worth, for as long as it stays where all magic is stilled. */
const STILLED = 0.5;

/** What having one that moves by magic alone lie helpless, while it is where all magic is stilled, is worth. */
const UNDONE = 0.6;

/** What keeping one that harms only up close from those it would strike is worth, for all of them. */
const HEDGED_OFF = 0.3;

/** What having one that harms only up close out of the reach of everybody for a turn is worth. */
const STRANDED = 0.2;

/** How many steps at the most one is reckoned to take to be out of ground that harms it. */
const STEPS_OUT = 4;

/**
 * What an area that asks nothing as it is cast is worth to its caster, lying on some cells, for what it is: one that
 * hides what is in it keeps those who shoot and cast from it or past it from what they cannot see; one with no sound in
 * it keeps those wholly in it from the spells that take words; one that harms whoever goes over its ground harms those
 * in it as they get out of it; and one where down is up has those in it fall from its top as it ends. It counts against
 * it as well as for it, by the side each of them is on.
 */
export function worthOfZone(laid: ZoneLaid): number {
  const { battle, fighter, spell } = laid;
  const each = (one: Fighter): number =>
    (spell.obscures === 'heavy' || isTakenIn(laid, one) ? screened(laid, one) : 0) +
    (spell.hushes ? hushed(laid, one) : 0) +
    (spell.stays?.treads ? trodden(laid, one) : 0) +
    (spell.upends ? upended(laid, one) : 0);
  const sum = (some: readonly Fighter[]): number => some.reduce((all, one) => all + each(one), 0);
  return bitten(laid) + sum(foesOf(battle, fighter)) - sum([fighter, ...friendsOf(battle, fighter)]) * FRIENDS_WEIGH;
}

/**
 * Whether an area hides what is behind it from somebody as the image of something does: from all but its caster, those
 * whose sight no illusion takes in and those it would come over, where its caster has left no other yet.
 */
function isTakenIn({ battle, fighter, spell, cells }: ZoneLaid, one: Fighter): boolean {
  if (spell.illusory !== 'image' || one === fighter || (one.creature.senses?.truesight ?? 0) > 0) return false;
  if (footprintOf(battle.ground.grid, one).some((cell) => cells.has(cell))) return false;
  return battle.standing.every(({ spell: left, from }) => left !== spell.id || from !== fighter.id);
}

/** How many of its caster's turns what bites those beside it is reckoned to have somebody there. */
const BITES = 3;

/** How likely a bite is reckoned to do anything. */
const BITTEN = 0.55;

/**
 * What an area is worth out of which one foe or other is struck as each turn of its caster begins, for one put where any
 * of them are: what it deals the one it does the most to, over some turns; nothing where one lies there already.
 */
function bitten({ battle, fighter, spell, cells }: ZoneLaid): number {
  const [stage] = spell.stages ?? [];
  const isThere = battle.standing.some((one) => one.spell === spell.id && one.from === fighter.id);
  if (!stage?.picks || isThere) return 0;
  const harm = (stage.fail.damage ?? []).reduce((all, { dice }) => all + averageOf(dice), 0) * BITES * BITTEN;
  const near = foesOf(battle, fighter).filter((one) =>
    footprintOf(battle.ground.grid, one).some((cell) => cells.has(cell))
  );
  return Math.max(0, ...near.map((one) => Math.min(one.hp, harm)));
}

/**
 * What a ward about its caster is worth to it, over some cells: the good it does its side less the good it does the
 * other's (see `keptFrom`).
 */
export function worthOfWard(laid: ZoneLaid): number {
  const { battle, fighter } = laid;
  const ours = [fighter, ...friendsOf(battle, fighter)];
  const foes = foesOf(battle, fighter);
  const good = (some: readonly Fighter[], others: readonly Fighter[]): number =>
    others.reduce((sum, one) => sum + keptFrom(laid, some, one), 0);
  return good(ours, foes) - good(foes, ours) * FRIENDS_WEIGH;
}

/**
 * What a ward keeps a creature from doing to some others, as each of them stands now: from casting at those in it from
 * outside of it, from doing anything by magic in it where it stills that, and from striking those on the other side of
 * its edge where it keeps the creature on one side of that.
 */
function keptFrom({ battle, spell, cells }: ZoneLaid, others: readonly Fighter[], one: Fighter): number {
  const isIn = (each: Fighter): boolean => footprintOf(battle.ground.grid, each).some((cell) => cells.has(cell));
  const inside = isIn(one);
  const across = others.filter((each) => isIn(each) !== inside).length / Math.max(1, others.length);
  const casts = isCaster(one.creature);
  let share = 0;
  if ((spell.shutsOut || spell.stills) && casts && !inside) share += SHUT_OUT * across;
  if (spell.stills && inside) {
    if (one.called) share += 1;
    else if (casts) share += STILLED;
    if (traitOf(one, 'undoneByDispel')) share += UNDONE;
  }
  if (spell.hedges && isHedged(spell, one) && !strikesPast(one.creature)) share += HEDGED_OFF * across;
  return share * weightOf(one);
}

/** What taking a creature out of a fight is worth, as what it does there is counted. */
function weightOf({ maxHp }: Fighter): number {
  return Math.min(40, 4 + maxHp * 0.35);
}

/** Whether a creature sees its way through what hides an area, so far, without eyes. */
function feels({ creature: { senses } }: Fighter, feet: number): boolean {
  return (senses?.blindsight ?? 0) >= feet;
}

/** Whether a creature harms from afar as well as up close: by shooting, or by its spells. */
function strikesFromAfar(creature: Creature): boolean {
  return isCaster(creature) || (creature.actions ?? []).some((one) => one.kind === 'attack' && one.to === 'ranged');
}

/** Whether a creature harms those further from it than one up close to it: from afar, or with a longer reach. */
function strikesPast(creature: Creature): boolean {
  const isLong = (one: CreatureAction): boolean => one.kind === 'attack' && (one.reach ?? 0) > FEET_A_CELL;
  return strikesFromAfar(creature) || (creature.actions ?? []).some(isLong);
}

/**
 * What an area that hides what is in it takes from a creature: what it would do from afar at those it would see no
 * more.
 */
function screened({ battle, cells }: ZoneLaid, one: Fighter): number {
  if (!strikesFromAfar(one.creature)) return 0;
  const { grid } = battle.ground;
  const foes = foesOf(battle, one);
  const hidden = foes.filter((foe) => screenedBy(grid, one, foe, cells) && !feels(one, feetBetween(grid, one, foe)));
  return foes.length === 0 ? 0 : (weightOf(one) * SCREENED * hidden.length) / foes.length;
}

/** What an area with no sound in it takes from a creature: the spells that take words, while it is wholly in it. */
function hushed({ battle, cells }: ZoneLaid, one: Fighter): number {
  const own = footprintOf(battle.ground.grid, one);
  const isIn = own.length > 0 && own.every((cell) => cells.has(cell));
  return isIn && isCaster(one.creature) ? weightOf(one) * HUSHED : 0;
}

/** What getting out of ground that harms whoever goes over it costs a creature on it, in hit points. */
function trodden({ battle, spell, cells }: ZoneLaid, one: Fighter): number {
  const { grid } = battle.ground;
  if (isOffGround(one) || !footprintOf(grid, one).some((cell) => cells.has(cell))) return 0;
  const harm = (spell.stays?.fail?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0);
  let feet = STEPS_OUT * FEET_A_CELL;
  for (let at = 0; at < battle.ground.cells.length; at++)
    if (!cells.has(at)) feet = Math.min(feet, feetBetween(grid, one, { at, span: 1 }));
  return Math.min(one.hp, harm * Math.max(1, feet / FEET_A_CELL - 1));
}

/**
 * What falling to the top of an area, to fall back down as it ends, takes from a creature in it: nothing where it
 * flies. Under a ceiling it is harmed twice, by less each time, and is less out of the way, or not at all where that is
 * so low that it is in reach there.
 */
function upended({ battle, fighter, spell, cells, dc = 10 }: ZoneLaid, one: Fighter): number {
  if (flies(one) || isAnchored(battle, one) || !footprintOf(battle.ground.grid, one).some((cell) => cells.has(cell)))
    return 0;
  const against = { name: spell.id, by: fighter.id, spell: true };
  const falls = isByFixed(battle, one) ? 1 - chanceToSave(battle, one, 'dex', dc, against) : 1;
  const top = spell.area?.high ?? 0;
  const up = Math.min(top, headroomOf(battle.ground, one));
  const harm = Math.min(one.hp, diceOfFall(up) * averageOf('1d6') * (up < top ? 2 : 1));
  const stranded = strikesFromAfar(one.creature) || up <= FEET_A_CELL ? 0 : up < top ? STRANDED / 2 : STRANDED;
  return falls * (harm + stranded * weightOf(one));
}
