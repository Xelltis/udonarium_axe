import { type Battle, type Beat, canAct, type Fighter, freshTurn, mayTouch } from '@axe/domain/rules5e/battle';
import { strikeThing } from '@axe/domain/rules5e/blows';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { isBeside } from '@axe/domain/rules5e/snare-stops';
import { thingIn } from '@axe/domain/rules5e/struck-things';
import { blowsARound, outlookAtThing } from '@axe/domain/rules5e/thing-outlook';

/** How many rounds somebody keeps striking at a thing at the most before giving it up for a while. */
export const MOST_BATTERED = 100;

/**
 * How many rounds somebody with nobody to fight is taken to need to strike something beside it to pieces, with the best
 * of its blows at that; endless for a thing none of those harms, or that it does not stand by.
 */
export function roundsToBatter(battle: Battle, who: Fighter, id: string): number {
  return bestAt(battle, who, id)?.rounds ?? Infinity;
}

/**
 * Has somebody with nobody to fight strike at something beside it, round after round, till it is in pieces or enough
 * rounds have gone by: what is left of it then is as the last blow left it. Answers how many rounds it took.
 */
export function batter(battle: Battle, who: Fighter, id: string, draw: Draw): { beats: Beat[]; rounds: number } {
  const best = bestAt(battle, who, id);
  if (!best) return { beats: [], rounds: 0 };
  const { spent } = who;
  let [rounds, isWhole] = [0, true];
  while (isWhole && rounds < MOST_BATTERED) {
    rounds++;
    who.spent = freshTurn();
    for (let blow = 0; isWhole && blow < blowsARound(who.creature); blow++) {
      const struck = thingIn(battle, id);
      isWhole = struck !== undefined && struck.hp > 0;
      if (struck && isWhole) strikeThing(battle, who, best.action, struck, draw);
    }
    isWhole = isWhole && (thingIn(battle, id)?.hp ?? 0) > 0;
  }
  who.spent = spent;
  return { beats: [{ is: 'burst', who: who.id, thing: id, rounds, made: !isWhole }], rounds };
}

/** The blow from near of somebody that breaks something beside it the soonest, and in how many rounds, or nothing. */
function bestAt(battle: Battle, who: Fighter, id: string): { action: AttackAction; rounds: number } | undefined {
  const struck = thingIn(battle, id);
  if (!struck || struck.hp <= 0 || !canAct(who) || !mayTouch(who)) return undefined;
  const cells = struck.spots.map(({ at }) => at);
  if (!isBeside(battle, who, cells)) return undefined;
  const blows = (who.creature.actions ?? []).flatMap((action): { action: AttackAction; worth: number }[] => {
    if (action.kind !== 'attack' || action.to === 'ranged' || action.offHand) return [];
    if (action.recharge !== undefined || action.perDay !== undefined) return [];
    const { chance, harm } = outlookAtThing(battle, who, action, struck);
    return chance * harm > 0 ? [{ action, worth: chance * harm }] : [];
  });
  const [best] = blows.sort((a, b) => b.worth - a.worth);
  if (!best) return undefined;
  const rounds = Math.max(1, Math.ceil(struck.hp / (best.worth * blowsARound(who.creature))));
  return { action: best.action, rounds };
}
