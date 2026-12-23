import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, isUp } from '@axe/domain/rules5e/battle';
import {
  crowBetween,
  feetAbove,
  feetBetween,
  type Footing,
  GROUND,
  groundIs,
  hasLine,
} from '@axe/domain/rules5e/battle-ground';
import { type Aim, isOpenSpace, rangeOfSpell, takesHoldOf, type Use } from '@axe/domain/rules5e/blows';
import { canSeeAt } from '@axe/domain/rules5e/conditions';
import { isLoathTo } from '@axe/domain/rules5e/fit-for';
import { thingsToName } from '@axe/domain/rules5e/hand-things';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { barredReach } from '@axe/domain/rules5e/standing-spells';
import {
  castsAt,
  isStruckThing,
  spotOf,
  type StruckThing,
  thingIn,
  thingsAbout,
  thingsOfWalls,
} from '@axe/domain/rules5e/struck-things';

/** How many feet off at most what a spell sends out strikes somebody from the space it is in. */
const FROM_WEAPON = 5;

/**
 * Whether a spell sends something out that is put in a space of its caster's choice and strikes from there, a weapon of
 * force, a spirit or a sword tossed into the air, and that goes on and strikes again as a bonus action after that.
 */
export function isSent(spell: Spell): boolean {
  return spell.kind === 'attack' && spell.stays?.as === 'bonus' && !spell.hand;
}

/** The space of something of one cell that a spell sent out, as many feet up as it is. */
export function spaceOfSent(at: number, up?: number): Footing {
  return { at, span: 1, ...(up ? { up } : {}) };
}

/** Where what a spell sends out may be put, and whom it may strike from there. */
export interface SendingOut {
  /** Whether it may be put in a space of one cell. */
  readonly may: (space: Footing) => boolean;
  /** Whether it may be put in a cell, on the ground or as high up as somebody it would strike there. */
  readonly mayAt: (cell: number) => boolean;
  /**
   * Whom it may strike from a cell, put as high up there as each is: those of the other side, or anybody but its caster
   * where it is turned on whoever is there; and for a spell cast at things as well, those worth naming (see
   * `thingsToName`).
   */
  readonly strikes: (cell: number, whoever?: boolean) => (Fighter | StruckThing)[];
}

/**
 * Where what a spell sends out may be put: as it is cast, in any space within its range that nothing keeps it from, one
 * its caster sees where the spell says so; and as it goes on, in any it comes to as far as it goes, one its caster sees
 * and one that nobody is in where the spell says so (see `StaysAsked.to`), and it stays in the one it is in only to
 * strike somebody from there. What teleports goes past whatever is between.
 */
export function sendingOut(battle: Battle, caster: Fighter, spell: Spell, standing?: StandingSpell): SendingOut {
  const { ground } = battle;
  const { grid } = ground;
  const { to, speed = 0, leash = Infinity, reaches } = spell.stays ?? {};
  const isSeen = standing ? to !== undefined : spell.spotSeen === true;
  const from = standing && spaceOfSent(standing.at ?? caster.at, standing.up);
  const flown = from && to !== 'free' ? new Set([from.at, ...barredReach(battle, from.at, speed).cells]) : undefined;
  const comesTo = (space: Footing): boolean => {
    if (from)
      return flown ? flown.has(space.at) && feetAbove(from, space) <= speed : feetBetween(grid, from, space) <= speed;
    return feetBetween(grid, caster, space) <= rangeOfSpell(spell) && hasLine(ground, caster, space, { spell: true });
  };
  const may = (space: Footing): boolean =>
    !groundIs(ground, space.at, GROUND.solid | GROUND.door) &&
    comesTo(space) &&
    feetBetween(grid, caster, space) <= leash &&
    (!isSeen || canSeeAt(battle, caster, space)) &&
    (to !== 'free' || isOpenSpace(battle, space));
  const strikes = (cell: number, whoever = false): (Fighter | StruckThing)[] => {
    const isOurs = ({ side }: Fighter): boolean => side === caster.side;
    const ones = battle.fighters.filter(
      (one) =>
        one !== caster &&
        !one.dead &&
        !one.gone &&
        (whoever || !isOurs(one)) &&
        isBeside(battle, cell, one, reaches) &&
        !isLoathTo(battle, caster, one) &&
        takesHoldOf(battle, caster, one, spell) &&
        may(spaceOfSent(cell, one.up))
    );
    if (spell.objects !== 'target') return ones;
    const things = [...thingsAbout(battle), ...thingsOfWalls(battle)].filter(
      (one) =>
        castsAt(spell, one) && isBeside(battle, cell, one) && one.spots.some(({ up }) => may(spaceOfSent(cell, up)))
    );
    const ids = things.map(({ id }) => id);
    const named = thingsToName(battle, caster, ids);
    return [...ones, ...things.filter(({ id }) => named.includes(id))];
  };
  const mayAt = (cell: number): boolean => {
    if (cell !== from?.at && may(spaceOfSent(cell))) return true;
    return strikes(cell).length > 0;
  };
  return { may, mayAt, strikes };
}

/** Whether something in a cell, as high up as another is, is near enough to strike that one with nothing between. */
function isBeside({ ground }: Battle, cell: number, one: Fighter | StruckThing, feet = FROM_WEAPON): boolean {
  const isSection = isStruckThing(one) && one.section !== undefined;
  return (isStruckThing(one) ? one.spots : [one]).some((spot) => {
    const space = spaceOfSent(cell, spot.up);
    return feetBetween(ground.grid, space, spot) <= feet && (isSection || hasLine(ground, space, spot));
  });
}

/** The spaces beside somebody, or theirs, as high up as they are, that what a spell sends out strikes them from. */
export function spacesToStrike({ ground }: Battle, one: Footing): Footing[] {
  const { cols, rows } = ground.grid;
  const [col, row] = [one.at % cols, Math.floor(one.at / cols)];
  const along = (from: number, end: number): number[] =>
    Array.from({ length: one.span + 2 }, (_, nth) => from - 1 + nth).filter((at) => at >= 0 && at < end);
  return along(row, rows)
    .flatMap((down) => along(col, cols).map((across) => spaceOfSent(down * cols + across, one.up)))
    .filter((space) => feetBetween(ground.grid, space, one) <= FROM_WEAPON && hasLine(ground, space, one));
}

/** Where what a spell sends out is put to strike somebody, where nobody says: as near that one as it may be. */
function placeBeside(battle: Battle, caster: Fighter, { cast, standing }: Use, target: Fighter | StruckThing): number {
  const { grid } = battle.ground;
  const from = spaceOfSent(standing?.at ?? caster.at, standing?.up);
  const at = isStruckThing(target) ? spotOf(battle, from, target).at : target;
  const may = cast ? sendingOut(battle, caster, cast.spell, standing).may : (): boolean => false;
  if (may(spaceOfSent(at.at, at.up))) return at.at;
  const near = spacesToStrike(battle, at)
    .filter(may)
    .sort((a, b) => crowBetween(grid, a, at) - crowBetween(grid, b, at));
  return near[0]?.at ?? at.at;
}

/** The one an aim names for what a spell sends out to strike, a creature or a thing, where it names any. */
function namedIn(battle: Battle, { targets }: Aim): Fighter | StruckThing | undefined {
  const [id = ''] = targets ?? [];
  return fighterOf(battle, id) ?? thingIn(battle, id);
}

/** The cell what a spell sends out is put in by an aim, or beside whom it names where the aim says no place. */
export function sentTo(battle: Battle, caster: Fighter, use: Use, aim: Aim): number | undefined {
  if (aim.at !== undefined) return aim.at;
  const named = namedIn(battle, aim);
  return named && placeBeside(battle, caster, use, named);
}

/**
 * Whom what a spell sends out strikes from the cell it is put in: the one its caster names, where that one is near
 * enough; or else the only one there is to strike, and of several the one its caster picks as it comes there, or none.
 */
export function pickedToStrike(
  battle: Battle,
  caster: Fighter,
  { cast, standing }: Use,
  cell: number,
  aim: Aim
): Fighter | StruckThing | undefined {
  if (!cast) return undefined;
  const { spell } = cast;
  const named = namedIn(battle, aim);
  if (named) return isBeside(battle, cell, named, spell.stays?.reaches) ? named : undefined;
  const near = sendingOut(battle, caster, spell, standing).strikes(cell, aim.whoever);
  const ones = near.filter((one): one is Fighter => !isStruckThing(one));
  if (near.length < 2 && ones.length === near.length) return ones[0];
  const options = near.map(({ id }): AskOption => ({ id, name: '', who: id }));
  const about = { is: 'strikes', who: caster.id, name: spell.id } as const;
  const byItself = (): string =>
    ones.filter((one) => isUp(one) && one.side !== caster.side).sort((a, b) => a.hp - b.hp)[0]?.id ?? PASS;
  const pick = decide(battle, caster, about, options, byItself);
  return near.find(({ id }) => id === pick);
}

/** The space of what a spell sends out in the cell it is put in: as high up as whom it strikes, or on the ground. */
export function sentSpace(battle: Battle, cell: number, struck: Fighter | StruckThing | undefined): Footing {
  if (!struck) return spaceOfSent(cell);
  return spaceOfSent(cell, isStruckThing(struck) ? spotOf(battle, spaceOfSent(cell), struck).at.up : struck.up);
}

/** Has what a spell sent out go on to a space, as far as its caster has it go. */
export function sendOn(battle: Battle, caster: Fighter, standing: StandingSpell, to: Footing): Beat[] {
  const from = spaceOfSent(standing.at ?? caster.at, standing.up);
  standing.at = to.at;
  if (to.up) standing.up = to.up;
  else delete standing.up;
  const feet = feetBetween(battle.ground.grid, from, to);
  return feet > 0 ? [{ is: 'shift', who: caster.id, spell: standing.spell, feet }] : [];
}
