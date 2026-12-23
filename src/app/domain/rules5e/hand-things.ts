import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { type Footing, footprintOf, hasLine } from '@axe/domain/rules5e/battle-ground';
import {
  attackOfSpell,
  castsMagic,
  feetToThing,
  goingOfSpell,
  mayBranch,
  mayShare,
  rangeOfSpell,
  scaled,
  type SpellCast,
  type Use,
} from '@axe/domain/rules5e/blows';
import { leftNamed } from '@axe/domain/rules5e/dispel';
import { chanceToRam } from '@axe/domain/rules5e/fixtures';
import type { Found, Outlook } from '@axe/domain/rules5e/hand';
import { firstKind, rollsOf } from '@axe/domain/rules5e/harm';
import { prisonerOfId } from '@axe/domain/rules5e/imprisoning';
import { handFor } from '@axe/domain/rules5e/made-hand-uses';
import { endsByLevel, type Spell } from '@axe/domain/rules5e/rules-data';
import { averageOf } from '@axe/domain/rules5e/rules-dice';
import {
  castsAt,
  prisonsAbout,
  spotOf,
  strikesThings,
  type StruckThing,
  thingIn,
  thingOfId,
  thingsAbout,
  thingsOfPlace,
  thingsOfWalls,
} from '@axe/domain/rules5e/struck-things';
import { outlookAtThing, type ThingOutlook } from '@axe/domain/rules5e/thing-outlook';
import { pastThreshold, sectionKindOf, sectionOfId, thingShareOf } from '@axe/domain/rules5e/wall-sections';

/**
 * Whether a use a hand points at somebody may be pointed at a thing as well: an attack that is not the book’s to make
 * at creatures alone, or a spell that is cast at things too, neither of which takes in an area.
 */
export function turnsOnThings({ use, plain }: Pick<Found, 'use' | 'plain'>): boolean {
  if (plain || !use) return false;
  const { action, cast } = use;
  if (cast?.spell.rams) return true;
  if (cast) return cast.spell.objects === 'target' || (cast.spell.kind === 'dispel' && !cast.spell.dispelsOne);
  return action.kind === 'attack' && strikesThings(action);
}

/**
 * Whether such a use may be turned on a thing: any, but for a spell that is cast at some alone (see `castsAt`), which
 * dispels only what may be dispelled at all.
 */
export function mayAimAt(battle: Battle, use: Use | undefined, struck: StruckThing): boolean {
  const spell = use?.cast?.spell;
  if (!spell) return struck.hp > 0;
  if (spell.kind !== 'dispel' && struck.hp <= 0) return false;
  if (!castsAt(spell, struck)) return false;
  if (struck.dispelled !== undefined) return true;
  if (prisonerOfId(struck.id) !== undefined) return true;
  const left = spell.kind === 'dispel' ? battle.spellOf(leftNamed(battle, struck.id)?.spell ?? '') : undefined;
  return spell.kind !== 'dispel' || (left !== undefined && endsByLevel(left));
}

/**
 * Everything on the board there is to turn a use on: what holds or belongs to a creature, sections of walls, what stands
 * about the place where the party knows of it, as its doors do, and for magic high enough what a spell imprisons somebody in.
 */
export function thingsToAimAt(battle: Battle, use: Use | undefined): StruckThing[] {
  const { spell, level = 0 } = use?.cast ?? {};
  const prisons = spell?.kind === 'dispel' ? prisonsAbout(battle, level) : [];
  const place = thingsOfPlace(battle).filter(({ spots }) => spots.some(({ at }) => battle.floor?.isKnown(at) ?? true));
  const all = [...thingsAbout(battle), ...thingsOfWalls(battle), ...place, ...prisons];
  return all.filter((one) => mayAimAt(battle, use, one));
}

/** Whether a use reaches a thing from where the fighter stands. */
export function reachesThing(battle: Battle, fighter: Fighter, use: Use, struck: StruckThing): boolean {
  if (use.cast?.spell.hand) return handFor(battle, fighter, use, struck) !== undefined;
  if (!isSentOut(use) && use.cast?.spell.kind !== 'save' && use.cast?.spell.kind !== 'dispel')
    return outlookOnThing(battle, fighter, use, struck).chance > 0;
  const { from, feet } = reachOf(fighter, use);
  const spot = spotOf(battle, from, struck);
  const going = use.cast && !isSentOut(use) ? goingOfSpell(fighter, use.cast, spot.feet) : undefined;
  return spot.feet <= feet && (struck.section !== undefined || hasLine(battle.ground, from, spot.at, going));
}

/** Whether a use is struck from where what a spell left stands, that goes to what it strikes at first. */
function isSentOut({ standing, cast }: Use): boolean {
  return standing?.at !== undefined && cast?.spell.stays?.as !== 'again';
}

/** Where a use sets out from, and how many feet it goes. */
function reachOf(fighter: Fighter, use: Use): { from: Footing; feet: number } {
  const { standing, cast } = use;
  if (standing?.at !== undefined && isSentOut(use)) {
    return { from: { at: standing.at, span: 1 }, feet: (cast?.spell.stays?.speed ?? 20) + 5 };
  }
  return { from: fighter, feet: cast ? Math.max(5, rangeOfSpell(cast.spell)) : 5 };
}

/** What a use comes to against a thing: how likely a blow is to land on it, or that no save spares it, and its harm. */
export function outlookAt(battle: Battle, fighter: Fighter, use: Use, struck: StruckThing): Outlook {
  const { chance, harm } = outlookOnThing(battle, fighter, use, struck);
  const { cast } = use;
  if (cast?.spell.kind === 'dispel') return { is: 'helps', chance, amount: 0, times: 1 };
  if (cast?.spell.kind === 'save' || cast?.spell.rams) return { is: 'fails', chance, amount: harm, times: 1 };
  return { is: 'hit', chance, amount: harm, times: cast ? scaled(fighter, cast).rays : 1 };
}

function outlookOnThing(battle: Battle, fighter: Fighter, use: Use, struck: StruckThing): ThingOutlook {
  const { action, cast } = use;
  if (cast?.spell.unmakes) return { chance: 1, harm: struck.hp };
  if (cast?.spell.rams) return { chance: rammedAt(battle, fighter, cast, struck), harm: 0 };
  if (cast?.spell.kind === 'dispel') return { chance: 1, harm: 0 };
  if (cast?.spell.kind === 'save') return { chance: 1, harm: harmOfSave(battle, fighter, use, struck) };
  if (action.kind !== 'attack' && cast?.spell.kind !== 'attack') return { chance: 0, harm: 0 };
  const plus = cast?.spell.plusAbility ? cast.plus : 0;
  const origin = cast?.spell.hand && handFor(battle, fighter, use, struck);
  const more = cast ? { magical: castsMagic(cast.spell), plus, ...(origin ? { origin } : {}) } : {};
  if (action.kind === 'attack') {
    return outlookAtThing(battle, fighter, isSentOut(use) ? { ...action, reach: 1000 } : action, struck, more);
  }
  return outlookAtThing(
    battle,
    fighter,
    attackOfSpell(fighter, cast!, feetToThing(battle, fighter, struck)),
    struck,
    more
  );
}

/** How likely what breaks things by strength breaks one it can be seen to reach (see `ram`). */
function rammedAt(battle: Battle, fighter: Fighter, { spell, charges = 1 }: SpellCast, struck: StruckThing): number {
  const { at, feet } = spotOf(battle, fighter, struck);
  const isReached = feet <= rangeOfSpell(spell) && hasLine(battle.ground, fighter, at);
  return isReached && struck.bursts !== undefined ? chanceToRam(charges, struck.bursts) : 0;
}

/** The damage a spell that asks a save deals a thing on the average, which makes none. */
function harmOfSave(battle: Battle, fighter: Fighter, { cast }: Use, struck: StruckThing): number {
  const fail = cast && scaled(fighter, cast).fail;
  if (!fail?.damage) return 0;
  const rolls = rollsOf(battle, fail, fighter, undefined, {});
  const kindOf = sectionKindOf(struck.takes);
  const first = firstKind(rolls);
  const harm = rolls.reduce(
    (sum, { dice, type }) => sum + averageOf(dice) * thingShareOf(fighter, struck.takes, kindOf(type, first)),
    0
  );
  return pastThreshold(struck.takes, harm);
}

/**
 * Whether two, creatures or things by their ids, are near enough one another for a use to be turned on both at once.
 */
export function mayBothBe(battle: Battle, spell: Spell | undefined, one: string, other: string): boolean {
  const [these, those] = [one, other].map((id) => spotsOf(battle, id));
  return these.some((here) => those.some((there) => mayShare(battle, spell, here, there)));
}

/** Whether a spell goes on from the first it is cast at to another, creatures or things by their ids (see `mayBranch`). */
export function branchesTo(battle: Battle, spell: Spell, first: string, other: string): boolean {
  const [from, to] = [first, other].map((id) => fighterOf(battle, id) ?? thingIn(battle, id));
  return from !== undefined && to !== undefined && mayBranch(battle, spell, from, to);
}

function spotsOf(battle: Battle, id: string): readonly Footing[] {
  const one = fighterOf(battle, id);
  return one ? [one] : (thingIn(battle, id)?.spots ?? []);
}

/**
 * Of those a use may be turned on, by their ids, the ones to be named in a list of them: every creature, and of the
 * things what holds one of the fighter’s side, what a foe has, the locks of doors, as those are pressed for the doors
 * themselves, and of each wall that is none of its side’s the section that comes first; every other thing there is to
 * press where it is.
 */
export function thingsToName(battle: Battle, fighter: Fighter, ids: readonly string[]): string[] {
  const isOurs = (id: string | undefined): boolean => id !== undefined && fighterOf(battle, id)?.side === fighter.side;
  const walls = new Set<string>();
  return ids.filter((id) => {
    const thing = thingIn(battle, id);
    if (!thing) return true;
    const what = thingOfId(id);
    if (what?.is === 'fixture') return what.sort === 'lock';
    const named = sectionOfId(id);
    if (!named || !thing.section) return thing.holds === undefined ? !isOurs(thing.of) : isOurs(thing.holds);
    const wall = `${named.spell}:${named.key}`;
    if (walls.has(wall) || isOurs(thing.section.standing.from)) return false;
    walls.add(wall);
    return true;
  });
}

/**
 * Which of the things a use may be turned on, by their ids, is meant by a press on somebody it may not be turned on, or
 * on a cell: what holds that one, before anything else that is there; nothing where there is none.
 */
export function thingPressed(
  battle: Battle,
  ids: readonly string[],
  { who, cell }: { readonly who: string | null; readonly cell: number | null }
): string | undefined {
  const { grid } = battle.ground;
  const one = who === null ? undefined : fighterOf(battle, who);
  const on = new Set(one ? footprintOf(grid, one) : cell === null ? [] : [cell]);
  const there = ids.flatMap((id) => {
    const thing = thingIn(battle, id);
    return thing?.spots.some((spot) => footprintOf(grid, spot).some((each) => on.has(each))) ? [thing] : [];
  });
  return (there.find(({ holds }) => who !== null && holds === who) ?? there[0])?.id;
}
