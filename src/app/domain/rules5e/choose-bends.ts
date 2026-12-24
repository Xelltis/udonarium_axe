import { type Battle, type Fighter, foesOf } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { bendIdOf, bendingsOf, bendsBefore, bentUse } from '@axe/domain/rules5e/bending';
import type { Aim, Use } from '@axe/domain/rules5e/blows';
import { bestAim, type Temper } from '@axe/domain/rules5e/choose';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { takesAs } from '@axe/domain/rules5e/harm';
import type { DamageKind } from '@axe/domain/rules5e/rules-data';
import { mostUsesOf, usesLeftOf } from '@axe/domain/rules5e/stores';
import { usesOf } from '@axe/domain/rules5e/uses';

/** What a use of what bends spells is worth to one that keeps them, at the first of them and at the last. */
const WORTH_OF_POINT = 1.5;
const WORTH_OF_LAST = 3;
/** How much better a spell has to do bent for one left to itself to bend it. */
const WORTH_BENDING = 0.4;

/** What bending the spell of a use weighs against it, the more the less is left of what that takes. */
export function dearnessOfBends(fighter: Fighter, { cast }: Use): number {
  return (cast?.bends ?? []).reduce((sum, { pool, uses }) => {
    const most = mostUsesOf(fighter.creature, pool) ?? 1;
    const gone = 1 - usesLeftOf(fighter, pool) / Math.max(1, most);
    return sum + uses * (WORTH_OF_POINT + (WORTH_OF_LAST - WORTH_OF_POINT) * gone);
  }, 0);
}

/** How far off something a spell is cast at may be, for one left to itself to think of casting it that far. */
const WITHIN_SIGHT = 240;

/**
 * What one left to itself may do besides, for bending its spells: those that deal a kind of damage none of its foes is
 * hurt by turned to deal another, and those that reach none of them from anywhere it can get to in the turn cast
 * farther.
 */
export function withThoseItBends(battle: Battle, fighter: Fighter, uses: readonly Use[]): Use[] {
  if (bendingsOf(fighter).length < 1) return [...uses];
  const foes = foesOf(battle, fighter).filter((foe) => !foe.gone);
  const nearest = Math.min(...foes.map((foe) => feetBetween(battle.ground.grid, fighter, foe)));
  const walks = speedOf(battle, fighter);
  const besides = uses.flatMap((use): Use[] => {
    if (!use.cast || use.standing || use.cast.bends) return [];
    const { spell } = use.cast;
    const isFar = nearest > (spell.range ?? 0) + walks && nearest <= WITHIN_SIGHT;
    const ways = bendsBefore(battle, fighter, use).filter(({ way, turned }) => {
      if (way === 'distant') return isFar;
      return turned !== undefined && foes.every((foe) => takesAs(foe, turned.from, true, { battle }) === 0);
    });
    const hurts = (kind: DamageKind): number =>
      foes.reduce((sum, foe) => sum + takesAs(foe, kind, true, { battle }), 0);
    const [best] = ways.sort((a, b) => (b.turned ? hurts(b.turned.to) : 0) - (a.turned ? hurts(a.turned.to) : 0));
    const bent = best && bentUse(battle, fighter, use, [bendIdOf(best)]);
    return bent ? [bent] : [];
  });
  return [...uses, ...besides];
}

/**
 * The spell one left to itself is about to cast with its action, bent to be cast with its bonus action before that,
 * where the cantrip the action is left for then is worth more to it than the points that takes. Nothing where it is
 * not, or where the spell may not be bent so. It is the spell and not the cantrip that is bent, as nothing may be bent
 * so once a spell above a cantrip was cast in the turn.
 */
export function quickenedFirst(battle: Battle, fighter: Fighter, use: Use, temper: Temper): Use | undefined {
  if (use.as !== 'action' || !use.cast || use.cast.spell.level < 1 || use.cast.bends || use.standing) return undefined;
  const quick = bentUse(battle, fighter, use, ['quickened']);
  if (!quick) return undefined;
  const cantrips = usesOf(battle, fighter, 'action').filter(({ cast, standing }) => !standing && isCantrip(cast));
  const worth = Math.max(0, ...cantrips.map((one) => bestAim(battle, fighter, one, temper).worth));
  return worth > dearnessOfBends(fighter, quick) + WORTH_BENDING ? quick : undefined;
}

function isCantrip(cast: Use['cast']): boolean {
  return cast?.spell.level === 0 && !cast.spell.notSpell;
}

/**
 * How one left to itself casts a spell it has settled on from where it stands, bent the one way more that does the most
 * for what that takes, where any does.
 */
export function bentTheBetter(
  battle: Battle,
  fighter: Fighter,
  use: Use,
  aim: Aim,
  temper: Temper
): { use: Use; aim: Aim } {
  const bends = bendsBefore(battle, fighter, use).filter(({ way }) => way !== 'quickened' && way !== 'subtle');
  if (bends.length < 1) return { use, aim };
  let best = { use, aim, worth: bestAim(battle, fighter, use, temper).worth - dearnessOfBends(fighter, use) };
  for (const bend of bends) {
    const bent = bentUse(battle, fighter, use, [bendIdOf(bend)]);
    if (!bent) continue;
    const looked = bestAim(battle, fighter, bent, temper);
    const worth = looked.worth - dearnessOfBends(fighter, bent);
    if (worth > best.worth + WORTH_BENDING) best = { use: bent, aim: looked.aim, worth };
  }
  return best;
}
