import type { Battle, Beat, Fighter, RollShown } from '@axe/domain/rules5e/battle';
import { foesOf, friendsOf } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import {
  canAct,
  canSee,
  hasBoon,
  hasCondition,
  isCowed,
  isExposed,
  isLimp,
  saveBonusOf,
  traitOf,
} from '@axe/domain/rules5e/conditions';
import { boonsOf, exhaustionOf } from '@axe/domain/rules5e/conditions';
import type { Ability, AttackAction, ConditionName } from '@axe/domain/rules5e/rules-data';
import {
  chanceOfFace,
  diceOf,
  Draw,
  hitChance,
  modeOf,
  rollD20,
  rollDice,
  RollMode,
} from '@axe/domain/rules5e/rules-dice';

/** What a save is rolled against, beyond its difficulty. */
export interface SaveAgainst {
  name: string;
  /** Whether a spell asks for it. */
  spell?: boolean;
  /** Whether it is easier on one who is being fought. */
  eased?: boolean;
  /** Conditions it may bring. */
  brings?: ConditionName[];
  /** What cover adds, to a save of dexterity. */
  cover?: number;
  /** Whether failing it is bad enough to choose not to. */
  grave?: boolean;
}

/** How a creature rolls a save, and what it adds. */
export function saveOddsOf(
  battle: Battle,
  fighter: Fighter,
  ability: Ability,
  against: SaveAgainst
): { mode: RollMode; bonus: number; lost: boolean } {
  const lost = isLimp(fighter) && (ability === 'str' || ability === 'dex');
  let better = 0;
  let worse = 0;
  if (against.spell && traitOf(fighter, 'magicResistance')) better++;
  if (against.eased) better++;
  if (against.brings?.includes('frightened') && traitOf(fighter, 'brave')) better++;
  if (ability === 'dex' && fighter.dodging && canAct(fighter)) better++;
  if (ability === 'dex' && hasCondition(fighter, 'restrained')) worse++;
  const bonus = saveBonusOf(fighter, ability) + (ability === 'dex' ? (against.cover ?? 0) : 0);
  return { mode: modeOf(better, worse), bonus, lost };
}

/** What boons that add or take away a die come to for one roll. */
function boonDice(fighter: Fighter, draw: Draw): number {
  let sum = 0;
  for (const boon of boonsOf(fighter)) {
    if (!boon.rolls) continue;
    const down = boon.rolls.startsWith('-');
    sum += (down ? -1 : 1) * rollDice(boon.rolls.replace(/^[+-]/, ''), draw).total;
  }
  return sum;
}

/** What boons that add or take away a die come to on the average. */
export function boonAverage(fighter: Fighter): number {
  let sum = 0;
  for (const boon of boonsOf(fighter)) {
    const dice = boon.rolls ? diceOf(boon.rolls.replace(/^[+-]/, '')) : null;
    if (dice) sum += ((boon.rolls?.startsWith('-') ? -1 : 1) * (dice.count * (dice.sides + 1))) / 2;
  }
  return sum;
}

/** The chance a creature makes a save. */
export function chanceToSave(
  battle: Battle,
  fighter: Fighter,
  ability: Ability,
  dc: number,
  against: SaveAgainst
): number {
  const { mode, bonus, lost } = saveOddsOf(battle, fighter, ability, against);
  return lost ? 0 : chanceOfFace(dc - bonus - boonAverage(fighter), mode);
}

/** A save rolled, and told of. A creature that may choose to make one does where failing is grave. */
export function rollSave(
  battle: Battle,
  fighter: Fighter,
  ability: Ability,
  dc: number,
  against: SaveAgainst,
  draw: Draw
): { made: boolean; by: number; beat: Beat } {
  const { mode, bonus, lost } = saveOddsOf(battle, fighter, ability, against);
  const { faces, face } = rollD20(mode, draw);
  const added = bonus + boonDice(fighter, draw);
  const total = face + added;
  let made = !lost && total >= dc;
  let chosen = false;
  const will = traitOf(fighter, 'legendaryResistance');
  if (!made && will && against.grave && (fighter.used[will.name] ?? 0) < (will.perDay ?? 0)) {
    fighter.used[will.name] = (fighter.used[will.name] ?? 0) + 1;
    made = true;
    chosen = true;
  }
  const beat: Beat = {
    is: 'save',
    who: fighter.id,
    name: against.name,
    ability,
    dc,
    roll: { faces, mode, bonus: added, total },
    made,
    ...(chosen ? { chosen } : {}),
  };
  return { made, by: dc - total, beat };
}

/** Whether a blow is struck from a way off, and whether from further than is easy. */
export interface BlowRange {
  far: boolean;
  long: boolean;
}

/** Whether a blow reaches at a distance, and how; null where it does not. */
export function rangeOfBlow(action: AttackAction, feet: number): BlowRange | null {
  const reach = action.to === 'ranged' ? 0 : (action.reach ?? 5);
  if (reach > 0 && feet <= reach) return { far: false, long: false };
  if (action.to === 'melee' || !action.range) return null;
  const [near, long] = action.range;
  if (feet > Math.max(near, long)) return null;
  return { far: true, long: feet > near };
}

/** How a blow is rolled: every reason there is for and against it counted up. */
export function modeOfBlow(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  range: BlowRange,
  more: { better?: number; worse?: number } = {}
): RollMode {
  const feet = feetBetween(battle.ground.grid, attacker, target);
  const unseen = !canSee(battle, target, attacker);
  let better = more.better ?? 0;
  let worse = more.worse ?? 0;
  if (isExposed(target)) better++;
  if (hasCondition(target, 'prone')) {
    if (feet <= 5) better++;
    else worse++;
  }
  if (isMarked(attacker, target) || target.spent.reckless) better++;
  if (unseen || attacker.hidden !== undefined) better++;
  if (attacker.spent.reckless && !range.far) better++;
  if (hasBoon(attacker, 'attacksWell')) better++;
  if (traitOf(attacker, 'packTactics') && hasFriendBeside(battle, attacker, target)) better++;
  if (hasCondition(attacker, 'poisoned') || hasCondition(attacker, 'prone')) worse++;
  if (hasCondition(attacker, 'restrained') || isCowed(battle, attacker)) worse++;
  if (battle.edition === '5.2.1' && isHeldByAnother(attacker, target)) worse++;
  if (hasBoon(attacker, 'attacksBadly')) worse++;
  if (!canSee(battle, attacker, target)) worse++;
  if (hasBoon(target, 'hardToHit')) worse++;
  if (target.dodging && canAct(target) && !unseen) worse++;
  if (range.long || (range.far && isCrowded(battle, attacker))) worse++;
  return modeOf(better, worse);
}

/** Whether somebody on the attacker's side stands beside its target and can act. */
export function hasFriendBeside(battle: Battle, attacker: Fighter, target: Fighter): boolean {
  return friendsOf(battle, attacker).some(
    (friend) => canAct(friend) && feetBetween(battle.ground.grid, friend, target) <= 5
  );
}

/** Whether an enemy stands close enough to spoil a shot. */
export function isCrowded(battle: Battle, fighter: Fighter): boolean {
  return foesOf(battle, fighter).some(
    (foe) => canAct(foe) && feetBetween(battle.ground.grid, foe, fighter) <= 5 && canSee(battle, foe, fighter)
  );
}

/** Whether a creature is easier to hit for something laid on it that bears on this attacker. */
function isMarked(attacker: Fighter, target: Fighter): boolean {
  return target.effects.some((one) => one.boon?.easyToHit && (!one.boon.ownOnly || one.from === attacker.id));
}

function isHeldByAnother(attacker: Fighter, target: Fighter): boolean {
  const holds = attacker.effects.filter((one) => one.condition === 'grappled');
  return holds.length > 0 && !holds.some((one) => one.from === target.id);
}

/** What a creature adds to its attacks beyond what the attack itself says, without the dice of boons. */
export function attackBonusOf(fighter: Fighter): number {
  let more = -exhaustionOf(fighter) * 2;
  for (const boon of boonsOf(fighter)) if (boon.weapon) more += boon.weapon;
  return more;
}

/** An attack rolled against an armour class. */
export function rollAttack(
  attacker: Fighter,
  bonus: number,
  ac: number,
  mode: RollMode,
  critFrom: number,
  draw: Draw
): { hit: boolean; crit: boolean; roll: RollShown } {
  const { faces, face } = rollD20(mode, draw);
  const added = bonus + attackBonusOf(attacker) + boonDice(attacker, draw);
  const crit = face >= critFrom;
  return {
    hit: face !== 1 && (crit || face + added >= ac),
    crit,
    roll: { faces, mode, bonus: added, total: face + added },
  };
}

/** The chance an attack hits. */
export function chanceToHit(attacker: Fighter, bonus: number, ac: number, mode: RollMode): number {
  return hitChance(bonus + attackBonusOf(attacker) + boonAverage(attacker), ac, mode);
}
