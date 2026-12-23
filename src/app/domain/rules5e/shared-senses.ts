import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, hasCondition, isUp, laysCondition } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing, isEthereal } from '@axe/domain/rules5e/battle-ground';
import type { Use } from '@axe/domain/rules5e/blows';
import { delivererOf } from '@axe/domain/rules5e/familiars';
import type { BoonGiven, ConditionName, SmallAction } from '@axe/domain/rules5e/rules-data';

/** How many feet off the one it perceives through one may be to cast a spell as though it stood where that one does. */
const CAST_WITHIN = 60;

/** What of somebody it is that it perceives through the senses of another, and through whose. */
function sharingOf({ effects }: Fighter): BoonGiven['through'] {
  return effects.find(({ boon }) => boon?.through !== undefined)?.boon?.through;
}

/**
 * The one through whose senses somebody perceives besides its own (see `SmallAction.through`), nobody where that one is
 * down or unconscious and takes nothing in itself.
 */
export function lenderOf(battle: Battle, fighter: Fighter): Fighter | undefined {
  const through = sharingOf(fighter);
  const lender = through && fighterOf(battle, through.who);
  return lender && isUp(lender) && !hasCondition(lender, 'unconscious') ? lender : undefined;
}

/** What dulls the senses of somebody in its own body, and not those it has elsewhere. */
const DULLS: readonly ConditionName[] = ['blinded', 'deafened'];

/**
 * Somebody as it perceives by the double a spell has made of it, while it perceives by that at all (see
 * `Spell.double`): with all its senses, as though it were where that is, whatever dulls them where it is itself.
 */
function atDouble(battle: Battle, fighter: Fighter): Fighter | undefined {
  const made = battle.standing.find(({ double, from }) => double?.senses === true && from === fighter.id);
  if (!made?.double || made.centre === undefined) return undefined;
  const effects = fighter.effects.filter((one) => !DULLS.some((condition) => laysCondition(one, condition)));
  return { ...fighter, at: made.centre, span: made.double.span, up: undefined, within: undefined, effects };
}

/** Everybody somebody perceives as besides itself: the one whose senses it has a share in, and its own double. */
export function alsoAs(battle: Battle, fighter: Fighter): Fighter[] {
  return [lenderOf(battle, fighter), atDouble(battle, fighter)].filter((one) => one !== undefined);
}

/** What an action gives whoever does it, the senses of the one it touches being what it perceives through for some. */
export function sharedWith({ through }: SmallAction, gives: BoonGiven, whom: Fighter | undefined): BoonGiven {
  if (!through || !whom) return gives;
  return { ...gives, through: { who: whom.id, ...(through === 'spells' ? { casts: true as const } : {}) } };
}

/**
 * Whether what somebody is under may be kept going: what has it perceive through the senses of another only while both
 * are on one plane, and that one is there at all.
 */
export function mayKeepUp(battle: Battle, fighter: Fighter, boon: BoonGiven | undefined): boolean {
  if (!boon?.through) return true;
  const lender = fighterOf(battle, boon.through.who);
  return lender !== undefined && !lender.gone && !lender.dead && isEthereal(lender) === isEthereal(fighter);
}

/** The one a spell may be cast from the space of just now, the one casting it perceiving through its senses. */
function spacedBy(battle: Battle, caster: Fighter): Fighter | undefined {
  if (!sharingOf(caster)?.casts) return undefined;
  const { who } = sharingOf(caster)!;
  const lender = fighterOf(battle, who);
  if (!lender || lender.gone) return undefined;
  return feetBetween(battle.ground.grid, asItStands(caster), lender) <= CAST_WITHIN ? lender : undefined;
}

/**
 * A use that casts a spell, cast as though its caster stood where the one does whose senses it perceives through, or
 * where its familiar does, which delivers what takes a touch (see `delivererOf`); none where it may not be, or where
 * nothing would come of it: what is no casting, or is turned on nobody and nowhere.
 */
export function castThrough(battle: Battle, caster: Fighter, use: Use): Use | undefined {
  const { cast, standing, chants, released, stores, through } = use;
  if (!cast || standing || chants || released || stores || through !== undefined) return undefined;
  const { spell } = cast;
  const goesOut = spell.kind === 'step' || (spell.range ?? 0) > 0 || spell.area !== undefined;
  if (spell.notSpell || spell.afterHit || spell.hand || spell.on === 'self' || !goesOut) return undefined;
  const lender = spacedBy(battle, caster) ?? delivererOf(battle, caster, spell);
  return lender && { ...use, through: lender.id };
}

/** Somebody as it really stands, while it casts a spell as though it stood where another does. */
export function asItStands(fighter: Fighter): Fighter {
  return fighter.body ? { ...fighter, ...fighter.body, body: undefined } : fighter;
}

/**
 * Has something done as though whoever casts a spell stood where the one does that it is cast from the space of (see
 * `Use.through`), and puts it back where it really stands after, unless the spell took it somewhere. It takes up as
 * much of the ground as that one meanwhile, but for a spell that has it come to stand there itself.
 */
export function castingFrom<T>(
  battle: Battle,
  caster: Fighter,
  { through, cast }: Pick<Use, 'through' | 'cast'>,
  doing: () => T
): T {
  const lender = through === undefined || caster.body ? undefined : fighterOf(battle, through);
  if (!lender || lender === caster) return doing();
  const { at, up, within } = lender;
  return asThoughAt(caster, { at, span: cast?.spell.kind === 'step' ? caster.span : lender.span, up, within }, doing);
}

/**
 * Has something done as though somebody stood in another space than its own, and puts it back where it stood after,
 * unless that took it somewhere.
 */
export function asThoughAt<T>(one: Fighter, spot: Footing, doing: () => T): T {
  const { at, span, up, within, body: outer } = one;
  const body: Footing = { at, span, up, within };
  one.body = outer ?? body;
  Object.assign(one, { at: spot.at, span: spot.span, up: spot.up, within: spot.within });
  try {
    return doing();
  } finally {
    Object.assign(one, one.at === spot.at ? body : { span });
    if (outer) one.body = outer;
    else delete one.body;
  }
}

/**
 * How many feet somebody is off another for a spell it casts, from where it stands or from where it may cast besides.
 */
export function feetToCast(battle: Battle, caster: Fighter, target: Footing): number {
  const { grid } = battle.ground;
  const lender = spacedBy(battle, caster);
  const own = feetBetween(grid, caster, target);
  return lender ? Math.min(own, feetBetween(grid, lender, target)) : own;
}
