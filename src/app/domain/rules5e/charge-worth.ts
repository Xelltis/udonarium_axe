import type { Battle, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { chanceToSave } from '@axe/domain/rules5e/battle-rolls';
import { areaOfSpell, areaPickOf, caughtIn, pickedIn } from '@axe/domain/rules5e/blows';
import {
  castOfCharge,
  chargeFor,
  type Flight,
  flightMeantBy,
  mayThrowTo,
  placeOfCharge,
} from '@axe/domain/rules5e/charges';
import { worthOfSavesAt } from '@axe/domain/rules5e/choose';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';

/** How much of its worth something that is not going off yet has, as whoever it would harm may be gone by then. */
const YET_TO_COME = 0.8;

/** How many of the farthest places there are to throw to are looked at, for one to get something out of the way. */
const PLACES_OFF = 12;

/**
 * What what a spell left is worth to a fighter going off at a cell, or where it is: by the harm it does to those the
 * fighter is against and to those it is not.
 */
export function worthOfGoingOff(
  battle: Battle,
  fighter: Fighter,
  left: StandingSpell,
  at = placeOfCharge(battle, left)
): number {
  const caster = fighterOf(battle, left.from);
  const cast = castOfCharge(battle, left);
  const area = cast && areaOfSpell(cast.spell, cast.level);
  if (!caster || !cast || !area || at === undefined) return 0;
  const { caught: all } = caughtIn(battle, caster, area, at, cast.spell, false);
  const pick = areaPickOf(caster, { cast });
  const caught = pick ? pickedIn(battle, caster, pick, all, {}) : all;
  return worthOfSavesAt(battle, { fighter, caster }, cast, area, at, caught);
}

/**
 * What a fighter best does with something that goes off later, and what that is worth: where it best throws it, for
 * what touching it may set off besides, or whom it hands it to, that one being nearer whom it would harm. Setting it
 * down and taking it up are left to those who are played.
 */
export function bestWithCharge(
  battle: Battle,
  fighter: Fighter,
  action: SmallAction
): { worth: number; aim: { at?: number; targets?: string[] } } {
  const nothing = { worth: 0, aim: {} };
  const left = action.charge && chargeFor(battle, fighter, action.charge);
  if (!left || !action.charge) return nothing;
  const { does } = action.charge;
  if (does !== 'touch' && does !== 'throw') return nothing;
  const worthAt = ({ at, strikes }: Flight): number => {
    const worth = worthOfGoingOff(battle, fighter, left, at);
    return strikes || does === 'throw' ? worth : Math.min(0, worth) * YET_TO_COME;
  };
  let best: { worth: number; at?: number } = { worth: -Infinity };
  for (const at of placesToThrow(battle, fighter, action)) {
    const worth = worthAt(flightMeantBy(battle, fighter, at));
    if (worth > best.worth) best = { worth, at };
  }
  if (best.at === undefined) return nothing;
  if (does === 'throw') return best.worth > 0 ? { worth: best.worth, aim: { at: best.at } } : nothing;
  const here = worthOfGoingOff(battle, fighter, left);
  const holds = chanceToSave(battle, fighter, 'dex', left.dc, { name: left.spell, by: left.from, spell: true });
  const stays = here > 0 ? here : here * YET_TO_COME;
  const worth = holds * best.worth + (1 - holds) * here - stays;
  return worth > 0 ? { worth, aim: { at: best.at } } : nothing;
}

/** The cells a fighter looks at to throw something to: where anybody stands, and the farthest it may throw it. */
function placesToThrow(battle: Battle, fighter: Fighter, action: SmallAction): number[] {
  const { grid, cells } = battle.ground;
  const mayBe = (at: number): boolean => mayThrowTo(battle, fighter, action, at);
  const bodies = battle.fighters.filter((one) => one !== fighter && isUp(one)).map(({ at }) => at);
  const feet = (at: number): number => feetBetween(grid, fighter, { at, span: 1 });
  const most = action.distance ?? 0;
  const far = [...cells.keys()].filter((at) => feet(at) > most - 10 && feet(at) <= most && mayBe(at));
  const every = Math.max(1, Math.ceil(far.length / PLACES_OFF));
  return [...bodies.filter(mayBe), ...far.filter((_, nth) => nth % every === 0)];
}
