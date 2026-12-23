import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf, friendsOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { canSee, findsOut, hasCondition } from '@axe/domain/rules5e/conditions';
import { harmOfBlow } from '@axe/domain/rules5e/dropped-weapons';
import { worthOfProof } from '@axe/domain/rules5e/gift-worth';
import { hasHandsFor } from '@axe/domain/rules5e/hands';
import { hears } from '@axe/domain/rules5e/hushed';
import { imbuable } from '@axe/domain/rules5e/imbued';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import { worthOfMirror } from '@axe/domain/rules5e/reflections';
import type { BoonGiven, ConditionName, CreatureAction, HitEffect, SmallAction } from '@axe/domain/rules5e/rules-data';
import { feelsStir } from '@axe/domain/rules5e/sensing';

/** What it is worth to have each of its side save with advantage against what the foes there are may bring on it. */
const WARDED = 2;
/** What it is worth to be Large with a foe beside one: more of them in reach, and a stronger grip on them. */
const LARGER = 1.5;
/** What it is worth to know where a foe is that it does not see, or not to be seen by any. */
const UNSEEN = 4;
/** What it is worth to have a weapon filled before anybody is near, and for how many rounds it is struck with later. */
const READIED = 3;
const ROUNDS = 3;

/**
 * What something a fighter gives itself alone is worth to it, for what is worth something only against some foes, or
 * only where some of its side are about; nothing told for what is worth as much as any other gift.
 */
export function worthOfOwnGift(battle: Battle, fighter: Fighter, action: SmallAction): number | undefined {
  const { gives, imbues } = action;
  if (imbues) return worthOfImbuing(battle, fighter, action);
  if (gives?.endsOnAct === 'stirs') return 0;
  if (gives?.mirrors) return worthOfMirror(battle, fighter);
  if (gives?.grows === 'large') {
    return foesOf(battle, fighter).some((one) => isUp(one) && feetBetween(battle.ground.grid, fighter, one) <= 5)
      ? LARGER
      : 0;
  }
  if (gives?.endsOnAct === 'any') {
    const isDone = fighter.spent.action && (fighter.spent.pending?.length ?? 0) < 1;
    return isDone && foesOf(battle, fighter).some(isUp) && !hasCondition(fighter, 'invisible') ? UNSEEN : 0;
  }
  if (gives?.knows || gives?.senses) {
    const { knows } = gives;
    const unseen = foesOf(battle, fighter).filter(
      (one) => isUp(one) && !canSee(battle, fighter, one) && (!knows?.kinds || countsAsOneOf(one.creature, knows.kinds))
    );
    if (knows) return unseen.some((one) => feetBetween(battle.ground.grid, fighter, one) <= knows.feet) ? UNSEEN : 0;
    const feeling = { ...fighter, effects: [...fighter.effects, { name: '', from: fighter.id, boon: gives }] };
    const isLost = (one: Fighter): boolean => !findsOut(battle, fighter, one) && feelsStir(battle, feeling, one);
    return unseen.some(isLost) ? UNSEEN : 0;
  }
  if (gives?.lends && gives.savesWellAgainst) {
    const { feet, hears: isHeard } = gives.lends;
    const against = gives.savesWellAgainst;
    if (!foesOf(battle, fighter).some((foe) => against.some((topic) => brings(battle, foe, topic)))) return 0;
    const near = friendsOf(battle, fighter).filter(
      (one) => feetBetween(battle.ground.grid, fighter, one) <= feet && (!isHeard || hears(battle, one, fighter))
    );
    return near.length > 0 ? (near.length + 1) * WARDED : 0;
  }
  if (gives?.shieldAloft) return worthOfFreeHands(battle, fighter, gives);
  if (gives?.immunePlain || (gives?.immune && !gives.proofAgainst))
    return worthOfProof(battle, gives, fighter, foesOf(battle, fighter));
  return undefined;
}

/**
 * What having its hands free of a shield that hovers is worth to a fighter: what the best blow it has the hands for then
 * deals more than the best it has them for now.
 */
function worthOfFreeHands(battle: Battle, fighter: Fighter, gives: BoonGiven): number {
  if (!foesOf(battle, fighter).some(isUp)) return 0;
  const freed = { ...fighter, effects: [...fighter.effects, { name: '', from: fighter.id, boon: gives }] };
  const bestOf = (one: Fighter): number =>
    Math.max(
      0,
      ...(one.creature.actions ?? []).flatMap((blow) =>
        blow.kind === 'attack' && !blow.offHand && hasHandsFor(battle, one, blow) ? [harmOfBlow(one, blow.name)] : []
      )
    );
  return Math.max(0, bestOf(freed) - bestOf(fighter));
}

/**
 * What filling a weapon is worth to a fighter: what the blows it strikes with it for a few rounds deal more by hitting
 * so much more often, where it has a foe to strike with it from where it stands; and a little to one with none near
 * yet, unless it has to strike at once.
 */
function worthOfImbuing(battle: Battle, fighter: Fighter, action: SmallAction): number {
  const [weapon] = imbuable(battle, fighter, action);
  const foes = foesOf(battle, fighter).filter(isUp);
  if (!weapon || foes.length < 1) return 0;
  const isNear = foes.some((one) => feetBetween(battle.ground.grid, fighter, one) <= 5);
  if (!isNear) return action.during ? 0 : READIED;
  return ((action.imbues?.toHit ?? 0) / 20) * harmOfBlow(fighter, weapon) * ROUNDS;
}

/** Whether a creature may bring a condition on somebody by anything it does. */
function brings(battle: Battle, { creature }: Fighter, topic: string): boolean {
  const lays = (effect: HitEffect | undefined): boolean =>
    effect?.conditions?.some(({ is }: { is: ConditionName }) => is === topic) === true;
  const does = (one: CreatureAction): boolean => {
    if (one.kind === 'attack') return lays(one.hit) || lays(one.then?.fail);
    if (one.kind === 'save') return lays(one.fail) || lays(one.worse);
    if (one.kind !== 'spells') return false;
    return one.spells.some(({ spell }) => lays(battle.spellOf(spell)?.fail));
  };
  return [...(creature.actions ?? []), ...(creature.bonus ?? []), ...(creature.legendary ?? [])].some(does);
}
