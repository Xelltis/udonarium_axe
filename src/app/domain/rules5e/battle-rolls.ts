import type { Battle, Beat, EffectOn, Fighter, RolledAgain, RollShown } from '@axe/domain/rules5e/battle';
import { foesOf, friendsOf, isTagged } from '@axe/domain/rules5e/battle';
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
import type { Ability, AttackAction, ConditionName, DamageKind } from '@axe/domain/rules5e/rules-data';
import { ABILITIES, modifierOf } from '@axe/domain/rules5e/rules-data';
import {
  chanceOfFace,
  diceOf,
  type DiceThrown,
  Draw,
  hitChance,
  modeOf,
  rollD20,
  rollDice,
  rollDie,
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
  brings?: readonly ConditionName[];
  /** Kinds of damage it may deal. */
  deals?: readonly DamageKind[];
  /** What cover adds, to a save of dexterity. */
  cover?: number;
  /** Whether failing it is bad enough to choose not to. */
  grave?: boolean;
  /** A word of the tags of those who roll it at a disadvantage. */
  harderOn?: string;
}

/** The abilities of the mind. */
const OF_THE_MIND: readonly Ability[] = ['int', 'wis', 'cha'];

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
  if (against.brings?.includes('charmed') && traitOf(fighter, 'feyAncestry')) better++;
  if (isPoison(battle, against) && traitOf(fighter, 'dwarvenResilience')) better++;
  if (ability === 'dex' && fighter.dodging && canAct(fighter)) better++;
  if (ability === 'dex' && traitOf(fighter, 'dangerSense') && canAct(fighter)) better++;
  const cunning = traitOf(fighter, 'gnomeCunning');
  if (cunning && OF_THE_MIND.includes(ability) && (cunning.with !== 'magic' || against.spell)) better++;
  if (ability === 'dex' && hasCondition(fighter, 'restrained')) worse++;
  if (boonsOf(fighter).some((boon) => boon.savesBadly?.includes(ability))) worse++;
  if (against.harderOn && isTagged(fighter, against.harderOn)) worse++;
  const cover = ability === 'dex' ? (against.cover ?? 0) : 0;
  const bonus = saveBonusOf(fighter, ability) + cover + auraOver(battle, fighter);
  return { mode: modeOf(better, worse), bonus, lost };
}

const CHARISMA = ABILITIES.indexOf('cha');

/**
 * What an aura of somebody on its side adds to the saves of a creature: the most any of those near enough
 * and able to act lends, its own among them, as several of them do not add up. Where nothing is written of
 * how much one lends, it is the charisma modifier of whoever has it, and no less than 1.
 */
function auraOver(battle: Battle, fighter: Fighter): number {
  let most = 0;
  for (const other of battle.fighters) {
    const aura = other.side === fighter.side && !other.dead && !other.gone ? traitOf(other, 'auraOfProtection') : null;
    if (!aura || !canAct(other)) continue;
    if (feetBetween(battle.ground.grid, other, fighter) > (aura.area?.size ?? 10)) continue;
    most = Math.max(most, aura.bonus ?? Math.max(1, modifierOf(other.creature.scores[CHARISMA])));
  }
  return most;
}

/** Whether a save is against poison: what poisons, and by the earlier rules whatever deals its kind of harm too. */
function isPoison({ edition }: Battle, { brings, deals }: SaveAgainst): boolean {
  return brings?.includes('poisoned') === true || (edition === '5.1' && deals?.includes('poison') === true);
}

/** The least chance of it coming off at which somebody spends what lets them roll a die again. */
const WORTH_ANOTHER = 0.4;

/** A d20 somebody rolled, with the die of it that was rolled again. */
export interface TestRoll {
  faces: number[];
  face: number;
  again?: RolledAgain;
}

/**
 * Has somebody roll again what they may of a d20 they rolled to see whether something comes off: one with
 * luck a 1, and one who is inspired a die that fell short of `least`, once between two long rests, where
 * the next is likely enough to do. The new die stands, whatever it is.
 */
export function rollAgain(fighter: Fighter, mode: RollMode, rolled: TestRoll, draw: Draw, least = 0): TestRoll {
  const { face } = rolled;
  const luck = face === 1 ? traitOf(fighter, 'luck') : undefined;
  const inspired = luck || face >= least ? undefined : traitOf(fighter, 'inspired');
  const isWorthIt = inspired && !fighter.used[inspired.name] && chanceOfFace(least, 'plain') >= WORTH_ANOTHER;
  const by = luck ?? (isWorthIt ? inspired : undefined);
  if (!by) return rolled;
  if (by === inspired) fighter.used[by.name] = 1;
  const at = rolled.faces.indexOf(face);
  const faces = rolled.faces.map((one, index) => (index === at ? rollDie(20, draw) : one));
  return {
    faces,
    face: mode === 'advantage' ? Math.max(...faces) : Math.min(...faces),
    again: { by: by.name, from: face },
  };
}

/** What boons that add or take away a die come to for one roll, and the dice of them. */
function boonDice(fighter: Fighter, draw: Draw): { sum: number; told: Pick<RollShown, 'boons'> } {
  let sum = 0;
  const boons: DiceThrown[] = [];
  for (const boon of boonsOf(fighter)) {
    if (!boon.rolls) continue;
    const less = boon.rolls.startsWith('-');
    const { total, sides, faces, plus } = rollDice(boon.rolls.replace(/^[+-]/, ''), draw);
    sum += less ? -total : total;
    boons.push({ sides, faces, plus, ...(less ? { less } : {}) });
  }
  return { sum, told: boons.length > 0 ? { boons } : {} };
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
  const rolled = rollD20(mode, draw);
  const boons = boonDice(fighter, draw);
  fighter.effects = fighter.effects.filter((one) => !(one.boon?.once === true && one.boon.rolls !== undefined));
  const added = bonus + boons.sum;
  const least = against.grave && !lost ? dc - added : 0;
  const first = rollAgain(fighter, mode, rolled, draw, least);
  const { faces, face, again, more } = least > 0 ? standFirm(fighter, mode, first, least, draw) : { ...first, more: 0 };
  const shown = added + more;
  const total = face + shown;
  let made = !lost && total >= dc;
  let chosen = false;
  const will = traitOf(fighter, 'legendaryResistance');
  if (!made && will && against.grave && (fighter.used[will.name] ?? 0) < (will.perDay ?? 0)) {
    fighter.used[will.name] = (fighter.used[will.name] ?? 0) + 1;
    made = true;
    chosen = true;
  }
  const anyway = traitOf(fighter, 'savesAnyway');
  if (
    !made &&
    anyway?.save === ability &&
    !fighter.reacted &&
    (fighter.used[anyway.name] ?? 0) < (anyway.perDay ?? 0)
  ) {
    fighter.used[anyway.name] = (fighter.used[anyway.name] ?? 0) + 1;
    fighter.reacted = true;
    made = true;
    chosen = true;
  }
  const beat: Beat = {
    is: 'save',
    who: fighter.id,
    name: against.name,
    ability,
    dc,
    roll: { faces, mode, bonus: shown, total, ...(again ? { again } : {}), ...boons.told },
    made,
    ...(chosen ? { chosen } : {}),
  };
  return { made, by: dc - total, beat };
}

/**
 * Has one who will not be beaten roll a save it failed again, as often between two long rests as it may,
 * adding what its calling lets it to the new roll, which stands whatever it is.
 */
function standFirm(
  fighter: Fighter,
  mode: RollMode,
  rolled: TestRoll,
  least: number,
  draw: Draw
): TestRoll & { more: number } {
  const firm = traitOf(fighter, 'indomitable');
  if (!firm || rolled.face >= least || (fighter.used[firm.name] ?? 0) >= (firm.perDay ?? 0))
    return { ...rolled, more: 0 };
  fighter.used[firm.name] = (fighter.used[firm.name] ?? 0) + 1;
  const again = rollD20(mode, draw);
  return { ...again, again: { by: firm.name, from: rolled.face }, more: firm.bonus ?? 0 };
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
  if (isMarked(battle, attacker, target) || target.spent.reckless) better++;
  if (unseen) better++;
  if (attacker.spent.reckless && !range.far) better++;
  if (hasBoon(attacker, 'attacksWell')) better++;
  if (traitOf(attacker, 'packTactics') && hasFriendBeside(battle, attacker, target)) better++;
  if (hasCondition(attacker, 'poisoned') || hasCondition(attacker, 'prone')) worse++;
  if (hasCondition(attacker, 'restrained') || isCowed(battle, attacker)) worse++;
  if (battle.edition === '5.2.1' && isHeldByAnother(attacker, target)) worse++;
  if (hasBoon(attacker, 'attacksBadly')) worse++;
  if (!canSee(battle, attacker, target)) worse++;
  if (hasBoon(target, 'hardToHit')) worse++;
  if (traitOf(target, 'displaced') && !target.spent.struck && canAct(target)) worse++;
  if (target.dodging && canAct(target) && !unseen) worse++;
  if (range.long || (range.far && isCrowded(battle, attacker))) worse++;
  if (traitOf(target, 'elusive') && canAct(target)) better = 0;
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
function isMarked(battle: Battle, attacker: Fighter, target: Fighter): boolean {
  return target.effects.some(
    (one) => one.boon?.easyToHit && (!one.boon.ownOnly || one.from === attacker.id) && countsNow(battle, one)
  );
}

/** Whether something that waits for the later turns of the one it is from counts as things stand. */
export function countsNow(battle: Battle, one: EffectOn): boolean {
  return !one.boon?.laterTurns || (!one.fresh && battle.turn === one.from);
}

function isHeldByAnother(attacker: Fighter, target: Fighter): boolean {
  const holds = attacker.effects.filter((one) => one.condition === 'grappled');
  return holds.length > 0 && !holds.some((one) => one.from === target.id);
}

/** What a creature adds to its attacks beyond what the attack itself says, without the dice of boons. */
export function attackBonusOf(fighter: Fighter): number {
  let more = -exhaustionOf(fighter) * 2;
  for (const boon of boonsOf(fighter)) more += (boon.weapon ?? 0) + (boon.toHit ?? 0);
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
): { hit: boolean; crit: boolean; twenty: boolean; roll: RollShown } {
  const rolled = rollD20(mode, draw);
  const boons = boonDice(attacker, draw);
  const added = bonus + attackBonusOf(attacker) + boons.sum;
  const least = Math.min(critFrom, Math.max(2, ac - added));
  const { faces, face, again } = rollAgain(attacker, mode, rolled, draw, least);
  const crit = face >= critFrom;
  return {
    hit: face !== 1 && (crit || face + added >= ac),
    crit,
    twenty: face === 20,
    roll: { faces, mode, bonus: added, total: face + added, ...(again ? { again } : {}), ...boons.told },
  };
}

/** The chance an attack hits. */
export function chanceToHit(attacker: Fighter, bonus: number, ac: number, mode: RollMode): number {
  return hitChance(bonus + attackBonusOf(attacker) + boonAverage(attacker), ac, mode);
}

/** The ability somebody casts by, intelligence for one who casts nothing. */
export function castingAbilityOf({ creature: { actions } }: Fighter): Ability {
  for (const action of actions ?? []) if (action.kind === 'spells' && action.ability) return action.ability;
  return 'int';
}
