import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf, friendsOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween, hasLine } from '@axe/domain/rules5e/battle-ground';
import { chanceToSave } from '@axe/domain/rules5e/battle-rolls';
import { type BlowRiders, type BlowStruck, ridersOf } from '@axe/domain/rules5e/blow-riders';
import { hasCondition } from '@axe/domain/rules5e/conditions';
import { coverFrom } from '@axe/domain/rules5e/cover';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import { goodsLeft } from '@axe/domain/rules5e/gear-held';
import { askSaves } from '@axe/domain/rules5e/harm';
import type {
  AttackAction,
  CreatureSize,
  CunningKey,
  Going,
  HitEffect,
  SaveAsked,
} from '@axe/domain/rules5e/rules-data';
import { diceOf, type Draw } from '@axe/domain/rules5e/rules-dice';

/** The going off a rogue may do right after the blow that lets it. */
export const WITHDRAW = 'Withdraw';
/** How it goes: half as far as it walks, with nobody striking at it for that. */
export const WITHDRAWS: Going = { move: 0.5, slips: true, away: true };

/** What a rogue has to have on it to poison anybody so. */
const KIT = 'poisoners-kit';

/** Something a rogue may do with a sneak attack, and how many of its dice that costs. */
interface CunningStrike {
  readonly name: string;
  readonly dice: number;
  /** The largest it may be done to. */
  readonly noLarger?: CreatureSize;
  readonly save?: SaveAsked['save'];
  readonly fail?: HitEffect;
}

/** Everything the books let a rogue do so, by the key of each. */
export const CUNNING_STRIKES: Readonly<Record<CunningKey, CunningStrike>> = {
  poison: {
    name: 'Poison',
    dice: 1,
    save: 'con',
    fail: { conditions: [{ is: 'poisoned', until: 'minute', saveEnds: true }] },
  },
  trip: { name: 'Trip', dice: 1, noLarger: 'large', save: 'dex', fail: { conditions: [{ is: 'prone' }] } },
  withdraw: { name: WITHDRAW, dice: 1 },
  stealth: { name: 'Stealth Attack', dice: 1 },
  daze: { name: 'Daze', dice: 2, save: 'con', fail: { gives: { oneOf: 'moveActionOrBonus', until: 'targetEnd' } } },
  knockOut: {
    name: 'Knock Out',
    dice: 6,
    save: 'con',
    fail: { conditions: [{ is: 'unconscious', until: 'hurt', saveEnds: true }] },
  },
  obscure: {
    name: 'Obscure',
    dice: 3,
    save: 'dex',
    fail: { conditions: [{ is: 'blinded', until: 'targetEnd' }] },
  },
};

/** How many hit points one of the dice of a sneak attack comes to on the average. */
const A_DIE = 3.5;

/** What failing the save of each is worth to one left to itself, in hit points, where that does all it can. */
const WORTH: Readonly<Record<CunningKey, number>> = {
  poison: 9,
  trip: 8,
  withdraw: 6,
  stealth: 6,
  daze: 14,
  knockOut: 45,
  obscure: 20,
};

/**
 * What somebody has learnt to do with a sneak attack: which of them, how many at once, and how hard they are to resist.
 */
function learntBy({ creature: { traits = [] } }: Fighter): { keys: CunningKey[]; most: number; dc: number } {
  const learnt = traits.flatMap(({ cunning }) => cunning ?? []);
  return {
    keys: learnt.flatMap(({ strikes = [] }) => strikes),
    most: Math.max(1, ...learnt.map(({ most = 1 }) => most)),
    dc: Math.max(0, ...learnt.map(({ dc = 0 }) => dc)),
  };
}

/** What a rogue does with a sneak attack besides the harm of it, and what the blow deals for that. */
export interface CunningBlow {
  readonly riders: BlowRiders;
  readonly keys: readonly CunningKey[];
}

/**
 * Has a rogue give up dice of the sneak attack a blow that hit is to deal, before any of them is rolled, for what that
 * lets it do as well once the blow is dealt (see `doCunningly`): each of what it has learnt but once, no more of them
 * together than it may, and for no more dice than there are.
 */
export function strikesCunningly(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction,
  struck: BlowStruck,
  hid: number | undefined
): CunningBlow {
  const riders = ridersOf(battle, attacker, target, action, struck);
  const { keys, most, dc } = learntBy(attacker);
  const picked: CunningKey[] = [];
  let left = diceOf(riders.once.sneaked ?? '')?.count ?? 0;
  const mayDo = (key: CunningKey): boolean =>
    CUNNING_STRIKES[key].dice <= left &&
    !picked.includes(key) &&
    isNoLarger(target, CUNNING_STRIKES[key].noLarger) &&
    (key !== 'stealth' || hid !== undefined) &&
    (key !== 'poison' || battle.goods === undefined || goodsLeft(battle, KIT) > 0);
  while (picked.length < most) {
    const open = keys.filter(mayDo);
    if (open.length < 1) break;
    const options = open.map((id): AskOption => {
      const { name, dice } = CUNNING_STRIKES[id];
      return { id, name, dice: `-${dice}d6` };
    });
    const about = { is: 'struck', who: attacker.id, at: target.id, name: action.name } as const;
    const pick = decide(battle, attacker, about, options, () => likeliestOf(battle, attacker, target, open, dc, left));
    const key = open.find((one) => one === pick);
    if (!key) break;
    picked.push(key);
    left -= CUNNING_STRIKES[key].dice;
  }
  if (picked.length < 1) return { riders, keys: picked };
  const forgone = picked.reduce((sum, key) => sum + CUNNING_STRIKES[key].dice, 0);
  const { once } = riders;
  return { riders: { ...ridersOf(battle, attacker, target, action, { ...struck, forgone }), once }, keys: picked };
}

/** What of it does the most for a rogue left to itself, where any does more than the dice it costs. */
function likeliestOf(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  open: readonly CunningKey[],
  dc: number,
  left: number
): string {
  const falls = target.hp <= left * A_DIE;
  const worth = (key: CunningKey): number => {
    const { save, name, dice } = CUNNING_STRIKES[key];
    if (save && falls) return 0;
    const share = save ? 1 - chanceToSave(battle, target, save, dc, againstOf(attacker, name, key)) : 1;
    return share * useOf(battle, attacker, target, key) - dice * A_DIE;
  };
  const [best] = [...open].sort((a, b) => worth(b) - worth(a));
  return worth(best) > 0 ? best : PASS;
}

function againstOf({ id }: Fighter, name: string, key: CunningKey): Parameters<typeof chanceToSave>[4] {
  const brings = CUNNING_STRIKES[key].fail?.conditions?.map(({ is }) => is);
  return { name, by: id, ...(brings ? { brings } : {}) };
}

/** What one of them would come to for a rogue as things stand, in hit points, were the save against it failed. */
function useOf(battle: Battle, attacker: Fighter, target: Fighter, key: CunningKey): number {
  const { grid } = battle.ground;
  const isBeside = (one: Fighter, other: Fighter): boolean => isUp(one) && feetBetween(grid, one, other) <= 5;
  const isAided = friendsOf(battle, attacker).some((one) => one !== attacker && isBeside(one, target));
  const isPressed = foesOf(battle, attacker).some((foe) => isBeside(foe, attacker));
  const lays = CUNNING_STRIKES[key].fail?.conditions?.some(({ is }) => hasCondition(target, is)) === true;
  const strikesOften = (target.creature.actions ?? []).some(({ kind }) => kind === 'multi');
  if (lays) return 0;
  switch (key) {
    case 'trip':
      return isAided ? WORTH.trip : WORTH.trip / 3;
    case 'withdraw':
      return isPressed && (attacker.spent.pending?.length ?? 0) < 1 ? WORTH.withdraw : 0;
    case 'stealth':
      return isCovered(battle, attacker) ? WORTH.stealth : 0;
    case 'daze':
      return strikesOften ? WORTH.daze : WORTH.daze / 2;
    default:
      return WORTH[key];
  }
}

/**
 * Does what a rogue gave up dice of its sneak attack for, once the blow is dealt: asks whoever it struck for a save
 * against that, stays as hidden as it was till the turn ends (see `endQuiet`), or lets it go off: in its own turn as it
 * says itself, and in that of another, where it goes at once, as far from its enemies as that takes it.
 */
export function doCunningly(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  keys: readonly CunningKey[],
  hid: number | undefined,
  draw: Draw
): Beat[] {
  const { dc } = learntBy(attacker);
  const beats: Beat[] = [];
  for (const key of keys) {
    const { name, save, fail } = CUNNING_STRIKES[key];
    if (save && !isUp(target)) continue;
    beats.push({ is: 'use', who: attacker.id, name, as: 'trait', targets: save ? [target.id] : [] });
    if (save) {
      const from = { name, by: attacker.id, withBlow: true, turns: 10 };
      beats.push(...askSaves(battle, attacker, [target], { save, dc, fail }, from, draw));
    } else if (key === 'stealth') {
      attacker.hidden = hid;
      attacker.spent.hushed = true;
    } else {
      attacker.spent.opened = [...(attacker.spent.opened ?? []), { name: WITHDRAW }];
    }
  }
  return beats;
}

/** Whether three-quarters cover or total cover is between somebody and every enemy it has. */
function isCovered(battle: Battle, fighter: Fighter): boolean {
  return foesOf(battle, fighter).every(
    (foe) => !hasLine(battle.ground, foe, fighter) || coverFrom(battle, foe, fighter) >= 5
  );
}

/**
 * Has everybody who struck and stayed hidden in the turn that ends (see `doCunningly`) be hidden no more, but for those
 * behind three-quarters cover or total cover as it does.
 */
export function endQuiet(battle: Battle): void {
  for (const one of battle.fighters) {
    if (!one.spent.hushed) continue;
    one.spent.hushed = undefined;
    if (!isCovered(battle, one)) one.hidden = undefined;
  }
}
