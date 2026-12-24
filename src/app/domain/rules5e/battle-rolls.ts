import { contestOdds, rollContest } from '@axe/domain/rules5e/ability-checks';
import { afterTest, againByLuck, type TestRolled, type TestSettled } from '@axe/domain/rules5e/after-test';
import type { AskAbout } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter, RollShown } from '@axe/domain/rules5e/battle';
import {
  boonsOf,
  fighterOf,
  foesOf,
  friendsOf,
  hasBoon,
  isConscious,
  isTagged,
  orderIn,
} from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { bearsOn, boonAverage, boonDice } from '@axe/domain/rules5e/boon-dice';
import { isCircledFrom } from '@axe/domain/rules5e/circles';
import {
  boonsAbout,
  canAct,
  canSee,
  hasCondition,
  isCowed,
  isExposed,
  isHelplessToBlows,
  isInEmanation,
  isLightWorse,
  isLimp,
  isSurprised,
  looksAwayFrom,
  saveBonusOf,
  scoreOf,
  seesAbout,
  seesToStrike,
  traitOf,
} from '@axe/domain/rules5e/conditions';
import { coverFrom } from '@axe/domain/rules5e/cover';
import { isDisplaced, isDodging } from '@axe/domain/rules5e/dodging';
import { isHeldBy } from '@axe/domain/rules5e/fit-for';
import { isInStrongWind } from '@axe/domain/rules5e/foul-weather';
import { isSqueezed } from '@axe/domain/rules5e/gait';
import { isKnownAs } from '@axe/domain/rules5e/gear-kit';
import { impededBy } from '@axe/domain/rules5e/immersion';
import { easedForRoll } from '@axe/domain/rules5e/inspired-dice';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import { ledBy } from '@axe/domain/rules5e/leading';
import { isSureBy, leastOf } from '@axe/domain/rules5e/least-rolls';
import { isOutlinedAt } from '@axe/domain/rules5e/light-sources';
import { isFarFromDear } from '@axe/domain/rules5e/madness';
import { isSworn, isUnfaithful } from '@axe/domain/rules5e/oaths';
import { isInhaled } from '@axe/domain/rules5e/poison-vials';
import type {
  Ability,
  AttackAction,
  BoonGiven,
  ConditionName,
  Creature,
  CreatureSize,
  DamageKind,
  SaveAsked,
  SaveTopic,
  Spell,
  SpellMet,
  StruckWell,
} from '@axe/domain/rules5e/rules-data';
import { abilityOfBlow, CREATURE_SIZES, modifierOf } from '@axe/domain/rules5e/rules-data';
import { chanceOfFace, Draw, hitChance, modeOf, rollD20, RollMode } from '@axe/domain/rules5e/rules-dice';
import { seesPastIllusions } from '@axe/domain/rules5e/sensing';
import { unwieldinessOf } from '@axe/domain/rules5e/unwieldy';
import { isWornTo, wornBy } from '@axe/domain/rules5e/weariness';
import { isWornOf } from '@axe/domain/rules5e/wearing';
import { isTurnedByWind } from '@axe/domain/rules5e/wind-walls';
import { isKnownToYield, isYielding, yielded } from '@axe/domain/rules5e/yielding';

/** What a save is rolled against, beyond its difficulty. */
export interface SaveAgainst {
  name: string;
  /** Who forces it, where somebody does: for what wards from creatures of some kinds. */
  by: string | undefined;
  /** Whether a spell asks for it. */
  spell?: boolean;
  /** The level that spell was cast at, its own where nothing is said of it. */
  level?: number;
  /** Whether that spell is aimed at whoever makes it alone, and at no area. */
  alone?: boolean;
  /** Whether magic that is no spell does. */
  magic?: boolean;
  /** Whether failing it turns one away, as a god's power turns undead. */
  turns?: boolean;
  /** Whether it is easier on one who is being fought. */
  eased?: boolean;
  /** Whether it is rolled at a disadvantage, for where whoever brought what it is made against is. */
  hindered?: boolean;
  /** Conditions it may bring. */
  brings?: readonly ConditionName[];
  /** Kinds of damage it may deal. */
  deals?: readonly DamageKind[];
  /** Whether failing it takes one off whatever it rides: it is moved from where it is, or knocked down. */
  unseats?: true;
  /** Where what it is made against comes from, for the cover a save of dexterity has from it (see `coverFrom`). */
  from?: Footing;
  /** Whether no cover helps it. */
  uncovered?: boolean;
  /** Whether failing it is bad enough to choose not to. */
  grave?: boolean;
  /** The kinds of creature, or the words of the tags, of those who roll it at a disadvantage. */
  harderOn?: readonly string[];
  /** The least size of creature that rolls it at an advantage, and the least that makes it whatever it rolls. */
  easedFor?: CreatureSize;
  sureFor?: CreatureSize;
  /**
   * The modifier of the ability the one who forces it casts by, where it is no save but a contest of that ability
   * against the creature's check of the ability (see `rollContest`).
   */
  contest?: number;
  /** The ability that check is of, where it is not the one that one casts by. */
  contestBy?: Ability;
  /** The spell whose hand that check is rolled for, where it is by the strength of one (see `handCheckOf`). */
  contestHand?: Spell;
  /** Whether both roll it with the skill of the ability they roll it by (see `SaveAsked.skilled`). */
  skilled?: boolean;
  /** Whether it is made to go on concentrating (see `rollToHold`). */
  holds?: boolean;
}

/**
 * What a save is made against that is rolled over what lies on a creature already: against all that laid it, so that
 * whoever resists a spell, or magic, resists it still.
 */
export function againstWhatLies(
  battle: Battle,
  { name, from, magic, alone }: Pick<EffectOn, 'name' | 'from' | 'magic' | 'alone'>,
  more: Partial<SaveAgainst> = {}
): SaveAgainst {
  const spell = battle.spellOf(name) !== undefined;
  return { name, by: from, spell, ...(alone ? { alone } : {}), ...(magic ? { magic } : {}), ...more };
}

/** What a death save is made against. */
export const DEATH_SAVE_DC = 10;

/** The abilities of the mind. */
const OF_THE_MIND: readonly Ability[] = ['int', 'wis', 'cha'];

/** How somebody meets the saves a spell asks of it, as whoever cast that had it do (see `BoonGiven.meets`). */
export function meetsSpellOf(
  { effects }: Fighter,
  { name, by }: Pick<SaveAgainst, 'name' | 'by'>
): SpellMet | undefined {
  return effects.find(({ from, boon }) => from === by && boon?.meets?.spell === name)?.boon?.meets;
}

/** Has somebody meet no more saves of a spell the way it was to meet the first of them, that being rolled. */
function meetsNoMore(fighter: Fighter, { name, by }: SaveAgainst): void {
  const met = meetsSpellOf(fighter, { name, by });
  if (!met || met.how === 'worse' || met.how === 'spared') return;
  fighter.effects = fighter.effects.filter(({ boon }) => boon?.meets !== met);
}

/** Whether what asks for a save, or the thing that is a part of, has had somebody before (see `CalledMade.wiseTo`). */
function isWiseTo({ called }: Fighter, name: string): boolean {
  return called?.made?.wiseTo !== undefined && called.made.wiseTo === name.split(':')[0];
}

/** How a creature rolls a save, and what it adds. */
export function saveOddsOf(
  battle: Battle,
  fighter: Fighter,
  ability: Ability,
  against: SaveAgainst
): { mode: RollMode; bonus: number; lost: boolean; sure: boolean } {
  const lost = isLimp(fighter) && (ability === 'str' || ability === 'dex');
  const met = meetsSpellOf(fighter, against)?.how;
  const isAsLargeAs = (size?: CreatureSize): boolean =>
    size !== undefined && CREATURE_SIZES.indexOf(fighter.creature.size) >= CREATURE_SIZES.indexOf(size);
  const isSpared = met === 'sure' || met === 'unharmed' || met === 'spared' || isAsLargeAs(against.sureFor);
  const sure = isSpared || (traitOf(fighter, 'magicProof') !== undefined && isAgainst(battle, against, 'magic'));
  let better = 0;
  let worse = met === 'worse' || met === 'worseOnce' ? 1 : 0;
  if (isAgainst(battle, against, 'magic') && traitOf(fighter, 'magicResistance')) better++;
  if (against.eased) better++;
  if (against.hindered) worse++;
  if (isWiseTo(fighter, against.name)) better++;
  if (isAsLargeAs(against.easedFor)) better++;
  if (against.brings?.includes('frightened') && traitOf(fighter, 'brave')) better++;
  if (against.brings?.includes('charmed') && traitOf(fighter, 'feyAncestry')) better++;
  if (isPoison(battle, against) && traitOf(fighter, 'dwarvenResilience')) better++;
  if (ability === 'dex' && isDodging(battle, fighter)) better++;
  if (ability === 'dex' && traitOf(fighter, 'dangerSense') && sensesDanger(battle, fighter, against)) better++;
  const cunning = traitOf(fighter, 'gnomeCunning');
  if (cunning && OF_THE_MIND.includes(ability) && (cunning.with !== 'magic' || isAgainst(battle, against, 'magic'))) {
    better++;
  }
  if (ability === 'dex' && hasCondition(fighter, 'restrained')) worse++;
  if (ability === 'dex' && isSqueezed(battle, fighter)) worse++;
  const boons = boonsAbout(battle, fighter);
  if (boons.some(({ savesWell }) => savesWell === true || savesWell?.includes(ability))) better++;
  if (
    boons.some(
      ({ savesWellAgainst, savesWellBy }) =>
        savesWellBy?.includes(ability) !== false && savesWellAgainst?.some((one) => isAgainst(battle, against, one))
    )
  ) {
    better++;
  }
  if (isWardedFrom(battle, fighter, against)) better++;
  if (isLightWorse(battle, fighter, 'save') || isWornTo(battle, fighter, 'attacksAndSaves')) worse++;
  if (boons.some((boon) => boon.savesBadly?.includes(ability) || boon.testsBadly?.includes(ability))) worse++;
  if (isFarFromDear(battle, fighter)) worse++;
  if (against.holds && hasBoon(fighter, 'holdsBadly')) worse++;
  const isHeldWell = fighter.holding !== undefined && fighter.holdsWell === fighter.holding;
  if (against.holds && (isHeldWell || traitOf(fighter, 'holdsWell'))) better++;
  const forcing = against.by === undefined || against.by === fighter.id ? undefined : fighterOf(battle, against.by);
  if (forcing && isCowedBy(fighter, forcing.creature)) worse++;
  if (against.harderOn?.some((kind) => fighter.creature.type === kind || isTagged(fighter, kind))) worse++;
  const cover = ability === 'dex' && !against.uncovered ? coverFrom(battle, against.from, fighter) : 0;
  const bonus = saveBonusOf(fighter, ability) + cover + auraOver(battle, fighter) - wornBy(battle, fighter).d20;
  return { mode: modeOf(better, worse), bonus, lost, sure };
}

/**
 * Whether one with a sense for danger may go by it against what a save is made against: able to act; and by the older
 * rules neither blind nor deaf, and seeing that, as one does what comes upon it where it sees what is about it, or
 * what is done by somebody it sees.
 */
function sensesDanger(battle: Battle, fighter: Fighter, { by }: SaveAgainst): boolean {
  if (!canAct(fighter)) return false;
  if (battle.edition !== '5.1') return true;
  if (hasCondition(fighter, 'blinded') || hasCondition(fighter, 'deafened')) return false;
  const source = by === undefined ? undefined : fighterOf(battle, by);
  return seesAbout(battle, fighter) || (source !== undefined && source !== fighter && canSee(battle, fighter, source));
}

/**
 * What an aura of somebody on its side adds to the saves of a creature: the most any of those near enough and able to
 * act, or conscious by the older rules, lends, its own among them, as several of them do not add up. Where nothing is
 * written of how much one lends, it is the charisma modifier of whoever has it, and no less than 1.
 */
function auraOver(battle: Battle, fighter: Fighter): number {
  let most = 0;
  for (const other of battle.fighters) {
    const aura = other.side === fighter.side && !other.dead && !other.gone ? traitOf(other, 'auraOfProtection') : null;
    if (!aura || !(battle.edition === '5.1' ? isConscious(other) : canAct(other))) continue;
    if (!isInEmanation(battle, other, fighter, aura.area?.size ?? 10)) continue;
    most = Math.max(most, aura.bonus ?? Math.max(1, modifierOf(scoreOf(other, 'cha'))));
  }
  return most;
}

/**
 * Whether a creature saves the better for what wards it from the kind of whoever forces the save: from anything of
 * theirs, or from their spells or some of their deeds alone where it says so (see `BoonGiven.savesWellFrom`), and from what of theirs charms
 * or frightens it already, where it is protected from their kind (see `BoonGiven.wardedFrom`).
 */
function isWardedFrom(battle: Battle, fighter: Fighter, { by, name, spell }: SaveAgainst): boolean {
  const other = by === undefined ? undefined : fighterOf(battle, by)?.creature;
  if (other === undefined) return false;
  const holds = fighter.effects.some(
    (one) => one.from === by && one.name === name && (one.condition === 'charmed' || one.condition === 'frightened')
  );
  return boonsOf(fighter).some(
    ({ savesWellFrom: from, wardedFrom }) =>
      (from &&
        countsAsOneOf(other, from.kinds) &&
        (!from.spells || spell === true) &&
        (!from.deeds || from.deeds.some((one) => WARDED_DEEDS[one].test(name)))) ||
      (holds && countsAsOneOf(other, wardedFrom ?? []))
  );
}

/** What of the deeds of a creature something wards from, by what those are called: what it breathes, or its presence. */
const WARDED_DEEDS = { breath: /\bBreath$/, presence: /^Frightful Presence$/ } as const;

/** The spells that have plants grow in the way of whoever moves, by their ids. */
const OF_PLANTS: ReadonlySet<string> = new Set(['entangle', 'plant-growth', 'spike-growth', 'wall-of-thorns']);

/** Whether a save is against something: a condition, poison, a spell, any magic, what turns one away, or plants. */
function isAgainst(battle: Battle, against: SaveAgainst, what: SaveTopic): boolean {
  switch (what) {
    case 'poison':
      return isPoison(battle, against);
    case 'spell':
      return against.spell === true;
    case 'aimedSpell':
      return against.spell === true && against.alone === true;
    case 'magic':
      return against.spell === true || against.magic === true;
    case 'turning':
      return against.turns === true;
    case 'vapours':
      return isOfVapours(against);
    case 'plants':
      return against.name !== undefined && OF_PLANTS.has(against.name);
    default:
      return against.brings?.includes(what) === true;
  }
}

/** The spells that fill the air with something harmful, by their ids. */
const OF_VAPOURS: ReadonlySet<string> = new Set(['cloudkill', 'incendiary-cloud', 'stinking-cloud']);
/** The breaths of dragons and the like that are of gas, by what they are called. */
const GASES = /\b(?:Acid|Poison|Sleep|Slowing|Weakening|Paralyzing|Petrifying|Enervating|Rust|Steam)\b.*Breath/;

/** Whether a save is against gas or vapour that is breathed in, a poison of that sort among them. */
function isOfVapours({ name = '' }: SaveAgainst): boolean {
  return OF_VAPOURS.has(name) || GASES.test(name) || isInhaled(name);
}

/** The spells whose saves the earlier rules call saves against poison though they neither poison nor harm, by their ids. */
const OF_POISON: ReadonlySet<string> = new Set(['stinking-cloud']);

/**
 * Whether a save is against poison: what poisons, and by the earlier rules whatever deals its kind of harm too, and
 * what they say it of besides.
 */
function isPoison({ edition }: Battle, { name = '', brings, deals }: SaveAgainst): boolean {
  if (brings?.includes('poisoned')) return true;
  return edition === '5.1' && (deals?.includes('poison') === true || OF_POISON.has(name));
}

/**
 * The ability somebody rolls a save with: the one it is of, or the one it may choose instead where that is likelier.
 */
export function savedBy(
  battle: Battle,
  fighter: Fighter,
  { save, saveOr }: Pick<SaveAsked, 'save' | 'saveOr'>,
  dc: number,
  against: SaveAgainst
): Ability {
  if (!saveOr) return save;
  const chanceOf = (ability: Ability): number => chanceToSave(battle, fighter, ability, dc, against);
  return chanceOf(saveOr) > chanceOf(save) ? saveOr : save;
}

/** The chance a creature makes a save. */
export function chanceToSave(
  battle: Battle,
  fighter: Fighter,
  ability: Ability,
  dc: number,
  against: SaveAgainst
): number {
  if (isKnownToYield(battle, fighter, against.by)) return 0;
  if (against.contest !== undefined) return contestOdds(battle, fighter, ability, against, against.contest);
  const { mode, bonus, lost, sure } = saveOddsOf(battle, fighter, ability, against);
  if (sure) return 1;
  const added = bonus + boonAverage(fighter, 'save', ledBy(battle, fighter));
  if (!lost && isSureBy(leastOf(fighter, { kind: 'save', ability }), added, dc)) return 1;
  return lost ? 0 : chanceOfFace(dc - added, mode);
}

/** A save that was rolled, or settled with no roll: whether it is made, by how much it is missed, and the telling of it. */
export interface SaveRolled {
  readonly made: boolean;
  readonly by: number;
  readonly beat: Beat;
  /** What the die it was rolled by stands at. */
  readonly face?: number;
}

/**
 * A save rolled, and told of. A creature that may choose to make one does where failing is grave, and one that lets its
 * saves fail rolls none (see `isYielding`).
 */
export function rollSave(
  battle: Battle,
  fighter: Fighter,
  ability: Ability,
  dc: number,
  against: SaveAgainst,
  draw: Draw
): SaveRolled {
  if (isYielding(battle, fighter)) return { made: false, by: 0, beat: yielded(fighter, against.name, ability) };
  if (against.contest !== undefined) return rollContest(battle, fighter, ability, against, against.contest, draw);
  const { mode: asIs, bonus, lost, sure } = saveOddsOf(battle, fighter, ability, against);
  const { mode, aids } = sure || lost ? { mode: asIs } : modeOfSave(battle, fighter, ability, against, asIs, draw);
  meetsNoMore(fighter, against);
  if (sure) return { made: true, by: 0, beat: { is: 'saveSure', who: fighter.id, name: against.name, ability } };
  const { name, by, grave, brings, holds, alone } = against;
  const about = {
    name,
    ability,
    lost,
    ...(by ? { at: by } : {}),
    ...(grave ? { grave } : {}),
    ...(brings ? { brings } : {}),
    ...(holds ? { holds } : {}),
    ...(alone ? { alone } : {}),
    ...(aids ? { aids } : {}),
  };
  const { roll, made: comesOff, chosen, face } = throwSave(battle, fighter, { mode, added: bonus, dc, ...about }, draw);
  const made = comesOff === true;
  const beat: Beat = {
    is: 'save',
    who: fighter.id,
    name: against.name,
    ability,
    dc,
    roll,
    made,
    ...(chosen ? { chosen } : {}),
  };
  return { made, by: dc - roll.total, beat, face };
}

/** How somebody rolls a save, once it has settled whether it spends its inspiration on that (see `easedForRoll`). */
function modeOfSave(
  battle: Battle,
  fighter: Fighter,
  ability: Ability,
  against: SaveAgainst,
  asIs: RollMode,
  draw: Draw
): ReturnType<typeof easedForRoll> {
  const { name, by } = against;
  const about: AskAbout = { is: 'save', who: fighter.id, name, ability, ...(by ? { at: by } : {}) };
  const modeWith = (more: 0 | 1): RollMode =>
    more > 0 ? saveOddsOf(battle, fighter, ability, { ...against, eased: true }).mode : asIs;
  return easedForRoll(battle, fighter, about, modeWith, draw, against);
}

/** A constitution save somebody makes to go on concentrating on what it holds, against what somebody does to it. */
export function rollToHold(
  battle: Battle,
  fighter: Fighter,
  held: string,
  dc: number,
  by: string | undefined,
  draw: Draw
): ReturnType<typeof rollSave> {
  return rollSave(battle, fighter, 'con', dc, { name: held, by, holds: true }, draw);
}

/**
 * A save thrown, with the dice of the boons on whoever makes it, which use up those that bear on one roll alone, and
 * all that is done about it once it has come up (see `afterTest`).
 */
function throwSave(
  battle: Battle,
  fighter: Fighter,
  { mode, added, ...about }: Omit<TestRolled, 'kind' | 'rolled' | 'boons'>,
  draw: Draw
): TestSettled {
  const rolled = rollD20(mode, draw);
  const { sum, told } = boonDice(fighter, 'save', draw, ledBy(battle, fighter));
  const { ability } = about;
  const isUsedUp = ({ boon }: EffectOn): boolean =>
    boon?.once === true &&
    (bearsOn(boon, 'save') || (ability !== undefined && boon.savesBadly?.includes(ability) === true));
  fighter.effects = fighter.effects.filter((one) => !isUsedUp(one));
  const least = leastOf(fighter, { kind: 'save', ability: about.ability });
  const test = { ...about, least, kind: 'save', mode, added: added + sum, ...told } as const;
  return afterTest(battle, fighter, { ...test, rolled: againByLuck(fighter, mode, rolled, draw) }, draw);
}

/**
 * A death save thrown: a save of no ability, on which bears what bears on every save of whoever makes it, and which it
 * makes as it does those that are grave.
 */
export function rollDeathSave(battle: Battle, fighter: Fighter, draw: Draw): TestSettled {
  let better = battle.edition === '5.2.1' && traitOf(fighter, 'survivor') ? 1 : 0;
  if (boonsAbout(battle, fighter).some(({ savesWell, deathWell }) => savesWell === true || deathWell)) better++;
  const worse = isWornTo(battle, fighter, 'attacksAndSaves') ? 1 : 0;
  const lent = boonsOf(fighter).reduce((sum, { everySave = 0 }) => sum + everySave, 0);
  const own = (fighter.creature.everySave ?? 0) + lent;
  const added = own + auraOver(battle, fighter) - wornBy(battle, fighter).d20;
  const about = { dc: DEATH_SAVE_DC, dying: true, grave: true };
  const modeWith = (more: 0 | 1): RollMode => modeOf(better + more, worse);
  const rolled = easedForRoll(battle, fighter, { is: 'death', who: fighter.id }, modeWith, draw, { grave: true });
  return throwSave(battle, fighter, { ...rolled, added, ...about }, draw);
}

/** Whether a blow is struck from a way off, and whether from further than is easy. */
export interface BlowRange {
  far: boolean;
  long: boolean;
}

/** Whether a blow reaches at a distance, and how; null where it does not. */
export function rangeOfBlow(action: AttackAction, feet: number): BlowRange | null {
  if (action.to !== 'ranged' && feet <= (action.reach ?? 5)) return { far: false, long: false };
  if (action.to === 'melee' || !action.range) return null;
  const [near, long] = action.range;
  if (feet > Math.max(near, long)) return null;
  return { far: true, long: feet > near };
}

/**
 * Whether an attack misses somebody whatever it is rolled: that of a spell on one no such attack hits, and that of a
 * weapon shot under water past the range it is good for (see `impededBy`).
 */
export function missesSurely(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction,
  range: BlowRange
): boolean {
  if (action.spell === true && traitOf(target, 'magicProof') !== undefined) return true;
  if (range.far && isTurnedByWind(battle, attacker, target, action)) return true;
  return impededBy(battle, attacker, target, action, range) === 'misses';
}

/**
 * How a blow is rolled: every reason there is for and against it counted up, those for it left out of the count where
 * whoever strikes it gives up any advantage on it.
 */
export function modeOfBlow(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  range: BlowRange,
  more: { better?: number; worse?: number; action?: AttackAction; forgoes?: boolean } = {}
): RollMode {
  const feet = feetBetween(battle.ground.grid, attacker, target);
  const unseen = !canSee(battle, target, attacker);
  const sees = seesToStrike(battle, attacker, target, target);
  const own = strikerReasons(battle, attacker, range, sees, target, more.action);
  let better = (more.better ?? 0) + own.better;
  let worse = (more.worse ?? 0) + own.worse;
  if (looksAwayFrom(attacker, target, 'worse')) worse++;
  if (isExposed(target) || isSqueezed(battle, target)) better++;
  if (hasCondition(target, 'prone')) {
    if (feet <= 5) better++;
    else worse++;
  }
  if (isMarked(battle, attacker, target, sees) || target.spent.reckless) better++;
  if (unseen) better++;
  if (traitOf(attacker, 'packTactics') && hasFriendBeside(battle, attacker, target)) better++;
  if (more.action?.betterOnMetal && isWornOf(target.creature, 'metal', 'armour')) better++;
  if (more.action?.betterOn === 'held' && isHeldBy(target, attacker)) better++;
  if (more.action?.betterOn === 'hurt' && target.hp < target.maxHp) better++;
  if (more.action?.betterOn === 'firstRound' && battle.round === 1) better++;
  const wards = boonsOf(target);
  const isBlurred = wards.some(({ hardToHit }) => hardToHit === 'seen') && !seesPastIllusions(battle, attacker, target);
  if (wards.some(({ hardToHit }) => hardToHit === true) || isBlurred || isGuarded(attacker, target)) worse++;
  const isWarded = ({ wardedFrom = [], foils = [], baneOf = [] }: BoonGiven): boolean =>
    countsAsOneOf(attacker.creature, [...wardedFrom, ...foils]) || isAmong(attacker.creature, baneOf);
  if (wards.some(isWarded)) worse++;
  if (isCircledFrom(battle, target, attacker, true)) worse++;
  if (more.action?.spell && traitOf(target, 'spellWard')) worse++;
  if (isDisplaced(battle, target)) worse++;
  if (impededBy(battle, attacker, target, more.action, range) === 'worse') worse++;
  if (isBlownAstray(battle, attacker, target, range, more.action)) worse++;
  if (more.action) worse += unwieldinessOf(battle, attacker, more.action, target);
  if (isDodging(battle, target) && !unseen) worse++;
  if (more.forgoes || (traitOf(target, 'elusive') && canAct(target))) better = 0;
  return modeOf(better, worse);
}

/** Whether a strong wind is in the way of what somebody shoots or throws with a weapon: about it, or about its mark. */
function isBlownAstray(
  battle: Battle,
  attacker: Fighter,
  spot: Footing,
  { far }: BlowRange,
  action?: AttackAction
): boolean {
  if (!far || !action || action.spell) return false;
  return isInStrongWind(battle, attacker) || isInStrongWind(battle, spot);
}

/**
 * Whether what somebody has makes blows at it the worse from any but those guarded by it too, as those it has only
 * left something else on are not.
 */
function isGuarded(attacker: Fighter, target: Fighter): boolean {
  return target.effects.some(
    ({ boon, name, from }) =>
      boon?.hardToHit === 'others' &&
      !attacker.effects.some((one) => one.name === name && one.from === from && one.boon?.hardToHit === 'others')
  );
}

/**
 * How a blow at a thing where it stands is rolled, as a section of a wall: by what lies with the one striking
 * alone. A thing does not see, and is no easier to hit for it: its armour class is what it has, never dodging. It may
 * be what holds the one striking, by the names in `whose`; and one outlined in light is the easier to hit for whoever
 * sees it (see `outlineIn`).
 */
export function modeOfBlowAt(
  battle: Battle,
  attacker: Fighter,
  spot: Footing,
  range: BlowRange,
  action?: AttackAction,
  whose: readonly string[] = [],
  more = 0
): RollMode {
  const sees = seesToStrike(battle, attacker, spot);
  const { better, worse } = strikerReasons(battle, attacker, range, sees, undefined, action, whose);
  const plain = sees && isOutlinedAt(battle, spot) ? 1 : 0;
  const astray = isBlownAstray(battle, attacker, spot, range, action) ? 1 : 0;
  const unwieldy = action ? unwieldinessOf(battle, attacker, action, spot) : 0;
  return modeOf(better + plain + more, worse + astray + unwieldy);
}

/**
 * What lies with the one striking for and against a blow, whatever it strikes at: how it goes at it, what is on
 * it, whether it sees where it strikes, and how far it shoots, or into a press of foes. One held by another strikes
 * worse at anything but who holds it, by the newer rules, and one whose tests of an ability are the worse strikes
 * worse with a blow of that ability.
 */
function strikerReasons(
  battle: Battle,
  attacker: Fighter,
  range: BlowRange,
  sees: boolean,
  target?: Fighter,
  action?: AttackAction,
  whose: readonly string[] = target ? [target.id] : []
): { better: number; worse: number } {
  let better = 0;
  let worse = 0;
  if (action?.unhanded) return { better, worse };
  if (isRecklessWith(battle, attacker, range, action)) better++;
  if (strikesWell(battle, attacker, range, target) || action?.better) better++;
  if (action?.worse) worse++;
  if (hasCondition(attacker, 'poisoned') || hasCondition(attacker, 'prone')) worse++;
  if (hasCondition(attacker, 'restrained') || isCowed(battle, attacker)) worse++;
  if (isWornTo(battle, attacker, 'attacksAndSaves') || isSqueezed(battle, attacker)) worse++;
  if (battle.edition === '5.2.1' && isHeldByAnother(attacker, whose)) worse++;
  if (attacksBadlyAt(attacker, target) || isLightWorse(battle, attacker, 'attack')) worse++;
  if (isFarFromDear(battle, attacker)) worse++;
  const ability = action && abilityOfBlow(attacker.creature, action, battle.edition);
  if (ability && boonsOf(attacker).some((boon) => boon.testsBadly?.includes(ability))) worse++;
  if (!sees && (hasCondition(attacker, 'blinded') || !traitOf(attacker, 'strikesUnseen'))) worse++;
  const isOath = action !== undefined && isSworn(attacker, target, action);
  if (isOath) better++;
  if (action && isUnfaithful(battle, attacker, action)) worse++;
  if (target && isCowedBy(attacker, target.creature)) worse++;
  if ((range.long && !isOath) || (range.far && isCrowded(battle, attacker))) worse++;
  return { better, worse };
}

/**
 * Whether going at it recklessly has a blow struck with advantage: by the newer rules any struck with strength, from the
 * turn it was settled on until the next of whoever strikes it; by the older those from near with strength, or whatever
 * the monster strikes with, in that turn alone.
 */
function isRecklessWith(
  battle: Battle,
  attacker: Fighter,
  { far }: Pick<BlowRange, 'far'>,
  action: AttackAction | undefined
): boolean {
  const reckless = attacker.spent.reckless && traitOf(attacker, 'reckless');
  if (!reckless) return false;
  const by = reckless.onlyIf?.by;
  if (by && action && abilityOfBlow(attacker.creature, action, battle.edition) !== by) return false;
  return battle.edition === '5.2.1' || (!far && action?.spell !== true && battle.turn === attacker.id);
}

/** Whether what is on one striking makes its blow the worse: any blow, or one at whoever laid it on it. */
function attacksBadlyAt(attacker: Fighter, target?: Fighter): boolean {
  return attacker.effects.some(
    ({ boon, from }) => boon?.attacksBadly === true || (boon?.attacksBadly === 'source' && from === target?.id)
  );
}

/** Whether what is on one striking makes its blow the better, one of the kind and at one of those it does that for. */
function strikesWell(battle: Battle, attacker: Fighter, { far }: BlowRange, target?: Fighter): boolean {
  return boonsAbout(battle, attacker).some(
    ({ attacksWell, attacksWellOn, baneOf }) =>
      (target !== undefined && baneOf !== undefined && isAmong(target.creature, baneOf)) ||
      ((attacksWell === true || (attacksWell === 'melee' && !far)) &&
        (attacksWellOn === undefined ||
          (target !== undefined && isStruckWell(battle, attacker, target, attacksWellOn))))
  );
}

/** Whether a creature is one of some, told by their kinds or by their own ids. */
function isAmong(creature: Creature, those: readonly string[]): boolean {
  return those.includes(creature.id) || countsAsOneOf(creature, those);
}

/** Whether somebody fares the worse against a creature for the kind of that, or a word in its tags. */
function isCowedBy(one: Fighter, other: Creature): boolean {
  return boonsOf(one).some(({ cowedBy }) => cowedBy?.some((kind) => isAmong(other, [kind]) || isKnownAs(other, kind)));
}

/** Whether somebody is one of those another strikes the better (see `StruckWell`). */
export function isStruckWell(battle: Battle, attacker: Fighter, target: Fighter, on: StruckWell): boolean {
  if (on === 'hurt') return target.hp < target.maxHp;
  if (on === 'held') return isHeldBy(target, attacker);
  if (battle.round !== 1) return false;
  if (on === 'surprised') return isSurprised(target);
  const order = orderIn(battle);
  return battle.turn === attacker.id && order.indexOf(target.id) > order.indexOf(attacker.id);
}

/** Whether somebody on the attacker's side stands beside its target and can act. */
export function hasFriendBeside(battle: Battle, attacker: Fighter, target: Fighter): boolean {
  return friendsOf(battle, attacker).some(
    (friend) => canAct(friend) && feetBetween(battle.ground.grid, friend, target) <= 5
  );
}

/**
 * Whether whatever hits somebody from so far off is a critical hit: it lies helpless and is struck from near, or what
 * is on the attacker makes it so against it (see `BoonGiven.critsOn`), unless nothing is a critical hit against it.
 */
export function critsSurely(battle: Battle, attacker: Fighter, target: Fighter, feet: number): boolean {
  if (traitOf(target, 'critProof')) return false;
  if (feet <= 5 && isHelplessToBlows(target)) return true;
  return boonsOf(attacker).some(({ critsOn }) => critsOn && isStruckWell(battle, attacker, target, critsOn));
}

/** Whether an enemy stands close enough to spoil a shot. */
export function isCrowded(battle: Battle, fighter: Fighter): boolean {
  return foesOf(battle, fighter).some(
    (foe) => canAct(foe) && feetBetween(battle.ground.grid, foe, fighter) <= 5 && canSee(battle, foe, fighter)
  );
}

/**
 * Whether a creature is easier to hit for something laid on it that bears on this attacker, as it sees it where that
 * asks it.
 */
function isMarked(battle: Battle, attacker: Fighter, target: Fighter, sees: boolean): boolean {
  return target.effects.some(
    (one) =>
      one.boon?.easyToHit &&
      (one.boon.easyToHit !== 'seen' || sees) &&
      (!one.boon.ownOnly || one.from === attacker.id) &&
      (!one.boon.forFriends || isFriendOf(battle, one.from, attacker)) &&
      countsNow(battle, one)
  );
}

/** Whether somebody is another of the side of the one of an id. */
export function isFriendOf(battle: Battle, id: string, one: Fighter): boolean {
  return id !== one.id && fighterOf(battle, id)?.side === one.side;
}

/** Whether something that waits for the later turns of the one it is from counts as things stand. */
export function countsNow(battle: Battle, one: EffectOn): boolean {
  return !one.boon?.laterTurns || (!one.fresh && battle.turn === one.from);
}

function isHeldByAnother(attacker: Fighter, whose: readonly string[]): boolean {
  const holds = attacker.effects.filter((one) => one.condition === 'grappled');
  return holds.length > 0 && !holds.some((one) => whose.includes(one.from));
}

/** What a creature adds to its attacks beyond what the attack itself says, without the dice of boons. */
export function attackBonusOf(fighter: Fighter): number {
  let more = 0;
  for (const boon of boonsOf(fighter)) more += boon.toHit ?? 0;
  return more;
}

/** What makes a creature easier to hit adds to an attack roll of anybody but the one it is from: the most of it. */
export function openingAt(target: Fighter, attacker: Fighter): number {
  return Math.max(0, ...target.effects.map(({ boon, from }) => (from === attacker.id ? 0 : (boon?.struckBetter ?? 0))));
}

/** How much the surer a blow is to hit somebody for what kind of creature that is (see `AttackAction.surerOn`). */
export function surerAt({ surerOn }: AttackAction, { creature }: Fighter): number {
  return surerOn && countsAsOneOf(creature, surerOn.kinds) ? surerOn.toHit : 0;
}

/** What an attack roll came to, and the roll as it stands, for one whose target is then harder to hit after all. */
export interface AttackRolled {
  readonly hit: boolean;
  readonly crit: boolean;
  readonly twenty: boolean;
  readonly roll: RollShown;
  /** Whether it was made to hit whatever it came to, so that no armour class turns it aside. */
  readonly chosen: boolean;
  readonly test: TestRolled;
}

/** An attack rolled against an armour class, with all that is done about it once it has come up (see `afterTest`). */
export function rollAttack(
  battle: Battle,
  attacker: Fighter,
  bonus: number,
  ac: number,
  mode: RollMode,
  critFrom: number,
  draw: Draw,
  about: Pick<TestRolled, 'name' | 'at' | 'settled' | 'spell' | 'aids'> = {}
): AttackRolled {
  const rolled = rollD20(mode, draw);
  const boons = boonDice(attacker, 'attack', draw, ledBy(battle, attacker));
  const added = bonus + attackBonusOf(attacker) + boons.sum - wornBy(battle, attacker).d20;
  const test = { ...about, kind: 'attack', mode, added, dc: ac, critFrom, ...boons.told } as const;
  return settleAttack(battle, attacker, { ...test, rolled: againByLuck(attacker, mode, rolled, draw) }, draw);
}

/** What comes of an attack that hit as its target turns out harder to hit, as by a shield thrown up against it. */
export function rollOnAgainst(
  battle: Battle,
  attacker: Fighter,
  { test }: AttackRolled,
  ac: number,
  draw: Draw
): AttackRolled {
  return settleAttack(battle, attacker, { ...test, dc: ac }, draw);
}

function settleAttack(battle: Battle, attacker: Fighter, test: TestRolled, draw: Draw): AttackRolled {
  const { made, chosen, face, roll } = afterTest(battle, attacker, test, draw);
  const { faces, mode, bonus: added, again, boons, aids } = roll;
  const { critFrom = 20 } = test;
  return {
    hit: made === true,
    crit: face >= critFrom,
    twenty: face === 20,
    roll,
    chosen,
    test: { ...test, mode, added, boons, aids, rolled: { faces, face, ...(again ? { again } : {}) } },
  };
}

/** The chance an attack hits. */
export function chanceToHit(battle: Battle, attacker: Fighter, bonus: number, ac: number, mode: RollMode): number {
  const boons = boonAverage(attacker, 'attack', ledBy(battle, attacker));
  const added = attackBonusOf(attacker) + boons - wornBy(battle, attacker).d20;
  return hitChance(bonus + added, ac, mode);
}
