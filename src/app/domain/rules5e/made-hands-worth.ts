import { diceOfFall } from '@axe/domain/rules5e/aloft';
import { type Battle, type Fighter, flies } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing, NEIGHBOURS } from '@axe/domain/rules5e/battle-ground';
import { type Aim, scaled, type SpellCast, type Use } from '@axe/domain/rules5e/blows';
import { highestFlungTo, wayShoved } from '@axe/domain/rules5e/harm';
import { handFor } from '@axe/domain/rules5e/made-hand-uses';
import { handReachOf, heldByHandOf } from '@axe/domain/rules5e/made-hands';
import { type HitEffect, spellInWay } from '@axe/domain/rules5e/rules-data';
import { averageOf } from '@axe/domain/rules5e/rules-dice';
import { strikesFromAfar } from '@axe/domain/rules5e/shutting-worth';
import { depthOf } from '@axe/domain/rules5e/snares';

/** How many turns more somebody a hand takes hold of is taken to be in it, to be crushed on each. */
const HELD_TURNS = 1.5;

/**
 * The share of its fight pushing a creature somewhere takes out of it, and lying where it fell from high up or into a
 * pit.
 */
const PUSHED = 0.05;
const FALLEN = 0.2;
const PITTED = 0.3;

/** The share of its fight a hand before it takes out of a creature that has to come near, and out of any other. */
const KEPT_OFF = 0.15;
const COVERED = 0.05;

/** What whoever has a hand do something reckons by, as it would reckon anything else it does. */
export interface HandReckoning {
  /** Those it would have it done to. */
  readonly foes: readonly Fighter[];
  /** What taking a creature out of the fight is worth. */
  readonly weightOf: (one: Fighter) => number;
  /** What so much harm to a creature is worth. */
  readonly worthOfHarm: (one: Fighter, harm: number) => number;
  /** What a blow struck at a creature from somewhere is worth. */
  readonly struck: (one: Fighter, origin: Footing) => number;
  /** How likely a creature is to fail what is asked of it from somewhere, and what failing that is worth by itself. */
  readonly asked: (one: Fighter, origin: Footing) => { readonly fails: number; readonly worth: number };
  /** The damage something deals a creature on the average. */
  readonly dealt: (one: Fighter, effect: HitEffect, plus: number) => number;
}

interface HandDoing {
  readonly worth: number;
  readonly aim: Aim;
}

const IDLE: HandDoing = { worth: 0, aim: {} };

/**
 * What the hand a spell makes is best had do the way it is cast: whom it strikes, pushes and where to, takes hold of or
 * goes before, where it is put to be in the way, or crushing whom it holds, which going off to anybody else costs it.
 * It drags nobody off, that doing them no harm.
 */
export function bestOfHand(battle: Battle, fighter: Fighter, use: Use, reckoning: HandReckoning): HandDoing {
  const { cast } = use;
  if (!cast) return IDLE;
  const { kind, guards, fail } = cast.spell;
  const { foes, struck, asked, weightOf } = reckoning;
  const held = heldByHandOf(battle, fighter.id);
  const [caught] = held.filter(({ side }) => side !== fighter.side);
  const holding = caught ? HELD_TURNS * worthOfCrushing(fighter, cast, caught, reckoning) : 0;
  const leaves = (origin: Footing): boolean =>
    caught !== undefined && feetBetween(battle.ground.grid, origin, caught) > FEET_A_CELL;
  const bestOf = (doing: (one: Fighter, origin: Footing) => HandDoing): HandDoing =>
    foes.reduce((best, one) => {
      const origin = handFor(battle, fighter, use, one);
      const found = origin ? doing(one, origin) : IDLE;
      const worth = found.worth - (origin && leaves(origin) ? holding : 0);
      return worth > best.worth ? { ...found, worth } : best;
    }, IDLE);
  switch (kind) {
    case 'attack':
      return bestOf((one, origin) => ({ worth: struck(one, origin), aim: { targets: [one.id] } }));
    case 'save': {
      if (fail?.thrust) {
        return bestOf((one, origin) => {
          const { worth, at, up } = bestThrust(battle, fighter, cast, one, reckoning);
          return { worth: worth * asked(one, origin).fails, aim: { targets: [one.id], at, ...(up ? { up } : {}) } };
        });
      }
      return bestOf((one, origin) => {
        if (held.includes(one)) return IDLE;
        const { fails, worth } = asked(one, origin);
        const crushed = HELD_TURNS * worthOfCrushing(fighter, cast, one, reckoning);
        return { worth: worth + fails * (crushed - (leaves(origin) ? 0 : holding)), aim: aimAt(one) };
      });
    }
    case 'crush':
      return caught ? { worth: worthOfCrushing(fighter, cast, caught, reckoning), aim: {} } : IDLE;
    case 'guard': {
      const isBefore = use.standing?.hand?.guards;
      const shareOf = (one: Fighter): number => {
        const isNear = feetBetween(battle.ground.grid, fighter, one) <= FEET_A_CELL;
        return isNear || strikesFromAfar(one) || guards === 'space' ? COVERED : KEPT_OFF;
      };
      if (guards === 'one') {
        return bestOf((one) => (one.id === isBefore ? IDLE : { worth: shareOf(one) * weightOf(one), aim: aimAt(one) }));
      }
      const reach = handReachOf(battle, fighter, cast.spell, use.standing);
      return foes.reduce((best, one) => {
        const worth = shareOf(one) * weightOf(one);
        const spot = worth > best.worth ? reach.before(one) : undefined;
        return spot && !spot.up ? { worth, aim: { at: spot.at } } : best;
      }, IDLE);
    }
    default:
      return IDLE;
  }
}

function aimAt({ id }: Fighter): Aim {
  return { targets: [id] };
}

/** What crushing somebody in a hand once is worth, the way the spell that made it says (see `Spell.after`). */
function worthOfCrushing(fighter: Fighter, cast: SpellCast, one: Fighter, reckoning: HandReckoning): number {
  const spell = spellInWay(cast.spell, 'crush');
  if (spell.kind !== 'crush') return 0;
  const { fail } = scaled(fighter, { ...cast, spell });
  return reckoning.worthOfHarm(one, reckoning.dealt(one, fail, spell.plusAbility ? cast.plus : 0));
}

/**
 * Where a hand best pushes somebody to: into a pit; as high as it goes where it may push up, to fall; or any way there
 * is, the farther the better.
 */
function bestThrust(
  battle: Battle,
  fighter: Fighter,
  cast: SpellCast,
  one: Fighter,
  { weightOf, worthOfHarm }: HandReckoning
): { worth: number; at: number; up?: number } {
  const { feet = 0, up = false } = scaled(fighter, cast).fail.thrust ?? {};
  const whole = weightOf(one);
  const falls = (deep: number): number => worthOfHarm(one, diceOfFall(deep) * averageOf('1d6'));
  const high = up && !flies(one) ? highestFlungTo(battle, one, one, feet, Infinity, one.at) : 0;
  const lifted = { worth: high > 0 ? falls(high) + FALLEN * whole : 0, at: one.at, up: high };
  return NEIGHBOURS.reduce<{ worth: number; at: number; up?: number }>((best, [x, y]) => {
    const { way, pit } = wayShoved(battle, one, one, feet, { x, y, isLow: true });
    if (way.length < 2) return best;
    const worth = pit ? falls(depthOf(pit)) + PITTED * whole : (PUSHED * whole * (way.length - 1) * FEET_A_CELL) / feet;
    return worth > best.worth ? { worth, at: way[way.length - 1] } : best;
  }, lifted);
}
