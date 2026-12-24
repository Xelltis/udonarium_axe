import type { Battle, Beat, EffectOn, Fighter, Sapped, StandingSpell } from '@axe/domain/rules5e/battle';
import {
  boonsOf,
  boonWith,
  canAct,
  dropStanding,
  fighterOf,
  flies,
  friendsOf,
  hasBoon,
  hasCondition,
  hasScoreFor,
  homeOf,
  isImprisoned,
  isUp,
  laysCondition,
  settleBack,
  spellLeft,
  traitBoonsOf,
  traitCounts,
} from '@axe/domain/rules5e/battle';
import {
  cellsOfArea,
  FEET_A_CELL,
  feetBetween,
  type Footing,
  hasLine,
  hasSight,
  isBesideWall,
  isEthereal,
  isInside,
  isUnderground,
  isUnshut,
  screenedBy,
} from '@axe/domain/rules5e/battle-ground';
import { isCircledFrom } from '@axe/domain/rules5e/circles';
import { hostOf, isClung, isClungBy } from '@axe/domain/rules5e/clinging';
import { isUnfound, isUnwatched } from '@axe/domain/rules5e/closed-minds';
import { isHiddenByDome } from '@axe/domain/rules5e/domes';
import { isPouring, isThickAir } from '@axe/domain/rules5e/foul-weather';
import { shrinkBack } from '@axe/domain/rules5e/growing';
import { halfSkillOf } from '@axe/domain/rules5e/half-skill';
import { windDown } from '@axe/domain/rules5e/hastened';
import { hears } from '@axe/domain/rules5e/hushed';
import { isUnderwater } from '@axe/domain/rules5e/immersion';
import { countsAsOneOf, withSeeming } from '@axe/domain/rules5e/kin';
import { isBright, isDarkBetween, isInBrightLight, isLit, isRevealed, sunOn } from '@axe/domain/rules5e/light-sources';
import { isBrokenBy } from '@axe/domain/rules5e/loose-objects';
import { seesThrough } from '@axe/domain/rules5e/mere-images';
import { giftsToRider } from '@axe/domain/rules5e/mount-gifts';
import { asTurnOf, mountLedBy, mountOf } from '@axe/domain/rules5e/mounted';
import { addsNone } from '@axe/domain/rules5e/off-hand';
import { inOwnShape, isIdleShape, isOfShape, shiftOf } from '@axe/domain/rules5e/own-shapes';
import { ROUNDS_A_DAY } from '@axe/domain/rules5e/rounds';
import type {
  Ability,
  AttackAction,
  BoonGiven,
  ConditionName,
  Creature,
  CreatureAction,
  CreatureTrait,
  Lent,
  LooksAway,
  OneOf,
  Raging,
  RulesEdition,
  Sensed,
  Spell,
  TraitName,
  Under,
} from '@axe/domain/rules5e/rules-data';
import { ABILITIES, abilityOfBlow, CELLS_OF_SIZE, modifierOf, TRUE_SHAPE } from '@axe/domain/rules5e/rules-data';
import { modeOf, type RollMode } from '@axe/domain/rules5e/rules-dice';
import { sanctumBetween } from '@axe/domain/rules5e/sanctums';
import { feelsStir, isKnownTo, sensesOf } from '@axe/domain/rules5e/sensing';
import { sentAlong } from '@axe/domain/rules5e/sent-along';
import { alsoAs } from '@axe/domain/rules5e/shared-senses';
import { swallowedOn } from '@axe/domain/rules5e/swallowing';
import { type NoticingAt, noticingAt, paceOf } from '@axe/domain/rules5e/travel-pace';
import { boonsOnSpeed, slipsOutOf } from '@axe/domain/rules5e/unbound';
import { openCells } from '@axe/domain/rules5e/wards';
import { exhaustionOf, isLessWorn, isWornTo, wornBy } from '@axe/domain/rules5e/weariness';
import { acBesideBase, armourDragOf, armourLostBy, weaponWearOf, wearsArmour } from '@axe/domain/rules5e/wearing';
import { feelsInWeb } from '@axe/domain/rules5e/webs';

export { canAct, hasCondition } from '@axe/domain/rules5e/battle';
import { isFarFromDear, turnWild } from '@axe/domain/rules5e/madness';
import { isFevered } from '@axe/domain/rules5e/sick-with';

const ROOTED: readonly ConditionName[] = ['grappled', 'restrained', 'paralyzed', 'petrified', 'unconscious'];
const EXPOSED: readonly ConditionName[] = ['blinded', 'paralyzed', 'petrified', 'restrained', 'stunned', 'unconscious'];
const LIMP: readonly ConditionName[] = ['paralyzed', 'petrified', 'stunned', 'unconscious'];

function hasAnyOf({ effects, creature }: Fighter, conditions: readonly ConditionName[]): boolean {
  const isOne = (condition: ConditionName): boolean => conditions.includes(condition);
  for (const { condition, boon } of effects) {
    if ((condition !== undefined && isOne(condition)) || boon?.conditions?.some(isOne)) return true;
  }
  return traitBoonsOf(creature).some(({ boon }) => boon.conditions?.some(isOne) === true);
}

/**
 * Whether what laid a creature down keeps it from getting up for as long as it lasts, as a fit of laughter does.
 */
export function isKeptDown(fighter: Fighter): boolean {
  return fighter.effects.some((one) => one.condition === 'prone' && one.until === 'spell');
}

/** Every condition a creature has, each once. */
export function conditionsOf(fighter: Fighter): ConditionName[] {
  const found = new Set(traitBoonsOf(fighter.creature).flatMap(({ boon }) => boon.conditions ?? []));
  for (const one of fighter.effects) {
    if (one.condition) found.add(one.condition);
    for (const condition of one.boon?.conditions ?? []) found.add(condition);
  }
  return [...found];
}

/** Whether blows at a creature are struck with advantage for the state it is in. */
export function isExposed(fighter: Fighter): boolean {
  return hasAnyOf(fighter, EXPOSED);
}

/** Whether a creature fails every save of strength and dexterity, and a blow from beside it is a critical hit. */
export function isLimp(fighter: Fighter): boolean {
  return hasAnyOf(fighter, LIMP);
}

/** Whether a blow struck from beside a creature is a critical hit. */
export function isHelplessToBlows(fighter: Fighter): boolean {
  return hasCondition(fighter, 'paralyzed') || hasCondition(fighter, 'unconscious');
}

/** Whether what would charm a creature is its own master (see `Creature.masteredBy`), of the side it is of by itself. */
function isMasteredBy(battle: Battle, target: Fighter, condition: ConditionName, by: string): boolean {
  if (condition !== 'charmed' || target.creature.masteredBy === undefined) return false;
  const other = fighterOf(battle, by);
  return other?.creature.id === target.creature.masteredBy && homeOf(other) === homeOf(target);
}

/** Whether a creature cannot be brought under a condition. */
export function isProofAgainst(battle: Battle, target: Fighter, condition: ConditionName, by: string): boolean {
  if (target.creature.conditionImmune?.includes(condition)) return !isMasteredBy(battle, target, condition, by);
  if (boonsAbout(battle, target).some((boon) => boon.proofAgainst?.some((one) => one === condition))) return true;
  if (condition !== 'charmed' && condition !== 'frightened') return false;
  const source = fighterOf(battle, by);
  if (isCircledFrom(battle, target, source)) return true;
  const kept = ({ wardedFrom = [], unswayedBy = [] }: BoonGiven): boolean =>
    source !== undefined && countsAsOneOf(source.creature, [...wardedFrom, ...unswayedBy]);
  return boonsOf(target).some(kept);
}

/** The traits of a creature by what each does, as they were looked up already, by the list of them that is. */
const TRAITS_BY_DEED = new WeakMap<readonly CreatureTrait[], ReadonlyMap<TraitName, readonly CreatureTrait[]>>();

function traitsByDeed(traits: readonly CreatureTrait[]): ReadonlyMap<TraitName, readonly CreatureTrait[]> {
  const known = TRAITS_BY_DEED.get(traits);
  if (known) return known;
  const found = new Map<TraitName, CreatureTrait[]>();
  for (const trait of traits) if (trait.does) found.set(trait.does, [...(found.get(trait.does) ?? []), trait]);
  TRAITS_BY_DEED.set(traits, found);
  return found;
}

/** The trait of a creature that does something the rules here know. */
export function traitOf(fighter: Fighter, does: TraitName): CreatureTrait | undefined {
  const { traits } = fighter.creature;
  const those = traits && traitsByDeed(traits).get(does);
  return those?.find((trait) => hasScoreFor(fighter, trait));
}

/**
 * Whether a fighter gets by whoever would strike at it as it leaves: one that is agile however it goes, and one that
 * flies by while it flies alone, and not as it crawls.
 */
export function slipsBy(fighter: Fighter): boolean {
  if (traitOf(fighter, 'agile')) return true;
  return traitOf(fighter, 'flyby') !== undefined && flies(fighter) && !hasCondition(fighter, 'prone');
}

/**
 * Armour class, with what spells do to it, and what has corroded of what one wears takes off it; against the attacks of
 * somebody, with what one has learnt to fend that one off by as well (see `BoonGiven.foiled`).
 */
export function armourOf(fighter: Fighter, against?: Fighter): number {
  const { ac: standing, acProne = standing } = fighter.creature;
  const boons = boonsOf(fighter);
  let ac = (hasCondition(fighter, 'prone') ? acProne : standing) - armourLostBy(fighter);
  let more = 0;
  for (const { acBase, ac: added } of boons) {
    if (acBase && !wearsArmour(fighter))
      ac = Math.max(ac, acBase + modifierOf(scoreOf(fighter, 'dex')) + acBesideBase(fighter));
    if (added) more += added;
  }
  ac += more;
  for (const { acLeast } of boons) if (acLeast) ac = Math.max(ac, acLeast);
  for (const { boon, from } of against?.effects ?? []) if (from === fighter.id) ac += boon?.foiled ?? 0;
  return ac;
}

/** The bonus a creature adds to a save: its score of the ability as what is on it has it, and what is on it adds. */
export function saveBonusOf(fighter: Fighter, ability: Ability): number {
  const at = ABILITIES.indexOf(ability);
  let shift = 0;
  for (const { saves, everySave = 0 } of boonsOf(fighter)) shift += (saves?.[ability] ?? 0) + everySave;
  return (fighter.creature.saves[at] ?? 0) + scoreShiftOf(fighter, ability) + shift;
}

/** The bonus a creature adds to a check of an ability, with a skill where it has it. */
export function checkBonusOf(fighter: Fighter, ability: Ability, skill?: string): number {
  const { scores, skills, everyCheck = 0 } = fighter.creature;
  const own = (skill ? skills?.[skill] : undefined) ?? modifierOf(scores[ABILITIES.indexOf(ability)]) + everyCheck;
  return own + halfSkillOf(fighter.creature, ability, skill) + scoreShiftOf(fighter, ability);
}

/** A score of a creature's less what was taken off it, or what something on it has it be instead. */
export function scoreOf(fighter: Fighter, ability: Ability): number {
  const sets = boonWith(fighter, ({ scores }) => scores?.[ability] !== undefined);
  const set = sets?.scores?.[ability];
  if (set !== undefined && !sets?.onlyRaises) return set;
  let taken = 0;
  for (const { lowers } of fighter.effects) taken += lowers?.[ability] ?? 0;
  return Math.max(set ?? 0, fighter.creature.scores[ABILITIES.indexOf(ability)] - taken);
}

/**
 * How much more, or less, a blow somebody strikes hits and harms by, for what is on the ability it is struck with; one
 * with the off hand, which that ability adds nothing to the harm of, only as that takes some of it off; less for what
 * the weapon has corroded by, which the older book has it harm the less for and the newer hit the less with; and that of
 * a spell the better for what makes its spells hit (see `BoonGiven.spellsHit`).
 */
export function strikeShiftOf(
  fighter: Fighter,
  action: AttackAction,
  edition: RulesEdition
): { hit: number; harm: number } {
  const ability = abilityOfBlow(fighter.creature, action, edition);
  const wear = weaponWearOf(fighter, action);
  const less = edition === '5.1' ? { hit: 0, harm: wear } : { hit: wear, harm: 0 };
  const spells = action.spell ? boonsOf(fighter).reduce((sum, { spellsHit = 0 }) => sum + spellsHit, 0) : 0;
  if (!ability) return { hit: spells - less.hit, harm: -less.harm };
  const shift = scoreShiftOf(fighter, ability);
  const own = modifierOf(fighter.creature.scores[ABILITIES.indexOf(ability)]);
  const harm = addsNone(action) ? Math.min(0, own + shift) - Math.min(0, own) : shift;
  return { hit: spells + shift - less.hit, harm: harm - less.harm };
}

/**
 * Has somebody inured to something by a name, of each of those told, for the day, for good or for so many `rounds` (see
 * `Fighter.inured`).
 */
export function inure(
  target: Fighter,
  name: string,
  bys: readonly string[],
  { forGood, rounds }: { readonly forGood?: true; readonly rounds?: number } = {}
): void {
  const fresh = bys.filter((by) => !target.inured?.some((one) => one.name === name && one.by === by));
  const lasting = forGood ? { forGood } : rounds === undefined ? {} : { rounds: ROUNDS_A_DAY - rounds };
  if (fresh.length > 0) target.inured = [...(target.inured ?? []), ...fresh.map((by) => ({ name, by, ...lasting }))];
}

/** Has so many rounds go by of the day a creature is inured to something for, which it is no more after the last. */
export function bideInured(fighter: Fighter, by: number): void {
  if (!fighter.inured) return;
  const left = fighter.inured
    .map((one) => (one.forGood ? one : { ...one, rounds: (one.rounds ?? 0) + by }))
    .filter(({ rounds = 0 }) => rounds < ROUNDS_A_DAY);
  fighter.inured = left.length > 0 ? left : undefined;
}

/**
 * Takes off a creature what a save it rolled again ends, having it inured to what brought that where whoever makes such
 * a save is (see `SaveAsked.inures`).
 */
export function endSaved(fighter: Fighter, which: (effect: EffectOn) => boolean): Beat[] {
  for (const { name, inuresSaved, inuresFor } of fighter.effects.filter(which))
    if (inuresSaved) inure(fighter, name, inuresSaved, inuresFor === undefined ? {} : { rounds: inuresFor });
  return dropEffects(fighter, which);
}

/** How much more, or less, the modifier of a score of a creature's is for what is on it. */
export function scoreShiftOf(fighter: Fighter, ability: Ability): number {
  return modifierOf(scoreOf(fighter, ability)) - modifierOf(fighter.creature.scores[ABILITIES.indexOf(ability)]);
}

/**
 * Whether a creature has run out of the breath it held: it is neither healed nor made stable till it breathes again.
 */
export function isOutOfBreath(fighter: Fighter): boolean {
  return fighter.effects.some(({ boon }) => boon?.airless !== undefined && boon.unhealed === true);
}

/**
 * Takes a level of exhaustion off a creature, where it has any that may be: one that lies on it by itself before one
 * that goes with what brought it (see `EffectOn.while`), and none of a fever that goes on (see `isFevered`) or of a
 * hunger or a thirst not stilled yet (see `EffectOn.owed`).
 */
export function easeExhaustion(fighter: Fighter): Beat[] {
  const levels = fighter.effects.filter(
    (one) => one.condition === 'exhaustion' && !one.owed && !isFevered(fighter, one)
  );
  const eased = levels.find((one) => tieOf(one) === undefined) ?? levels[0];
  if (!eased) return [];
  const most = fighter.maxHp;
  const beats = dropEffects(fighter, (one) => one === eased);
  const amount = fighter.maxHp - most;
  if (amount > 0) beats.push({ is: 'restored', who: fighter.id, name: eased.name, amount });
  const level = exhaustionOf(fighter);
  if (level === 0) return beats;
  return [...beats, { is: 'condition', who: fighter.id, name: eased.name, condition: 'exhaustion', on: true, level }];
}

/**
 * The feet a creature may move in a turn, dashing left out: by what is fastest, by swimming too where it is under
 * water, or by one way of going alone.
 */
export function speedOf(battle: Battle, fighter: Fighter, by?: 'fly' | 'swim' | 'burrow'): number {
  if (!isUp(fighter) || fighter.idle || isRooted(battle, fighter) || isAdrift(fighter)) return 0;
  if (battle.edition === '5.1' && hasCondition(fighter, 'stunned')) return 0;
  if (isWornTo(battle, fighter, 'still') || oneOfOn(fighter).includes('nothing')) return 0;
  const { speed } = fighter.creature;
  const swim = swimOf(fighter);
  const under = isUnderwater(battle, fighter);
  const fastest = Math.max(speed.walk ?? 0, under ? swim : (speed.fly ?? 0));
  const lofted = loftedSpeed(battle, fighter);
  const own = by === 'swim' ? swim : by ? (speed[by] ?? 0) : (lofted ?? fastest);
  if (lofted !== undefined && (by || !lofted)) return 0;
  const drifts = boonsOf(fighter).find((boon) => boon.drifts)?.drifts;
  let feet = drifts === undefined ? own : by === 'swim' || by === 'burrow' ? 0 : drifts;
  if (by && !feet && !(by === 'fly' && boonsOf(fighter).some(({ fly }) => fly))) return 0;
  let times = isWornTo(battle, fighter, 'halfSpeed') ? 0.5 : 1;
  let slowed = 0;
  let more = 0;
  let onFoot = 1;
  for (const boon of boonsOnSpeed(battle, fighter)) {
    slowed = Math.max(slowed, boon.slows ?? 0);
    if (boon.fly && by !== 'swim' && by !== 'burrow' && drifts === undefined && lofted === undefined)
      feet = Math.max(feet, boon.fly === 'speed' ? speed.walk : boon.fly);
    if (boon.speed) more += boon.speed;
    if (boon.speedTimes !== undefined) times *= boon.speedTimes;
    if (boon.walkTimes !== undefined) onFoot *= boon.walkTimes;
  }
  const dragged = drifts === undefined ? armourDragOf(fighter.creature, scoreOf(fighter, 'str')) : 0;
  const going = (base: number, by: number): number =>
    Math.floor(((base + more - slowed - dragged) * times * by) / 5) * 5;
  const walks = !by && lofted === undefined && drifts === undefined;
  const best = Math.max(going(feet, 1), walks ? going(speed.walk ?? 0, onFoot) : 0);
  return Math.max(0, best - wornBy(battle, fighter).feet);
}

/** Whether what is hard going for being ice or snow is not so for a creature: at home on it, or shod for it. */
export function goesOverIce(fighter: Fighter): boolean {
  return traitOf(fighter, 'iceWalk') !== undefined || hasBoon(fighter, 'overIce');
}

/**
 * How many feet a creature swims in a turn: its own speed at it, or as fast as it walks where something gives it that.
 */
export function swimOf(fighter: Fighter): number {
  const { swim = 0, walk = 0 } = fighter.creature.speed;
  return boonsOf(fighter).some(({ swims }) => swims === true) ? Math.max(swim, walk) : swim;
}

/**
 * The feet a creature held up in the air by magic (see `BoonGiven.lofted`) goes in a turn: along a wall beside it, as fast
 * as it climbs, or not at all; nothing told of one on the ground.
 */
function loftedSpeed({ ground }: Battle, fighter: Fighter): number | undefined {
  if (!hasBoon(fighter, 'lofted') || !(fighter.up ?? 0)) return undefined;
  if (!isBesideWall(ground, fighter)) return 0;
  const { climb = 0, walk = 0 } = fighter.creature.speed;
  return Math.max(climb, walk / 2);
}

/** Whether nothing moves a creature from where it is, by any means (see `BoonGiven.chained`). */
export function isChained(fighter: Fighter): boolean {
  return hasBoon(fighter, 'chained');
}

/**
 * Whether a creature is teleported nowhere, by itself or along with anybody: one in chains, and by the newer rules any
 * other a spell imprisons.
 */
export function isUnteleported({ edition }: Pick<Battle, 'edition'>, fighter: Fighter): boolean {
  const isBound = boonsOf(fighter).some(({ chained }) => chained === true);
  return isBound || (edition !== '5.1' && isImprisoned(fighter));
}

/**
 * Whether a creature is held up off the ground with nothing under it to go over, not even the ceiling, and no wings of
 * its own to go by.
 */
function isAdrift(fighter: Fighter): boolean {
  return (
    (fighter.up ?? 0) > 0 && !fighter.overhead && !flies(fighter) && fighter.effects.some(({ holdsUp }) => holdsUp)
  );
}

/** Whether something keeps a creature where it is, but for what it slips out of as it sets off (see `slipsOutOf`). */
function isRooted(battle: Battle, fighter: Fighter): boolean {
  if (!hasAnyOf(fighter, ROOTED)) return false;
  const slips = slipsOutOf(battle, fighter);
  return fighter.effects.some(
    (one) => !slips.includes(one) && ROOTED.some((condition) => laysCondition(one, condition))
  );
}

/** Half the feet a creature may move in a turn, which getting up costs it, or getting on the back of another. */
export function halfSpeedOf(battle: Battle, fighter: Fighter): number {
  return Math.floor(speedOf(battle, fighter) / 10) * 5;
}

/**
 * The feet somebody has left to go: its own (see `ownFeetLeft`), or those of the mount it leads, and none on the back of
 * one that goes as that likes.
 */
export function feetLeft(battle: Battle, fighter: Fighter, by?: 'burrow'): number {
  if (!fighter.riding) return ownFeetLeft(battle, fighter, by);
  const mount = by ? undefined : mountLedBy(battle, fighter);
  return mount ? asTurnOf(battle, mount, () => ownFeetLeft(battle, mount)) : 0;
}

/**
 * The feet a creature has left to move this turn, less what letting go of whom it is fastened on takes of them, and
 * what slipping out of what holds it does: by what is fastest, or by burrowing, all it has moved so far counted off
 * that.
 */
export function ownFeetLeft(battle: Battle, fighter: Fighter, by?: 'burrow'): number {
  const speed = speedOf(battle, fighter, by);
  if (speed === 0 || isHeldBack(fighter, 'move')) return 0;
  const lettingGo = hostOf(battle, fighter) ? FEET_A_CELL : 0;
  const slipping = slipsOutOf(battle, fighter).length > 0 ? FEET_A_CELL : 0;
  return Math.max(0, speed + fighter.spent.dashed - fighter.spent.feet - lettingGo - slipping);
}

/** So many feet gone as nobody has, however fast it is and whatever it adds to that. */
const ALL_FEET = 10000;

/** Has a creature go no farther this turn, whatever feet it has or comes to have. */
export function stopMoving({ spent }: Fighter): void {
  spent.feet = Math.max(spent.feet, ALL_FEET);
}

/** Has a creature go no farther in the turn that is on, whosever that is: by a reaction it may move in any. */
export function haltIn({ turn }: Pick<Battle, 'turn'>, fighter: Fighter): void {
  fighter.spent.halted = turn;
  if (turn === fighter.id) stopMoving(fighter);
}

/** Whether a creature goes no farther in the turn that is on (see `stopMoving` and `haltIn`). */
export function isStopped({ turn }: Pick<Battle, 'turn'>, { spent }: Fighter): boolean {
  return spent.feet >= ALL_FEET || spent.halted === turn;
}

/**
 * Whether something on a fighter that lets it do only one of a few things on each of its turns (see `OneOf`) keeps it
 * from another now: from its action, having taken its bonus action, or having moved where moving is one of them; from
 * its bonus action likewise, having taken its action; and from moving, where moving is one of them, having taken
 * either. What lets it only move keeps it from its action and its bonus action at all, what lets it move or take its
 * action, from its bonus action, and what lets it do nothing, from all three. A shape it takes no actions in keeps it
 * from either action (see `isIdleShape`).
 */
export function isHeldBack(fighter: Fighter, what: 'action' | 'bonus' | 'move'): boolean {
  if (what !== 'move' && isIdleShape(fighter)) return true;
  const limits = oneOfOn(fighter);
  if (limits.length === 0) return false;
  if (limits.includes('nothing')) return true;
  if (what !== 'move' && limits.includes('moveOnly')) return true;
  if (what === 'bonus' && limits.includes('moveOrAction')) return true;
  const { spent } = fighter;
  const moving = countsMoving(limits);
  if (what === 'move') return moving && (spent.action === true || spent.bonus === true);
  const other = what === 'action' ? spent.bonus : spent.action;
  return other === true || (moving && spent.feet > 0);
}

/** Whether moving is one of the few things some limits let a fighter do but one of (see `OneOf`). */
export function countsMoving(limits: readonly OneOf[]): boolean {
  return limits.includes('moveActionOrBonus') || limits.includes('moveOrAction');
}

/**
 * How many attacks more a fighter may make in this turn: as many as it likes, but in its own turn where something on it
 * lets it make one alone in each of its turns (see `OneAttack`), and none at all where that keeps it from any harm.
 */
export function attacksLeftOf(battle: Battle, fighter: Fighter): number {
  if (boonsOf(fighter).some((boon) => boon.harmless)) return 0;
  if (battle.turn !== fighter.id || !boonsOf(fighter).some((boon) => boon.oneAttack === 'turn')) return Infinity;
  return Math.max(0, 1 - (fighter.spent.attacks ?? 0));
}

/** Whether a fighter may make an attack now, and the attack counted where it may. */
export function takesAttack(battle: Battle, fighter: Fighter): boolean {
  if (attacksLeftOf(battle, fighter) <= 0) return false;
  fighter.spent.attacks = (fighter.spent.attacks ?? 0) + 1;
  return true;
}

/** What alone something on a fighter lets it do on each of its turns, of each thing that does (see `OneOf`). */
export function oneOfOn(fighter: Fighter): OneOf[] {
  return fighter.effects.flatMap((one) => {
    const only = one.oneOf ?? one.boon?.oneOf;
    return only ? [only] : [];
  });
}

/** A roll light may make worse: an attack, an ability check, a save, or a check of what one sees alone. */
export type LightRoll = 'attack' | 'check' | 'save' | 'sight';

/**
 * The rolls light makes worse for those who cannot bear it, by what of that they have, in each edition: bright light
 * for the first of them, and sunlight for the rest.
 */
const LIGHT_WORSENS: Readonly<
  Record<TraitName & ('lightSensitivity' | `sunlight${string}`), Readonly<Record<RulesEdition, readonly LightRoll[]>>>
> = {
  lightSensitivity: { '5.1': ['attack', 'sight'], '5.2.1': ['attack'] },
  sunlightSensitivity: { '5.1': ['attack', 'sight'], '5.2.1': ['attack', 'check'] },
  sunlightWeakness: { '5.1': ['attack', 'check', 'save'], '5.2.1': ['attack', 'check', 'save'] },
  sunlightHypersensitivity: { '5.1': ['attack', 'check'], '5.2.1': ['attack', 'check'] },
};

/** What has light worsen the rolls of those who have it, in the order of {@link LIGHT_WORSENS}. */
const MINDING_LIGHT = Object.keys(LIGHT_WORSENS) as readonly (keyof typeof LIGHT_WORSENS)[];

/**
 * Whether light makes a roll of a creature worse, as one who cannot bear bright light is in that (see
 * `isInBrightLight`), or one who cannot bear the sun's in sunlight (see `sunOn`): a check of what it sees being one of
 * its checks.
 */
export function isLightWorse(battle: Battle, fighter: Fighter, roll: LightRoll): boolean {
  if (!fighter.creature.traits) return false;
  return MINDING_LIGHT.some((does) => {
    if (!traitOf(fighter, does)) return false;
    const rolls = LIGHT_WORSENS[does][battle.edition];
    if (!rolls.includes(roll) && !(roll === 'sight' && rolls.includes('check'))) return false;
    return does === 'lightSensitivity' ? isInBrightLight(battle, fighter) : sunOn(battle, fighter) !== undefined;
  });
}

/** Whether what a creature does, or how well, hangs on how light it is where it stands. */
export function mindsLight(fighter: Fighter): boolean {
  return traitOf(fighter, 'lightSensitivity') !== undefined;
}

/**
 * What an advantage adds to a score that is not rolled, as a creature's passive perception, and a disadvantage takes
 * off.
 */
export const PASSIVE_SHIFT = 5;

/**
 * How an ability check of a creature is rolled, of the ability given: the better under a boon on its checks of that or
 * of the skill it goes by, and
 * the worse while it is poisoned, afraid of what it sees, under a bane on its checks or on its tests of the ability, in
 * light it cannot bear (see `isLightWorse`), or exhausted by the older rules, and as it notices anything where the air is
 * thick (see `isThickAir`), with what else there is for and against it.
 */
export function checkModeOf(
  battle: Battle,
  fighter: Fighter,
  ability: Ability,
  better = 0,
  worse = 0,
  skill = ''
): RollMode {
  const helps = ({ checksWell, checksWellAt }: BoonGiven): boolean =>
    checksWell?.includes(ability) === true || checksWellAt?.includes(skill) === true;
  const helped = boonsOf(fighter).some(helps) ? 1 : 0;
  let against = worse;
  if (hasCondition(fighter, 'poisoned') || isCowed(battle, fighter)) against++;
  if (isWornTo(battle, fighter, 'checks') || isFarFromDear(battle, fighter)) against++;
  const dulled = ({ checksBadly }: BoonGiven): boolean =>
    Array.isArray(checksBadly) ? checksBadly.includes(ability) : checksBadly === true;
  if (boonsOf(fighter).some((boon) => dulled(boon) || boon.testsBadly?.includes(ability))) against++;
  if (isLightWorse(battle, fighter, 'check')) against++;
  if (skill === 'perception' && isThickAir(battle)) against++;
  return modeOf(better + helped, against);
}

/**
 * Whether a creature notices things the better by a sense (see `BoonGiven.noticesWell`): by hearing, while it is not
 * deaf.
 */
export function noticesWell(battle: Battle, fighter: Fighter, by: Sensed): boolean {
  if (by === 'hearing' && hasCondition(fighter, 'deafened')) return false;
  return boonsOf(fighter).some(({ noticesWell: well }) => well === true || well?.includes(by) === true);
}

/**
 * Whether a creature is taken up with the words of somebody (see `BoonGiven.engrossed`) that is not the one it would
 * notice.
 */
export function isTakenUp({ effects }: Fighter, other: Footing | Fighter | undefined): boolean {
  if (!other || !('id' in other)) return false;
  return effects.some(({ from, boon }) => boon?.engrossed === true && from !== other.id);
}

/** Whether a creature is the better at finding another, by what it laid on that one (see `BoonGiven.soughtWell`). */
export function isSoughtWell({ id }: Fighter, other: Footing | Fighter | undefined): boolean {
  return (
    other !== undefined && 'effects' in other && other.effects.some((one) => one.boon?.soughtWell && one.from === id)
  );
}

/** How a creature's check of what it notices of another by a sense other than sight is rolled (see `checkModeOf`). */
function senseModeOf(
  battle: Battle,
  fighter: Fighter,
  by: Sensed,
  other?: Footing,
  { better, worse }: Pick<NoticingAt, 'better' | 'worse'> = { better: 0, worse: 0 }
): RollMode {
  return checkModeOf(
    battle,
    fighter,
    'wis',
    better + (noticesWell(battle, fighter, by) ? 1 : 0) + (isSoughtWell(fighter, other) ? 1 : 0),
    worse + (isTakenUp(fighter, other) ? 1 : 0),
    'perception'
  );
}

/**
 * How a creature's check of what it sees is rolled: as its other checks are (see `checkModeOf`), the better where it
 * has keen eyes, and the worse where light dulls its eyes alone, or where the place it looks at is hard to make out for
 * it (see `isDimTo`).
 */
export function lookModeOf(battle: Battle, fighter: Fighter, better = 0, spot?: Footing, worse = 0): RollMode {
  const more = better + (noticesWell(battle, fighter, 'sight') ? 1 : 0) + (isSoughtWell(fighter, spot) ? 1 : 0);
  const isDulled = isLightWorse(battle, fighter, 'sight') || (spot !== undefined && isDimTo(battle, fighter, spot));
  const less = worse + (isDulled || isTakenUp(fighter, spot) ? 1 : 0);
  return checkModeOf(battle, fighter, 'wis', more, less, 'perception');
}

/**
 * A creature's passive perception by one of its senses, with what lies on it adds to its checks of that: five more
 * while the check it stands for would go at an advantage, and five less while it would at a disadvantage, as for what
 * it sees where the place is hard to make out. How fast it goes about tells in it too (see `noticingAt`).
 */
export function passivePerceptionOf(battle: Battle, fighter: Fighter, by: Sensed = 'sight', spot?: Footing): number {
  const going = noticingAt(battle.edition, paceOf(battle, fighter));
  const mode =
    by === 'sight'
      ? lookModeOf(battle, fighter, going.better, spot, going.worse)
      : senseModeOf(battle, fighter, by, spot, going);
  const shift = mode === 'advantage' ? PASSIVE_SHIFT : mode === 'disadvantage' ? -PASSIVE_SHIFT : 0;
  const given = fighter.effects.reduce((sum, { boon }) => sum + (boon?.checks?.['perception'] ?? 0), 0);
  return fighter.creature.passivePerception + shift + given - going.less;
}

/** The senses one gives itself away to without being seen. */
const UNSEEN_BY: readonly Sensed[] = ['hearing', 'smell'];

/**
 * Whether what somebody notices is as much as it takes to find out one as quiet as that: more than it by the older
 * rules, where the two are rolled against one another, and as much by the newer, where it is what the check is against.
 */
export function outdoesQuiet({ edition }: Pick<Battle, 'edition'>, noticed: number, quiet: number): boolean {
  return edition === '5.1' ? noticed > quiet : noticed >= quiet;
}

/** What it takes to notice a creature that keeps still, by the nature of it (see `CreatureTrait.unnoticed`). */
export function stillnessOf({ creature, stirred }: Fighter): number | 'always' | undefined {
  return stirred ? undefined : creature.traits?.find(({ unnoticed }) => unnoticed !== undefined)?.unnoticed;
}

/**
 * Whether a creature that keeps still goes unnoticed by another, in plain sight as it may be, that one having noticed
 * it by nothing it did either.
 */
function passesUnnoticed(battle: Battle, fighter: Fighter, other: Fighter, duller: number): boolean {
  const takes = stillnessOf(other);
  if (takes === undefined || other.noticedBy?.includes(fighter.id)) return false;
  return takes === 'always' || passivePerceptionOf(battle, fighter, 'sight', other) - duller < takes;
}

/**
 * Whether a creature finds out one who goes unseen, being sharper than the other is quiet (see `passivePerceptionOf`),
 * by what it sees or by a keener sense of its than that; `duller` so much less so. Nobody hides from those of its own
 * side, nor from one that feels it stir in a web (see `feelsInWeb`) or through the ground (see `feelsStir`), or knows
 * where it is (see `isKnownTo`). One that keeps still by its nature need not hide to go unnoticed (see `stillnessOf`),
 * and by the older rules is not felt through the ground for it either.
 */
export function findsOut(battle: Battle, fighter: Fighter, other: Fighter, duller = 0): boolean {
  const { hidden } = other;
  if (hidden === undefined && stillnessOf(other) === undefined) return true;
  if (other.side === fighter.side || isTrackedBy(battle, other, fighter) || isKnownTo(battle, fighter, other))
    return true;
  const isFelt = feelsStir(battle, fighter, other);
  if (isFelt && battle.edition === '5.2.1') return true;
  if (passesUnnoticed(battle, fighter, other, duller)) return false;
  if (hidden === undefined || isFelt || feelsInWeb(battle, fighter, other)) return true;
  const gives = (by: Sensed): boolean => by !== 'hearing' || hears(battle, fighter, other);
  const keen = UNSEEN_BY.filter((by) => noticesWell(battle, fighter, by) && gives(by));
  const by: readonly Sensed[] = ['sight', ...keen];
  const noticed = Math.max(...by.map((one) => passivePerceptionOf(battle, fighter, one, other))) - duller;
  return outdoesQuiet(battle, noticed, hidden);
}

/** Whether a creature always knows where another is, by what it laid on that one (see `BoonGiven.tracked`). */
function isTrackedBy(battle: Battle, other: Fighter, fighter: Fighter): boolean {
  return other.effects.some(
    ({ name, boon, from: by }) => boon?.tracked && by === fighter.id && !isUnfound(battle, other, { by, name })
  );
}

/**
 * Whether a creature can see another, for the light, for what hides it, and for what is between: a
 * spell that heavily obscures where it lies hides whoever is in it from anybody, and anybody in it from
 * whoever is not, as it does what is past it, unless it is felt for rather than seen. Magical darkness does so too
 * where no spell's light shines into it, but to truesight and to those who see in it so far (see `Spell.dark`,
 * `darkSight`).
 */
export function canSee(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  return !other.gone && seesEitherWay(battle, fighter, other, other);
}

/** Whether a creature sees a place, for a thing there it would strike, as a section of a wall. */
export function canSeeAt(battle: Battle, fighter: Fighter, spot: Footing): boolean {
  return seesEitherWay(battle, fighter, spot);
}

/**
 * Whether a creature sees what it strikes at, a place or another creature there: by the eyes of its own alone where
 * those are blinded, whatever it perceives through somebody else, and otherwise as it sees anything.
 */
export function seesToStrike(battle: Battle, fighter: Fighter, place: Footing, other?: Fighter): boolean {
  if (other?.gone) return false;
  const looks = hasCondition(fighter, 'blinded') ? seesAt : seesEitherWay;
  return looks(battle, fighter, place, other);
}

/** Whether a creature sees something itself, or through whoever or whatever else it perceives by (see `alsoAs`). */
function seesEitherWay(battle: Battle, fighter: Fighter, place: Footing, other?: Fighter): boolean {
  if (seesAt(battle, fighter, place, other)) return true;
  if (other && isUnwatched(battle, other, fighter)) return false;
  return alsoAs(battle, fighter).some((lender) => seesAt(battle, lender, place, other));
}

/** How far one sees off the ethereal plane, in feet, and by the older rules on it as well. */
const SEEN_FROM_ETHEREAL = 60;

/**
 * How many feet off a creature sees something at most for the planes they are on: off the ethereal plane not far, and
 * onto it only by what lets it see there, but for what shows itself off it (see `BoonGiven.seesEthereal`).
 */
function seesAcross({ edition }: Battle, looker: Fighter, spot: Footing, other?: Fighter): number {
  const isAcross = isEthereal(looker) !== isEthereal(spot);
  if (isEthereal(looker)) return isAcross || edition === '5.1' ? SEEN_FROM_ETHEREAL : Infinity;
  if (!isAcross || (other && hasBoon(other, 'seenOffEthereal'))) return Infinity;
  const by = boonsOf(looker).map(({ seesEthereal = 0 }) => (seesEthereal === true ? Infinity : seesEthereal));
  return Math.max(0, sensesOf(looker).truesight ?? 0, ...by);
}

/** Somebody or something as it is on the ground, on whichever plane that is, but for what is inside of a creature. */
function onGround<T extends Footing>(one: T): T {
  return isEthereal(one) ? { ...one, within: undefined } : one;
}

/** A creature as it looks about and is looked at: on the ground, where it is inside of one clear all through. */
function seenThrough(fighter: Fighter): Fighter {
  return swallowedOn(fighter)?.swallowed.clear ? { ...fighter, within: undefined } : fighter;
}

/**
 * Whether a creature sees a place, past what stops sight, in the light there or by its senses; and another creature
 * there, which may be hidden from it, where it is a creature it looks at. Nothing sees what is inside of itself, unless
 * that is clear all through. From one plane to another nothing is felt for, but only seen, as far as that goes (see
 * `seesAcross`); and on the ethereal plane there is neither light nor dark.
 */
function seesAt(battle: Battle, looker: Fighter, place: Footing, other?: Fighter): boolean {
  const [from, to] = [seenThrough(looker), other ? seenThrough(other) : place];
  if (other === looker) return true;
  if (to.within === looker.id || (other && looksAwayFrom(looker, other, 'unseen'))) return false;
  const isAcross = isEthereal(from) !== isEthereal(to);
  const [fighter, spot] = isAcross ? [onGround(from), onGround(to)] : [from, to];
  const feet = feetBetween(battle.ground.grid, fighter, spot);
  if (feet > seesAcross(battle, from, to, other)) return false;
  const senses = sensesOf(fighter);
  if (!hasSight(battle.ground, fighter, spot) || isHiddenByDome(battle, fighter, spot)) return false;
  if (sanctumBetween(battle, 'sight', fighter, spot)) return false;
  if (!isAcross && feet <= (senses.blindsight || -1)) return true;
  if (senses.blindBeyond || hasCondition(fighter, 'blinded')) return false;
  if (isObscuredBetween(battle, fighter, spot)) return false;
  if (feet <= (senses.truesight ?? -1)) return true;
  if (isDarkBetween(battle, fighter, spot) && feet > (senses.darkSight || -1)) return false;
  if (
    other &&
    hasCondition(other, 'invisible') &&
    !hasBoon(other, 'outlined') &&
    !seesUnseen(battle, fighter, other, feet)
  )
    return false;
  if (other && !findsOut(battle, fighter, other)) return false;
  if (isEthereal(fighter) || isLit(battle, spot)) return true;
  return feet <= Math.max(senses.darkvision || -1, senses.darkSight || -1);
}

/**
 * Whether somebody sees what appears where it stands, as a pattern of colours: with eyes that see there, and not by
 * what it feels or hears alone, as those have who are blind beyond it, whom nothing blinds.
 */
export function seesAbout(battle: Battle, one: Fighter): boolean {
  const { conditionImmune, senses = {} } = one.creature;
  const eyeless = senses.blindBeyond || (conditionImmune?.includes('blinded') && senses.blindsight !== undefined);
  return !eyeless && !hasCondition(one, 'blinded') && canSeeAt(battle, one, one);
}

/** Whether a creature has its eyes off another, for what that comes to (see `avertEyes`). */
export function looksAwayFrom({ effects }: Fighter, { id }: Fighter, how: LooksAway): boolean {
  return effects.some(({ averts, from }) => averts === how && from === id);
}

/**
 * Whether being invisible hides one from a creature no more than anybody else: see `tracked` and `seesInvisible`, and,
 * where that is the work of spells of illusion or of transmutation alone, `trueForms`.
 */
function seesUnseen(battle: Battle, fighter: Fighter, other: Fighter, feet: number): boolean {
  const within = boonsOf(fighter).map(({ seesInvisible = -1 }) => (seesInvisible === true ? Infinity : seesInvisible));
  if (isTrackedBy(battle, other, fighter) || feet <= Math.max(-1, ...within) || isRevealed(battle, other)) return true;
  return feet <= (sensesOf(fighter).trueForms ?? -1) && isVeiledBySpells(battle, other);
}

/** The schools of the magic that hides what one truly looks like. */
const VEILING: readonly string[] = ['illusion', 'transmutation'];

/** Whether nothing keeps a creature out of sight but spells of {@link VEILING}. */
function isVeiledBySpells(battle: Battle, { effects }: Fighter): boolean {
  const veils = effects.filter(
    ({ condition, boon }) => condition === 'invisible' || boon?.conditions?.includes('invisible') === true
  );
  return veils.length > 0 && veils.every(({ name }) => VEILING.includes(battle.spellOf(name)?.school ?? ''));
}

/**
 * Whether a creature sees another as that truly looks: anybody does one that looks like nobody else (see
 * `BoonGiven.disguised`), and one that is disguised only those do that have seen through that, and those that do from
 * where they are, by truesight or as a witch does.
 */
export function seesTrueForm(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  if (!other.effects.some((one) => one.boon?.disguised && !one.madeOut?.includes(fighter.id))) return true;
  const { truesight = 0, trueForms = 0 } = sensesOf(fighter);
  const feet = feetBetween(battle.ground.grid, fighter, other);
  return feet <= Math.max(truesight, trueForms) && canSee(battle, fighter, other);
}

/**
 * Whether a place is hard to make out for a creature, it being lightly obscured: something that obscures it so lies on
 * it, or on the way to it, or so much rain or snow falls, or it is in dim light, which to one with darkvision is as bright as any, though the dark is
 * dim to it. It is not to one that feels for what is there, nor to one that sees in the dark as in the light.
 */
export function isDimTo(battle: Battle, fighter: Fighter, spot: Footing): boolean {
  const feet = feetBetween(battle.ground.grid, fighter, spot);
  const { blindsight = 0, truesight = 0, darkSight = 0, darkvision = 0 } = sensesOf(fighter);
  if (feet <= blindsight) return false;
  if (isPouring(battle) || isObscuredBetween(battle, fighter, spot, 'light')) return true;
  if (feet <= Math.max(truesight, darkSight) || isBright(battle, spot)) return false;
  return feet > darkvision || !isLit(battle, spot);
}

/**
 * Whether a spell that obscures where it lies, so much, stands on either of two creatures, or between them, as the image
 * of something does that the one looking takes for real (see `Spell.illusory`).
 */
function isObscuredBetween(
  battle: Battle,
  fighter: Fighter,
  other: Footing,
  how: NonNullable<Spell['obscures']> = 'heavy'
): boolean {
  if (battle.standing.length < 1) return false;
  const fog = new Set<number>();
  for (const standing of battle.standing) {
    const spell = spellLeft(battle.spellOf, standing);
    const isImage = spell?.illusory === 'image' && how === 'heavy' && !seesThrough(standing, fighter);
    if (!spell || spell.double || !(isImage || spell.obscures === how)) continue;
    if (spell.clearToCaster && standing.from === fighter.id) continue;
    if (spell.clearToSide && fighterOf(battle, standing.from)?.side === fighter.side) continue;
    const cells = standing.cells ? openCells(battle, standing) : cellsAlong(battle, spell, standing);
    for (const cell of cells) fog.add(cell);
  }
  return screenedBy(battle.ground.grid, fighter, other, fog);
}

/** The cells an area that goes about with its caster lies on, as that one stands now. */
function cellsAlong(battle: Battle, { area, stays }: Spell, { from }: StandingSpell): readonly number[] {
  const source = fighterOf(battle, from);
  return stays?.as === 'zone' && area && source
    ? cellsOfArea(battle.ground, { ...area, spell: true }, source, source.at)
    : [];
}

/**
 * Where what lies on a creature comes from, for it to be afraid of or to flee: the place it comes from, where it is one
 * (see `EffectOn.spot`), or whoever brought it, unless that one is out of the fight.
 */
export function comesFrom(battle: Battle, { spot, from }: EffectOn): Footing | undefined {
  if (spot !== undefined) return { at: spot, span: 1 };
  const source = fighterOf(battle, from);
  return source?.gone ? undefined : source;
}

/** Whether something frightens a creature that it can see, and nothing about it keeps it from being frightened now. */
export function isCowed(battle: Battle, fighter: Fighter): boolean {
  const cows = fighter.effects.some((one) => {
    if (!laysCondition(one, 'frightened')) return false;
    if (one.spot !== undefined) return hasSight(battle.ground, fighter, { at: one.spot, span: 1 });
    const spirit = sentAlong(battle, one);
    if (spirit && hasSight(battle.ground, fighter, spirit)) return true;
    const source = fighterOf(battle, one.from);
    return !source || (isUp(source) && hasSight(battle.ground, fighter, source));
  });
  return cows && !boonsAbout(battle, fighter).some(({ proofAgainst }) => proofAgainst?.includes('frightened'));
}

/**
 * The boons a creature is under as it stands among the others: those it is under by itself (see `boonsOf`), what a
 * trait gives it for the company it keeps (see `TraitCounts`), what those of its side near it lend it, by a trait of
 * theirs or by what lies on them (see `Lent`), and what its mount gives whoever is on it (see `giftsToRider`).
 */
export function boonsAbout(battle: Battle, fighter: Fighter): BoonGiven[] {
  const about: BoonGiven[] = [];
  for (const { boon, counts } of traitBoonsOf(fighter.creature)) {
    if (typeof counts === 'object' && seesFriend(battle, fighter, counts.sees)) about.push(boon);
    if (counts === 'dim' && !isInBrightLight(battle, fighter)) about.push(boon);
  }
  for (const other of battle.fighters) {
    if (other === fighter || !isUp(other)) continue;
    if (other.side === fighter.side) {
      for (const trait of traitBoonsOf(other.creature)) {
        if (isLent(battle, other, fighter, trait.lends) && traitCounts(other, trait)) about.push(trait.boon);
      }
    }
    for (const { boon } of other.effects) if (boon && isLent(battle, other, fighter, boon.lends)) about.push(boon);
  }
  const mount = mountOf(battle, fighter);
  if (mount && isUp(mount)) about.push(...giftsToRider(mount.creature).map(({ boon }) => boon));
  const own = boonsOf(fighter);
  return about.length === 0 ? own : [...own, ...about];
}

/**
 * Whether one is within what comes forth from another, so many feet about them: by the newer rules that is an area, which
 * goes round no wall.
 */
export function isInEmanation({ edition, ground }: Battle, from: Footing, one: Footing, feet: number): boolean {
  if (feetBetween(ground.grid, from, one) > feet) return false;
  return edition === '5.1' || from === one || hasLine(ground, from, one);
}

/** Whether what one creature has is given to another as well, where that stands: to those of its side, or it picked. */
function isLent(battle: Battle, other: Fighter, fighter: Fighter, lends: Lent | undefined): boolean {
  if (!lends || (lends.to !== undefined && lends.to !== fighter.creature.id)) return false;
  if (lends.only ? !lends.only.includes(fighter.id) : other.side !== fighter.side) return false;
  if (lends.hears)
    return feetBetween(battle.ground.grid, other, fighter) <= lends.feet && hears(battle, fighter, other);
  return isInEmanation(battle, other, fighter, lends.feet);
}

/** Whether a creature sees somebody of its side within so many feet of it. */
function seesFriend(battle: Battle, fighter: Fighter, feet: number): boolean {
  return friendsOf(battle, fighter).some(
    (friend) => feetBetween(battle.ground.grid, fighter, friend) <= feet && canSee(battle, fighter, friend)
  );
}

/**
 * Whether one creature may not turn on another, being charmed by it, and nothing about it keeps it from being charmed
 * now.
 */
export function isCharmedBy(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  if (!fighter.effects.some((one) => one.condition === 'charmed' && one.from === other.id)) return false;
  return !boonsAbout(battle, fighter).some(({ proofAgainst }) => proofAgainst?.includes('charmed'));
}

/**
 * Settles what effects that are over leave a creature with: what they had added to the most hit points it has is taken
 * back and the temporary ones they lent it go, where neither was as they were laid aside (see `layAsideStilled`), and
 * what they took of them that lasts no longer given back (see `Wasting.tillOver`), or what it was too exhausted to have
 * (see `halveWorn`), and it is inured to what they come from, where that says so.
 */
export function settleOver(fighter: Fighter, over: readonly EffectOn[]): void {
  for (const one of over) {
    const { boon, name, from, inures, stilled, shielded } = one;
    fighter.maxHp -= stilled ? 0 : (boon?.hp ?? 0);
    if (shielded !== undefined && !stilled && fighter.tempHp <= shielded) fighter.tempHp = 0;
    giveBackMost(fighter, (one) => one.till === 'over' && one.name === name && one.from === from);
    if (inures) inure(fighter, name, inures);
  }
  if (isLessWorn(fighter)) giveBackMost(fighter, ({ till }) => till === 'worn');
  if (over.some(({ boon }) => boon?.melded) && isUnderground(fighter)) fighter.within = undefined;
  if (over.some(({ boon }) => boon?.seems)) fighter.creature = withSeeming(fighter.creature, fighter.effects);
  fighter.hp = Math.min(fighter.hp, fighter.maxHp);
}

/** How many hit points were taken of the most a creature has. */
export function sappedOf({ sapped = [] }: Fighter): number {
  return sapped.reduce((sum, { amount }) => sum + amount, 0);
}

/**
 * Gives a creature back some of what was taken of its most hit points, those it has left as they are; answers how much.
 */
export function giveBackMost(fighter: Fighter, which: (one: Sapped) => boolean): number {
  const before = sappedOf(fighter);
  const left = (fighter.sapped ?? []).filter((one) => !which(one));
  fighter.sapped = left.length > 0 ? left : undefined;
  const back = before - sappedOf(fighter);
  fighter.maxHp += back;
  return back;
}

/** What an effect lies on somebody under alone (see `EffectOn.while`). */
export function tieOf({ while: under, until }: EffectOn): Under | undefined {
  return under ?? (until === 'grapple' ? 'grappled' : undefined);
}

/** Whether some effects have in them a condition by a name from somebody, or that one fastened on whom they are on. */
export function bears(
  effects: readonly EffectOn[],
  { name, from }: Pick<EffectOn, 'name' | 'from'>,
  under: Under
): boolean {
  return effects.some((one) => {
    if (one.name !== name || one.from !== from) return false;
    if (under === 'ailing') return one.ails !== undefined;
    return under === 'clung' ? isClung(one) : one.condition === under;
  });
}

/**
 * Some effects with those that end as they do: what lies on one only while under a condition that is over with them.
 */
function withTied(all: readonly EffectOn[], over: readonly EffectOn[]): readonly EffectOn[] {
  const left = all.filter((one) => !over.includes(one));
  const loosened = left.filter((one) => {
    const under = tieOf(one);
    return under !== undefined && !bears(left, one, under);
  });
  return loosened.length === 0 ? over : withTied(all, [...over, ...loosened]);
}

/**
 * Ends effects on a creature, and what lies on it only under them (see `EffectOn.while`), telling of the ones that
 * mattered: what is laid aside ends untold, nobody being under it. With a frenzy over it is a level more exhausted, with
 * what hastened it over it is worn out (see `windDown`), and what nothing keeps off it any more is back on it.
 */
export function dropEffects(fighter: Fighter, which: (effect: EffectOn) => boolean): Beat[] {
  dropAside(fighter, which);
  const chosen = fighter.effects.filter(which);
  if (chosen.length === 0) return [];
  const dropped = withTied(fighter.effects, chosen);
  const over = [...takeOff(fighter, dropped, true), ...tireOut(fighter, dropped), ...windDown(fighter, dropped)];
  return [...over, ...comeBack(fighter)];
}

/** Ends what is on a creature only till it regains any hit points, as it does (see `BoonGiven.tillMended`). */
export function dropMended(fighter: Fighter): Beat[] {
  return dropEffects(fighter, ({ boon }) => boon?.tillMended === true);
}

/** Ends some of what is laid aside on a creature, with what lies on it only under that. */
function dropAside(fighter: Fighter, which: (effect: EffectOn) => boolean): void {
  if (!fighter.suspended?.some(which)) return;
  const over = withTied(fighter.suspended, fighter.suspended.filter(which));
  keepAside(
    fighter,
    fighter.suspended.filter((one) => !over.includes(one))
  );
  settleOver(fighter, over);
}

function keepAside(fighter: Fighter, aside: EffectOn[]): void {
  fighter.suspended = aside.length > 0 ? aside : undefined;
}

/** Has a creature whose frenzy is over a level more exhausted for each that is. */
function tireOut(fighter: Fighter, over: readonly EffectOn[]): Beat[] {
  return over.flatMap(({ name, boon }): Beat[] => {
    if (!boon?.rage?.frenzied) return [];
    fighter.effects.push({ name, from: fighter.id, condition: 'exhaustion' });
    return [
      { is: 'condition', who: fighter.id, name, condition: 'exhaustion', on: true, level: exhaustionOf(fighter) },
    ];
  });
}

/**
 * Lays aside what brought a creature under some conditions, and what lies on it only under those, for as long as
 * something keeps it from them (see `BoonGiven.suspends`); and whatever madness is on it where that is so as well.
 */
export function layAside(fighter: Fighter, conditions: readonly ConditionName[], isMadToo = false): Beat[] {
  const chosen = fighter.effects.filter(
    ({ condition, mad }) =>
      (condition !== undefined && conditions.includes(condition)) || (isMadToo && mad !== undefined)
  );
  const aside = withTied(fighter.effects, chosen);
  const beats = takeOff(fighter, aside, false);
  keepAside(fighter, [...(fighter.suspended ?? []), ...aside]);
  return beats;
}

/**
 * Has the diseases on whoever has something that keeps them from doing anything to them (see `BoonGiven.stillsIll`) lie
 * there and do nothing, those they took hit points for given back meanwhile; and do so again once that is over.
 */
export function settleHale(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) => {
    const isHale = boonsOf(one).some(({ stillsIll }) => stillsIll);
    const isIll = ({ ails }: EffectOn): boolean => ails === 'disease';
    if (!isHale) return one.suspended?.some(isIll) ? comeBack(one) : [];
    const chosen = one.effects.filter(isIll);
    if (chosen.length < 1) return [];
    const aside = withTied(one.effects, chosen);
    const beats = takeOff(one, aside, false);
    keepAside(one, [...(one.suspended ?? []), ...aside]);
    return beats;
  });
}

/**
 * Lays aside what of the magic on a creature is not laid aside so already, and what lies on it only under that, for as
 * long as it is where all magic is stilled (see `Fighter.stilled`): what they add to the most hit points it has with
 * them, what is left of the temporary ones they lent it, and the shape one of them keeps it in, to be taken on again.
 */
export function layAsideStilled(fighter: Fighter, isMagic: (one: EffectOn) => boolean): Beat[] {
  const chosen = fighter.effects.filter(isMagic);
  if (chosen.length === 0) return [];
  const aside = withTied(fighter.effects, chosen);
  for (const one of aside) if (one.shapes) one.shape = fighter.form;
  const beats = takeOff(fighter, aside, false);
  for (const one of aside) {
    one.stilled = true;
    fighter.maxHp -= one.boon?.hp ?? 0;
    if (one.shielded === undefined || fighter.tempHp > one.shielded) continue;
    one.shielded = fighter.tempHp;
    fighter.tempHp = 0;
  }
  fighter.hp = Math.min(fighter.hp, fighter.maxHp);
  keepAside(fighter, [...(fighter.suspended ?? []), ...aside]);
  return beats;
}

/**
 * Has what was laid aside on a creature where all magic is stilled back on it, but for what something else keeps off
 * it.
 */
export function wakeStilled(fighter: Fighter): Beat[] {
  for (const one of fighter.suspended ?? []) {
    if (!one.stilled) continue;
    delete one.stilled;
    fighter.maxHp += one.boon?.hp ?? 0;
    fighter.tempHp = Math.max(fighter.tempHp, one.shielded ?? 0);
  }
  return comeBack(fighter);
}

/** Has what is laid aside on a creature back on it where nothing keeps it from the condition of that any more. */
function comeBack(fighter: Fighter): Beat[] {
  const { suspended } = fighter;
  if (!suspended) return [];
  const isKeptOff = ({ condition, stilled, mad, ails }: EffectOn): boolean =>
    stilled === true ||
    (ails === 'disease' && boonsOf(fighter).some(({ stillsIll }) => stillsIll)) ||
    (mad !== undefined && boonsOf(fighter).some(({ stillsMad }) => stillsMad)) ||
    (condition !== undefined && boonsOf(fighter).some(({ proofAgainst }) => proofAgainst?.includes(condition)));
  const stays = withTied(suspended, suspended.filter(isKeptOff));
  const back = suspended.filter((one) => !stays.includes(one));
  const had = new Set(conditionsOf(fighter));
  keepAside(fighter, [...stays]);
  fighter.effects.push(...back);
  return back.flatMap(({ name, condition, wild }): Beat[] => {
    if (wild) return turnWild(fighter, name);
    if (!condition || had.has(condition)) return [];
    had.add(condition);
    return [{ is: 'condition', who: fighter.id, name, condition, on: true }];
  });
}

/**
 * Takes some effects off a creature, for good or not, telling of the ones that mattered. A condition another effect
 * still brings is not told of as gone.
 */
function takeOff(fighter: Fighter, dropped: readonly EffectOn[], isOver: boolean): Beat[] {
  fighter.effects = fighter.effects.filter((one) => !dropped.includes(one));
  if (isOver) settleOver(fighter, dropped);
  const beats: Beat[] = [];
  const shaped = dropped.find((one) => one.shapes);
  if (shaped && !fighter.effects.some((one) => one.shapes)) beats.push(...unshape(fighter, shaped.name));
  const bound = dropped.find((one) => one.binds);
  if (bound && !fighter.effects.some((one) => one.binds))
    beats.push(
      ...(bound.loosens ? turnAgainst(fighter) : bound.fades && isUp(fighter) ? fade(fighter, bound) : vanish(fighter))
    );
  beats.push(...shrinkBack(fighter, dropped), ...floatDown(fighter, dropped));
  const isLed = ({ sways, wild }: EffectOn): boolean => sways === true || wild === true;
  const swayed = dropped.find(isLed);
  if (swayed && fighter.home !== undefined && !fighter.effects.some(isLed)) {
    fighter.side = fighter.home;
    fighter.home = undefined;
    const turned = swayed.boon?.turnsInto ? { turned: true as const } : {};
    if (swayed.wild) beats.push({ is: 'berserk', who: fighter.id, on: false });
    else if (!swayed.rides) beats.push({ is: 'sway', who: fighter.id, by: swayed.from, on: false, ...turned });
  }
  const told = new Set<string>();
  for (const one of dropped) {
    const gone = [...(one.condition ? [one.condition] : []), ...(one.boon?.conditions ?? [])];
    for (const condition of gone) {
      if (told.has(condition) || hasCondition(fighter, condition)) continue;
      told.add(condition);
      beats.push({ is: 'condition', who: fighter.id, name: one.name, condition, on: false });
    }
    if (gone.length === 0 && one.boon && !told.has(one.name)) {
      told.add(one.name);
      beats.push({ is: 'boon', who: fighter.id, name: one.name, ...ailmentOf(one), on: false });
    }
    if (one.festers && !one.while && !one.condition) {
      const clings = isClung(one) ? { clings: true as const } : {};
      beats.push({ is: 'festers', who: fighter.id, name: one.name, ...clings, on: false });
    }
  }
  return beats;
}

/** Has one that magic held up in the air float down to the ground as that ends, but for what else holds it up there. */
function floatDown(fighter: Fighter, dropped: readonly EffectOn[]): Beat[] {
  const isHeld = ({ holdsUp, boon }: EffectOn): boolean => holdsUp === true || boon?.lofted !== undefined;
  if (!dropped.some(({ boon }) => boon?.lofted) || !fighter.up || fighter.effects.some(isHeld)) return [];
  fighter.up = undefined;
  return [{ is: 'rise', who: fighter.id, up: 0 }];
}

/** Whether something laid on somebody is a curse or a disease, and which, for a beat to tell. */
export function ailmentOf({ ails }: Pick<EffectOn, 'ails'>): Pick<EffectOn, 'ails'> {
  return ails ? { ails } : {};
}

/**
 * Whether what lies on somebody lasts on past the fight it came in: what has time left, what lasts till a rest or till
 * it is cured, exhaustion, what binds one called up to its spell or keeps one in another shape, and what took some off
 * a score. What is counted by turns alone, or till one breaks loose or gets up, does not; nor does what keeps one out
 * of the fight or up off the ground, nor a rage that goes on only while one fights.
 */
function outlasts(effect: EffectOn): boolean {
  const { name, binds, shapes, lowers, until, turns, condition, holdsUp, boon } = effect;
  if (effect.jarred || binds || shapes || lowers || condition === 'exhaustion' || isAwayForGood(effect)) return true;
  if (until === 'cured' || until === 'shortRest' || until === 'longRest') return true;
  return turns !== undefined && turns > 0 && name !== GONE && !holdsUp && !boon?.rage?.kept;
}

/**
 * Takes off a creature what does not outlast the fight it came in, and what lies on it only under that, and has it out
 * of any other.
 */
export function dropFought(fighter: Fighter): void {
  if (isInside(fighter) || isUnderground(fighter)) fighter.within = undefined;
  fighter.diedOn = undefined;
  dropEffects(fighter, (one) => tieOf(one) === undefined && !outlasts(one));
}

/** Everything that lies on a creature, what is laid aside for now among it (see `BoonGiven.suspends`). */
export function allOn({ effects, suspended = [] }: Fighter): readonly EffectOn[] {
  return [...effects, ...suspended];
}

/** Has one who concentrates on a spell that lies on none of some any more, nor stands anywhere, do so no longer. */
export function loosenHold(fighter: Fighter, on: readonly Fighter[], standing: readonly StandingSpell[]): void {
  if (fighter.chant) return;
  if (fighter.poised?.use?.released || standing.some((one) => one.held && one.from === fighter.id)) return;
  if (!on.some((each) => allOn(each).some((one) => one.held && one.from === fighter.id))) fighter.holding = undefined;
}

/**
 * Gives a creature its own shape back, where it is in another: its true one, where it has several (see `OwnShapes`).
 */
export function unshape(fighter: Fighter, name: string): Beat[] {
  if (!fighter.form) return [];
  const { id: who, unshaped: own } = fighter;
  if (own) {
    fighter.creature = inOwnShape(own);
    fighter.span = CELLS_OF_SIZE[own.size];
  }
  fighter.form = undefined;
  fighter.unshaped = undefined;
  fighter.shift = undefined;
  fighter.unshifted = own?.shifts ? own : undefined;
  fighter.hp = Math.min(fighter.hp, fighter.maxHp);
  const back: Beat = { is: 'shape', who, name, into: null };
  return own?.shifts ? [back, { is: 'changes', who, into: TRUE_SHAPE, span: fighter.span, quiet: true }] : [back];
}

/** Has one who was called up be there for so many turns more as what called it has ended, before it is gone. */
function fade(fighter: Fighter, { name, from, fades = 0 }: EffectOn): Beat[] {
  fighter.effects.push({ name, from, binds: true, turns: fades, isFading: true });
  return [{ is: 'fades', who: fighter.id, name, turns: fades }];
}

/** Takes one who was called up out of the world for good, as what called it ends or it drops. */
export function vanish(fighter: Fighter): Beat[] {
  if (fighter.dead) return [];
  fighter.hp = 0;
  fighter.dead = true;
  fighter.effects = [];
  if (!fighter.madeOf) return [{ is: 'vanish', who: fighter.id }];
  const { kind, harm = 0 } = fighter.madeOf;
  return [{ is: 'vanish', who: fighter.id, leaves: { harm, ...(isBrokenBy(kind, harm) ? { isBroken: true } : {}) } }];
}

/** Has one that was called up be under nobody any more, and against whoever called it and those of that one's side. */
export function turnAgainst(fighter: Fighter): Beat[] {
  if (fighter.dead) return [];
  const isOfParty = homeOf(fighter) === 'party';
  if (fighter.home === undefined) fighter.side = isOfParty ? 'foes' : 'party';
  else fighter.home = isOfParty ? 'foes' : 'party';
  fighter.calledBy = undefined;
  fighter.follows = undefined;
  return [{ is: 'turnOn', who: fighter.id }];
}

/**
 * Turns those a creature called up that do not go as its concentration is broken against its side: they stay as long as
 * they would have, under nobody, and nobody sends them away.
 */
function turnLoose(battle: Battle, fighter: Fighter): Beat[] {
  const beats: Beat[] = [];
  for (const other of battle.fighters) {
    const bound = other.effects.find((one) => one.binds && one.turnsOn && one.held && one.from === fighter.id);
    if (!bound || other.dead) continue;
    const { turnsOn: _turnsOn, held: _held, ...stays } = bound;
    other.effects = other.effects.map((one) => (one === bound ? { ...stays, from: other.id } : one));
    beats.push(...turnAgainst(other));
  }
  return beats;
}

/** Ends what a creature was holding by concentrating, wherever it lies. */
export function stopHolding(battle: Battle, fighter: Fighter): Beat[] {
  const spell = fighter.holding;
  if (!spell) return [];
  fighter.holding = undefined;
  fighter.chant = undefined;
  if (fighter.poised?.use?.released) fighter.poised = undefined;
  const beats: Beat[] = [{ is: 'lose', who: fighter.id, spell }, ...turnLoose(battle, fighter)];
  beats.push(...dropStanding(battle, (one) => !(one.held && one.from === fighter.id)));
  for (const other of battle.fighters) {
    beats.push(...dropEffects(other, (one) => one.held === true && one.from === fighter.id));
    beats.push(...bringBack(battle, other));
  }
  return beats;
}

/**
 * Ends what a creature keeps up only as long as it is up and about, as it is incapacitated or dies: the spell it
 * concentrates on, its hold on others, what it brought on others for as long as it is (see `EffectOn.whileUp`), and its
 * rage, or only as it is unconscious where that alone ends it (see `Raging.endsUnder`).
 */
export function stopActing(battle: Battle, fighter: Fighter): Beat[] {
  const lasts = ({ spell, from }: StandingSpell): boolean =>
    from !== fighter.id || battle.spellOf(spell)?.whileUp !== true;
  const beats = [...stopHolding(battle, fighter), ...letGo(battle, fighter), ...dropStanding(battle, lasts)];
  const endsIt = ({ endsUnder }: Raging): boolean =>
    endsUnder === 'incapacitated' || hasCondition(fighter, 'unconscious');
  beats.push(...dropEffects(fighter, ({ boon }) => boon?.rage !== undefined && endsIt(boon.rage)));
  if (hasCondition(fighter, 'unconscious')) {
    beats.push(...dropEffects(fighter, ({ boon, whileAwake }) => boon?.whileAwake === true || whileAwake === true));
  }
  for (const other of battle.fighters) {
    beats.push(...dropEffects(other, (one) => one.whileUp === true && one.from === fighter.id));
  }
  return beats;
}

/**
 * Has a fighter taken out of the fight come back into it, once nothing keeps it out any more: where it left, or at the
 * nearest space nobody stands in.
 */
export function bringBack(battle: Battle, fighter: Fighter): Beat[] {
  if (!fighter.gone || fighter.effects.some((one) => one.name === GONE)) return [];
  fighter.gone = undefined;
  return [{ is: 'back', who: fighter.id }, ...settleBack(battle, fighter)];
}

/** The name of the effect that keeps a creature out of the world. */
export const GONE = 'gone';

/**
 * Whether an effect keeps the one it is on out of the world for good, as being sent off to another plane does: not till
 * a spell or some time is over, a way out is found, or a body it is in, or a container, is left.
 */
export function isAwayForGood(one: EffectOn): boolean {
  const { name, until, turns, held, wayOut, riding, jarred } = one;
  return name === GONE && until === undefined && turns === undefined && !held && !wayOut && !riding && !jarred;
}

/** Has one sent off to another plane for good come back all the same, by a spell or as whoever runs the room has it. */
export function recall(battle: Battle, fighter: Fighter): Beat[] {
  if (!fighter.effects.some(isAwayForGood)) return [];
  return [...dropEffects(fighter, isAwayForGood), ...bringBack(battle, fighter)];
}

/** The name of the effect that takes a turn away. */
export const LOSES_TURN = 'loses turn';

/** Has a creature neither act nor go anywhere for the rest of its turn. */
export function forfeitTurn(fighter: Fighter): void {
  fighter.spent = { ...fighter.spent, action: true, bonus: true, feet: 10000 };
}

/**
 * Whether a creature was taken by surprise and is not over it, as one caught so by the earlier rules is till its first
 * turn ends.
 */
export function isSurprised({ id, effects }: Fighter): boolean {
  return effects.some(({ name, from }) => name === LOSES_TURN && from === id);
}

/**
 * Lets go of whatever a creature has hold of, once it can no longer hold on, in the shape it is in or at all, or they
 * are parted, as by force that shuts in one of them, and of whom it is fastened on, once it is dead or gone or they are
 * parted.
 */
export function letGo(battle: Battle, holder: Fighter): Beat[] {
  const beats: Beat[] = [];
  for (const other of battle.fighters) {
    const isApart = !isUnshut(battle.ground, holder, other);
    const isParted =
      other.dead || other.gone || isApart || feetBetween(battle.ground.grid, holder, other) > FEET_A_CELL;
    if (!isUp(holder) || isParted) beats.push(...dropEffects(other, (one) => isClungBy(one, holder)));
    const away = feetBetween(battle.ground.grid, holder, other);
    const isLost = (one: EffectOn): boolean =>
      one.condition === 'grappled' &&
      one.from === holder.id &&
      (!canAct(holder) || isApart || away > holdReachOf(holder, one) || !mayHoldAs(holder, one));
    if (other.effects.some(isLost)) beats.push(...dropEffects(other, isLost));
  }
  return beats;
}

function deedOf({ actions = [], bonus = [], legendary = [] }: Creature, name: string): CreatureAction | undefined {
  return [...actions, ...bonus, ...legendary].find((one) => one.name === name);
}

/** Whether a creature has what it took hold of another by in the shape of its own it is in now: nothing, as mist. */
function mayHoldAs(holder: Fighter, { name }: EffectOn): boolean {
  return !isIdleShape(holder) && isOfShape(deedOf(holder.creature, name) ?? {}, shiftOf(holder));
}

/**
 * How far off one held may be for the hold on it to last: as far as what took hold of it reaches, and for a hold that
 * is none of what its holder does, as a hand is, five feet, or as far as its holder strikes where magic holds it.
 */
export function holdReachOf({ creature }: Fighter, { name, magic }: EffectOn): number {
  const { actions = [] } = creature;
  const by = deedOf(creature, name);
  if (by?.kind === 'attack') return by.reach ?? FEET_A_CELL;
  if (by?.kind === 'save') return Math.max(FEET_A_CELL, by.range ?? 0);
  if (!magic && !by) return FEET_A_CELL;
  return Math.max(FEET_A_CELL, ...actions.map((one) => (one.kind === 'attack' ? (one.reach ?? 0) : 0)));
}
