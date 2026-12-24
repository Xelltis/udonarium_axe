import { restLostBy } from '@axe/domain/rules5e/ailing';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, freshTurn, homeOf } from '@axe/domain/rules5e/battle';
import { type Aim, mayBeGiven, type Use } from '@axe/domain/rules5e/blows';
import { standingAt, worthOfCuring } from '@axe/domain/rules5e/choose';
import { tieOf } from '@axe/domain/rules5e/conditions';
import { curedFromStore, curingBy } from '@axe/domain/rules5e/curing';
import { cureChangesOf, readyAsBefore, readyInstead } from '@axe/domain/rules5e/readying';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { drawnFromPool, perform, usesOf } from '@axe/domain/rules5e/uses';

/** The rounds there are in the eight hours of a long rest. */
const ROUNDS_OF_REST = 4800;

/** Something one of a party can do that cures another, at whom, and what it costs: the level of the slot spent on it. */
interface CureFound {
  readonly by: Fighter;
  readonly of: Fighter;
  readonly use: Use;
  readonly aim: Aim;
  readonly slot: number;
}

/**
 * Has those of a party who can cure ills see to those of it whose ills a long rest does not see the end of: a curse or
 * a disease, being turned to stone, or hit points taken of the most it had that no rest gives back. Each is cured by
 * whatever costs the least there is, with its hands free for it, those nobody has the means to cure left as they are. As the rest is `over`, those
 * who prepare their spells ready what cures an ill nobody has the means for, in place of another for the day.
 */
export function cureAtRest(battle: Battle, draw: Draw, over = false): Beat[] {
  const party = battle.fighters.filter((one) => homeOf(one) === 'party' && !one.dead && !one.gone);
  const grips = party.map(({ grip }) => grip);
  for (const one of party) one.grip = [];
  const beats: Beat[] = [];
  for (const of of party) {
    const next = (): CureFound | undefined =>
      cheapestCure(battle, party, of) ?? (over && readyCure(battle, party, of, beats) ? next() : undefined);
    for (let found = next(); found; found = next()) {
      const { by, use, aim } = found;
      by.spent = freshTurn();
      beats.push(...standingAt(battle, by, of.at, () => perform(battle, by, use, aim, draw)));
    }
  }
  party.forEach((one, at) => (one.grip = grips[at]));
  return beats;
}

/**
 * Has one of a party who prepares its spells have ready what cures somebody of an ill, where one can by a slot it has:
 * whoever can by the lowest. It answers whether one has, telling of it.
 */
function readyCure(battle: Battle, party: readonly Fighter[], of: Fighter, beats: Beat[]): boolean {
  const found = party
    .filter((by) => restLostBy(by, 'longRest') === undefined)
    .flatMap((by) =>
      cureChangesOf(battle, by).flatMap((change) => {
        readyInstead(by, change);
        const slot = cheapestCure(battle, [by], of)?.slot;
        readyAsBefore(by, 1);
        return slot === undefined ? [] : [{ by, change, slot }];
      })
    );
  const best = found.sort((a, b) => a.slot - b.slot)[0];
  if (!best) return false;
  const { by, change } = best;
  readyInstead(by, change);
  beats.push({ is: 'readied', who: by.id, spell: change.spell.spell, instead: change.instead.spell });
  return true;
}

/** Somebody with nothing on it but its ills that outlive a rest; nothing for one that has none. */
function illOf(of: Fighter): Fighter | undefined {
  const effects = of.effects.filter(outlivesRest);
  const sapped = of.sapped?.filter(({ till }) => till === 'magic');
  return effects.length > 0 || sapped?.length ? { ...of, effects, sapped } : undefined;
}

/** What a spell asked for counts as among the slots, for it to be asked for only with none of them left. */
const ASKED_LAST = 10;

/** What cures somebody of an ill that outlives a rest at the least cost; nothing where nobody can, or it has none. */
function cheapestCure(battle: Battle, party: readonly Fighter[], of: Fighter): CureFound | undefined {
  const ill = illOf(of);
  if (!ill) return undefined;
  const found = party.filter(canAct).flatMap((by) => {
    by.spent = freshTurn();
    const uses = [...usesOf(battle, by, 'action'), ...usesOf(battle, by, 'bonus')];
    return uses.flatMap((use): CureFound[] => {
      const aim = curesBy(battle, by, use, of, ill);
      return aim ? [{ by, of, use, aim, slot: use.action.asked ? ASKED_LAST : (use.cast?.slot ?? 0) }] : [];
    });
  });
  return found.sort((a, b) => a.slot - b.slot)[0];
}

/**
 * What a use is to be done at to cure somebody, by one who has gone up to it, of one of its ills at least (`ill` being
 * the same one with nothing else on it), or nothing where it cures it of none.
 */
function curesBy(battle: Battle, by: Fighter, use: Use, of: Fighter, ill: Fighter): Aim | undefined {
  const { action, cast } = use;
  const targets = [ill.id];
  const isWorthIt = (): boolean => worthOfCuring(battle, curingBy(use), ill) > 0;
  if (cast) return ['cure', 'heal'].includes(cast.spell.kind) && isWorthIt() ? { targets } : undefined;
  if (action.kind !== 'heal' || !standingAt(battle, by, of.at, () => mayBeGiven(battle, by, of, action)))
    return undefined;
  if (!action.pooled) return isWorthIt() ? { targets } : undefined;
  const { most, cost } = drawnFromPool(by, action, ill);
  const { cures } = curedFromStore(action.pooled, most + cost, ill, action.pooled.cures);
  return cures.length > 0 ? { targets, amount: 0, cures } : undefined;
}

/** Whether something on somebody is not over by itself by the end of a long rest, nor lies there under something else. */
function outlivesRest(one: EffectOn): boolean {
  const { until, turns, condition } = one;
  if (tieOf(one) !== undefined || condition === 'exhaustion' || until === 'shortRest' || until === 'longRest')
    return false;
  return turns === undefined || turns > ROUNDS_OF_REST;
}
