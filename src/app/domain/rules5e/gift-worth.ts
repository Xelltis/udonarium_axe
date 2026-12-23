import { type Battle, canAct, type Fighter, foesOf, isDown, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { chanceToSave } from '@axe/domain/rules5e/battle-rolls';
import { isMagical, strikesWith } from '@axe/domain/rules5e/blows';
import { canSee, hasCondition, isProofAgainst } from '@axe/domain/rules5e/conditions';
import { harmOfBlow, weaponsHeldBy } from '@axe/domain/rules5e/dropped-weapons';
import { takesAs } from '@axe/domain/rules5e/harm';
import { asImbued, type FilledAt, filledBy, fillingOf } from '@axe/domain/rules5e/imbued';
import { isInWater } from '@axe/domain/rules5e/immersion';
import type {
  AttackAction,
  BoonGiven,
  CreatureAction,
  DamageKind,
  DamageRoll,
  SaveAsked,
  Spell,
} from '@axe/domain/rules5e/rules-data';
import { cantripTierOf } from '@axe/domain/rules5e/rules-data';
import { averageOf } from '@axe/domain/rules5e/rules-dice';
import { SKILLS } from '@axe/domain/rules5e/skills';

/** What seeing one foe the more is worth. */
const SEEN = 5;
/** What being the surer to break loose is worth to one held fast, and any other check to anybody. */
const LOOSENED = 3;
const ANY_CHECK = 0.3;
/** What a die on a save is worth, not knowing of any to come. */
const ANY_SAVE = 1;
/** What breathing water is worth to one who holds its breath there, and to one who is in the water at all. */
const DROWNING = 10;
const WET = 0.5;
/** What less of what a foe deals is worth, for each die of it once a turn, and the most foes counted. */
const SPARED = 1.5;
/** What half of all the damage of a kind that foes deal with the most of theirs is worth, against that damage. */
const HALVED = 0.4;
const MOST_FOES = 3;
/** What death saves the better are worth to one dying, and healing at its most to one worn down. */
const DYING = 5;
const MENDED = 2;

/** What a die added to one kind of d20 test is worth to somebody: that to hit and to save, as good as what it is. */
const FULL_DIE = 4;

/**
 * What the dice a boon adds to the d20 tests of whoever has it are worth to one, by the tests they bear on: what bears
 * on attacks is worth the most, and what bears on checks alone little to one who has none to make.
 */
export function worthOfDice(gift: BoonGiven, one: Fighter): number {
  const { rolls, rollsFor, rollsAt, aid, aidFor } = gift;
  if (!rolls && !aid) return 0;
  const tests = rolls ? rollsFor : aidFor;
  if (!tests || tests.includes('attack')) return FULL_DIE;
  const saves = tests.includes('save') ? ANY_SAVE : 0;
  const isOfUse = rollsAt === undefined || LOOSENING.includes(rollsAt);
  return saves + (tests.includes('check') ? (isOfUse && isHeldFast(one) ? LOOSENED : ANY_CHECK) : 0);
}

/** The skills one breaks loose of a grip with. */
const LOOSENING: readonly string[] = ['athletics', 'acrobatics'];

/** Whether something holds a creature that it may break loose of with a check. */
function isHeldFast(one: Fighter): boolean {
  return one.effects.some(({ escape }) => escape !== undefined);
}

/** What a boon is worth to one besides, for what it has it see, breathe, be spared and get out of. */
export function worthOfWits(battle: Battle, gift: BoonGiven, one: Fighter, foes: readonly Fighter[]): number {
  let worth = worthOfDice(gift, one);
  if (gift.senses || gift.seesInvisible) worth += worthOfSight(battle, gift, one, foes);
  if (gift.breathesWater) worth += worthOfBreath(battle, one);
  if (gift.checksWell || gift.checks) worth += worthOfChecks(gift, one);
  if (gift.dulls) worth += SPARED * Math.min(MOST_FOES, dealersOf(foes, gift.dulls.kind));
  if (gift.resists?.length === 1) worth += HALVED * dealtOf(foes, gift.resists[0]);
  if (gift.deathWell && isDown(one) && !one.steady) worth += DYING;
  if (gift.healsMost && one.hp * 2 <= one.maxHp) worth += MENDED;
  return worth;
}

/**
 * What perceiving through the senses of another is worth to one besides (see `SmallAction.through`): for each foe that
 * one sees and it does not itself.
 */
export function worthOfEyes(battle: Battle, one: Fighter, lender: Fighter, foes: readonly Fighter[]): number {
  const itself = { ...one, effects: one.effects.filter(({ boon }) => !boon?.through) };
  return SEEN * foes.filter((foe) => !canSee(battle, itself, foe) && canSee(battle, lender, foe)).length;
}

/** What seeing by a boon is worth to one: for each foe that it does not see and would, those of the invisible too. */
function worthOfSight(battle: Battle, gift: BoonGiven, one: Fighter, foes: readonly Fighter[]): number {
  if (hasCondition(one, 'blinded')) return 0;
  const seeing = { ...one, effects: [...one.effects, { name: '', from: one.id, boon: gift }] };
  return SEEN * foes.filter((foe) => !canSee(battle, one, foe) && canSee(battle, seeing, foe)).length;
}

function worthOfBreath(battle: Battle, one: Fighter): number {
  if (one.effects.some(({ boon }) => boon?.airless === 'water')) return DROWNING;
  return isInWater(battle, one) ? WET : 0;
}

/** What making some checks the better is worth: to one held fast, those it breaks loose by, and any other little. */
function worthOfChecks({ checksWell = [], checks = {} }: BoonGiven, one: Fighter): number {
  const loosens = LOOSENING.some((skill) => skill in checks || checksWell.includes(SKILLS[skill as 'athletics']));
  return loosens && isHeldFast(one) ? LOOSENED : ANY_CHECK;
}

/** How many of some creatures deal damage of a kind by any action of theirs. */
function dealersOf(foes: readonly Fighter[], kind: DamageKind): number {
  return foes.filter((foe) => dealtOf([foe], kind) > 0).length;
}

/**
 * How much damage of a kind some creatures deal on the average, each with the one action of its that deals the most.
 */
function dealtOf(foes: readonly Fighter[], kind: DamageKind): number {
  return foes.reduce((sum, { creature: { actions = [], bonus = [] } }) => {
    return sum + Math.max(0, ...[...actions, ...bonus].map((action) => harmIn(action, kind)));
  }, 0);
}

function harmIn(action: CreatureAction, kind: DamageKind): number {
  const effects =
    action.kind === 'attack' ? [action.hit, action.then?.fail] : action.kind === 'save' ? [action.fail] : [];
  const rolls = effects.flatMap((effect) => effect?.damage ?? []);
  const isOfKind = ({ type }: DamageRoll): boolean => type === kind || (Array.isArray(type) && type.includes(kind));
  return rolls.filter(isOfKind).reduce((sum, { dice }) => sum + averageOf(dice), 0);
}

/** For how many rounds a weapon filled is counted on to be struck with, and what is lent to be used. */
const ROUNDS = 3;
const LENT_ROUNDS = 2;
/** How far off a foe may be at the most to be struck from near within a round or so. */
const SOON_NEAR = 35;
/** How far off a foe may be to be breathed on, how many are counted on at once, and what of it one takes on average. */
const SOON_BREATHED = 45;
const MOST_BREATHED = 2;
const BREATHED = 0.75;
/** What sharing the harm of one beset by foes is worth to one no foe is at. */
const SHARED = 5;

/**
 * What a spell is worth that fills a weapon its caster holds, or another it touches: what the best of those deals more
 * by it for a few rounds, where a foe is or will soon be near enough to be struck with it.
 */
export function worthOfFilling(
  battle: Battle,
  holder: Fighter,
  spell: Spell,
  { caster, ...casting }: FilledAt & { caster: Fighter }
): number {
  const [weapon] = filledBy(battle, holder, spell, caster.id);
  const blow = (holder.creature.actions ?? []).find((one) => one.kind === 'attack' && one.name === weapon);
  if (blow?.kind !== 'attack' || !canAct(holder)) return 0;
  const soon = Math.max(SOON_NEAR, blow.range?.[0] ?? 0);
  const near = (one: Fighter): boolean => feetBetween(battle.ground.grid, holder, one) <= soon;
  const foes = foesOf(battle, holder).filter((one) => isUp(one) && near(one));
  if (foes.length < 1) return 0;
  const arms = fillingOf(caster, spell, weapon, casting);
  if (arms?.asks) return Math.max(0, ...foes.map((foe) => worthOfVenom(battle, holder, spell, arms.asks!, foe)));
  const filled = { ...holder, effects: [...holder.effects, { name: spell.id, from: caster.id, boon: { arms } }] };
  const more = dealtBy(asImbued(filled, blow)) - dealtBy(asImbued(holder, blow));
  return Math.max(0, more) * ROUNDS;
}

/** What being weakened by what a weapon is coated with is worth, against the damage of that, where a save fails. */
const WEAKENED = 4;

/**
 * What a save is worth that one creature is to make once, as it is hit within a few rounds with a weapon filled with
 * it: the damage it takes of that, and what comes with it, as likely as it fails.
 */
function worthOfVenom(battle: Battle, holder: Fighter, { id }: Spell, asked: SaveAsked, foe: Fighter): number {
  const { save, dc = 10, fail } = asked;
  const fails = 1 - chanceToSave(battle, foe, save, dc, { name: id, by: holder.id, magic: true });
  const dealt = (fail?.damage ?? []).reduce(
    (sum, { dice, type }) =>
      sum + averageOf(dice) * (typeof type === 'string' && type !== 'same' ? takesAs(foe, type, true) : 1),
    0
  );
  const weakens = (fail?.conditions ?? []).some(({ is }) => !isProofAgainst(battle, foe, is, holder.id));
  return fails * (dealt + (weakens ? WEAKENED : 0));
}

/** What a blow deals anybody on the average, hitting the more often the surer it is. */
function dealtBy({ bonus, hit }: AttackAction): number {
  const dealt = (hit?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0);
  return dealt * Math.min(1, Math.max(0, (8 + bonus) / 20));
}

/**
 * What it is worth to one to be lent something to do with its action (see `BoonGiven.lets`): what that deals the foes
 * there are about it more than the best it does by itself, for a few rounds.
 */
export function worthOfLent(battle: Battle, { lets }: BoonGiven, one: Fighter, foes: readonly Fighter[]): number {
  if (lets?.kind !== 'save' || !canAct(one)) return 0;
  const near = foes.filter((foe) => isUp(foe) && feetBetween(battle.ground.grid, one, foe) <= SOON_BREATHED);
  const dealt = (lets.fail?.damage ?? []).reduce((sum, { dice }) => sum + averageOf(dice), 0);
  const breathed = dealt * BREATHED * Math.min(MOST_BREATHED, near.length);
  const { actions = [], cr } = one.creature;
  const cantrip = actions.some(({ kind }) => kind === 'spells') ? 5.5 * (cantripTierOf(cr) + 1) : 0;
  const own = Math.max(cantrip, ...weaponsHeldBy(battle, one).map((name) => harmOfBlow(one, name)));
  return Math.max(0, breathed - own * BREATHED) * LENT_ROUNDS;
}

/**
 * What it is worth to one to take as much damage as another is dealt, who takes half as much by it (see
 * `BoonGiven.bond`): something to one with most of its hit points left and no foe at it, for one that has a foe at it.
 */
export function worthOfBond(battle: Battle, giver: Fighter, one: Fighter): number {
  const isBeset = (who: Fighter): boolean =>
    foesOf(battle, who).some((foe) => isUp(foe) && feetBetween(battle.ground.grid, who, foe) <= 5);
  return giver.hp * 2 > giver.maxHp && isBeset(one) && !isBeset(giver) ? SHARED : 0;
}

/** How often the best blow of a foe is counted on to land on one who is to be proof against it, and how near that is. */
const LANDS = 0.6;
const PROOF_NEAR = 30;

/**
 * What being proof against some damage for a while is worth to one: what its foes near enough deal it of that with the
 * best blow each has, for a few rounds, as it takes that now.
 */
export function worthOfProof(battle: Battle, gift: BoonGiven, one: Fighter, foes: readonly Fighter[]): number {
  const proof = { ...one, effects: [...one.effects, { name: '', from: one.id, boon: gift }] };
  const near = foes.filter((foe) => isUp(foe) && feetBetween(battle.ground.grid, one, foe) <= PROOF_NEAR);
  const takenOf = (blow: AttackAction, by: Fighter, who: Fighter): number =>
    (blow.hit?.damage ?? []).reduce((sum, { dice, type, instead }) => {
      const kind = Array.isArray(type) ? type[0] : type;
      const dealt = { battle, by, struck: strikesWith(battle, blow) };
      const share = kind === 'same' ? 1 : takesAs(who, kind, isMagical(by, blow), dealt);
      return sum + (instead ? 0 : averageOf(dice) * share);
    }, 0);
  const sparedBy = (foe: Fighter): number => {
    const { actions = [], bonus = [] } = foe.creature;
    const blows = [...actions, ...bonus].filter((action): action is AttackAction => action.kind === 'attack');
    return Math.max(0, ...blows.map((blow) => takenOf(blow, foe, one) - takenOf(blow, foe, proof)));
  };
  return ROUNDS * LANDS * near.reduce((sum, foe) => sum + sparedBy(foe), 0);
}
