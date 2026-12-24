import { skillOf } from '@axe/domain/rules5e/ability-checks';
import { cutDamage } from '@axe/domain/rules5e/after-test';
import { decide, PASS } from '@axe/domain/rules5e/asking';
import { hedgedOff } from '@axe/domain/rules5e/barriers';
import type {
  Battle,
  Beat,
  EffectOn,
  Fighter,
  HeldAgainst,
  MadeOf,
  RollShown,
  Sapped,
} from '@axe/domain/rules5e/battle';
import {
  boonsOf,
  catchesIn,
  fighterOf,
  friendsOf,
  hasBoon,
  headsLeft,
  homeOf,
  isBloodied,
  isDown,
  isStillCreature,
  isTagged,
  isUndying,
  isUp,
  othersAbout,
  traitBoonsOf,
  traitCounts,
} from '@axe/domain/rules5e/battle';
import {
  cellsOfArea,
  FEET_A_CELL,
  feetBetween,
  type Footing,
  footprintOf,
  gaitOn,
  GROUND,
  groundIs,
  hasRoom,
  mayBeCarried,
  pitOf,
  reachesUpTo,
  spaceAt,
  spaceOf,
  type Spot,
  UNDERGROUND,
} from '@axe/domain/rules5e/battle-ground';
import {
  againstWhatLies,
  DEATH_SAVE_DC,
  hasFriendBeside,
  isStruckWell,
  meetsSpellOf,
  rollDeathSave,
  rollSave,
  rollToHold,
  type SaveAgainst,
  savedBy,
} from '@axe/domain/rules5e/battle-rolls';
import { calmDown, goCrazed } from '@axe/domain/rules5e/berserk';
import { endAsDown } from '@axe/domain/rules5e/bonds';
import { bindToServe } from '@axe/domain/rules5e/bound-to-serve';
import { bracedBy } from '@axe/domain/rules5e/bracing';
import { brokenWithCalled } from '@axe/domain/rules5e/broken-with-called';
import { exposeBeside, igniteTies } from '@axe/domain/rules5e/burning-webs';
import { calmed, stirUp } from '@axe/domain/rules5e/calming';
import { headroomOf } from '@axe/domain/rules5e/ceilings';
import { revert } from '@axe/domain/rules5e/changing';
import { bringAlong } from '@axe/domain/rules5e/clinging';
import { isShutToGift, isUnread } from '@axe/domain/rules5e/closed-minds';
import {
  ailmentOf,
  bears,
  boonsAbout,
  checkBonusOf,
  dropEffects,
  dropMended,
  endSaved,
  GONE,
  haltIn,
  hasCondition,
  inure,
  isChained,
  isOutOfBreath,
  isProofAgainst,
  layAside,
  letGo,
  LOSES_TURN,
  scoreOf,
  stopActing,
  stopHolding,
  traitOf,
  vanish,
} from '@axe/domain/rules5e/conditions';
import { corrodeOne } from '@axe/domain/rules5e/corroding';
import { endCured } from '@axe/domain/rules5e/curing';
import { endDodging } from '@axe/domain/rules5e/dodging';
import { disarm, dropHeld } from '@axe/domain/rules5e/dropped-weapons';
import { endure } from '@axe/domain/rules5e/enduring';
import { grantResistance } from '@axe/domain/rules5e/familiar-wards';
import { oneAfterAnother } from '@axe/domain/rules5e/favored-foes';
import { asHardAs, festerNow } from '@axe/domain/rules5e/festering';
import { isNoLarger, mayHold } from '@axe/domain/rules5e/fit-for';
import { moverOf } from '@axe/domain/rules5e/gait';
import { strikesTwoHanded, strikesWithOne } from '@axe/domain/rules5e/grappling';
import { broughtOn, conditionsBrought, isGraveFor } from '@axe/domain/rules5e/grave-saves';
import { growUp } from '@axe/domain/rules5e/growing';
import { bearsWith } from '@axe/domain/rules5e/guardian-bond';
import { thingToLayBy } from '@axe/domain/rules5e/had-things';
import { heat, smart } from '@axe/domain/rules5e/heated';
import { flareUp } from '@axe/domain/rules5e/helm-gems';
import { washWithHolyWater } from '@axe/domain/rules5e/holy-water';
import { isUnderwater, outOfWater } from '@axe/domain/rules5e/immersion';
import type { Imprisonment } from '@axe/domain/rules5e/imprisoning';
import { inspiring, throwFor } from '@axe/domain/rules5e/inspired-dice';
import { SOUL_FEET } from '@axe/domain/rules5e/jar-bodies';
import { healableTo } from '@axe/domain/rules5e/kept-wounds';
import { countsAsOneOf, withSeeming } from '@axe/domain/rules5e/kin';
import { isOutCold } from '@axe/domain/rules5e/knocked-out';
import { OUT_COLD, sparesLife } from '@axe/domain/rules5e/knocking-out';
import { type Lessened, shrugOff, wardAgainst } from '@axe/domain/rules5e/lessening';
import { heldAloft, loft } from '@axe/domain/rules5e/levitating';
import { TO_DUST, WALKING_TREE } from '@axe/domain/rules5e/loose-objects';
import { handIdOf } from '@axe/domain/rules5e/made-hands';
import { goMad, maddenedTo } from '@axe/domain/rules5e/madness';
import { backInJar, goHome, hostOf, jarOf, leaveHost, MAGIC_JAR, takeBody } from '@axe/domain/rules5e/magic-jar';
import { escapeAsMist, harmEscaped, recoverFromEscape } from '@axe/domain/rules5e/misty-escape';
import { mostThrown } from '@axe/domain/rules5e/overchannel';
import { isOfShape } from '@axe/domain/rules5e/own-shapes';
import { endPactAtDeath } from '@axe/domain/rules5e/pact-bond';
import { placedFor } from '@axe/domain/rules5e/phantasm-places';
import { askPhantasms, phantasmsOf } from '@axe/domain/rules5e/phantasms';
import { kindPicked } from '@axe/domain/rules5e/picked-kinds';
import { endPossession, possess, reachedWithin, throughBody } from '@axe/domain/rules5e/possessing';
import { harmOnAverage, raisedAgainst } from '@axe/domain/rules5e/protective-fields';
import { fightsOn } from '@axe/domain/rules5e/raging';
import { isRisenDead } from '@axe/domain/rules5e/remains';
import { ROUNDS_A_DAY } from '@axe/domain/rules5e/rounds';
import type {
  Ability,
  Ailing,
  BoonGiven,
  ConditionGiven,
  Creature,
  CreatureTrait,
  DamageKind,
  DamageRoll,
  EffectEnd,
  Festering,
  HitEffect,
  SaveAction,
  SaveAsked,
  SaveHold,
  Spell,
  SpellRay,
  Struck,
  Veiled,
} from '@axe/domain/rules5e/rules-data';
import { CREATURE_SIZES, STEEL } from '@axe/domain/rules5e/rules-data';
import {
  averageBurst,
  averageOf,
  averageOfBetter,
  averageOfLows,
  burstOf,
  type DiceThrown,
  Draw,
  highestOf,
  type LowsAs,
  raiseLows,
  rollDice,
  rollDie,
  thrownOf,
} from '@axe/domain/rules5e/rules-dice';
import { turnByCurse } from '@axe/domain/rules5e/shapes';
import { sicken } from '@axe/domain/rules5e/sickening';
import { noteReturn, noteWaking, returnsItself } from '@axe/domain/rules5e/slain-rise';
import { burn, fallIn, pitUnder, type Snare } from '@axe/domain/rules5e/snares';
import { isUnmoved, type SpellBearing } from '@axe/domain/rules5e/spell-proof';
import { keptOff } from '@axe/domain/rules5e/spell-turning';
import { capture } from '@axe/domain/rules5e/spells-in-things';
import { splitApart } from '@axe/domain/rules5e/splitting';
import { spreadMark } from '@axe/domain/rules5e/spreading-mark';
import { settleDying } from '@axe/domain/rules5e/stable';
import { driveStake } from '@axe/domain/rules5e/staking';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { swallow } from '@axe/domain/rules5e/swallowing';
import { leaveUnled, takeSide } from '@axe/domain/rules5e/swaying';
import { amountTaken, shareTaken, type Taken, takenAs, takingInTurn } from '@axe/domain/rules5e/taken';
import { shield } from '@axe/domain/rules5e/temp-hp';
import { isUnbound, isUnboundBy } from '@axe/domain/rules5e/unbound';
import { endByDoing } from '@axe/domain/rules5e/unmasking';
import { exhaustionOf, halveWorn, isWornToDeath } from '@axe/domain/rules5e/weariness';
import { isAtHomeInWebs } from '@axe/domain/rules5e/webs';
import { windBars } from '@axe/domain/rules5e/wind-walls';
import { rouseRings } from '@axe/domain/rules5e/worn-settle';
import { givesIn, yielded } from '@axe/domain/rules5e/yielding';

/** So much damage of one kind. */
export interface DamagePart {
  type: DamageKind;
  amount: number;
  /** The dice it was rolled on, where it was. */
  thrown?: DiceThrown;
  /** Whether being under water has nobody take the less of it (see `DamageRoll.scalds`). */
  scalds?: true;
  /** Whether it feeds whoever deals it (see `DamageRoll.feeds`). */
  feeds?: DamageRoll['feeds'];
}

/** Where harm comes from. */
export interface HarmFrom {
  by?: string;
  name: string;
  crit?: boolean;
  /** Whether it is struck with magic, which wounds what plain steel does not. */
  magical?: boolean;
  /** Whether no magic deals it, for all it comes as magic does: the breath of a dragon and the sting of a venom. */
  mundane?: boolean;
  /** What an attack deals it with, where one does: what is proof against attacks alone takes other harm in full. */
  struck?: Struck;
  /** Whether it is of sunlight, which harms one that is but mist as much as ever (see `BoonGiven.wisp`). */
  sunlit?: boolean;
  /**
   * The damage it comes as one with, held against already to keep holding a spell: what it adds to that damage is held
   * against with the same save, against the difficulty of the two together, and no other (see `StruckHit.held`).
   */
  joins?: HeldAgainst;
  /**
   * Whether it is hit points lost, and no damage: nothing resists it, nothing soaks it up, and no spell is lost by it.
   */
  loss?: boolean;
  /** Whether nothing one resists, or is immune to, makes less of it. */
  unresisted?: true;
  /** Whether whoever it is dealt was granted resistance against it, by the reaction of another. */
  withstood?: true;
  /** Whether it is as much as another was dealt, whatever the one it is dealt resists (see `BoonGiven.bond`). */
  asDealt?: boolean;
  /** Whether it is all of them at once, which by the older rules a death warded off does not keep one from. */
  drops?: boolean;
  /** Whether the one it is dealt has rolled again what being wronged asks of it for what deals it already. */
  asked?: boolean;
  /** How many hit points it leaves whoever it is dealt at the least (see `HitEffect.sparing`). */
  least?: number;
  /** Whether it leaves nothing but dust of one it brings to none (see `HitEffect.dusts`). */
  dusts?: true;
}

/** The name of the effect that lays a fallen adventurer out. */
export const FALLEN = 'fallen';

/** The fight damage is dealt in, and who deals it, where somebody does. */
export interface DealtIn {
  battle: Battle;
  by?: Fighter;
  /** Whether it is of sunlight (see `HarmFrom.sunlit`), and whether no magic deals it (see `HarmFrom.mundane`). */
  sunlit?: boolean;
  mundane?: boolean;
  /** What an attack deals it with (see `HarmFrom.struck`). */
  struck?: Struck;
}

/** The fight harm is dealt in and what counts of it there, by where it comes from. */
export function dealtIn(battle: Battle, from: Pick<HarmFrom, 'by' | 'sunlit' | 'mundane' | 'struck'>): DealtIn {
  const { by, sunlit, mundane, struck } = from;
  return { battle, by: by === undefined ? undefined : fighterOf(battle, by), sunlit, mundane, struck };
}

/** Whether the hide of a creature is proof against an attack made without magic, of a kind of damage (see `hide`). */
function shrugsOff({ hide }: Creature, type: DamageKind, { metal }: Struck): boolean {
  if (hide?.of && !hide.of.includes(type)) return false;
  return hide?.but === undefined || hide.but !== metal;
}

/** Whether a creature takes twice as much of a kind of damage for whose weapon deals it (see `Creature.weakTo`). */
function isWeakToWeapon({ creature }: Fighter, type: DamageKind, magical: boolean, dealt?: DealtIn): boolean {
  const { weakTo } = creature;
  if (weakTo?.type !== type || dealt?.struck?.by !== 'weapon' || !dealt.by) return false;
  if (weakTo.wielded === 'byBlessed') return dealt.by.effects.some(({ name }) => name === 'bless');
  return magical && /\bgood\b/.test(dealt.by.creature.alignment ?? '');
}

/**
 * The share a creature takes of a kind of damage: all as it comes, half of it, none of it, or twice it (see
 * {@link howTaken}).
 */
export function takesAs(target: Fighter, type: DamageKind, magical: boolean, dealt?: DealtIn): 1 | 0.5 | 0 | 2 {
  return shareTaken(howTaken(target, type, magical, dealt));
}

/**
 * How a creature takes a kind of damage: whether it is halved, or doubled, or both, or does nothing. Where it is told
 * in what fight it is dealt, what counts there alone, as by how light it is, does too, and so does what has no
 * resistance stand in the way of whoever deals it (see `'unresisted'`), or of what that is struck with (see
 * `AttackAction.through`).
 */
export function howTaken(target: Fighter, type: DamageKind, magical: boolean, dealt?: DealtIn): Taken {
  const { immune, resists, vulnerable, withstands } = target.creature;
  const boons = dealt ? boonsAbout(dealt.battle, target) : boonsOf(target);
  const isUnresisted = STEEL.includes(type) && dealt?.by !== undefined && traitOf(dealt.by, 'unresisted') !== undefined;
  const ignores = isUnresisted || dealt?.struck?.through === type;
  const isPlain = !magical || dealt?.mundane === true;
  const struck = dealt?.struck;
  const plain = !magical && struck !== undefined && STEEL.includes(type) && shrugsOff(target.creature, type, struck);
  const isOfWorth = struck !== undefined && struck.by !== 'spell' && (magical || struck.metal === 'silvered');
  if (immune?.includes(type) || absorberOf(target, type) || (plain && immune?.includes('nonmagical'))) return NONE;
  if (boons.some((boon) => boon.immune?.includes(type) || (isPlain && boon.immunePlain))) return NONE;
  const thin = dealt?.sunlit ? undefined : boons.find(({ wisp }) => wisp)?.wisp;
  if (thin === 'mundane' && isPlain) return NONE;
  const twice =
    vulnerable?.includes(type) === true ||
    boons.some((boon) => boon.vulnerable || boon.vulnerableTo?.includes(type)) ||
    isWeakToWeapon(target, type, magical, dealt);
  const half =
    !ignores &&
    (resists?.includes(type) ||
      (!isOfWorth && withstands?.includes(type)) ||
      (plain && resists?.includes('nonmagical')) ||
      thin === 'half' ||
      (isPlain && boons.some((boon) => boon.resistsPlain)) ||
      (struck?.far !== undefined && boons.some((boon) => holdsOffShots(boon, struck))) ||
      (isPlain && STEEL.includes(type) && boons.some((boon) => boon.resistsSteel)) ||
      hasCondition(target, 'petrified') ||
      boons.some((boon) => boon.resists?.includes(type) || boon.resistsOneOf?.[0] === type));
  return { half, twice };
}

/**
 * How much of some damage comes through to a creature that takes each kind of it as it does (see {@link howTaken}).
 */
export function comesThrough(battle: Battle, target: Fighter, parts: readonly DamagePart[], from: HarmFrom): number {
  const dealt = dealtIn(battle, from);
  const take = takingInTurn();
  return parts.reduce((sum, one) => sum + take(partTaken(target, one, from, dealt), one.type, one.amount), 0);
}

/** How a creature takes a part of some damage (see {@link howTaken}), one that scalds as if it were in no water. */
function partTaken(
  target: Fighter,
  { type, scalds }: DamagePart,
  { magical = false }: Pick<HarmFrom, 'magical'>,
  dealt: DealtIn
): Taken {
  return howTaken(scalds ? outOfWater(target) : target, type, magical, dealt);
}

/** Whether what a boon keeps off half of is what a weapon struck from afar deals (see `BoonGiven.resistsShots`). */
function holdsOffShots({ resistsShots }: BoonGiven, { by, far }: Struck): boolean {
  if (resistsShots === undefined || by === 'spell') return false;
  return resistsShots === 'afar' || far === 'shot';
}

/** Damage that does no harm at all. */
const NONE: Taken = { none: true };

/** What of a creature is found out by each way of reading what it feels (see `HitEffect.reads`). */
const FEELINGS: Readonly<Record<NonNullable<HitEffect['reads']>, readonly Veiled[]>> = {
  feelings: ['feelings'],
  alignment: ['feelings', 'alignment'],
};

/** What of a creature has a kind of damage give it hit points back instead (see `CreatureTrait.absorbs`). */
function absorberOf({ creature }: Fighter, type: DamageKind): CreatureTrait | undefined {
  return creature.traits?.find(({ absorbs }) => absorbs === type);
}

/** The kind of damage to deal out of several, the one the target takes worst. */
export function kindFor(
  target: Fighter,
  type: DamageRoll['type'],
  first: DamageKind,
  magical: boolean,
  dealt?: DealtIn
): DamageKind {
  if (type === 'same') return first;
  if (!Array.isArray(type)) return type;
  const share = (one: DamageKind): number => takesAs(target, one, magical, dealt);
  return type.reduce((best, one) => (share(one) > share(best) ? one : best));
}

/**
 * Deals damage to a creature, or has it lose hit points (see `HarmFrom.loss`), and everything that follows from it. One
 * that shares what it is dealt with somebody (see `EffectOn.shares`) takes but half of it, and that one as much. Fire
 * it is dealt sets alight the webs it is in (see `exposeBeside`).
 */
export function hurt(battle: Battle, target: Fighter, parts: DamagePart[], from: HarmFrom, draw: Draw): Beat[] {
  const warded = wardAgainst(battle, target, parts, from);
  const spared = shrugOff(battle, target, parts, from, draw);
  const dulled = dullHarm(battle, target, spared.parts, from, draw);
  const lit = from.loss ? [] : exposeBeside(battle, target, parts, from.name);
  const total = from.loss ? 0 : dulled.parts.reduce((sum, { amount }) => sum + amount, 0);
  const granted = grantResistance(battle, target, { ...from, total });
  const harmed = hurtAsIs(battle, target, dulled.parts, granted.length > 0 ? { ...from, withstood: true } : from, draw);
  const dealer = fighterOf(battle, from.by ?? '');
  const isDealt = !from.loss && harmed.some((beat) => beat.is === 'hurt' && beat.amount > 0);
  return [
    ...warded,
    ...spared.beats,
    ...dulled.beats,
    ...granted,
    ...harmed,
    ...burnOil(battle, target, harmed, draw),
    ...(dealer && isDealt ? endByDoing(dealer, 'harms') : []),
    ...feltAlong(battle, target, harmed, from, draw),
    ...lit,
  ];
}

/** What the oil on a creature burns it for, by both books. */
const OIL_FIRE = 5;

/** Burns the oil off a creature that has been dealt fire, which that burns for more, once (see `BoonGiven.oiled`). */
function burnOil(battle: Battle, target: Fighter, harmed: readonly Beat[], draw: Draw): Beat[] {
  const isBurnt = harmed.some(
    (beat) =>
      beat.is === 'hurt' && beat.who === target.id && beat.parts.some((one) => one.type === 'fire' && one.amount > 0)
  );
  const oil = isBurnt && isUp(target) ? target.effects.find(({ boon }) => boon?.oiled) : undefined;
  if (!oil) return [];
  const gone = dropEffects(target, (one) => one === oil);
  const from = { name: oil.name, by: oil.from, mundane: true };
  return [...gone, ...deal(battle, target, [{ type: 'fire', amount: OIL_FIRE }], from, draw)];
}

/**
 * Deals those bonded to a creature by what they gave it as much damage as it was dealt (see `BoonGiven.bond`), which
 * nothing they resist takes any off.
 */
function feltAlong(battle: Battle, target: Fighter, harmed: readonly Beat[], from: HarmFrom, draw: Draw): Beat[] {
  if (from.loss) return [];
  const [own] = harmed.flatMap((beat) => (beat.is === 'hurt' && beat.who === target.id ? [beat] : []));
  if (!own || own.amount <= 0) return [];
  return target.effects
    .filter(({ boon }) => boon?.bond !== undefined)
    .flatMap(({ name, from: by }) => {
      const giver = fighterOf(battle, by);
      return giver ? deal(battle, giver, own.parts, { name, asDealt: true }, draw) : [];
    });
}

/**
 * What is dealt a creature, less what everything on it or worn by it takes off that, each by its own measure (see
 * `BoonGiven.dulls`), and the telling of that.
 */
function dullHarm(
  battle: Battle,
  target: Fighter,
  parts: DamagePart[],
  { loss }: HarmFrom,
  draw: Draw
): { parts: DamagePart[]; beats: Beat[] } {
  if (loss || target.dead || target.gone) return { parts, beats: [] };
  const worn = traitBoonsOf(target.creature).filter((one) => traitCounts(target, one));
  const beats: Beat[] = [];
  let left = parts;
  for (const { name, boon } of [...worn, ...target.effects]) {
    const dulls = boon?.dulls;
    if (!dulls || (!dulls.each && target.spent.dulled)) continue;
    if (!left.some(({ type, amount }) => type === dulls.kind && amount > 0)) continue;
    if (!dulls.each) target.spent.dulled = true;
    const less = lessenedBy(battle, target, left, { name, dulls }, draw);
    left = less.parts;
    beats.push(...less.beats);
  }
  return { parts: left, beats };
}

/** What is dealt a creature less the dice one thing takes off it, off the kind that is of before any other. */
function lessenedBy(
  battle: Battle,
  target: Fighter,
  parts: DamagePart[],
  { name, dulls }: { readonly name: string; readonly dulls: NonNullable<BoonGiven['dulls']> },
  draw: Draw
): { parts: DamagePart[]; beats: Beat[] } {
  const beats: Beat[] = [];
  const { total, sides, faces, plus } = throwFor(battle, target, dulls.dice, name, draw, tellOf(beats));
  let off = total;
  const later = ({ type }: DamagePart): number => (type === dulls.kind ? 0 : 1);
  const left = new Map(parts.map((part) => [part, part.amount]));
  for (const part of [...parts].sort((a, b) => later(a) - later(b))) {
    const less = Math.min(part.amount, off);
    off -= less;
    left.set(part, part.amount - less);
  }
  return {
    parts: parts.map((part) => ({ ...part, amount: left.get(part) ?? 0 })),
    beats: [...beats, { is: 'dulled', who: target.id, name, by: total - off, thrown: [{ sides, faces, plus }] }],
  };
}

/** Whoever bears half of what a creature is dealt, and what that half is where it is not whole (see `bearerOf`). */
interface Bearer {
  readonly one: Fighter;
  /** What has it do so, where that is not what deals the damage. */
  readonly name?: string;
  /** Whether it is dealt all the creature is not, the odd one with it, and not as much as that is dealt. */
  readonly isRest: boolean;
}

/**
 * Whoever takes half of what is dealt a creature in its place: one it is on (see `EffectOn.shares`), which by the older
 * rules is dealt the other half, and by the newer as much as the creature is; or a guardian (see `bearsWith`).
 */
function bearerOf(battle: Battle, target: Fighter): Bearer | undefined {
  const sharing = (one: EffectOn): boolean => one.shares === true && one.from === target.id;
  const one = battle.fighters.find((each) => each !== target && !each.dead && !each.gone && each.effects.some(sharing));
  if (one) return { one, isRest: battle.edition === '5.1' };
  const bound = bearsWith(battle, target);
  return bound && { one: bound.guardian, name: bound.name, isRest: true };
}

/** Deals damage to a creature that did what it may about that (see `wardAgainst`). */
function hurtAsIs(battle: Battle, target: Fighter, parts: DamagePart[], from: HarmFrom, draw: Draw): Beat[] {
  const bearer = from.loss ? undefined : bearerOf(battle, target);
  if (!bearer) return deal(battle, target, parts, from, draw);
  const { one, name = from.name, isRest } = bearer;
  const borne: DamagePart[] = [];
  const beats = deal(battle, target, parts, from, draw, { borne, isRest });
  const { by, magical } = from;
  return borne.length === 0 ? beats : [...beats, ...deal(battle, one, borne, { by, name, magical }, draw)];
}

/**
 * Deals a creature what is meant for it alone: half of it, where another bears half, putting what that one is dealt
 * into `borne` (see `Bearer`).
 */
function deal(
  battle: Battle,
  target: Fighter,
  parts: DamagePart[],
  from: HarmFrom,
  draw: Draw,
  halves?: { readonly borne: DamagePart[]; readonly isRest: boolean }
): Beat[] {
  if (target.dead || target.gone) return [];
  const shown: Extract<Beat, { is: 'hurt' }>['parts'] = [];
  const before = harmedSoFar(target);
  let sum = 0;
  let whole = 0;
  const dealer = dealtIn(battle, from);
  const take = takingInTurn();
  for (const part of parts) {
    const { type, amount, feeds } = part;
    const own = from.loss || from.asDealt ? {} : partTaken(target, part, from, dealer);
    const how = from.unresisted ? { twice: own.twice } : from.withstood ? { ...own, half: true } : own;
    const full = take(how, type, amount);
    whole += full;
    const dealt = (halves ? Math.floor(whole / 2) : whole) - sum;
    const borne = halves?.isRest ? full - dealt : dealt;
    sum += dealt;
    if (borne > 0) halves?.borne.push({ type, amount: borne });
    const note = takenAs(how);
    shown.push({ type, amount: dealt, ...(note ? { as: note } : {}), ...(feeds ? { feeds } : {}) });
    if (dealt > 0 && !from.loss) noteHarm(target, type, dealt);
  }
  const soaked = from.loss ? 0 : Math.min(target.tempHp, sum);
  target.tempHp -= soaked;
  const wasDown = isDown(target) || target.escaped !== undefined;
  const { hp: had } = target;
  const shape = target.form?.hp === undefined ? undefined : target.form;
  const spare = from.least === undefined ? Infinity : Math.max(0, (shape?.hp ?? had) - from.least);
  const through = Math.min(sum - soaked, spare);
  const isFelled = !wasDown && through > 0 && through >= (shape?.hp ?? target.hp);
  const worn = Math.min(shape?.hp ?? 0, through);
  const felling = { sum, past: through - worn - target.hp, loss: from.loss };
  const { left: firm, beats: enduring } = isFelled ? endure(battle, target, felling, draw) : { beats: [] };
  if (shape) shape.hp = firm ?? (shape.hp ?? 0) - worn;
  const dealt = shape && (firm !== undefined || shape.thing) ? 0 : through - worn;
  const over = dealt - target.hp;
  const isWarded = !(from.drops && battle.edition === '5.1');
  const ward =
    isWarded && firm === undefined && !wasDown && dealt > 0 && over >= 0
      ? target.effects.find((one) => one.boon?.wardsDeath)
      : undefined;
  target.hp = ward ? 1 : firm !== undefined && !shape ? firm : Math.max(0, target.hp - dealt);
  const beats: Beat[] = [
    {
      is: 'hurt',
      who: target.id,
      ...(from.by ? { by: from.by } : {}),
      name: from.name,
      amount: sum,
      parts: shown,
      hp: target.hp,
      tempHp: target.tempHp,
      ...thrownOf(...parts.map(({ thrown }) => thrown)),
      ...(from.loss ? { loss: true as const } : {}),
    },
  ];
  if (!from.loss) beats.push(...drinkIn(battle, target, parts));
  const splits = { kinds: from.loss ? [] : parts.map(({ type }) => type), had };
  if (sum <= 0) return [...beats, ...splitApart(battle, target, splits, draw)];
  if (!from.loss) fightsOn(battle, target, 'hurt');
  beats.push(...enduring);
  if (ward) beats.push(...dropEffects(target, (one) => one === ward));
  target.spent.struck = true;
  const isWornOut = target.form?.hp !== undefined && target.form.hp <= 0;
  if (isWornOut || target.tempHp <= 0)
    beats.push(...dropEffects(target, ({ shapes, endsBare }) => shapes === true && (isWornOut || endsBare === true)));
  if (!from.loss) beats.push(...dropEffects(target, (one) => one.until === 'hurt'));
  const harmer = from.loss ? undefined : fighterOf(battle, from.by ?? '');
  if (harmer?.within === target.id) target.churned = (target.churned ?? 0) + sum;
  if (harmer) beats.push(...wrong(battle, target, harmer, ['harmed', 'wronged'], from.name));
  if (!from.loss) beats.push(...stirUp(battle, target, 'harm'));
  if (target.escaped) return [...beats, ...harmEscaped(battle, target, { ...from, amount: sum }, draw)];
  if (wasDown && (from.loss || isUndying(target))) return beats;
  if (wasDown) return [...beats, ...failDying(battle, target, from.crit ? 2 : 1, over >= target.maxHp, draw)];
  if (target.hp <= 0) {
    if (battle.edition !== '5.1' && sparesLife(battle, target, from.by, from.name)) {
      return [...beats, ...knockOut(battle, target, from)];
    }
    const past = from.loss ? 0 : over;
    return [...beats, ...fedBy(battle, target, from), ...fall(battle, target, past, shown, from, draw)];
  }
  beats.push(...splitApart(battle, target, splits, draw));
  if (from.loss) return beats;
  beats.push(...loseHead(battle, target, before, draw));
  if (target.dead) return beats;
  beats.push(...changedByHarm(battle, target, shown, draw));
  for (const { name, from: by } of target.effects.filter(({ boon }) => boon?.reels)) {
    beats.push(...bring(battle, target, { is: 'stunned', until: 'targetEnd' }, { name, by }));
  }
  if (harmer && !from.asked) beats.push(...saveAsWronged(battle, target, harmer, draw));
  if (harmer) beats.push(...goCrazed(battle, target, harmer, draw));
  beats.push(...saveAsHurt(battle, target, from.by, draw));
  if (target.holding && !holdsFirmly(target)) {
    const dc = dcToHold(battle, sum + (from.joins?.sum ?? 0));
    const rolled = from.joins?.roll;
    const save = rolled
      ? heldWith(target, target.holding, dc, rolled)
      : rollToHold(battle, target, target.holding, dc, from.by, draw);
    beats.push(save.beat);
    if (!save.made) beats.push(...stopHolding(battle, target));
  }
  return beats;
}

/** How hard it is to go on concentrating as some damage is taken: no harder than 30 by the newer rules alone. */
export function dcToHold({ edition }: Pick<Battle, 'edition'>, harm: number): number {
  return Math.min(edition === '5.1' ? Infinity : 30, Math.max(10, Math.floor(harm / 2)));
}

/** Whether no damage breaks the concentration of a creature on what it holds (see `SpellKnown.steady`). */
function holdsFirmly({ creature: { actions }, holding }: Fighter): boolean {
  return (actions ?? []).some(
    (one) => one.kind === 'spells' && one.spells.some(({ spell, steady }) => steady && spell === holding)
  );
}

/** Notes damage of a kind dealt to a creature: for its next turn, for the turn it is, and for its heads. */
function noteHarm(target: Fighter, type: DamageKind, amount: number): void {
  (target.hurtBy ??= []).push(type);
  target.harmed = { ...target.harmed, [type]: (target.harmed?.[type] ?? 0) + amount };
  const { creature } = target;
  const headed = creature.traits?.find(({ heads }) => heads);
  if (!headed?.stoppedBy?.includes(type)) return;
  target.heads = { of: creature.id, left: headsLeft(target), lost: headsLost(target), stopped: true };
}

/** How much damage of any kind was dealt to a creature in this turn. */
function harmedSoFar({ harmed = {} }: Fighter): number {
  return Object.values(harmed).reduce((sum, amount) => sum + amount, 0);
}

/** How many heads of a creature have died since its last turn ended. */
export function headsLost({ creature, heads }: Fighter): number {
  return heads?.of === creature.id ? heads.lost : 0;
}

/**
 * Has a creature of several heads lose one, where the damage dealt to it in this turn has come to as much as one dies
 * of, having been less `before`: with its last, it dies.
 */
function loseHead(battle: Battle, target: Fighter, before: number, draw: Draw): Beat[] {
  const heads = target.creature.traits?.find((one) => one.heads)?.heads;
  if (!heads || before >= heads.falls || harmedSoFar(target) < heads.falls) return [];
  return dropHead(battle, target, headsLeft(target), draw);
}

/** Has a creature with so many heads lose one of them, which it dies of where that was its last. */
export function dropHead(battle: Battle, target: Fighter, many: number, draw: Draw): Beat[] {
  const { creature, heads: had } = target;
  const left = many - 1;
  const stopped = had?.of === creature.id && had.stopped ? { stopped: true } : {};
  target.heads = { of: creature.id, left, lost: headsLost(target) + 1, ...stopped };
  const beats: Beat[] = [{ is: 'headLost', who: target.id, count: 1, left }];
  return left > 0 ? beats : [...beats, ...die(battle, target, draw)];
}

/** Gives a creature back what it was dealt of the kinds of damage it lives on (see `CreatureTrait.absorbs`). */
function drinkIn(battle: Battle, target: Fighter, parts: readonly DamagePart[]): Beat[] {
  return parts.flatMap(({ type, amount }) => {
    const drinks = absorberOf(target, type);
    const isWhole = (target.form?.hp ?? target.hp) >= (target.form?.maxHp ?? target.maxHp);
    return drinks && target.hp > 0 && !isWhole ? heal(battle, target, amount, drinks.name, target.id) : [];
  });
}

/** Gives a creature what taking damage of some kinds does to it (see `CreatureTrait.whenHurtBy`). */
function changedByHarm(
  battle: Battle,
  target: Fighter,
  dealt: readonly { type: DamageKind; amount: number }[],
  draw: Draw
): Beat[] {
  return (target.creature.traits ?? []).flatMap(({ name, whenHurtBy }) => {
    if (!whenHurtBy || !dealt.some(({ type, amount }) => type === whenHurtBy.kind && amount > 0)) return [];
    return grant(battle, target, whenHurtBy.gives, { name, by: target.id }, draw);
  });
}

/** A save to keep holding a spell made with a roll made already, against a difficulty it was not made against. */
function heldWith(target: Fighter, name: string, dc: number, roll: RollShown): { beat: Beat; made: boolean } {
  const made = roll.total >= dc;
  return { beat: { is: 'save', who: target.id, name, ability: 'con', dc, roll, made }, made };
}

/**
 * The temporary hit points gained for a foe brought down, by who did it where its calling gives it any, and by those
 * near by who have some of what others do so (see `CreatureTrait.feedsNear`).
 */
function fedBy(battle: Battle, target: Fighter, { by }: HarmFrom): Beat[] {
  if (!battle.fighters.some(({ id }) => id === by)) return [];
  return battle.fighters.flatMap((one) => {
    const { heals = 0, feedsNear = 0, name = '' } = traitOf(one, 'feedsOnKill') ?? {};
    if (heals <= 0 || one.dead || one.gone || one.side === target.side) return [];
    return one.id === by || feetBetween(battle.ground.grid, one, target) <= feedsNear
      ? shield(battle, one, heals, { name })
      : [];
  });
}

/**
 * What was a thing before magic put life into it, with so much harm more than it had life for: a tree is no worse for
 * that, and nothing is left of either that is turned to dust.
 */
function wornBeyond(made: MadeOf, over: number, { dusts }: HarmFrom): MadeOf {
  if (dusts) return { ...made, harm: TO_DUST };
  return over > 0 && made.kind !== WALKING_TREE ? { ...made, harm: (made.harm ?? 0) + over } : made;
}

/** Has one that has no hit points left fall, or die of it, or become what a curse on it makes of it then. */
function fall(battle: Battle, target: Fighter, over: number, parts: DamagePart[], from: HarmFrom, draw: Draw): Beat[] {
  const freed = endPossession(battle, target);
  if (freed.length > 0) return [...freed, ...fall(battle, target, over, parts, from, draw)];
  const turned = turnByCurse(battle, target);
  if (turned) return turned;
  const undone = endAsDown(battle, target);
  if (undone.length > 0) return [...undone, ...fall(battle, target, over, parts, from, draw)];
  if (
    traitOf(target, 'undeadFortitude') &&
    !from.loss &&
    !from.crit &&
    !parts.some((part) => part.type === 'radiant')
  ) {
    const sum = parts.reduce((all, part) => all + part.amount, 0);
    const save = rollSave(battle, target, 'con', 5 + sum, { name: 'Undead Fortitude', by: from.by }, draw);
    if (save.made) {
      target.hp = 1;
      return [save.beat, { is: 'heal', who: target.id, name: 'Undead Fortitude', amount: 1, hp: 1 }];
    }
    const isHeldBack = battle.edition === '5.1' && sparesLife(battle, target, from.by, from.name);
    return [save.beat, ...(isHeldBack ? layLow(battle, target, from.by) : die(battle, target, draw))];
  }
  const escaping = escapeAsMist(battle, target, draw);
  if (escaping) return escaping;
  if (battle.edition === '5.1' && !target.called && sparesLife(battle, target, from.by, from.name)) {
    return layLow(battle, target, from.by);
  }
  const isDone = homeOf(target) === 'foes' || target.called !== undefined || over >= target.maxHp;
  if (target.madeOf) target.madeOf = wornBeyond(target.madeOf, over, from);
  if (isDone && !isUndying(target)) return die(battle, target, draw);
  return layLow(battle, target);
}

/**
 * Has one with no hit points left lie there: dying, or, where whoever struck it down held the blow back, steady and in
 * no danger of it.
 */
function layLow(battle: Battle, target: Fighter, sparedBy?: string): Beat[] {
  const isSpared = sparedBy !== undefined;
  const beats: Beat[] = [
    isSpared ? { is: 'knockedOut', who: target.id, by: sparedBy, hp: 0 } : { is: 'down', who: target.id },
  ];
  target.saved = isSpared ? undefined : 0;
  target.failed = isSpared ? undefined : 0;
  target.steady = isSpared || undefined;
  target.hidden = undefined;
  target.effects.push({ name: FALLEN, from: target.id, condition: 'unconscious' });
  if (!hasCondition(target, 'prone')) target.effects.push({ name: 'prone', from: target.id, condition: 'prone' });
  endDodging(battle, target);
  return [...beats, ...dropHeld(battle, target), ...stopActing(battle, target)];
}

/**
 * Has one that would have no hit points left be knocked out with one, by the newer rules: unconscious for the short
 * rest it begins with that, unless it has hit points back or somebody sees to it before (see `mend`, `giveAid`).
 */
function knockOut(battle: Battle, target: Fighter, { by = target.id }: HarmFrom): Beat[] {
  target.hp = 1;
  const { name, given } = OUT_COLD;
  return [{ is: 'knockedOut', who: target.id, by, hp: 1 }, ...bring(battle, target, given, { name, by })];
}

function failDying(battle: Battle, target: Fighter, times: number, outright: boolean, draw: Draw): Beat[] {
  target.steady = undefined;
  target.failed = (target.failed ?? 0) + times;
  const failed = Math.min(3, target.failed);
  const beats: Beat[] = [{ is: 'deathSave', who: target.id, saved: target.saved ?? 0, failed, made: false }];
  if (failed < 3 && !outright) return beats;
  return [...beats, ...dieDown(battle, target, draw)];
}

/** Has one who lay dying die of it, or lose the body it is in where that is another’s (see `loseBody`). */
function dieDown(battle: Battle, target: Fighter, draw: Draw): Beat[] {
  const lost = loseBody(battle, target, draw);
  if (lost) return lost;
  target.dead = true;
  target.diedOn = battle.round;
  endPactAtDeath(battle, target);
  return [{ is: 'dead', who: target.id }];
}

/**
 * Has the body somebody’s soul is in die, and with it the one whose body it is: the soul is back in the container it
 * went out of where it makes a save against the difficulty of its own spells and that is near enough, and dies
 * otherwise. Null for one in no other body than its own.
 */
function loseBody(battle: Battle, soul: Fighter, draw: Draw): Beat[] | null {
  const host = hostOf(battle, soul);
  const jar = jarOf(battle, soul);
  if (!host || !jar) return null;
  const { at } = host;
  const isNear = feetBetween(battle.ground.grid, soul, { at, span: 1 }) <= SOUL_FEET;
  const beats = [...leaveHost(battle, soul, host), ...die(battle, host, draw), ...backInJar(battle, soul, at, jar.dc)];
  const save = rollSave(battle, soul, 'cha', jar.dc, { name: MAGIC_JAR, by: soul.id, spell: true, grave: true }, draw);
  beats.push(save.beat);
  if (save.made && isNear) return [...beats, { is: 'soul', who: soul.id, does: 'returns' }];
  beats.push(...goHome(battle, soul));
  if (!soul.dead) return [...beats, ...die(battle, soul, draw)];
  soul.diedOn = battle.round;
  return [...beats, { is: 'dead', who: soul.id }];
}

/** Kills a creature outright, with whatever its death sets off. */
export function die(battle: Battle, target: Fighter, draw: Draw): Beat[] {
  if (target.dead) return [];
  if (target.hp > 0 && target.effects.some((one) => one.boon?.wardsDeath)) {
    return dropEffects(target, (one) => one.boon?.wardsDeath === true);
  }
  const lost = loseBody(battle, target, draw);
  if (lost) return lost;
  const broken = brokenWithCalled(battle, target);
  if (target.called && !isRisenDead(target.creature) && !returnsItself(target))
    return [...vanish(target), ...broken, ...stopActing(battle, target)];
  if (target.called) target.effects = target.effects.filter(({ binds }) => !binds);
  target.hp = 0;
  target.dead = true;
  target.diedOn = battle.round;
  target.escaped = undefined;
  endPactAtDeath(battle, target);
  noteReturn(target, draw);
  const beats: Beat[] = [{ is: 'dead', who: target.id }, ...broken, ...endPossession(battle, target)];
  beats.push(...rouseRings(battle, target));
  beats.push(...stopActing(battle, target), ...revert(battle, target));
  for (const other of battle.fighters) {
    beats.push(
      ...dropEffects(
        other,
        (one) => one.from === target.id && (one.condition === 'frightened' || one.whileAlive !== undefined)
      )
    );
  }
  beats.push(...leaveUnled(battle, target));
  const burst = traitOf(target, 'deathBurst');
  if (!burst?.area || !burst.fail || !burst.save) return beats;
  const { area } = burst;
  const cells = new Set(cellsOfArea(battle.ground, area, target, target.at));
  const caught = battle.fighters.filter(
    (one) =>
      one.id !== target.id &&
      isStillCreature(one) &&
      catchesIn(battle, target, cells, one) &&
      reachesUpTo(battle.ground, area, target, target.at, one)
  );
  beats.push({
    is: 'use',
    who: target.id,
    name: burst.name,
    as: 'trait',
    targets: caught.map((one) => one.id),
    cells: [...cells],
    area: burst.area,
    types: kindsOf(burst.fail),
  });
  const asked: SaveAsked = { save: burst.save, dc: burst.dc, fail: burst.fail, half: burst.half };
  beats.push(...askSaves(battle, target, caught, asked, { name: burst.name, origin: target }, draw));
  if (kindsOf(burst.fail).includes('fire')) beats.push(...burn(battle, [...cells], target, draw));
  if (burst.ignites) beats.push(...igniteTies(battle, cells));
  return beats;
}

/**
 * Has a creature bear what the levels of exhaustion it has come to: half its most hit points where they do that (see
 * `halveWorn`), and its death where it has as many as one dies of.
 */
export function bearWorn(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (fighter.dead) return [];
  return isWornToDeath(fighter) ? die(battle, fighter, draw) : halveWorn(battle, fighter);
}

/** The kinds of damage an effect deals. */
export function kindsOf(effect: HitEffect | undefined): DamageKind[] {
  const found = new Set<DamageKind>();
  for (const { type } of effect?.damage ?? []) {
    if (type === 'same') continue;
    if (Array.isArray(type)) found.add(type[0]);
    else found.add(type);
  }
  return [...found];
}

/**
 * Gives the shape a creature is in hit points back, by the older rules, under which the shape is what is
 * healed while it lasts; answers how many of those given went to it, which is all of them.
 */
function mendShape(battle: Battle, { form }: Fighter, amount: number): number {
  if (battle.edition !== '5.1' || form?.hp === undefined || form.maxHp === undefined) return 0;
  form.hp = Math.min(form.maxHp, form.hp + amount);
  return amount;
}

/**
 * Gives a creature hit points back, up to all it has but for those that only rest gives back (see `kept-wounds`), and
 * puts one who is down back up, unless something on it has it regain none.
 */
export function heal(
  battle: Battle,
  target: Fighter,
  mended: number,
  name: string,
  by?: string,
  dice?: DiceThrown
): Beat[] {
  const { amount, thrown } = healsAtMost(target, mended, dice);
  if (target.dead || target.gone || target.form?.thing || amount <= 0) return [];
  const closes = isMagicHealing(battle, target, name);
  const bySpell = battle.spellOf(name) !== undefined;
  const isClosed = ({ festers }: EffectOn): boolean =>
    festers?.healed === true || (festers?.healed === 'spell' && bySpell);
  const closed = closes ? dropEffects(target, isClosed) : [];
  const isBane = ({ boon }: Pick<EffectOn, 'boon'>): boolean =>
    boon?.unhealed === true ||
    (boon?.unhealed === 'mundane' && !closes) ||
    (boon?.unhealed === 'ashore' && !isUnderwater(battle, target));
  const isSealed = target.hp < target.maxHp && target.hp >= healableTo(target);
  const bane =
    [...target.effects, ...(target.creature.traits ?? [])].find(isBane) ??
    (isSealed ? target.effects.find(({ boon }) => boon?.sealed) : undefined);
  if (bane) return [...closed, { is: 'unhealed', who: target.id, name: bane.name }];
  return [...closed, ...mend(battle, target, amount, name, by, thrown), ...growLimbs(target), ...calmDown(target)];
}

/**
 * What healing gives a creature, each die thrown for it taken for the most of it where that is so (see
 * `BoonGiven.healsMost`).
 */
function healsAtMost(
  target: Fighter,
  amount: number,
  thrown: DiceThrown | undefined
): { amount: number; thrown?: DiceThrown } {
  if (!thrown || !hasBoon(target, 'healsMost')) return { amount, thrown };
  const { sides, faces } = thrown;
  const short = faces.reduce((sum, face) => sum + sides - face, 0);
  return { amount: amount + short, thrown: { ...thrown, faces: faces.map(() => sides) } };
}

/** Has what was cut off a creature grow again, as it regains hit points (see `LimbShed`). */
function growLimbs(target: Fighter): Beat[] {
  const shedding = target.creature.traits?.find(({ sheds }) => sheds);
  const lost = target.effects.filter((one) => shedding !== undefined && one.name === shedding.name);
  if (lost.length === 0) return [];
  return [
    { is: 'limbsGrown', who: target.id, count: lost.length },
    ...dropEffects(target, (one) => lost.includes(one)),
  ];
}

/** Whether a creature gets out of the worst of what it sees coming: by the newer rules only while it is able to act. */
function evades({ edition }: Battle, target: Fighter): boolean {
  return traitOf(target, 'evasion') !== undefined && (edition === '5.1' || !hasCondition(target, 'incapacitated'));
}

/** Whether a fighter is in a shape of its own of medium size or smaller. */
function isInSmallForm({ creature, shift }: Fighter): boolean {
  return shift !== undefined && CREATURE_SIZES.indexOf(creature.size) <= CREATURE_SIZES.indexOf('medium');
}

/** Whether nothing at all gives a creature hit points back as it is, magic no more than its own vigour. */
export function isPastHealing(fighter: Fighter): boolean {
  return boonsOf(fighter).some(({ unhealed }) => unhealed === true || unhealed === 'ashore');
}

/** What gives one hit points back by its own vigour, and no magic, besides what its body does of itself. */
const OWN_VIGOUR: readonly string[] = ['Second Wind', FALLEN];

/** Whether healing by a name is magic: all but what one's own body and vigour does (see `OWN_VIGOUR`). */
function isMagicHealing(battle: Battle, target: Fighter, name: string): boolean {
  if (battle.spellOf(name)) return true;
  return !OWN_VIGOUR.includes(name) && !target.creature.traits?.some((one) => one.name === name);
}

/**
 * Puts so many hit points more on a creature, up to all it has but for those that only rest gives back, and one who is
 * down back up: what it regains, or what it is given more as its hit points are raised, which it is given though it
 * regains none.
 */
function mend(battle: Battle, target: Fighter, amount: number, name: string, by?: string, thrown?: DiceThrown): Beat[] {
  if (target.dead || target.gone || amount <= 0) return [];
  const wasDown = target.hp <= 0;
  const before = target.hp;
  const mended = mendShape(battle, target, amount);
  target.hp = Math.max(target.hp, Math.min(healableTo(target), target.hp + amount - mended));
  const beats: Beat[] = [
    {
      is: 'heal',
      who: target.id,
      ...(by ? { by } : {}),
      name,
      amount: target.hp - before + mended,
      hp: target.hp,
      ...thrownOf(thrown),
    },
  ];
  if (target.hp > before) beats.push(...dropMended(target));
  if (!wasDown) return [...beats, ...dropEffects(target, isOutCold)];
  target.saved = undefined;
  target.failed = undefined;
  target.steady = undefined;
  delete target.waking;
  if (target.escaped) return [...beats, ...recoverFromEscape(target)];
  return [...beats, { is: 'up', who: target.id }, ...dropEffects(target, (one) => one.name === FALLEN)];
}

/** Where an effect comes from, and how it is shaken off. */
export interface EffectFrom {
  name: string;
  by: string;
  save?: { ability: Ability; dc: number };
  /** Turns a spell lasts, and whether it is held by concentrating. */
  turns?: number;
  held?: boolean;
  /** The level a spell was cast at, which what it lays keeps, for what ends spells by their level. */
  level?: number;
  /** Whether it is laid by magic that is no spell (see `SaveAsked.byMagic`). */
  magic?: true;
  /** Whether it is laid by a spell aimed at whoever it is laid on alone, and at no area. */
  alone?: true;
  /** Whose doing of it the one it is laid on is inured to once it is over (see `EffectOn.inures`). */
  inures?: readonly string[];
  /** Whose doing of it that one is inured to once it ends it by a save (see `EffectOn.inuresSaved`). */
  inuresSaved?: readonly string[];
  /** For how many rounds, where that is not for the day (see `EffectOn.inuresFor`). */
  inuresFor?: number;
  /** What of a spell imprisons the one it is laid on, for one that does. */
  bound?: Imprisonment;
  /** By what magic of its own the one it is laid on goes off to another plane (see `EffectOn.ownWay`). */
  ownWay?: string;
}

/** What comes of something that lies on a creature is laid as: as that was laid. */
export function laidAs({ name, from, turns, held, level, magic, alone }: EffectOn): EffectFrom {
  return { name, by: from, turns, held, level, ...(magic ? { magic } : {}), ...(alone ? { alone } : {}) };
}

/**
 * What is given one, with as many minutes as the hours its dice come to where it says those (see `BoonGiven.hours`).
 */
function ofHours(gives: BoonGiven, draw: Draw): BoonGiven {
  return gives.hours ? { ...gives, minutes: rollDice(gives.hours, draw).total * 60 } : gives;
}

/** The turns there are in a minute. */
const TURNS_A_MINUTE = 10;

/** The turns there are in an hour. */
const TURNS_AN_HOUR = 600;

/**
 * How long an effect lasts, and what it keeps of the spell it comes from: whether that is held, and its level. One
 * that lasts so many minutes, or an hour, lasts that long though the spell is let go of.
 */
export function lastingOf(
  battle: Battle,
  until: EffectEnd | undefined,
  from: EffectFrom,
  target: Fighter,
  given: Pick<ConditionGiven, 'minutes' | 'while'> = {}
): Partial<EffectOn> {
  return {
    ...timeOf(battle, until, from, target, given),
    ...(from.level === undefined ? {} : { level: from.level }),
    ...(from.magic ? { magic: true } : {}),
    ...(from.alone ? { alone: true } : {}),
    ...(from.inures ? { inures: from.inures } : {}),
    ...(from.inuresSaved ? { inuresSaved: from.inuresSaved } : {}),
    ...(from.inuresFor === undefined ? {} : { inuresFor: from.inuresFor }),
    ...(from.bound ? { bound: from.bound } : {}),
  };
}

function timeOf(
  battle: Battle,
  until: EffectEnd | undefined,
  from: EffectFrom,
  target: Fighter,
  given: Pick<ConditionGiven, 'minutes' | 'while'>
): Partial<EffectOn> {
  const minutes = typeof given.minutes === 'number' ? given.minutes : undefined;
  const held = from.held ? { held: true } : {};
  switch (until) {
    case 'minute':
      return { until, turns: TURNS_A_MINUTE * (minutes ?? 1), fresh: battle.turn === from.by };
    case 'hour':
      return { until, turns: TURNS_AN_HOUR, fresh: battle.turn === from.by };
    case 'spell':
      return { until, turns: from.turns ?? 10, fresh: battle.turn === from.by, ...held };
    case 'sourceStart':
      return { until };
    case 'sourceEnd':
      return { until, fresh: battle.turn === from.by, ...held };
    case 'targetEnd':
      return { until, fresh: battle.turn === target.id };
    case 'turnEnd':
      return { until };
    case 'targetStart':
      return { until };
    case 'hurt':
    case 'harmed':
    case 'wronged':
      if (given.while && minutes === undefined) return { until, ...held };
      return {
        until,
        turns: minutes === undefined ? (from.turns ?? TURNS_A_MINUTE) : TURNS_A_MINUTE * minutes,
        fresh: battle.turn === from.by,
        ...held,
      };
    default:
      return { ...(until ? { until } : {}), ...held };
  }
}

/**
 * Ends on a creature what lasts only till the one it is from, or one of that one's side, harms it: by hurting it, or by
 * doing anything harmful to it, as a blow struck at it or a save asked of it is.
 */
export function wrong(
  battle: Battle,
  target: Fighter,
  { id, side }: Fighter,
  ends: readonly EffectEnd[] = ['wronged'],
  name?: string
): Beat[] {
  const isSpared = ({ unless, from }: EffectOn): boolean =>
    from === id && name !== undefined && unless?.includes(name) === true;
  return dropEffects(
    target,
    (one) => ends.some((end) => end === one.until) && fighterOf(battle, one.from)?.side === side && !isSpared(one)
  );
}

/** Has one wronged by another roll its save again against what lasts till it makes that (see `EffectOn.onWronged`). */
export function saveAsWronged(battle: Battle, target: Fighter, { side }: Fighter, draw: Draw): Beat[] {
  return saveAgain(
    battle,
    target,
    ({ from, onWronged }) => (fighterOf(battle, from)?.side === side ? onWronged : undefined),
    draw
  );
}

/** What an effect laid on somebody keeps of what it lies on them under alone, and of whose life it ends with. */
function tiedBy(given: Pick<ConditionGiven, 'while' | 'whileAlive' | 'whileUp'>): Partial<EffectOn> {
  return {
    ...(given.while ? { while: given.while } : {}),
    ...(given.whileAlive ? { whileAlive: given.whileAlive } : {}),
    ...(given.whileUp ? { whileUp: true } : {}),
  };
}

/** What an effect laid on somebody keeps of what it does from day to day, and of what ends it (see `Ailing`). */
function ailingBy({ ails, wastes, parches, keepsMost, noRest, curedFrom }: Ailing): Partial<EffectOn> {
  return {
    ...(ails ? { ails } : {}),
    ...(wastes ? { wastes: { ...wastes } } : {}),
    ...(parches ? { parches: { ...parches } } : {}),
    ...(keepsMost ? { keepsMost } : {}),
    ...(noRest ? { noRest } : {}),
    ...(curedFrom === undefined ? {} : { curedFrom }),
  };
}

/**
 * Whether what lasts till it is cured (see `Ailing`) lies on somebody already, by the same name and doing the same: it
 * is laid on that one no second time, by whomever.
 */
function ailsAlready(
  target: Fighter,
  name: string,
  given: Ailing & { is?: ConditionGiven['is']; until?: EffectEnd }
): boolean {
  if (given.until !== 'cured' || (!given.ails && !given.wastes)) return false;
  return target.effects.some(
    (one) =>
      one.name === name &&
      one.until === 'cured' &&
      one.condition === given.is &&
      one.ails === given.ails &&
      one.keepsMost === given.keepsMost &&
      one.noRest === given.noRest
  );
}

/**
 * Whether all that something brings on somebody are ills that lie on it already, by the same name and doing the same.
 */
export function isIllAlready(target: Fighter, name: string, { gives, conditions = [], ...more }: HitEffect): boolean {
  const ills = [...(gives ? [gives] : []), ...conditions.filter((given) => given.while !== 'ailing')];
  return Object.keys(more).length < 1 && ills.length > 0 && ills.every((one) => ailsAlready(target, name, one));
}

/** Whether a creature takes no disease. */
export function isProofAgainstDisease(target: Fighter): boolean {
  return traitOf(target, 'noDisease') !== undefined;
}

/** Whether one who brings a condition may have one more of a kind under it (see `ConditionGiven.mostOf`). */
function mayHaveOf(
  battle: Battle,
  target: Fighter,
  { name, by }: EffectFrom,
  most: NonNullable<ConditionGiven['mostOf']>
): boolean {
  const { type } = target.creature;
  const has = (one: Fighter): boolean =>
    one !== target &&
    !one.dead &&
    one.creature.type === type &&
    one.effects.some((effect) => effect.name === name && effect.from === by && effect.condition !== undefined);
  return battle.fighters.filter(has).length < (most[type] ?? 0);
}

/** The save rolled again far away from the one who brought a condition, and when first (see `ConditionGiven.onAfar`). */
function farSave(
  { ability, dc }: NonNullable<EffectFrom['save']>,
  when: NonNullable<ConditionGiven['onAfar']>
): NonNullable<EffectOn['onAfar']> {
  if (when === 'atOnce') return { ability, dc, left: 0, atOnce: true };
  return { ability, dc, left: ROUNDS_A_DAY, ...(when === 'anywhere' ? { anywhere: true } : {}) };
}

/** Has one far from whoever brought it something roll its save again against what of that it `asks` (see `onAfar`). */
export function saveFarOff(battle: Battle, target: Fighter, asks: (one: EffectOn) => boolean, draw: Draw): Beat[] {
  return saveAgain(battle, target, (one) => (asks(one) ? one.onAfar : undefined), draw);
}

/** How the save rolled again as one is hurt is, by what the condition says of it (see `ConditionGiven.onHurt`). */
function hurtBy(on: NonNullable<ConditionGiven['onHurt']>): Pick<NonNullable<EffectOn['onHurt']>, 'eased' | 'by'> {
  if (on === true) return {};
  return on === 'eased' ? { eased: true } : { by: 'others' };
}

/**
 * How the save rolled again at the end of a turn is, by what the condition says of it (see `ConditionGiven.saveEnds`),
 * and whether the turn going on is one of the creature it is on (`isOwnTurn`).
 */
function savedAgain(
  ends: ConditionGiven['saveEnds'],
  isOwnTurn: boolean
): Pick<NonNullable<EffectOn['save']>, 'unseen' | 'outside' | 'worseSeen' | 'later'> {
  if (ends === 'next') return isOwnTurn ? { later: true } : {};
  if (ends === 'unseen') return { unseen: true };
  if (ends === 'outside') return { outside: true };
  return ends === 'worseSeen' ? { worseSeen: true } : {};
}

/**
 * What on a creature lays aside a condition that would come over it now (see `BoonGiven.suspends`), or that would lie
 * on it only under one laid aside already.
 */
function calmsOver(
  { effects, suspended = [] }: Fighter,
  { is, while: under }: ConditionGiven,
  from: EffectFrom
): EffectOn[] {
  const isTied = under !== undefined && bears(suspended, { name: from.name, from: from.by }, under);
  return effects.filter(({ boon }) => boon?.suspends === 'later' && (isTied || boon.proofAgainst?.includes(is)));
}

/**
 * Brings a creature under a condition that does nothing for now, being laid aside at once by what `calms` it: as it
 * would come over it with none of those there.
 */
function bringAside(
  battle: Battle,
  target: Fighter,
  calms: readonly EffectOn[],
  given: ConditionGiven,
  from: EffectFrom,
  kept: KeptOn
): Beat[] {
  const { suspended = [] } = target;
  const isOfIt = (one: EffectOn): boolean => one.name === from.name && one.from === from.by;
  target.effects = [...target.effects.filter((one) => !calms.includes(one)), ...suspended.filter(isOfIt)];
  target.suspended = suspended.filter((one) => !isOfIt(one));
  bring(battle, target, given, from, kept);
  target.effects.push(...calms);
  layAside(
    target,
    calms.flatMap(({ boon }) => boon?.proofAgainst ?? [])
  );
  return [];
}

/** Brings a creature under a condition. */
export function bring(
  battle: Battle,
  target: Fighter,
  given: ConditionGiven,
  from: EffectFrom,
  kept: KeptOn = {}
): Beat[] {
  if (target.dead || target.gone) return [];
  const calms = calmsOver(target, given, from);
  if (calms.length > 0) return bringAside(battle, target, calms, given, from, kept);
  if (!given.despite && isProofAgainst(battle, target, given.is, from.by)) return [];
  if (isUnbound(target) && isUnboundBy(battle, given.is, from)) return [];
  if (given.webbing && isAtHomeInWebs(target, 'walks', 'slips')) return [];
  if (given.ails === 'disease' && isProofAgainstDisease(target)) return [];
  if (given.forms && !isOfShape(given, fighterOf(battle, from.by)?.shift)) return [];
  if (ailsAlready(target, from.name, given)) return [];
  if (given.while && !bears(target.effects, { name: from.name, from: from.by }, given.while)) return [];
  const bringer = given.most === undefined ? undefined : fighterOf(battle, from.by);
  if (bringer && !mayHold(battle, bringer, target, from.name, given)) return [];
  if (given.mostOf && !mayHaveOf(battle, target, from, given.mostOf)) return [];
  if (given.sways && (target.home !== undefined || target.side === fighterOf(battle, from.by)?.side)) return [];
  const thing = thingToLayBy(battle, fighterOf(battle, from.by), target, given);
  if (thing === null) return [];
  const by = given.byHand ? handIdOf(from.by) : from.by;
  const already = hasCondition(target, given.is);
  const goesByLevels = given.is === 'exhaustion';
  if (!goesByLevels) {
    target.effects = target.effects.filter(
      (one) => !(one.name === from.name && one.condition === given.is && one.from === by)
    );
  }
  const until = given.until ?? (given.is === 'prone' ? undefined : given.escape ? 'escape' : undefined);
  target.effects.push({
    name: from.name,
    from: by,
    condition: given.is,
    ...lastingOf(battle, until, from, target, given),
    ...tiedBy(given),
    ...ailingBy(given),
    ...(given.owed ? { owed: given.owed } : {}),
    ...((given.saveEnds || kept.worse) && from.save
      ? { save: { ...from.save, ...savedAgain(given.saveEnds, battle.turn === target.id) } }
      : {}),
    ...(given.flees ? { flees: given.flees } : {}),
    ...(given.carried ? { carried: true } : {}),
    ...(given.shares ? { shares: true } : {}),
    ...(given.shaken ? { shaken: true } : {}),
    ...(given.endsOff === undefined ? {} : { endsOff: given.endsOff }),
    ...(given.endsUnseen ? { endsUnseen: true } : {}),
    ...(given.endsBeyond === undefined ? {} : { endsBeyond: given.endsBeyond }),
    ...(given.onHurt && from.save ? { onHurt: { ...from.save, ...hurtBy(given.onHurt) } } : {}),
    ...(given.onAfar && from.save ? { onAfar: farSave(from.save, given.onAfar) } : {}),
    ...(given.onWronged && from.save ? { onWronged: from.save } : {}),
    ...(given.washes ? { washes: true } : {}),
    ...(given.unless ? { unless: given.unless } : {}),
    ...(given.sways ? { sways: true } : {}),
    ...(typeof given.sways === 'object' ? { swaysWithin: given.sways.within } : {}),
    ...(given.commanded ? { commanded: given.commanded } : {}),
    ...(given.draws && from.save ? { draws: from.save } : {}),
    ...(given.sung ? { sung: true } : {}),
    ...(given.oneOf ? { oneOf: given.oneOf } : {}),
    ...(given.lingers && from.save ? { lingers: from.save } : {}),
    ...(given.escape ? { escape: given.escape } : {}),
    ...((given.until === 'escape' || given.escapes) && !given.escape && from.save ? { escape: from.save.dc } : {}),
    ...(given.escapes ? { escapes: given.escapes } : {}),
    ...(given.sticks ? { sticks: true } : {}),
    ...(given.rooted ? { rooted: true } : {}),
    ...(thing ? { thing } : {}),
    ...(given.wrestled ? { wrestled: true } : {}),
    ...(given.byHand && (target.up ?? 0) > 0 ? { holdsUp: true } : {}),
    ...(kept.worse ? { worse: kept.worse } : {}),
    ...(kept.hold && from.save ? { hold: { ...kept.hold, dc: from.save.dc } } : {}),
    ...(kept.full ? { full: kept.full } : {}),
  });
  const others = given.oneAtATime ? battle.fighters.filter((one) => one !== target) : [];
  const moved = others.flatMap((other) =>
    dropEffects(other, (one) => one.name === from.name && one.from === by && one.condition === given.is)
  );
  if (already && !goesByLevels) return [...moved, ...takeSide(battle, target)];
  const level = goesByLevels ? { level: exhaustionOf(target) } : {};
  const beats: Beat[] = [
    ...moved,
    { is: 'condition', who: target.id, name: from.name, condition: given.is, on: true, ...level },
    ...halveWorn(battle, target),
    ...takeSide(battle, target),
  ];
  if (hasCondition(target, 'invisible') && given.is === 'invisible') return beats;
  if (['incapacitated', 'paralyzed', 'petrified', 'stunned', 'unconscious'].includes(given.is)) {
    beats.push(...stopActing(battle, target));
  }
  endDodging(battle, target);
  if (given.is === 'unconscious') beats.push(...dropHeld(battle, target));
  if (given.is === 'unconscious' && !hasCondition(target, 'prone')) {
    beats.push(...bring(battle, target, { is: 'prone' }, { name: from.name, by: from.by }));
  }
  return beats;
}

/**
 * Lays a boon, or a bane, on a creature, with the save made again later of it where a failed save laid it, and what it
 * becomes as its whole time runs out.
 */
export function grant(
  battle: Battle,
  target: Fighter,
  boon: BoonGiven,
  from: EffectFrom,
  draw: Draw,
  { hold, full }: Pick<KeptOn, 'hold' | 'full'> = {}
): Beat[] {
  if ((target.dead && !boon.reposes) || target.gone) return [];
  if (isUnmoved(battle, target, from.by, from, true) || isShutToGift(battle, target, boon, from))
    return [unmovedBy(target, from)];
  if (boon.ails === 'disease' && isProofAgainstDisease(target)) return [];
  if (ailsAlready(target, from.name, boon)) return [];
  if (boon.while && !bears(target.effects, { name: from.name, from: from.by }, boon.while)) return [];
  const beats: Beat[] = [];
  const same = (one: EffectOn): boolean =>
    one.name === from.name && one.boon !== undefined && one.boon.until === boon.until && !boon.berries;
  const had = target.effects.find(same)?.boon?.hp ?? 0;
  beats.push(...dropEffects(target, (one) => same(one) && one.ails !== undefined));
  target.effects = target.effects.filter((one) => !same(one));
  if (boon.rage) beats.push(...stopHolding(battle, target));
  const giver = fighterOf(battle, from.by) ?? target;
  const throwsOf = (dice: string): DamageThrown => throwFor(battle, giver, dice, from.name, draw, tellOf(beats));
  const thrown = boon.tempHp ? throwsOf(boon.tempHp) : undefined;
  const isLent = boon.tempHpLent === true;
  const given = thrown ? shield(battle, target, thrown.total, { name: from.name, thrown, isLent }) : [];
  beats.push(...given);
  const rolled = boon.hpRolled ? throwsOf(boon.hpRolled) : undefined;
  const hp = rolled ? Math.max(had, rolled.total) : boon.hp;
  const more = (hp ?? 0) - had;
  target.maxHp += more;
  if (more > 0) beats.push(...mend(battle, target, more, from.name, from.by, rolled));
  const isTied = boon.while !== undefined || boon.whileAlive === true;
  const lasting = lastingOf(battle, boon.until ?? (isTied ? undefined : 'spell'), from, target, boon);
  target.effects.push({
    name: from.name,
    from: from.by,
    boon: { ...masked(boon, from), ...(rolled ? { hp, hpRolled: undefined } : {}) },
    ...(boon.tempHpLent && given.length > 0 ? { shielded: thrown?.total } : {}),
    ...(boon.flees ? { flees: boon.flees } : {}),
    ...(boon.shaken ? { shaken: true } : {}),
    ...(boon.carried ? { carried: true } : {}),
    ...lasting,
    ...tiedBy(boon),
    ...ailingBy(boon),
    ...(boon.saveEnds && from.save ? { save: from.save } : {}),
    ...(boon.actionEnds && from.save ? { shakes: from.save } : {}),
    ...(boon.escapes ? { escape: boon.escapes.dc, escapes: boon.escapes } : {}),
    ...((boon.sanctuary || boon.flashes || boon.compelled || boon.wavers) && from.save ? { dc: from.save.dc } : {}),
    ...(hold && from.save ? { hold: { ...hold, dc: from.save.dc } } : {}),
    ...(full ? { full } : {}),
  });
  for (const condition of boon.conditions ?? []) {
    beats.push({ is: 'condition', who: target.id, name: from.name, condition, on: true });
  }
  if (boon.noSpells || boon.bodiless) beats.push(...dropEffects(target, (one) => one.boon?.voiced === true));
  const { proofAgainst = [], unbound } = boon;
  const freed = target.effects.filter(
    (one) =>
      one.condition && (proofAgainst.includes(one.condition) || (unbound && isUnboundBy(battle, one.condition, one)))
  );
  const isMadToo = boon.stillsMad === true;
  beats.push(...(boon.suspends ? layAside(target, proofAgainst, isMadToo) : endCured(battle, target, freed, draw)));
  if (!boon.conditions?.length) {
    beats.push({ is: 'boon', who: target.id, name: from.name, ...ailmentOf(boon), on: true });
  }
  if (boon.grows) beats.push(...growUp(battle, target));
  if (boon.seems) target.creature = withSeeming(target.creature, target.effects);
  if (boon.melded) {
    target.within = UNDERGROUND;
    beats.push(...letGoAll(battle));
  }
  endDodging(battle, target);
  return beats;
}

/** A boon with the looks it gives as hard to see through as the save of the spell that lays it, where it says so. */
function masked(boon: BoonGiven, { save }: EffectFrom): BoonGiven {
  const { disguised } = boon;
  const isAsHard = disguised && 'dc' in disguised && disguised.dc === 'spell' && save !== undefined;
  return isAsHard ? { ...boon, disguised: { dc: save.dc } } : boon;
}

/** Whether what an effect is added for holds. */
export interface EffectWhen {
  advantage?: boolean;
  charged?: boolean;
  far?: boolean;
  /** How many feet the one striking has run straight at the target. */
  run?: number;
  crit?: boolean;
  /**
   * How many times over the dice of a telling blow are rolled, where that is not twice (see `AttackAction.critTimes`).
   */
  critTimes?: number;
  /** Whether the die of the attack came up 20. */
  twenty?: boolean;
  /**
   * Whether an attack roll deals it, or a spell, for what is laid on the one hurt to add to it (see
   * `BoonGiven.harmedMore`); where nothing is said, whether what it comes from is a spell.
   */
  curses?: boolean;
  /** A share of the damage that is dealt, where a save took some off. */
  share?: number;
  magical?: boolean;
  /** Whether no magic deals it for all that (see `HarmFrom.mundane`). */
  mundane?: boolean;
  /** What an attack deals it with (see `HarmFrom.struck`). */
  struck?: Struck;
  /** Damage added to the first roll: what a spell adds for its caster's ability. */
  plus?: number;
  /** Whether the first roll is thrown twice and the better kept. */
  twice?: boolean;
  /** What becomes of each 1 and 2 on its dice (see `AttackAction.lows`). */
  lows?: LowsAs;
  /** The rolls of it each die of which comes up as high as it may (see `AttackAction.mostAtThings`). */
  most?: readonly DamageRoll[];
  /** The rolls already thrown, for everybody caught by them to be dealt the same. */
  shared?: ReadonlyMap<DamageRoll, DamageThrown>;
  /**
   * How many more dice at most the rolls that burst add (see `DamageRoll.burst`): the caster's modifier, of a spell.
   */
  bursts?: number;
  /** The way a line it comes along runs, for one it pushes to be pushed that way rather than straight away. */
  along?: Spot;
  /** Where one it moves where the one it comes from has it go is put (see `HitEffect.flung`). */
  to?: PutAt;
  /** The damage of a hit it comes as one with, for whom it hits to hold a spell against both at once. */
  joins?: HeldAgainst;
  /**
   * What the blow it follows dealt, for what is taken by that where it deals nothing itself (see
   * `HitEffect.maxHpDown`).
   */
  taken?: readonly DamagePart[];
  /** What whoever it hits does with a reaction to be dealt less of it, once the dice are thrown (see `lessen`). */
  meets?: (parts: DamagePart[]) => Pick<Lessened, 'parts' | 'beats'>;
  /** What whoever deals it does about its dice (see {@link OnRolls}). */
  rethrows?: OnRolls;
  /** Whether what deals it has had its target roll again what being wronged asks (see `HarmFrom.asked`). */
  asked?: boolean;
}

/**
 * Where one moved is put: the cell, and how many feet up off the ground where it is put up off it; or where a weapon
 * pulled away is put, and which.
 */
export interface PutAt {
  at: number;
  up?: number;
  /** The weapon pulled away, by the name of the attack made with it (see `HitEffect.disarms`). */
  item?: string;
}

/** Dice of damage as they came up, and what they come to. */
export type DamageThrown = ReturnType<typeof rollDice>;

/**
 * What whoever deals damage does about its dice once they are thrown, all those of one roll at once, and before
 * anything is made of them; `at` is how many of its foes they are dealt to, one where nothing is said.
 */
export type OnRolls = (throws: readonly DamageThrown[], at?: number) => readonly DamageThrown[];

/**
 * Whether a roll is dealt to what is struck: a thing, as a section of a wall, takes nothing rolled against creatures
 * alone, or against some kinds of them, and no creature anything rolled against things alone.
 */
export function fallsOn(roll: DamageRoll, target: Fighter | undefined): boolean {
  return target ? roll.thing !== true : roll.creature !== true && roll.vs === undefined;
}

/** Whether a roll of damage is made as it is dealt: what it is rolled against, and what has to hold for it. */
export function isRolled(
  battle: Battle,
  roll: DamageRoll,
  attacker: Fighter,
  target: Fighter | undefined,
  when: EffectWhen
): boolean {
  if (!fallsOn(roll, target)) return false;
  if (target && roll.vs && !countsAsOneOf(target.creature, roll.vs)) return false;
  if (target && roll.not && countsAsOneOf(target.creature, roll.not)) return false;
  const key = roll.when ?? roll.instead;
  switch (key) {
    case undefined:
      return true;
    case 'abetted':
      return target !== undefined && hasFriendBeside(battle, attacker, target);
    case 'surprised':
      return target !== undefined && isStruckWell(battle, attacker, target, 'surprised');
    case 'advantage':
      return when.advantage ?? false;
    case 'bloodied':
      return isBloodied(attacker);
    case 'foeBloodied':
      return target !== undefined && isBloodied(target);
    case 'hurt':
      return target !== undefined && target.hp < target.maxHp;
    case 'charge':
      return when.charged ?? false;
    case 'grappled':
      return target?.effects.some((one) => one.condition === 'grappled' && one.from === attacker.id) === true;
    case 'twoHands':
      return !when.far && strikesTwoHanded(battle, attacker);
    case 'duels':
      return strikesWithOne(battle, attacker);
    case 'smallForm':
      return isInSmallForm(attacker);
    case 'range':
      return when.far ?? false;
    case 'crit':
      return when.crit ?? false;
    case 'twenty':
      return when.twenty ?? false;
  }
}

/**
 * The rolls of an effect that are made, the ones that take another's place put there, and after them what is added to
 * any harm the attacker's attacks and spells deal the target (see `BoonGiven.harmedMore`). A thing struck, as a section
 * of a wall, is no creature, and what is rolled against creatures alone is not rolled against it.
 */
export function rollsOf(
  battle: Battle,
  effect: HitEffect,
  attacker: Fighter,
  target: Fighter | undefined,
  when: EffectWhen
): DamageRoll[] {
  const rolls: DamageRoll[] = [];
  for (const roll of effect.damage ?? []) {
    if (!isRolled(battle, roll, attacker, target, when)) continue;
    if (roll.instead) rolls.splice(0, 1, roll);
    else rolls.push(roll);
  }
  if (effect.charged && (when.run ?? 0) >= effect.charged.moved) rolls.push(...(effect.charged.damage ?? []));
  if (!when.curses || rolls.length < 1) return rolls;
  const laid = target?.effects.filter((one) => one.from === attacker.id) ?? [];
  return [...rolls, ...laid.flatMap(({ boon }) => boon?.harmedMore ?? [])];
}

/** Whether a roll is made once in a critical hit as well, being there for that alone. */
function isOnce({ when }: DamageRoll): boolean {
  return when === 'twenty' || when === 'crit';
}

/** What an effect deals on the average to a target, with everything it takes less or more of. */
export function averageHarm(
  battle: Battle,
  effect: HitEffect,
  attacker: Fighter,
  target: Fighter,
  when: EffectWhen
): number {
  const rolls = rollsOf(battle, effect, attacker, target, when);
  const first = firstKind(rolls);
  const lessDice = lessDiceOf(attacker);
  const less = lessDice ? averageOf(lessDice) : 0;
  const shrunk = effect.lessBy ? averageOf(effect.lessBy) : 0;
  const dealt = dealtIn(battle, { ...when, by: attacker.id });
  let sum = 0;
  rolls.forEach((roll, at) => {
    const type = kindFor(target, roll.type, first, when.magical ?? false, dealt);
    const averageEach = at === 0 && when.twice ? averageOfBetter : averageOf;
    const times = when.crit && !isOnce(roll) ? 2 : 1;
    const burst = roll.burst ? averageBurst(roll.dice, when.bursts ?? 0, times) : 0;
    const raised = when.lows ? averageOfLows(roll.dice, when.lows, times) : 0;
    const plus = at === 0 ? (when.plus ?? 0) - less - shrunk : 0;
    const average = Math.max(0, averageEach(roll.dice, times) + burst + raised + plus);
    const struck = roll.scalds ? outOfWater(target) : target;
    sum += average * takesAs(struck, type, when.magical ?? false, dealt) * (roll.whole ? 1 : (when.share ?? 1));
  });
  return effect.sparing === 'hitPoints' ? Math.min(sum, target.hp + target.tempHp - 1) : sum;
}

/** The dice somebody takes off each roll of damage it makes, where something takes them off (`BoonGiven.harmLess`). */
function lessDiceOf(attacker: Fighter): string | undefined {
  return boonsOf(attacker).find((boon) => boon.harmLess)?.harmLess;
}

/** What is taken off rolls thrown once for everybody they deal to, thrown as they were, to be taken off each alike. */
const LESS_SHARED = new WeakMap<ReadonlyMap<DamageRoll, DamageThrown>, number>();

/**
 * What somebody takes off a roll of damage it makes: the dice of what makes it do so, thrown once for a roll thrown
 * once for all it deals to.
 */
function lessOf(attacker: Fighter, shared: ReadonlyMap<DamageRoll, DamageThrown> | undefined, draw: Draw): number {
  const dice = lessDiceOf(attacker);
  if (!dice) return 0;
  const known = shared && LESS_SHARED.get(shared);
  if (known !== undefined) return known;
  const amount = rollDice(dice, draw).total;
  if (shared) LESS_SHARED.set(shared, amount);
  return amount;
}

/** What those about took off damage thrown once for all it is dealt to, by those rolls. */
const CUT_SHARED = new WeakMap<ReadonlyMap<DamageRoll, DamageThrown>, number>();

/** What those about take off a roll of damage, asked once for one thrown once for all it deals to, and told of. */
function cutOnce(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  rolled: { name: string; total: number; shared: ReadonlyMap<DamageRoll, DamageThrown> | undefined },
  beats: Beat[],
  draw: Draw
): number {
  const { shared } = rolled;
  const known = shared && CUT_SHARED.get(shared);
  if (known !== undefined) return known;
  const { cut, beats: told } = cutDamage(battle, attacker, target, rolled, draw);
  if (shared) CUT_SHARED.set(shared, cut);
  beats.push(...told);
  return cut;
}

export function firstKind(rolls: readonly DamageRoll[]): DamageKind {
  const type = rolls[0]?.type;
  if (Array.isArray(type)) return type[0];
  return type === undefined || type === 'same' ? 'bludgeoning' : type;
}

/**
 * A roll of an effect thrown: its dice so many times over, or all of it twice for the better, each throw with the ones
 * and twos made what they are to be, and bursting as far as it may where the roll bursts.
 */
function thrownFor(
  { dice, burst }: DamageRoll,
  times: number,
  { twice = false, bursts = 0, lows }: Pick<EffectWhen, 'twice' | 'bursts' | 'lows'>,
  draw: Draw
): DamageThrown {
  const throwOf = (): DamageThrown => {
    const rolled = rollDice(dice, draw, times);
    const thrown = lows ? raiseLows(rolled, lows, draw) : rolled;
    return burst ? burstOf(thrown, bursts, draw) : thrown;
  };
  const once = throwOf();
  if (!twice) return once;
  const again = throwOf();
  return again.total > once.total ? again : once;
}

/** Every die coming up as high as it may. */
const highest: Draw = () => 1 - Number.EPSILON;

/**
 * The damage an effect deals as it is rolled, roll by roll: twice the dice for a telling blow, what is added to the
 * first, what is taken off all of it but for 1 (see `HitEffect.lessBy`) and what `cutOf` those about take off that, off
 * the first as far as that goes, the share a save leaves of all but what is dealt `whole`, which is dealt only where
 * the rest does harm, and of each roll the kind the one struck is to take, of those it may be.
 */
export function partsOf(
  battle: Battle,
  effect: HitEffect,
  attacker: Fighter,
  target: Fighter | undefined,
  when: EffectWhen,
  draw: Draw,
  kindOf: (type: DamageRoll['type'], first: DamageKind) => DamageKind,
  cutOf: (total: number) => number = () => 0
): DamagePart[] {
  const rolls = rollsOf(battle, effect, attacker, target, when);
  const first = firstKind(rolls);
  const less = rolls.length > 0 ? lessOf(attacker, when.shared, draw) : 0;
  const came = rolls.map((roll, at) => {
    const times = when.crit === true && !isOnce(roll) ? (when.critTimes ?? 2) : 1;
    const dice = when.most?.includes(roll) ? highest : draw;
    return when.shared?.get(roll) ?? thrownFor(roll, times, { ...when, twice: at === 0 && when.twice }, dice);
  });
  const throws = (rolls.length > 0 && !when.shared ? when.rethrows?.(came) : undefined) ?? came;
  const more = rolls.length > 0 ? (when.plus ?? 0) - less : 0;
  const total = throws.reduce((sum, one) => sum + one.total, more);
  const shrunk = effect.lessBy && total > 1 ? Math.min(total - 1, rollDice(effect.lessBy, draw).total) : 0;
  let cut = rolls.length > 0 ? shrunk + cutOf(total - shrunk) : 0;
  const parts = rolls.map((roll, at) => {
    const thrown = throws[at];
    const rest = at === 0 ? more : 0;
    const off = Math.min(cut, Math.max(0, thrown.total + rest));
    cut -= off;
    const plus = rest - off;
    return {
      type: kindOf(roll.type, first),
      amount: Math.max(0, Math.floor((thrown.total + plus) * (roll.whole ? 1 : (when.share ?? 1)))),
      thrown: plus === 0 ? thrown : { ...thrown, plus: thrown.plus + plus },
      ...(roll.scalds ? { scalds: true as const } : {}),
      ...(roll.feeds ? { feeds: roll.feeds } : {}),
    };
  });
  const dealt = dealtIn(battle, { ...when, by: attacker.id });
  const harms = (part: DamagePart, at: number): boolean =>
    !rolls[at].whole && (!target || amountTaken(partTaken(target, part, when, dealt), part.amount) >= 1);
  return parts.some(harms) ? parts : parts.filter((_, at) => !rolls[at].whole);
}

/**
 * What the conditions a failed save lays carry on with them: what failing the save again brings (`worse`), the
 * save made again later of them (`hold`), and what they become as the spell runs out its whole time (`full`).
 */
export interface KeptOn {
  worse?: HitEffect;
  hold?: SaveHold;
  full?: HitEffect;
}

/** What is told of a spell that does nothing to somebody (see `isUnmoved`). */
function unmovedBy({ id }: Fighter, { name }: SpellBearing): Beat {
  return { is: 'unmoved', who: id, name };
}

/** Adds what is told of one after another to what there is to tell already. */
export function tellOf(beats: Beat[]): (beat: Beat) => void {
  return (beat) => void beats.push(beat);
}

/** Deals an effect to a creature: its damage, its conditions, and everything else it brings. */
export function inflict(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  effect: HitEffect,
  from: EffectFrom,
  when: EffectWhen,
  draw: Draw,
  kept: KeptOn = {}
): Beat[] {
  if (isUnmoved(battle, target, attacker.id, from)) return [unmovedBy(target, from)];
  if (hasAtMost(effect, target)) {
    return inflict(battle, attacker, target, effect.atMost.effect, from, when, draw, kept);
  }
  const { slainRise, ...rest } = effect;
  if (slainRise) {
    const wasDown = target.hp <= 0;
    const beats = inflict(battle, attacker, target, rest, from, when, draw, kept);
    noteWaking(target, slainRise, { by: attacker.id, name: from.name, wasDown }, draw);
    return beats;
  }
  const beats: Beat[] = effect.heats ? heat(battle, attacker, target, from, draw) : [];
  const wasDown = isDown(target);
  const kills = isKilledOutright(effect, target);
  const byItself =
    attacker === target
      ? undefined
      : inspiring(battle, attacker, { name: from.name, at: target.id }, draw, tellOf(beats));
  const rethrows = oneAfterAnother(when.rethrows, byItself);
  const dealt = { ...when, rethrows, curses: when.curses ?? battle.spellOf(from.name) !== undefined };
  const rolled = partsOf(
    battle,
    effect,
    attacker,
    target,
    dealt,
    draw,
    (type, first) => {
      const worst = kindFor(target, type, first, when.magical ?? false, dealtIn(battle, { ...when, by: attacker.id }));
      return Array.isArray(type)
        ? kindPicked(battle, attacker, target, { name: from.name, kinds: type, worst })
        : worst;
    },
    (total) => cutOnce(battle, attacker, target, { name: from.name, total, shared: when.shared }, beats, draw)
  );
  const met = rolled.length > 0 ? when.meets?.(rolled) : undefined;
  const parts = met?.parts ?? rolled;
  if (met) beats.push(...met.beats);
  if (parts.length > 0) {
    const ends = {
      ...(effect.sparing === 'hitPoints' ? { least: 1 } : {}),
      ...(effect.dusts ? { dusts: true as const } : {}),
    };
    beats.push(...hurt(battle, target, parts, { by: attacker.id, name: from.name, ...when, ...ends }, draw));
  }
  const taken = parts.length > 0 ? takenIn(beats, target) : (when.taken ?? []);
  if (effect.maxHpDown) {
    const till = effect.maxHpKept === 'over' ? 'over' : effect.maxHpKept ? 'magic' : 'rest';
    const less = amountOf(taken, effect.maxHpDown);
    if (effect.maxHpAs) beats.push(...sicken(battle, target, less, from, draw));
    else beats.push(...sap(battle, target, less, { ...from, till, isSparing: effect.sparing !== undefined }, draw));
  }
  if (effect.self) beats.push(...grant(battle, attacker, effect.self, { name: from.name, by: attacker.id }, draw));
  if (effect.drain) beats.push(...heal(battle, attacker, amountOf(taken, effect.drain), from.name, attacker.id));
  if (!target.dead && kills) {
    beats.push(...die(battle, target, draw));
    const fed =
      target.dead && effect.feeds
        ? throwFor(battle, attacker, effect.feeds, from.name, draw, tellOf(beats))
        : undefined;
    return fed ? [...beats, ...heal(battle, attacker, fed.total, from.name, attacker.id, fed)] : beats;
  }
  if (effect.drops && target.hp > 0) {
    const all = [{ type: 'psychic' as const, amount: target.hp }];
    beats.push(...hurt(battle, target, all, { by: attacker.id, name: from.name, loss: true, drops: true }, draw));
  }
  if (!wasDown && isDown(target)) beats.push(...lieFelled(battle, target, effect, from, draw));
  if (effect.stakes && !target.dead) beats.push(...driveStake(battle, attacker, target, draw));
  if (effect.dusts && taken.length > 0) beats.push(...turnToDust(battle, target, draw));
  if (effect.absorbs && taken.length > 0) beats.push(...takeUp(attacker, target));
  if (effect.freezes && taken.length > 0) beats.push(...turnToIce(target));
  if (effect.lowers) beats.push(...lower(battle, target, effect.lowers, from, draw));
  if (effect.ages) beats.push(...age(target, effect.ages, from, draw));
  if (effect.corrodes && !target.dead) beats.push(...corrodeOne(battle, attacker, target, effect.corrodes, from.name));
  if (effect.swallows && !target.dead) beats.push(...swallow(battle, attacker, target, effect.swallows, from.name));
  if (effect.hurled && !target.dead) beats.push(...hurl(battle, attacker, target, effect.hurled, from, draw));
  if (effect.gives?.ails) beats.push(...grant(battle, target, ofHours(effect.gives, draw), from, draw, kept));
  const ailing = (effect.conditions ?? []).filter(isAiling);
  for (const one of ailing) {
    if (one.wastes?.anew && ailsAlready(target, from.name, one)) {
      const { total } = rollDice(one.wastes.dice, draw);
      beats.push(...sap(battle, target, total, { name: from.name, by: from.by, till: 'rest' }, draw));
    } else beats.push(...bring(battle, target, one, from, kept));
  }
  if (target.dead) return beats;
  if (effect.festers?.clings) beats.push(...fester(battle, target, effect.festers, from));
  const given = (effect.conditions ?? []).filter((one) => !isAiling(one));
  if (effect.charged && (when.run ?? 0) >= effect.charged.moved) given.push(...(effect.charged.conditions ?? []));
  for (const one of given) {
    const minutes = typeof one.minutes === 'string' ? rollDice(one.minutes, draw).total : one.minutes;
    const long = one.hours ? rollDice(one.hours, draw).total * 60 : minutes;
    beats.push(...bring(battle, target, { ...one, minutes: long }, from, kept));
  }
  beats.push(...bearWorn(battle, target, draw));
  if (target.dead) return beats;
  if (effect.unholds) beats.push(...stopHolding(battle, target));
  if (effect.stops) haltIn(battle, target);
  if (effect.washes) beats.push(...washWithHolyWater(target));
  if (effect.drives) target.driven = { from: from.by ?? attacker.id, name: from.name };
  const push = effect.push ?? (effect.charged && (when.run ?? 0) >= effect.charged.moved ? effect.charged.push : 0);
  if (effect.pulledIn && !target.dead) beats.push(...pullIn(battle, attacker, target));
  if (effect.pushes) {
    const { name } = from;
    beats.push(...pushAsLiked(battle, attacker, target, effect.pushes, { name, along: when.along }, draw));
  }
  if (push) beats.push(...shove(battle, attacker, target, push, { name: from.name, along: when.along }, draw));
  if (effect.ousted) beats.push(...oust(battle, attacker, target, from));
  if (effect.reads && isUnread(battle, target, from, FEELINGS[effect.reads])) beats.push(unmovedBy(target, from));
  else if (effect.reads) {
    const { alignment } = target.creature;
    const learnt = effect.reads === 'alignment' ? { alignment } : {};
    beats.push({ is: 'reads', who: target.id, by: attacker.id, name: from.name, ...learnt });
  }
  if (effect.flung) beats.push(...fling(battle, attacker, target, effect.flung, when.to, from));
  if (effect.thrust && when.to) {
    beats.push(...thrust(battle, attacker, target, effect.thrust, { name: from.name, to: when.to }, draw));
  }
  if (effect.disarms) {
    const range = battle.spellOf(from.name)?.range ?? 0;
    beats.push(...disarm(battle, attacker, target, effect.disarms.feet, range, when.to));
  }
  if (effect.dropsHeld) beats.push(...dropHeld(battle, target));
  if (effect.heats) beats.push(...smart(battle, attacker, target, from, taken, draw));
  if (effect.lofts) {
    if (heldAloft(battle, attacker, from.name) !== target)
      beats.push(...grant(battle, target, { lofted: effect.lofts }, from, draw, kept));
    if (hasBoon(target, 'lofted')) beats.push(...loft(battle, attacker, target, from.name, effect.lofts));
  }
  if (effect.calms)
    beats.push(...grant(battle, target, calmed(battle, attacker, target, from.name, effect.calms), from, draw, kept));
  if (effect.pins) beats.push(...bring(battle, attacker, { is: 'restrained' }, { name: from.name, by: target.id }));
  if (effect.gives && !effect.gives.ails && (!effect.ifHarmed || amountOf(taken, true) > 0)) {
    const kind = maddenedTo(battle, from.name, effect.gives);
    beats.push(
      ...(kind ? goMad(battle, target, kind, from, draw) : grant(battle, target, effect.gives, from, draw, kept))
    );
  }
  if (effect.kindsMore && countsAsOneOf(target.creature, effect.kindsMore.kinds)) {
    beats.push(...inflict(battle, attacker, target, effect.kindsMore.effect, from, when, draw));
  }
  if (effect.sizedMore && isNoLarger(target, effect.sizedMore.noLarger)) {
    beats.push(...inflict(battle, attacker, target, effect.sizedMore.effect, from, when, draw));
  }
  if (effect.keenMore && when.advantage && isNoLarger(target, effect.keenMore.noLarger)) {
    beats.push(...inflict(battle, attacker, target, effect.keenMore.effect, from, when, draw));
  }
  if (effect.festers && !effect.festers.clings) {
    beats.push(...fester(battle, target, effect.festers, from));
    if (effect.festers.stands) beats.push(...festerNow(battle, target, from, draw));
  }
  if (effect.midnight) {
    const left = battle.toMidnight ?? ROUNDS_A_DAY / 2;
    target.effects.push({ name: from.name, from: from.by, until: 'cured', due: { asks: effect.midnight, left } });
  }
  if (effect.later) {
    target.effects.push({
      name: from.name,
      from: from.by,
      later: effect.later.damage,
      ...lastingOf(battle, effect.later.until, from, target),
    });
  }
  if (effect.possesses) beats.push(...possess(battle, attacker, target, from));
  if (effect.jars) beats.push(...takeBody(battle, attacker, target));
  if (effect.serves) beats.push(...bindToServe(battle, attacker, target, from));
  if (effect.captures) {
    capture(attacker, effect.captures, target);
    beats.push(...sendAway(target, from));
  }
  if (effect.gone) {
    target.gone = true;
    target.effects.push({
      name: GONE,
      from: from.by,
      ...(effect.wayOut ? { wayOut: { ...effect.wayOut, name: from.name } } : {}),
      ...(effect.backWithin ? { back: { within: effect.backWithin, name: from.name } } : {}),
      ...lastingOf(battle, effect.gone === true ? 'spell' : effect.gone, from, target),
      ...(kept.full ? { full: kept.full } : {}),
    });
    beats.push({ is: 'gone', who: target.id }, ...partFrom(battle, target));
  }
  if (effect.away) beats.push(...sendAway(target, from), ...partFrom(battle, target));
  if (effect.loses) {
    target.effects.push({
      name: effect.loses === 'turn' ? LOSES_TURN : LOSES_ACTION,
      from: from.by,
      until: 'targetEnd',
    });
  }
  if (amountOf(taken, true) > 0) beats.push(...spreadMark(battle, attacker, target, draw));
  return beats;
}

/**
 * Whether a condition is, or comes with, what lasts from day to day (see `Ailing`), which is laid on one brought down
 * as on one who is up.
 */
function isAiling({ ails, wastes, while: under }: ConditionGiven): boolean {
  return ails !== undefined || wastes !== undefined || under === 'ailing';
}

/** What some beats tell of somebody having been dealt, kind by kind, as they took it. */
export function takenIn(beats: readonly Beat[], { id }: Fighter): DamagePart[] {
  return beats.flatMap((beat) => (beat.is === 'hurt' && beat.who === id ? beat.parts : []));
}

/**
 * Whether somebody has already such a one of what goes on harming it as it is given no other of (see `Festering.kind`).
 */
export function festersAlready(target: Fighter, { kind }: Festering): boolean {
  return kind !== undefined && target.effects.some(({ festers }) => festers?.kind === kind);
}

/** How much of some damage there is in all, or of one kind of it. */
function amountOf(taken: readonly DamagePart[], kind: true | 'half' | DamageKind): number {
  const isAll = kind === true || kind === 'half';
  const sum = taken.reduce((all, { type, amount }) => all + (isAll || type === kind ? amount : 0), 0);
  return kind === 'half' ? Math.floor(sum / 2) : sum;
}

/**
 * Has the most hit points of a creature be so many fewer, those it has with them, till what is said gives them back
 * (see `Sapped`); one left with none dies, which nobody is where it is sparing. One whose most nothing lowers loses
 * nothing (see `BoonGiven.wholeHp`).
 */
export function sap(
  battle: Battle,
  target: Fighter,
  amount: number,
  { name, by, till, isSparing = false }: { name: string; by: string; till: Sapped['till']; isSparing?: boolean },
  draw: Draw
): Beat[] {
  const isWarded = target.hp > 0 && target.effects.some((one) => one.boon?.wardsDeath);
  const lost = Math.min(amount, target.maxHp - (isWarded || isSparing ? 1 : 0));
  if (target.dead || target.gone || lost <= 0 || hasBoon(target, 'wholeHp')) return [];
  target.maxHp -= lost;
  const ofIt = (one: Sapped): boolean => one.name === name && one.from === by && one.till === till;
  const before = target.sapped?.find(ofIt)?.amount ?? 0;
  target.sapped = [
    ...(target.sapped ?? []).filter((one) => !ofIt(one)),
    { name, from: by, amount: before + lost, till },
  ];
  target.hp = Math.min(target.hp, target.maxHp);
  const beats: Beat[] = [{ is: 'sapped', who: target.id, name, amount: lost, maxHp: target.maxHp }];
  return amount >= target.maxHp + lost && !isSparing ? [...beats, ...die(battle, target, draw)] : beats;
}

/**
 * Leaves on a creature what goes on harming it, where it is under what that lies on it under alone (see `Festering`),
 * in place of what there is of it from the same one.
 */
function fester(battle: Battle, target: Fighter, given: Festering, from: EffectFrom): Beat[] {
  const ofIt = (one: EffectOn): boolean => one.festers !== undefined && one.name === from.name && one.from === from.by;
  if (given.while && !bears(target.effects, { name: from.name, from: from.by }, given.while)) return [];
  if (festersAlready(target, given)) return [];
  const had = target.effects.some(ofIt);
  target.effects = target.effects.filter((one) => !ofIt(one));
  target.effects.push({
    name: from.name,
    from: from.by,
    festers: placedFor(battle, target, asHardAs(given, from.save?.dc), from),
    ...(given.shares ? { shares: true } : {}),
    ...lastingOf(battle, given.until, from, target),
    ...tiedBy(given),
  });
  const clings = given.clings ? { clings: true as const } : {};
  return had ? [] : [{ is: 'festers', who: target.id, name: from.name, ...clings, on: true }];
}

/**
 * Sends a creature off to another plane for good: out of the fight, which no spell ending brings it back to; one
 * already out of it does not come back.
 */
function sendAway(target: Fighter, from: EffectFrom): Beat[] {
  const out = target.gone === true;
  target.gone = true;
  const kept = from.bound ? { bound: from.bound, level: from.level } : {};
  const way = from.ownWay ? { ownWay: from.ownWay } : {};
  target.effects.push({ name: GONE, from: from.by, ...kept, ...way });
  return [{ is: out ? 'away' : 'gone', who: target.id }];
}

/** Ends what lasts only while two are on the same plane between one that has gone to another and everybody else. */
export function partFrom(battle: Battle, gone: Fighter): Beat[] {
  return battle.fighters.flatMap((one) =>
    dropEffects(one, ({ from, whileAlive }) => whileAlive === 'here' && (one === gone || from === gone.id))
  );
}

/** Has one hurt by somebody, or by nobody, roll its save again against what is on it that it may end so. */
function saveAsHurt(battle: Battle, target: Fighter, by: string | undefined, draw: Draw): Beat[] {
  return saveAgain(
    battle,
    target,
    ({ from, onHurt }) => (onHurt?.by === 'others' && from === by ? undefined : onHurt),
    draw
  );
}

/**
 * Has a creature roll again the saves some of what is on it says it does, once for all of one name from the same one,
 * each ending what asks it where it is made.
 */
function saveAgain(
  battle: Battle,
  target: Fighter,
  askedBy: (one: EffectOn) => EffectOn['onHurt'],
  draw: Draw
): Beat[] {
  const beats: Beat[] = [];
  const asked = new Map<string, EffectOn>();
  for (const one of target.effects) if (askedBy(one)) asked.set(`${one.from} ${one.name}`, one);
  for (const one of asked.values()) {
    const save = askedBy(one);
    if (!save) continue;
    const { name, from } = one;
    const ofIt = (other: EffectOn): boolean =>
      other.name === name && other.from === from && askedBy(other) !== undefined;
    const brings = target.effects.filter(ofIt).flatMap(({ condition }) => condition ?? []);
    const against = againstWhatLies(battle, one, { eased: save.eased, brings });
    const rolled = rollSave(battle, target, save.ability, save.dc, against, draw);
    beats.push(rolled.beat, ...(rolled.made ? endSaved(target, ofIt) : []));
  }
  return beats;
}

/** Whether an effect is the end of a creature for being no harder to beat than it is. */
export function isKilledOutright(effect: HitEffect, target: Fighter): boolean {
  const { dies, killsOfChallenge } = effectFor(effect, target);
  return dies === true || (killsOfChallenge !== undefined && target.creature.cr <= killsOfChallenge);
}

/** What an effect does to somebody, by the hit points left to it, the fewest it has a word for (see `HitEffect.atMost`). */
export function effectFor(effect: HitEffect, target: Fighter): HitEffect {
  return hasAtMost(effect, target) ? effectFor(effect.atMost.effect, target) : effect;
}

function hasAtMost(effect: HitEffect, { hp }: Fighter): effect is HitEffect & Required<Pick<HitEffect, 'atMost'>> {
  return effect.atMost !== undefined && hp <= effect.atMost.hp;
}

/** What becomes of one the damage of an effect has just brought down, where the effect says (see `HitEffect.fells`). */
function lieFelled(battle: Battle, target: Fighter, effect: HitEffect, from: EffectFrom, draw: Draw): Beat[] {
  if (effect.slays) return die(battle, target, draw);
  if (!effect.fells) return [];
  return [
    ...settleDying(target),
    ...effect.fells.flatMap((one) => bring(battle, target, { ...one, minutes: Number(one.minutes ?? 1) }, from)),
  ];
}

/** Has one that harm has left with no hit points die of it, where it has not, and be dust (see `HitEffect.dusts`). */
function turnToDust(battle: Battle, target: Fighter, draw: Draw): Beat[] {
  if (target.hp > 0 || target.dust || target.gone) return [];
  const beats = die(battle, target, draw);
  if (!target.dead) return beats;
  target.dust = true;
  return [...beats, { is: 'dusts', who: target.id }];
}

/** The rounds a body takes to thaw that the cold has frozen to a statue, where nothing of it is printed: an hour. */
const THAWS_IN = 600;

/** Has one that harm has killed stand there as a statue of ice (see `HitEffect.freezes`). */
function turnToIce(target: Fighter): Beat[] {
  if (!target.dead || target.dust || target.gone || target.statue) return [];
  target.statue = THAWS_IN;
  return [{ is: 'freezes', who: target.id }];
}

/** Has the body of one that harm has killed be taken up into whoever did it (see `HitEffect.absorbs`). */
function takeUp(by: Fighter, target: Fighter): Beat[] {
  if (!target.dead || target.dust || target.gone) return [];
  target.dust = true;
  return [{ is: 'absorbs', who: by.id, target: target.id }];
}

/** Takes the dice of an effect off a score of somebody, who dies of it with none left (see `HitEffect.lowers`). */
function lower(
  battle: Battle,
  target: Fighter,
  { ability, dice, until }: NonNullable<HitEffect['lowers']>,
  from: EffectFrom,
  draw: Draw
): Beat[] {
  if (target.dead || target.gone) return [];
  const amount = rollDice(dice, draw).total;
  const ofIt = (one: EffectOn): boolean => one.name === from.name && one.lowers !== undefined && one.until === until;
  const had = target.effects.find(ofIt);
  if (had) had.lowers = { ...had.lowers, [ability]: (had.lowers?.[ability] ?? 0) + amount };
  else target.effects.push({ name: from.name, from: from.by, until, lowers: { [ability]: amount } });
  const score = Math.max(0, scoreOf(target, ability));
  const beats: Beat[] = [{ is: 'lowered', who: target.id, name: from.name, ability, amount, score }];
  return score > 0 ? beats : [...beats, ...die(battle, target, draw)];
}

/** Has somebody age the years an effect rolls, which may be undone for a day alone (see `EffectOn.aged`). */
function age(target: Fighter, { dice, times }: NonNullable<HitEffect['ages']>, from: EffectFrom, draw: Draw): Beat[] {
  const isAgeless = target.creature.traits?.some(({ ageless }) => ageless) === true;
  if (target.dead || target.gone || isAgeless) return [];
  const { name, by } = from;
  const years = rollDice(dice, draw).total * times;
  target.effects.push({ name, from: by, until: 'minute', turns: ROUNDS_A_DAY, aged: years });
  return [{ is: 'ages', who: target.id, name, years }];
}

/** The name of the effect that takes the action of a turn away. */
export const LOSES_ACTION = 'loses action';

/** A way something is pushed along, and whether that is over the ground, into what it comes to there. */
type Along = Spot & { readonly isLow?: true };

/**
 * The way a creature goes as it is pushed straight away from another, or pulled toward it, from the cell it is on until
 * something is in the way: a wall, a shut door, or somebody else; and the pit it comes to over there. One pushed
 * `along` a way goes that way, a step at a time to the cell nearest where the way would have it be. One in less room
 * than it takes up is moved along that. One goes no farther than over the first open pit, but where it is thrown
 * `along` a way that is not `isLow`, coming down where that ends, or is in the air by itself. Whoever throws it so is
 * not in its way itself. One in chains goes nowhere (see `isChained`).
 */
export function wayShoved(
  battle: Battle,
  from: Footing,
  target: Fighter,
  feet: number,
  along?: Along
): { way: number[]; pit?: Snare } {
  const { grid } = battle.ground;
  const isThrown = along !== undefined && !along.isLow;
  const inWay = othersAbout(battle, target).filter((other) => !isThrown || other !== from);
  const taken = new Set(inWay.flatMap((other) => footprintOf(grid, other)));
  const midOf = (one: Footing, at: number): { x: number; y: number } => ({
    x: (at % grid.cols) + one.span / 2,
    y: Math.floor(at / grid.cols) + one.span / 2,
  });
  const source = midOf(from, from.at);
  const lead = along ? Math.max(Math.abs(along.x), Math.abs(along.y)) || 1 : 1;
  const way = [target.at];
  const mover = moverOf(target);
  const narrowest = hasRoom(battle.ground, target, true) ? target.span : mover.narrowest;
  const pushed = gaitOn(battle.ground, { ...mover, flies: true, opens: false, narrowest });
  const own = gaitOn(battle.ground, mover);
  const [hedged, winds] = [hedgedOff(battle, target), windBars(battle, target)];
  const comesDown = (at: number): Snare | undefined =>
    (target.up ?? 0) !== 0 || own.isOpen(at) ? undefined : pitUnder(battle, { at, span: target.span });
  let pit: Snare | undefined;
  let at = target.at;
  for (let left = isChained(target) ? 0 : Math.abs(feet), step = 1; left >= 5 && !pit; left -= 5, step++) {
    const here = midOf(target, at);
    const dx = here.x - source.x;
    const dy = here.y - source.y;
    const far = Math.max(Math.abs(dx), Math.abs(dy)) || 1;
    const stepX = along
      ? Math.round((along.x / lead) * step) - Math.round((along.x / lead) * (step - 1))
      : Math.round(dx / far) * Math.sign(feet);
    const stepY = along
      ? Math.round((along.y / lead) * step) - Math.round((along.y / lead) * (step - 1))
      : Math.round(dy / far) * Math.sign(feet);
    const col = (at % grid.cols) + stepX;
    const row = Math.floor(at / grid.cols) + stepY;
    if ((stepX === 0 && stepY === 0) || col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) break;
    const next = row * grid.cols + col;
    const spot = { at: next, span: target.span };
    if (!pushed.mayStep(at, next) || footprintOf(grid, spot).some((cell) => taken.has(cell))) break;
    if (hedged(at, next) || winds(at, next)) break;
    if (at === target.at && pitOf(battle.ground, target) && !spaceAt(battle.ground, target, next).up) break;
    at = next;
    way.push(next);
    if (!isThrown) pit = comesDown(next);
  }
  return { way, pit: isThrown ? comesDown(at) : pit };
}

/** What moves a creature: by what name, along what way where not straight away, and whether it is thrown up. */
interface ShovedBy {
  readonly name: string;
  readonly along?: Along;
  readonly isHurled?: true;
}

/**
 * Moves a creature straight away from another, or toward it, or `along` a way, as far as that goes (see `wayShoved`):
 * into the pit it comes to, there and then. One moved along the ground may brace itself against that (see `bracedBy`).
 */
export function shove(
  battle: Battle,
  from: Fighter,
  target: Fighter,
  feet: number,
  { name, along, isHurled }: ShovedBy,
  draw: Draw
): Beat[] {
  const { way, pit } = wayShoved(battle, from, target, feet, along);
  if (way.length === 1) return [];
  const { less, beats } = isHurled
    ? { less: 0, beats: [] }
    : bracedBy(battle, target, { by: from, name, way, intoPit: pit !== undefined });
  if (less > 0) {
    const kept = way.slice(0, way.length - less / FEET_A_CELL);
    return kept.length > 1 ? [...beats, ...pushTo(battle, target, kept)] : beats;
  }
  return [...pushTo(battle, target, way), ...(pit ? fallIn(battle, pit, target, draw) : [])];
}

/**
 * Has a creature be at the end of a way it is pushed along, with whoever it brings along, and out of the grip of
 * others, but for one in chains (see `isChained`).
 */
export function pushTo(battle: Battle, target: Fighter, way: number[]): Beat[] {
  if (isChained(target)) return [];
  target.at = way[way.length - 1];
  target.climbing = undefined;
  return [
    { is: 'walk', who: target.id, way, feet: 0, how: 'pushed' },
    ...bringAlong(battle, target),
    ...letGoAll(battle),
  ];
}

/** Has a creature be in the space of the one that pulls it in, as near to where it was as there is room for it there. */
function pullIn(battle: Battle, by: Fighter, target: Fighter): Beat[] {
  const { grid } = battle.ground;
  const cells = new Set(footprintOf(grid, by));
  if (footprintOf(grid, target).some((cell) => cells.has(cell))) return [];
  const fits = (at: number): boolean => {
    const space = spaceOf(grid, { at, span: target.span });
    return space.length === target.span ** 2 && (space.every((cell) => cells.has(cell)) || target.span > by.span);
  };
  const [at] = [...cells].filter(fits).sort((a, b) => feetFromTo(battle, target, a) - feetFromTo(battle, target, b));
  return at === undefined ? [] : pushTo(battle, target, [target.at, at]);
}

function feetFromTo({ ground: { grid } }: Battle, { at, span }: Fighter, to: number): number {
  return feetBetween(grid, { at, span }, { at: to, span });
}

/**
 * Pushes a creature as far as whoever does it likes, or pulls it as much nearer, five feet at a time up to so many
 * feet, or leaves it where it is (see `HitEffect.pushes`). One left to itself moves it all the way, but pushes nobody
 * off that a friend of its stands beside, unless into a pit.
 */
function pushAsLiked(
  battle: Battle,
  by: Fighter,
  target: Fighter,
  { feet, noLarger }: NonNullable<HitEffect['pushes']>,
  { name, along }: { readonly name: string; readonly along?: Spot },
  draw: Draw
): Beat[] {
  if (noLarger && !isNoLarger(target, noLarger)) return [];
  const { way, pit } = wayShoved(battle, by, target, feet, along);
  const id = (far: number): string => `${feet < 0 ? 'pull' : 'push'}-${far}`;
  const far = way.slice(1).map((_, at) => (way.length - 1 - at) * FEET_A_CELL);
  if (far.length < 1) return [];
  const options = far.map((one) => ({ id: id(one), name, way: id(one) }));
  const isEngaged = friendsOf(battle, by).some(
    (one) => one !== by && isUp(one) && feetBetween(battle.ground.grid, one, target) <= FEET_A_CELL
  );
  const about = { is: 'moves', who: by.id, at: target.id, name } as const;
  const pick = decide(battle, by, about, options, () => (feet > 0 && isEngaged && !pit ? PASS : options[0].id));
  const moved = far.find((one) => id(one) === pick);
  return moved ? shove(battle, by, target, moved * Math.sign(feet), { name, along }, draw) : [];
}

/**
 * Has a creature pushed five feet to a space nobody is in and it could stay in, of its own choosing: clear of what
 * spells left lying first, then the farthest from whoever pushes it. With none about it falls prone where it is.
 */
function oust(battle: Battle, by: Fighter, target: Fighter, { name }: EffectFrom): Beat[] {
  const { grid } = battle.ground;
  const taken = new Set(othersAbout(battle, target).flatMap((other) => footprintOf(grid, other)));
  const lying = new Set(battle.standing.flatMap((one) => [...cellsOfStanding(battle, one)]));
  const gait = gaitOn(battle.ground, moverOf(target));
  const isOn = (at: number, cells: ReadonlySet<number>): boolean =>
    footprintOf(grid, { at, span: target.span }).some((cell) => cells.has(cell));
  const midOf = ({ at, span }: Footing): number[] => [
    (at % grid.cols) + span / 2,
    Math.floor(at / grid.cols) + span / 2,
  ];
  const farOff = (at: number): number =>
    Math.hypot(...midOf({ at, span: target.span }).map((one, nth) => one - midOf(by)[nth]));
  const [next] = WAYS_ABOUT.flatMap(({ x, y }) => {
    const [col, row] = [(target.at % grid.cols) + x, Math.floor(target.at / grid.cols) + y];
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) return [];
    const at = row * grid.cols + col;
    return gait.isOpen(at) && gait.mayStep(target.at, at) && !isOn(at, taken) ? [at] : [];
  }).sort((a, b) => Number(isOn(a, lying)) - Number(isOn(b, lying)) || farOff(b) - farOff(a));
  if (next === undefined) return bring(battle, target, { is: 'prone' }, { name, by: by.id });
  return pushTo(battle, target, [target.at, next]);
}

/** The ways one is thrown that a die has it: one for each of the cells about a cell. */
const WAYS_ABOUT: readonly Spot[] = [
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
  { x: -1, y: -1 },
];

/**
 * Throws a creature a way a die has it, till something is in the way (see `HitEffect.hurled`): it comes down on the
 * ground, or against what is in the way, and is harmed by how far it was thrown, as whoever it is thrown at is who
 * fails to get out of the way.
 */
function hurl(
  battle: Battle,
  thrower: Fighter,
  target: Fighter,
  { feet, dc }: NonNullable<HitEffect['hurled']>,
  from: EffectFrom,
  draw: Draw
): Beat[] {
  const { grid } = battle.ground;
  const way = WAYS_ABOUT[rollDie(WAYS_ABOUT.length, draw) - 1];
  const how = { name: from.name, along: way, isHurled: true as const };
  const beats = [...loosen(thrower, target), ...shove(battle, thrower, target, feet, how, draw)];
  const flown = beats.flatMap((beat) => (beat.is === 'walk' && beat.who === target.id ? beat.way.slice(1) : []));
  const went = flown.length * FEET_A_CELL;
  const next = {
    x: (target.at % grid.cols) + way.x,
    y: Math.floor(target.at / grid.cols) + way.y,
  };
  const isOff = next.x < 0 || next.y < 0 || next.x >= grid.cols || next.y >= grid.rows;
  const ahead = new Set(
    went < feet && !isOff ? footprintOf(grid, { at: next.y * grid.cols + next.x, span: target.span }) : []
  );
  const struck = othersAbout(battle, target).filter(
    (one) => one !== thrower && footprintOf(grid, one).some((cell) => ahead.has(cell))
  );
  const harm: DamageRoll = { dice: `${Math.floor(went / 10)}d6`, type: 'bludgeoning' };
  const damage = went < 10 ? [] : [harm];
  const shared = new Map(damage.map((roll) => [roll, rollDice(roll.dice, draw)]));
  beats.push(...inflict(battle, thrower, target, { damage }, from, { shared, magical: true }, draw));
  const asked: SaveAsked = { save: 'dex', dc, fail: { damage, conditions: [{ is: 'prone' }] } };
  return [...beats, ...askSaves(battle, thrower, struck, asked, { name: from.name }, draw, shared)];
}

/** Has a creature let go of one it throws, however near that one comes down. */
function loosen(thrower: Fighter, target: Fighter): Beat[] {
  return dropEffects(target, (one) => one.condition === 'grappled' && one.from === thrower.id);
}

/**
 * Moves a creature where the one who moves it puts it (see `HitEffect.flung`), where it may be put there, and holds it
 * up off the ground there, or where it stays, till the time the effect gives.
 */
function fling(
  battle: Battle,
  mover: Fighter,
  target: Fighter,
  { feet, until }: NonNullable<HitEffect['flung']>,
  to: PutAt | undefined,
  from: EffectFrom
): Beat[] {
  const isMine = (one: EffectOn): boolean => one.holdsUp === true && one.name === from.name && one.from === from.by;
  target.effects = target.effects.filter((one) => !isMine(one));
  target.effects.push({ name: from.name, from: from.by, holdsUp: true, ...lastingOf(battle, until, from, target) });
  const range = battle.spellOf(from.name)?.range ?? 0;
  if (!to || !mayBeFlungTo(battle, mover, target, feet, range, to)) return [];
  return [...putTo(battle, target, to), ...letGoAll(battle)];
}

/**
 * The way from a creature to a cell, straight, over the ground: where it is pushed so, and how many feet off that is.
 */
function wayOfThrust({ ground: { grid } }: Battle, target: Fighter, at: number): { along: Along; feet: number } {
  const x = (at % grid.cols) - (target.at % grid.cols);
  const y = Math.floor(at / grid.cols) - Math.floor(target.at / grid.cols);
  return { along: { x, y, isLow: true }, feet: Math.max(Math.abs(x), Math.abs(y)) * FEET_A_CELL };
}

/**
 * Whether a creature may be pushed straight to a cell by what pushes it so many feet at most (see `HitEffect.thrust`),
 * with nothing in the way: over the ground, or as high off it as it is put.
 */
export function mayBeThrustTo(battle: Battle, target: Fighter, feet: number, to: PutAt): boolean {
  if (to.up) return mayBeFlungTo(battle, target, target, feet, Infinity, to);
  const asked = wayOfThrust(battle, target, to.at);
  if (asked.feet < FEET_A_CELL || asked.feet > feet) return false;
  const { way } = wayShoved(battle, target, target, asked.feet, asked.along);
  return way[way.length - 1] === to.at;
}

/**
 * Pushes a creature straight to where whoever pushes it has it go (see {@link mayBeThrustTo}), to fall from up there
 * where it may be pushed up at all.
 */
function thrust(
  battle: Battle,
  by: Fighter,
  target: Fighter,
  { feet, up }: NonNullable<HitEffect['thrust']>,
  { name, to }: { readonly name: string; readonly to: PutAt },
  draw: Draw
): Beat[] {
  if ((to.up && !up) || !mayBeThrustTo(battle, target, feet, to)) return [];
  if (!to.up) {
    const asked = wayOfThrust(battle, target, to.at);
    return shove(battle, by, target, asked.feet, { name, along: asked.along }, draw);
  }
  return [...putTo(battle, target, to), ...letGoAll(battle)];
}

/** Has a creature be somewhere it is moved to, up off the ground or on it, with whoever it brings along. */
function putTo(battle: Battle, target: Fighter, to: PutAt): Beat[] {
  const [before, high] = [target.at, target.up ?? 0];
  target.at = to.at;
  target.up = to.up;
  const beats: Beat[] = [];
  if (before !== to.at) beats.push({ is: 'walk', who: target.id, way: [before, to.at], feet: 0, how: 'pushed' });
  if ((target.up ?? 0) !== high) beats.push({ is: 'rise', who: target.id, up: target.up ?? 0 });
  return [...beats, ...bringAlong(battle, target)];
}

/**
 * Whether a creature may be moved where it is put by one who moves it so many feet at most, as far as a spell of a
 * range reaches from it: no further from where it was than that, up or down as much as across, nor out of the range,
 * nor through a ceiling, and onto nothing solid, where nobody else stands, and it may be carried straight to. Over a
 * drop it falls once nothing holds it up.
 */
export function mayBeFlungTo(
  battle: Battle,
  mover: Footing,
  target: Fighter,
  feet: number,
  range: number,
  to: PutAt
): boolean {
  const { grid } = battle.ground;
  const put = { at: to.at, span: target.span, ...(to.up ? { up: to.up } : {}) };
  const cells = footprintOf(grid, put);
  if (cells.length < target.span ** 2 || (to.up ?? 0) > headroomOf(battle.ground, put)) return false;
  const taken = new Set(othersAbout(battle, target).flatMap((other) => footprintOf(grid, other)));
  if (cells.some((cell) => taken.has(cell) || groundIs(battle.ground, cell, GROUND.solid))) return false;
  return mayBeCarried(battle.ground, mover, target, put, feet, range);
}

/**
 * The highest a creature may be put over a cell by one who moves it so many feet at most, as far as a spell of a range
 * reaches from it (see `mayBeFlungTo`), five feet at a time down from as high over the ground as the feet take it from
 * where it is; nought where it may be put nowhere up off the ground there.
 */
export function highestFlungTo(
  battle: Battle,
  mover: Footing,
  target: Fighter,
  feet: number,
  range: number,
  at: number
): number {
  for (let up = (target.up ?? 0) + feet; up > 0; up -= FEET_A_CELL) {
    if (mayBeFlungTo(battle, mover, target, feet, range, { at, up })) return up;
  }
  return 0;
}

/** Lets go of whatever each fighter can no longer hold on to, as one was put somewhere else (see `letGo`). */
export function letGoAll(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) => (one.dead || one.gone ? [] : letGo(battle, one)));
}

/** What a save is asked by. */
export interface AskedBy extends Partial<EffectFrom> {
  name: string;
  spell?: boolean;
  eased?: boolean;
  plus?: number;
  dc?: number;
  /** What one who makes it is inured to it by, where that is not its name (see `riderOf`). */
  inuredAs?: string;
  /** The way the line that asks it runs, for what failing it pushes along (see `EffectWhen.along`). */
  along?: Spot;
  /** Where what failing it moves is put (see `EffectWhen.to`). */
  to?: PutAt;
  /**
   * The modifier of the ability it is asked by, where it asks a contest rather than a save (see `SaveAgainst.contest`).
   */
  contest?: number;
  /** The ability that is, where it is not the one spells are cast by. */
  contestBy?: Ability;
  /** The spell whose hand asks it, where one with a strength of its own does (see `handCheckOf`). */
  contestHand?: Spell;
  /** The one kind of harm what it adds goes to, where it adds to harm of that kind alone (see `askSaves`). */
  plusFor?: DamageKind;
  /** What the blow it follows dealt (see `EffectWhen.taken`). */
  taken?: readonly DamagePart[];
  /** Where it comes from at those it is asked of, for the cover they have from it (see `coverFrom`). */
  origin?: Footing;
  /** The same for each of those it is asked of, where it comes at them from several places (see `Spell.places`). */
  origins?: (one: Fighter) => Footing;
  /** Whether it has been turned back at whoever asks it, whom nothing they wear keeps it off then (see `keptOff`). */
  turned?: true;
  /** Whether it comes with a blow struck at the same one, which has that one roll again what being wronged asks. */
  withBlow?: boolean;
  /** Whether it is rolled at a disadvantage, for how those it is asked of came by it. */
  hindered?: boolean;
  /** What whoever asks it does about those it asks it of, before any of them has rolled (see `bendAgainst`). */
  asks?: (asked: SaveAsked, targets: readonly Fighter[]) => Beat[];
  /** What whoever asks it does about the dice of what failing it deals (see {@link OnRolls}). */
  rethrows?: OnRolls;
}

/**
 * What a blow, or anything else that is no spell, that asks a contest in place of a save asks it by: the same ability.
 */
export function ownContestOf(
  source: Fighter,
  { contested, save, skilled }: Pick<SaveAsked, 'contested' | 'save' | 'skilled'>
): Pick<SaveAgainst, 'contest' | 'contestBy'> {
  return contested ? { contest: checkBonusOf(source, save, skilled ? skillOf(save) : undefined), contestBy: save } : {};
}

/**
 * What the save of an action somebody takes is rolled against, with the contest it asks in place of one, if it does.
 */
export function againstDeed(source: Fighter, action: SaveAction): SaveAgainst {
  return againstOf(action, { name: action.name, ...ownContestOf(source, action), origin: source }, source.id);
}

/** Whether anything of what is brought on somebody moves it from where it is, or knocks it down. */
function unseats(brought: readonly (HitEffect | undefined)[]): boolean {
  return brought.some(
    (one) =>
      one !== undefined &&
      ((one.push ?? one.pushes ?? one.pulledIn ?? one.ousted ?? one.flung ?? one.thrust) !== undefined ||
        one.conditions?.some(({ is }) => is === 'prone') === true)
  );
}

/**
 * What a save is rolled against: what asks for it, and the conditions failing it brings, by all it does to the one who
 * rolls it, where that is known (see `broughtOn`).
 */
export function againstOf(
  {
    fail,
    worse,
    harderOn,
    easedFor,
    sureFor,
    byMagic,
    skilled,
    uncovered,
  }: Pick<SaveAsked, 'fail' | 'worse' | 'harderOn' | 'easedFor' | 'sureFor' | 'byMagic' | 'skilled' | 'uncovered'>,
  {
    name,
    spell,
    level,
    eased,
    contest,
    contestBy,
    contestHand,
    origin,
    hindered,
    alone,
  }: Pick<
    AskedBy,
    'name' | 'spell' | 'level' | 'eased' | 'contest' | 'contestBy' | 'contestHand' | 'origin' | 'hindered' | 'alone'
  >,
  by: string | undefined,
  brought: readonly (HitEffect | undefined)[] = [fail, worse]
): SaveAgainst {
  const brings = conditionsBrought(brought);
  return {
    name,
    by,
    spell,
    eased,
    brings,
    ...(alone ? { alone } : {}),
    ...(level === undefined ? {} : { level }),
    deals: kindsOf(fail),
    ...(unseats(brought) ? { unseats: true } : {}),
    ...(byMagic ? { magic: true } : {}),
    ...(fail?.gives?.flees === 'turned' ? { turns: true } : {}),
    ...(harderOn ? { harderOn } : {}),
    ...(easedFor ? { easedFor } : {}),
    ...(sureFor ? { sureFor } : {}),
    ...(contest === undefined ? {} : { contest }),
    ...(contestBy === undefined ? {} : { contestBy }),
    ...(contestHand === undefined ? {} : { contestHand }),
    ...(skilled ? { skilled } : {}),
    ...(uncovered ? { uncovered } : {}),
    ...(origin ? { from: origin } : {}),
    ...(hindered ? { hindered } : {}),
  };
}

/** The rolls of what a save asked deals, thrown once for all those it is dealt to. */
export function sharedRollsOf(
  asked: Pick<SaveAsked, 'fail'>,
  draw: Draw,
  rethrows?: OnRolls
): Map<DamageRoll, DamageThrown> {
  const shared = new Map<DamageRoll, DamageThrown>();
  throwOnce(shared, asked.fail, draw, rethrows);
  return shared;
}

/**
 * The rays a die rolled for one picks of some: the one its face names, or, on the face past the last of them, two
 * more, each rolled for again as long as it comes up that face, as a die of one face fewer is.
 */
export function raysFor(rays: readonly SpellRay[], draw: Draw): SpellRay[] {
  const face = rollDie(rays.length + 1, draw);
  if (face <= rays.length) return [rays[face - 1]];
  return [rays[rollDie(rays.length, draw) - 1], rays[rollDie(rays.length, draw) - 1]];
}

/** How many times on average one of so many rays strikes one it is asked of (see `raysFor`). */
export function rayOdds(rays: number): number {
  return (1 + 2 / rays) / (rays + 1);
}

/**
 * What is done about the dice of what asks a save: what whoever asks it does, or the most of them of a spell left so,
 * and what it does then by its inspiration (see `inspiring`).
 */
export function onRolls(
  battle: Battle,
  source: Fighter,
  { name, rethrows }: Pick<AskedBy, 'name' | 'rethrows'>,
  draw: Draw,
  tell: (beat: Beat) => void
): OnRolls | undefined {
  const isMost = battle.standing.some((one) => one.most && one.spell === name && one.from === source.id);
  return oneAfterAnother(
    rethrows ?? (isMost ? mostThrown : undefined),
    inspiring(battle, source, { name }, draw, tell)
  );
}

/** Where what asks a save comes from at one, of the several places it comes from (see `AskedBy.origins`). */
function originAt({ origins }: AskedBy, one: Fighter): Pick<AskedBy, 'origin'> {
  return origins ? { origin: origins(one) } : {};
}

/**
 * Asks every one of some creatures for a save, and deals each what it comes to, with the rolls thrown for them
 * all, or those thrown already for things it is dealt to as well. What the caster adds goes to one roll of harm:
 * of rays, the roll of the first struck that deals harm, of the kind it goes to where it goes to one kind alone.
 */
export function askSaves(
  battle: Battle,
  source: Fighter,
  targets: Fighter[],
  asked: SaveAsked,
  from: AskedBy,
  draw: Draw,
  shared?: ReadonlyMap<DamageRoll, DamageThrown>
): Beat[] {
  const beats: Beat[] = [];
  const doneTo = onRolls(battle, source, from, draw, tellOf(beats));
  const thrown = new Map(shared ?? sharedRollsOf(asked, draw, doneTo));
  const engulfs = { by: source, name: from.name, harm: harmOnAverage(asked.fail), is: 'engulfs' as const };
  const field = asked.area && !from.turned ? raisedAgainst(battle, targets, engulfs) : null;
  const those = field ? targets.filter((one) => !field.isKept(one)) : targets;
  beats.push(...(field?.beats ?? []), ...(from.asks?.(asked, those) ?? []));
  const dc = asked.dc ?? from.dc ?? 10;
  const effectFrom: EffectFrom = {
    name: from.name,
    by: source.id,
    save: { ability: asked.save, dc },
    turns: from.turns,
    held: from.held,
    level: from.level,
    ...(asked.byMagic ? { magic: true } : {}),
    ...(asked.inures?.after === 'over' ? { inures: asked.inures.kin ?? [source.id] } : {}),
    ...(asked.inures?.after === 'saved' ? { inuresSaved: asked.inures.kin ?? [source.id] } : {}),
    ...(asked.inures?.rounds === undefined ? {} : { inuresFor: asked.inures.rounds }),
    ...(from.alone ? { alone: true } : {}),
    ...(from.bound ? { bound: from.bound } : {}),
  };
  const isMundane = from.spell !== true && !asked.byMagic && !battle.spellOf(from.name);
  const magic = { magical: true, ...(isMundane ? { mundane: true } : {}) };
  const contest = from.contest === undefined ? ownContestOf(source, asked) : {};
  let boosted: SpellRay | undefined;
  for (const target of those) {
    if (target.dead || target.gone) continue;
    const rider = reachedWithin(battle, target, asked);
    if (rider) {
      const { asks: _, ...rest } = from;
      const ask = (): Beat[] => askSaves(battle, source, [rider], asked, rest, draw, thrown);
      beats.push(...throughBody(battle, target, rider, ask));
      continue;
    }
    if (isUnmoved(battle, target, source.id, from)) {
      beats.push(unmovedBy(target, from));
      continue;
    }
    const before = beats.length;
    const likenesses = asked.area ? phantasmsOf(target) : 0;
    const likeness = { dc, name: from.name, by: source.id, spell: from.spell };
    beats.push(...askPhantasms(battle, target, likenesses, { ...asked, ...likeness }, draw));
    beats.push(...wrong(battle, target, source), ...stirUp(battle, target, 'attack'));
    if (source.side !== target.side) fightsOn(battle, source, 'asks');
    if (!from.withBlow) beats.push(...saveAsWronged(battle, target, source, draw));
    const rays = asked.rayTable && raysFor(asked.rayTable, draw);
    if (rays) beats.push({ is: 'ray', who: target.id, colours: rays.map((ray) => ray.colour) });
    const struck = rays?.map((ray): SaveAsked => ({ ...asked, ...ray })) ?? [asked];
    const facing = rays ? { ...asked, fail: struck.reduce((all, one) => mergeOf(all, one.fail ?? {}), {}) } : asked;
    const against = {
      ...againstOf(facing, { ...from, ...contest, ...originAt(from, target) }, source.id, broughtOn(target, struck)),
      grave: isGraveFor(target, struck),
    };
    const known = unrolledOf(asked, target, source);
    const isSpared = ['unharmed', 'spared'].includes(meetsSpellOf(target, against)?.how ?? '');
    const lets =
      known === undefined && !isSpared && givesIn(battle, target, source, { asked: struck, name: from.name });
    const save = lets
      ? { made: false, by: 0, beat: yielded(target, from.name, asked.save) }
      : known === undefined
        ? rollSave(battle, target, savedBy(battle, target, asked, dc, against), dc, against, draw)
        : { made: known, by: 0 };
    const isMet = from.spell === true && !from.turned && 'face' in save;
    const off = isMet
      ? keptOff(battle, target, source, { ...from, made: save.made, face: save.face }, draw)
      : undefined;
    const most = asked.mostOn !== undefined && countsAsOneOf(target.creature, asked.mostOn);
    if ('beat' in save) beats.push(save.beat);
    if (save.made && asked.inures) {
      inure(target, from.inuredAs ?? from.name, asked.inures.kin ?? [source.id], asked.inures);
    }
    if (off) {
      const { asks: _asks, ...rest } = from;
      beats.push(...off.beats);
      if (off.asOwn !== undefined) {
        if (from.held) beats.push(...stopHolding(battle, source), ...stopHolding(battle, target));
        if (from.held) target.holding = from.name;
        const own = { ...rest, turned: true as const, dc: off.asOwn, origin: target };
        beats.push(...askSaves(battle, target, [source], { ...asked, dc: off.asOwn }, own, draw));
      } else if (off.isBack) {
        beats.push(...askSaves(battle, source, [source], asked, { ...rest, turned: true }, draw, thrown));
      }
      continue;
    }
    for (const [at, each] of struck.entries()) {
      throwOnce(thrown, each.fail, draw, doneTo);
      const ray = rays?.[at];
      boosted ??= ray && kindsOf(ray.fail).some((kind) => (from.plusFor ?? kind) === kind) ? ray : undefined;
      const plus = ray === boosted ? from.plus : 0;
      const spry = each.save === 'dex' && each.half === true && evades(battle, target);
      if (!save.made) {
        const { worse, worseBy, skipsBy } = each;
        const isPast = (most: number | undefined): boolean => most !== undefined && save.by >= most;
        const effect = !worse
          ? (each.fail ?? {})
          : isPast(skipsBy)
            ? worse
            : isPast(worseBy)
              ? mergeOf(each.fail ?? {}, worse)
              : (each.fail ?? {});
        const later = worseBy === undefined && !isPast(skipsBy) ? worse : undefined;
        const when = {
          ...magic,
          asked: true,
          plus,
          shared: most ? mostOf(each.fail) : thrown,
          along: from.along,
          ...(from.to ? { to: from.to } : {}),
          ...(from.taken ? { taken: from.taken } : {}),
          ...(spry ? { share: 0.5 } : {}),
        };
        const kept = { worse: later, hold: each.hold, full: each.full };
        beats.push(...inflict(battle, source, target, effect, effectFrom, when, draw, kept));
        beats.push(...keepShape(battle, target, each, effectFrom));
        const isBurnt =
          from.spell && takenIn(beats.slice(before), target).some(({ type, amount }) => type === 'fire' && amount > 0);
        if (isBurnt) beats.push(...flareUp(battle, target, draw));
      } else if (each.half && !spry && !isSpared) {
        const when = { ...magic, asked: true, plus, shared: most ? mostOf(each.fail) : thrown, share: 0.5 };
        beats.push(...inflict(battle, source, target, plainHarmOf(each.fail), effectFrom, when, draw));
      }
    }
    if (save.made && asked.made) {
      const { bound: _bound, ...free } = effectFrom;
      beats.push(...inflict(battle, source, target, asked.made, free, { ...magic, asked: true }, draw));
    }
    if (asked.both && !target.dead && (target.hp > 0 || asked.both.maxHpDown)) {
      const taken = takenIn(beats.slice(before), target);
      beats.push(...inflict(battle, source, target, asked.both, effectFrom, { ...magic, asked: true, taken }, draw));
    }
  }
  return beats;
}

/**
 * Whether one makes a save another asks or fails it with no roll, by what kind of creature it is, as nobody rolls it at
 * all or as it welcomes what that does; nothing where it is rolled.
 */
export function unrolledOf(
  { sure, welcome, heededByNoFoe, madeBy, failedBy }: SaveAsked,
  target: Fighter,
  { side }: Fighter
): boolean | undefined {
  if (welcome && target.side === side) return false;
  if (heededByNoFoe && target.side !== side) return true;
  if (madeBy?.some((kind) => isTagged(target, kind) || target.creature.type === kind)) return true;
  return sure || (failedBy && countsAsOneOf(target.creature, failedBy)) ? false : undefined;
}

/** What of an effect is dealt where a save halves it: its damage, with what becomes of one that brings down. */
function plainHarmOf({ damage, slays, slainRise, dusts, freezes, fells, sparing }: HitEffect = {}): HitEffect {
  return {
    damage,
    ...(slays ? { slays } : {}),
    ...(slainRise ? { slainRise } : {}),
    ...(dusts ? { dusts } : {}),
    ...(freezes ? { freezes } : {}),
    ...(fells ? { fells } : {}),
    ...(sparing ? { sparing } : {}),
  };
}

/** What is dealt as all its dice can come to, each roll of it as though thrown so. */
function mostOf(fail: HitEffect | undefined): Map<DamageRoll, DamageThrown> {
  return new Map((fail?.damage ?? []).map((roll) => [roll, highestOf(roll.dice)]));
}

/**
 * Throws the dice of what is dealt that are not thrown yet, once for all it is dealt to: those of a ray, the first time
 * it strikes one.
 */
function throwOnce(
  thrown: Map<DamageRoll, DamageThrown>,
  fail: HitEffect | undefined,
  draw: Draw,
  rethrows?: OnRolls
): void {
  const left = (fail?.damage ?? []).filter((roll) => !thrown.has(roll));
  if (left.length < 1) return;
  const first = left.map((roll) => rollDice(roll.dice, draw));
  const throws = rethrows?.(first) ?? first;
  for (const [at, roll] of left.entries()) thrown.set(roll, throws[at]);
}

/**
 * Turns one who failed a save that keeps shapes back into its own shape, where it is one of those it keeps, and
 * keeps it in that while it is in the area of what asked it.
 */
function keepShape(battle: Battle, target: Fighter, { keepsShape }: SaveAsked, from: EffectFrom): Beat[] {
  const isShifted = target.form !== undefined || target.shift !== undefined;
  if (!keepsShape || (keepsShape === 'shifted' ? !isShifted : !isTagged(target, keepsShape))) return [];
  const beats = [...dropEffects(target, (one) => one.shapes === true), ...revert(battle, target)];
  if (!target.effects.some((one) => one.keepsShape && one.name === from.name && one.from === from.by)) {
    target.effects.push({
      name: from.name,
      from: from.by,
      keepsShape: true,
      ...lastingOf(battle, 'leaves', from, target),
    });
  }
  return beats;
}

function mergeOf(fail: HitEffect, worse: HitEffect): HitEffect {
  return {
    ...fail,
    ...worse,
    damage: [...(fail.damage ?? []), ...(worse.damage ?? [])],
    conditions: [...(fail.conditions ?? []), ...(worse.conditions ?? [])],
  };
}

/**
 * The least face of a death save by which one who defies death by the newer rules comes round, as others do by a 20.
 */
const DEFIES_FROM = 18;

/**
 * A death save, rolled at the start of the turn of one who is down. What closes its wounds has it make each it would
 * fail, by the newer rules.
 */
export function saveAgainstDeath(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (!isDown(fighter) || fighter.steady) return [];
  const closer = traitOf(fighter, 'woundCloser');
  if (closer && battle.edition === '5.1' && !isOutOfBreath(fighter)) return settleDying(fighter);
  const { face, roll } = rollDeathSave(battle, fighter, draw);
  const comesRound = face >= (battle.edition === '5.2.1' && traitOf(fighter, 'survivor') ? DEFIES_FROM : 20);
  const made = comesRound || closer !== undefined || (face !== 1 && roll.total >= DEATH_SAVE_DC);
  const rolled = { is: 'deathSave' as const, who: fighter.id, roll, made };
  if (comesRound) {
    return [{ ...rolled, saved: fighter.saved ?? 0, failed: fighter.failed ?? 0 }, ...heal(battle, fighter, 1, FALLEN)];
  }
  if (made) fighter.saved = (fighter.saved ?? 0) + 1;
  else fighter.failed = (fighter.failed ?? 0) + (face === 1 ? 2 : 1);
  const beats: Beat[] = [
    { ...rolled, saved: Math.min(3, fighter.saved ?? 0), failed: Math.min(3, fighter.failed ?? 0) },
  ];
  if ((fighter.failed ?? 0) >= 3) {
    beats.push(...dieDown(battle, fighter, draw));
  } else if ((fighter.saved ?? 0) >= 3 && !isOutOfBreath(fighter)) {
    beats.push(...settleDying(fighter));
  }
  return beats;
}
