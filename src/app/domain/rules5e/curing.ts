import { decide } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter, Sapped } from '@axe/domain/rules5e/battle';
import { fighterOf, homeOf, laysCondition } from '@axe/domain/rules5e/battle';
import { againstWhatLies, rollSave } from '@axe/domain/rules5e/battle-rolls';
import type { Use } from '@axe/domain/rules5e/blows';
import { dropEffects, easeExhaustion, giveBackMost, scoreOf } from '@axe/domain/rules5e/conditions';
import { curesMadness } from '@axe/domain/rules5e/madness';
import { comeOutOf } from '@axe/domain/rules5e/possessing';
import type { Ability, ConditionName, Curable, PooledHealing, Spell } from '@axe/domain/rules5e/rules-data';
import { ABILITIES } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { cursedThingsOn, looseCurse } from '@axe/domain/rules5e/uncursing';
import { exhaustionOf } from '@axe/domain/rules5e/weariness';

/** What puts an end to ills: a spell cast at some level, or what is no spell and has none. */
export interface Curing extends Pick<Spell, 'conditions' | 'lifts' | 'endsOne' | 'laidBy' | 'expels'> {
  /** What it is told of by, and the name something says it is cured by (see `BoonGiven.curedBy`). */
  readonly id: string;
  readonly level?: number;
  /** Whether it takes off every level of exhaustion there is. */
  readonly liftsAll?: true;
}

/** What a spell cast at some level cures. */
export function curingOf({ id, conditions, lifts, endsOne, laidBy, expels }: Spell, level: number): Curing {
  return { id, conditions, lifts, endsOne, laidBy, expels, level };
}

/** What a use of a turn cures of the one it is done to: a spell, or an action that heals, by its store or its touch. */
export function curingBy({ action, cast }: Use): Curing {
  if (cast) return curingOf(cast.spell, cast.level);
  if (action.kind !== 'heal' && action.kind !== 'gives') return { id: action.name };
  const { name: id, conditions, lifts, liftsAll, endsOne, pooled } = action;
  if (!pooled) return { id, conditions, lifts, endsOne, liftsAll };
  return { id, conditions: pooled.cures.filter((one): one is ConditionName => one !== 'disease') };
}

/** Whether something that cures gives somebody turned against its own side back to that of another, whose own it is. */
export function givesBackTo(battle: Battle, fighter: Fighter, curing: Curing, lost: Fighter): boolean {
  if (lost.side === fighter.side || homeOf(lost) !== homeOf(fighter)) return false;
  return lost.effects.some((one) => one.sways === true && isCuredBy(battle, curing, one));
}

/**
 * Whether something that cures ends an effect on whoever it is done to: one of a condition it ends, or that lays such a
 * condition among what it does; a curse, a disease, its aging, or what bears on its ability scores, where it lifts those (see
 * `Spell.lifts`); another's being in its body, where it puts such a one out; or one that says it ends it (see
 * `BoonGiven.curedBy`); and madness, where it is one that does that. What ends only what some kinds of creature laid
 * ends nothing anybody else did but what says that ends it.
 */
export function isCuredBy(battle: Battle, curing: Curing, one: EffectOn): boolean {
  const { laidBy } = curing;
  if (one.mad && curesMadness(curing.id, one.mad)) return true;
  if (one.boon?.curedBy?.includes(curing.id)) return true;
  const kind = laidBy && fighterOf(battle, one.from)?.creature.type;
  if (laidBy && !(kind && laidBy.includes(kind))) return false;
  return isOfItsCures(curing, one);
}

/** Whether an effect on one is of a sort something ends on whoever it is done to, whatever laid it there. */
function isOfItsCures({ conditions, lifts = [], expels, level = 0 }: Curing, one: EffectOn): boolean {
  if (one.rides) return expels === true;
  if ((one.curedFrom ?? 0) > level) return false;
  if (conditions?.some((condition) => laysCondition(one, condition))) return true;
  if (conditions?.includes('poisoned') && (one.due || one.festers?.venom)) return true;
  if (one.ails && lifts.includes(one.ails)) return true;
  if (one.aged && lifts.includes('age')) return true;
  return lifts.includes('scores') && (one.boon?.scores !== undefined || one.lowers !== undefined);
}

/**
 * Ends some of what lies on somebody, as whatever cures it does: what lingers (see `ConditionGiven.lingers`) only where
 * the one it lies on makes the save against it.
 */
export function endCured(battle: Battle, target: Fighter, over: readonly EffectOn[], draw: Draw): Beat[] {
  const beats: Beat[] = [];
  const isOver = (one: EffectOn): boolean => {
    const { condition, lingers } = one;
    if (!lingers) return true;
    const against = againstWhatLies(battle, one, { brings: condition && [condition] });
    const { beat, made } = rollSave(battle, target, lingers.ability, lingers.dc, against, draw);
    beats.push(beat);
    return made;
  };
  const ended = over.filter(isOver);
  if (ended.some(({ rides }) => rides)) beats.push(...comeOutOf(battle, target));
  return [...beats, ...dropEffects(target, (one) => ended.includes(one))];
}

/** The abilities whose scores an effect takes down on the one it lies on. */
function loweredBy({ boon, lowers = {} }: EffectOn, { creature }: Fighter): Ability[] {
  return ABILITIES.filter((ability, at) => {
    const put = boon?.scores?.[ability];
    return (lowers[ability] ?? 0) > 0 || (put !== undefined && put < creature.scores[at]);
  });
}

/** Whether an effect that bears on the ability scores of somebody only raises them, which nothing that cures ends. */
function isGainOf(one: EffectOn, target: Fighter, { id }: Curing): boolean {
  return one.boon?.scores !== undefined && loweredBy(one, target).length < 1 && !one.boon.curedBy?.includes(id);
}

/**
 * What takes down one of somebody's ability scores, the one whoever cures it picks where several are down, taken off
 * that alone: what is left to end is what took down no other. Whoever is left to themselves picks the score that is down
 * the most.
 */
function restoreScore(battle: Battle, curing: Curing, target: Fighter, by: Fighter): EffectOn[] | undefined {
  const down = (ability: Ability): number =>
    target.creature.scores[ABILITIES.indexOf(ability)] - scoreOf(target, ability);
  const lowered = ABILITIES.filter((ability) => target.effects.some((one) => loweredBy(one, target).includes(ability)));
  if (lowered.length < 1) return undefined;
  const options = lowered
    .sort((a, b) => down(b) - down(a))
    .map((ability) => ({ id: ability, name: curing.id, ability }));
  const about = { is: 'rids' as const, who: target.id, name: curing.id };
  const picked = options.length < 2 ? options[0].id : decide(battle, by, about, options, () => options[0].id);
  const over: EffectOn[] = [];
  for (const one of target.effects) {
    const taken = loweredBy(one, target);
    if (!taken.includes(picked as Ability)) continue;
    if (taken.length < 2 || one.boon?.curedBy?.includes(curing.id)) over.push(one);
    else if (one.lowers) one.lowers = { ...one.lowers, [picked]: 0 };
    else if (one.boon) one.boon = { ...one.boon, scores: { ...one.boon.scores, [picked]: undefined } };
  }
  return over;
}

/**
 * What of all that something may end on somebody it does end, where it ends but one thing (see `Spell.endsOne`): what
 * takes down one of their scores; all that brings the one condition it ends; and otherwise what one thing did, which
 * whoever cures them picks where there are several, of the sort asked for before any other.
 */
function oneOfThose(
  battle: Battle,
  curing: Curing,
  { target, by }: { target: Fighter; by: Fighter },
  cured: readonly EffectOn[]
): CuredOne {
  const scores = curing.lifts?.includes('scores') ? restoreScore(battle, curing, target, by) : undefined;
  if (scores) return { over: scores };
  const own = cured.filter((one) => isOfItsCures(curing, one));
  if (curing.endsOne === 'condition' && own.length > 0) return { over: own };
  const keyOf = ({ name, from }: EffectOn): string => `${name}/${from}`;
  const things = new Map((own.length > 0 ? own : cured).map((one) => [keyOf(one), one.name]));
  const cursed = cursedBy(curing, target).map((id) => ({ id: `${OF_THING}${id}`, name: id }));
  const options = [...[...things].map(([id, name]) => ({ id, name })), ...cursed];
  if (options.length < 1) return { over: [] };
  const about = { is: 'rids' as const, who: target.id, name: curing.id };
  const picked = options.length < 2 ? options[0].id : decide(battle, by, about, options, () => options[0].id);
  const thing = cursed.find(({ id }) => id === picked)?.name;
  return { over: target.effects.filter((one) => keyOf(one) === picked), ...(thing === undefined ? {} : { thing }) };
}

/** The one thing something that ends no more than that ends on somebody: some of its effects, or the curse of a thing. */
interface CuredOne {
  readonly over: readonly EffectOn[];
  readonly thing?: string;
}

/** What stands before what a cursed thing goes by where it is one of those to pick from. */
const OF_THING = 'thing@';

/** The cursed things that have hold of somebody and let go of them by something that cures, where it ends curses. */
export function cursedBy({ lifts, laidBy }: Curing, target: Fighter): string[] {
  return lifts?.includes('curse') && !laidBy ? cursedThingsOn(target) : [];
}

/**
 * Ends on somebody what something that cures ends (see `isCuredBy`), all that did where that says what cures it, or but one thing of all that where it ends but one
 * (see {@link oneOfThose}), with everything else that did to it, as whoever does it picks, the hold of a cursed thing on
 * it among them, and with that its attunement to the thing (see `looseCurse`); and gives back what was taken
 * of its most hit points, and takes a level of exhaustion off it, where it does.
 */
export function cure(battle: Battle, curing: Curing, target: Fighter, draw: Draw, by = target): Beat[] {
  const named = target.effects.filter(({ boon }) => boon?.curedBy?.includes(curing.id));
  const isNamed = ({ name, from }: EffectOn): boolean => named.some((one) => one.name === name && one.from === from);
  const cured = target.effects.filter(
    (one) => isNamed(one) || (isCuredBy(battle, curing, one) && !isGainOf(one, target, curing))
  );
  const { over, thing } = curing.endsOne
    ? oneOfThose(battle, curing, { target, by }, cured)
    : { over: cured, thing: undefined };
  const beats = endCured(battle, target, over, draw);
  const loosed = curing.endsOne ? (thing === undefined ? [] : [thing]) : cursedBy(curing, target);
  for (const id of loosed) beats.push(...looseCurse(battle, target, id));
  if (curing.lifts?.includes('exhaustion')) beats.push(...easeExhaustion(target));
  while (curing.liftsAll && exhaustionOf(target) > 0) {
    const eased = easeExhaustion(target);
    if (eased.length < 1) break;
    beats.push(...eased);
  }
  const back = new Set(curing.lifts?.includes('maxHp') ? givenBackBy(battle, target) : []);
  const amount = giveBackMost(target, (one) => back.has(one));
  return amount > 0 ? [...beats, { is: 'restored', who: target.id, name: curing.id, amount }] : beats;
}

/**
 * What was taken of the most hit points of somebody that magic which gives that back does: what one thing took by the
 * older rules, of that which no rest gives back where there is any, and the most of it; and all of it by the newer.
 */
export function givenBackBy({ edition }: Battle, { sapped = [] }: Fighter): readonly Sapped[] {
  if (edition !== '5.1') return sapped;
  const taken = sapped.filter(({ till }) => till !== 'worn');
  const comesBack = ({ till }: Sapped): number => (till === 'rest' ? 1 : 0);
  return taken.sort((a, b) => comesBack(a) - comesBack(b) || b.amount - a.amount).slice(0, 1);
}

/** What a store of healing ends on somebody, and what that costs (see `curedFromStore`). */
export interface CuredFromStore {
  readonly cures: Curable[];
  readonly over: EffectOn[];
  readonly cost: number;
}

/**
 * What a store of healing with so many points in it ends on somebody of what is asked of it, as far as the points pay
 * for it (see `PooledHealing`): the effects, what they are of all it may end, and the points they cost.
 */
export function curedFromStore(
  pooled: PooledHealing,
  points: number,
  whom: Fighter,
  asked: readonly Curable[]
): CuredFromStore {
  const cures: Curable[] = [];
  const over: EffectOn[] = [];
  let cost = 0;
  for (const what of new Set(asked)) {
    for (const thing of thingsLaying(pooled, whom, what)) {
      if (cost + pooled.cost > points) break;
      cost += pooled.cost;
      over.push(...thing);
      if (!cures.includes(what)) cures.push(what);
    }
  }
  return { cures, over, cost };
}

/** What a store of healing may end on somebody, each with the points that ending all there is of it costs. */
export function endableFromStore(pooled: PooledHealing, whom: Fighter): { name: Curable; price: number }[] {
  return pooled.cures.flatMap((name) => {
    const things = thingsLaying(pooled, whom, name).length;
    return things > 0 ? [{ name, price: things * pooled.cost }] : [];
  });
}

/**
 * The effects on somebody of something a store of healing may end, those it pays for at once together: those that one
 * thing laid, where it pays for each, or all of them. What a disease brings is no poison, and goes with the disease.
 */
function thingsLaying({ cures, each }: PooledHealing, { effects }: Fighter, what: Curable): EffectOn[][] {
  if (!cures.includes(what)) return [];
  const things = new Map<string, EffectOn[]>();
  for (const one of effects) {
    if (one.while === 'ailing' || (one.curedFrom ?? 0) > 0) continue;
    if (what === 'disease' ? one.ails !== 'disease' : !laysCondition(one, what)) continue;
    const key = each ? `${one.from} ${one.name}` : '';
    things.set(key, [...(things.get(key) ?? []), one]);
  }
  return [...things.values()];
}
