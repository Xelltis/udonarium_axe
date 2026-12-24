import { type AskAbout, type AskOption, decide, decides, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter, RollShown } from '@axe/domain/rules5e/battle';
import { canReact, homeOf, isUp, takeReaction } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { type AttackRolled, rangeOfBlow, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { isReady, strikesWith } from '@axe/domain/rules5e/blows';
import { armourOf, canSee, isChained, scoreOf, takesAttack } from '@axe/domain/rules5e/conditions';
import { landsSurely, mayStrikeAt } from '@axe/domain/rules5e/fit-for';
import { grant, letGoAll } from '@axe/domain/rules5e/harm';
import type { AttackAction, HitEffect, Reacting, SmallAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { hitChance } from '@axe/domain/rules5e/rules-dice';

/** How near a guardian has to be to whoever wears its amulet to shield them. */
const BESIDE = FEET_A_CELL;

/** Something a creature does with its reaction about what others do, of one sort (see `Reacting`). */
export interface ReactionOf<Sort extends Reacting['is']> {
  readonly action: SmallAction;
  readonly reacting: Extract<Reacting, { is: Sort }>;
}

/** What a creature may do with its reaction about something of a sort, where it has any and may still do it. */
export function reactionOf<Sort extends Reacting['is']>(fighter: Fighter, sort: Sort): ReactionOf<Sort> | undefined {
  if (!canReact(fighter)) return undefined;
  for (const action of fighter.creature.reactions ?? []) {
    if (action.kind !== 'reacts' || !isReady(fighter, action)) continue;
    const { reacts } = action;
    if (reacts && isOfSort(reacts, sort)) return { action, reacting: reacts };
  }
  return undefined;
}

function isOfSort<Sort extends Reacting['is']>(
  reacting: Reacting,
  sort: Sort
): reacting is Extract<Reacting, { is: Sort }> {
  return reacting.is === sort;
}

/** Has a creature spend its reaction on something, and tells of it. */
export function spendOn(fighter: Fighter, action: SmallAction, targets: readonly string[]): Beat {
  const { name, pool = name, perDay, recharge } = action;
  takeReaction(fighter);
  if (perDay !== undefined || recharge !== undefined) fighter.used[pool] = (fighter.used[pool] ?? 0) + 1;
  return { is: 'use', who: fighter.id, name, as: 'reaction', targets: [...targets] };
}

/** What a creature may do with its reaction, as it is offered to it. */
export function optionOfReaction(fighter: Fighter, { name, pool = name, perDay }: SmallAction): AskOption {
  const left = perDay === undefined ? {} : { left: perDay - (fighter.used[pool] ?? 0) };
  return { id: name, name, reaction: true, ...left };
}

/**
 * Who wears the amulet a guardian is bound to. The books leave it to the table whose that is, so it is taken to hang
 * about the neck of the one of the band the guardian came with that knows the most, of those with a neck and wits
 * enough to command it: nobody's, where it came with none.
 */
export function wearerOf(battle: Battle, guardian: Fighter): Fighter | undefined {
  const wits = (one: Fighter): number => scoreOf(one, 'int');
  return battle.fighters
    .filter((one) => one !== guardian && !one.dead && homeOf(one) === homeOf(guardian) && !one.calledBy)
    .filter(({ creature: { type } }) => WEARS.includes(type))
    .reduce<Fighter | undefined>((best, one) => (best && wits(best) >= wits(one) ? best : one), undefined);
}

/** The kinds of creature that would wear an amulet. */
const WEARS: readonly string[] = ['humanoid', 'fiend', 'fey', 'celestial', 'giant', 'undead'];

/**
 * How much harder a guardian beside whoever wears its amulet makes them to hit by an attack about to be rolled at them,
 * with its reaction (5.1); nothing where none does. One left to itself that waits to cast the spell it holds keeps its
 * reaction for that (see `SpellStored.when`).
 */
export function shieldedBy(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  name: string
): { readonly ac: number; readonly beat: Beat } | null {
  for (const { guardian, found } of guardiansOf(battle, target, false)) {
    const about: AskAbout = { is: 'aimed', who: attacker.id, at: target.id, name };
    const isFree = (): boolean => guardian.stored?.when === undefined;
    if (!decides(battle, guardian, about, optionOfReaction(guardian, found.action), isFree)) continue;
    return { ac: found.reacting.ac, beat: spendOn(guardian, found.action, [target.id]) };
  }
  return null;
}

/** An attack that hit somebody, as a guardian finds it. */
interface HitOnWearer {
  readonly name: string;
  readonly rolled: AttackRolled | null;
  readonly ac: number;
}

/**
 * What a guardian beside whoever wears its amulet does about an attack that hit them, with its reaction: makes them
 * harder to hit till its own next turn, which may have that attack miss (5.2.1). One left to itself does it where that
 * attack then misses.
 */
export function coveredBy(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  { name, rolled, ac }: HitOnWearer,
  draw: Draw
): { readonly turned: boolean; readonly more: number; readonly beats: Beat[] } | null {
  const by = !rolled || rolled.crit || rolled.chosen ? Infinity : rolled.roll.total - ac;
  for (const { guardian, found } of guardiansOf(battle, target, true)) {
    const { ac: more } = found.reacting;
    const about = aboutBlow(attacker, target, name, rolled?.roll);
    if (!decides(battle, guardian, about, optionOfReaction(guardian, found.action), () => by < more)) continue;
    const from = { name: found.action.name, by: guardian.id };
    const beat = spendOn(guardian, found.action, [target.id]);
    const beats = [beat, ...grant(battle, target, { ac: more, until: 'sourceStart' }, from, draw)];
    return { turned: by < more, more, beats };
  }
  return null;
}

/**
 * The guardians near enough to whoever wears their amulet to do something about an attack at them, before it or once it
 * hit.
 */
function guardiansOf(
  battle: Battle,
  target: Fighter,
  onHit: boolean
): { readonly guardian: Fighter; readonly found: ReactionOf<'ward'> }[] {
  return battle.fighters.flatMap((guardian) => {
    const found = guardian === target ? undefined : reactionOf(guardian, 'ward');
    if (!found || (found.reacting.onHit === true) !== onHit || !isUp(guardian)) return [];
    if (feetBetween(battle.ground.grid, guardian, target) > BESIDE || wearerOf(battle, guardian) !== target) return [];
    return [{ guardian, found }];
  });
}

function aboutBlow(attacker: Fighter, target: Fighter, name: string, roll?: RollShown): AskAbout {
  const came = roll ? { faces: roll.faces, total: roll.total } : {};
  return { is: 'hit', who: attacker.id, at: target.id, name, ...came };
}

/**
 * Whom an attack from afar goes at in the end, where somebody near the one it is made at has it go at themselves (see
 * `CreatureTrait.catches`): for one of their own side, but where they have no say in it. One left to itself does so for
 * one likelier to be brought down by it.
 */
export function drawnAside(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction,
  origin: Footing = attacker
): { readonly target: Fighter; readonly beats: Beat[] } {
  const as = { target, beats: [] };
  const { grid } = battle.ground;
  if (target.dead || target.gone || attacker.dead) return as;
  if (rangeOfBlow(action, feetBetween(grid, origin, target))?.far !== true) return as;
  const riskOf = (one: Fighter, more = 0): number =>
    hitChance(action.bonus, armourOf(one, attacker) + more, 'plain') / Math.max(1, one.hp + one.tempHp);
  for (const one of battle.fighters) {
    const trait = one.creature.traits?.find(({ catches }) => catches);
    if (!trait?.catches || one === target || one === attacker || !isUp(one)) continue;
    const { feet, forced, weapon } = trait.catches;
    if (weapon && (action.spell || (weapon === 'shot' && strikesWith(battle, action, false, true).far !== 'shot')))
      continue;
    if (feetBetween(grid, one, target) > feet) continue;
    if (!mayStrikeAt(battle, attacker, one, action)) continue;
    if (!forced) {
      if (one.side !== target.side || !canReact(one)) continue;
      const about: AskAbout = { is: 'aimed', who: attacker.id, at: target.id, name: action.name };
      const option: AskOption = { id: trait.name, name: trait.name, reaction: true };
      if (!decides(battle, one, about, option, () => riskOf(target) > riskOf(one, trait.bonus))) continue;
      takeReaction(one);
    }
    const how = forced ? 'trait' : 'reaction';
    return { target: one, beats: [{ is: 'use', who: one.id, name: trait.name, as: how, targets: [target.id] }] };
  }
  return as;
}

/**
 * Whom an attack goes at in the end, where whoever it is made at has one of its side beside it that it changes places
 * with, by its reaction, and that is struck at instead (5.2.1). One left to itself always has the hardest of those to
 * hit take the blow. Neither of the two is one in chains, whom nothing moves.
 */
export function putBefore(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction
): { readonly target: Fighter; readonly beats: Beat[] } {
  const as = { target, beats: [] };
  const isStuck = target.dead || target.gone || isChained(target);
  const found = isStuck || attacker.dead ? undefined : reactionOf(target, 'swap');
  if (!found || !takesAttack(battle, attacker) || !canSee(battle, target, attacker)) return as;
  if (!mayStrikeAt(battle, attacker, target, action) || landsSurely(attacker, target, action)) return as;
  const { sizes } = found.reacting;
  const others = battle.fighters
    .filter((one) => one !== target && one !== attacker && one.side === target.side && isUp(one) && !isChained(one))
    .filter((one) => sizes.includes(one.creature.size) && one.span === target.span)
    .filter((one) => feetBetween(battle.ground.grid, target, one) <= BESIDE)
    .sort((a, b) => armourOf(b) - armourOf(a));
  if (others.length < 1) return as;
  const { action: swap } = found;
  const about: AskAbout = { is: 'aimed', who: attacker.id, at: target.id, name: action.name };
  const options = others.map(({ id }): AskOption => ({ id, name: swap.name, who: id, reaction: true }));
  const pick = decide(battle, target, about, options, () => others[0]?.id ?? PASS);
  const other = others.find(({ id }) => id === pick);
  if (!other) return as;
  const beats = [spendOn(target, swap, [other.id]), ...changePlaces(battle, target, other)];
  return { target: other, beats };
}

/** Has two creatures as large as one another stand where the other did, and lets go whoever that parts. */
function changePlaces(battle: Battle, one: Fighter, other: Fighter): Beat[] {
  const { at, up } = one;
  one.at = other.at;
  one.up = other.up;
  other.at = at;
  other.up = up;
  return [
    { is: 'walk', who: one.id, way: [at, one.at], feet: 0, how: 'out' },
    { is: 'walk', who: other.id, way: [one.at, at], feet: 0, how: 'out' },
    ...letGoAll(battle),
  ];
}

/**
 * Has somebody a rock or the like was hurled at catch it, by a save it makes with its reaction, for it to be harmed no
 * more by the weight of that (5.1): what the blow does then, with the telling; nothing where it catches none.
 */
export function caughtBy(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  { name, weapon, hit }: AttackAction,
  { far, roll }: { readonly far: boolean; readonly roll?: RollShown },
  draw: Draw
): { readonly hit?: HitEffect; readonly beats: Beat[] } | null {
  const isWeight = ({ type }: NonNullable<HitEffect['damage']>[number]): boolean => type === 'bludgeoning';
  if (!far || !weapon || !hit?.damage?.some(isWeight)) return null;
  const found = reactionOf(target, 'catch');
  if (!found) return null;
  const { action, reacting } = found;
  const about = aboutBlow(attacker, target, name, roll);
  if (!decides(battle, target, about, optionOfReaction(target, action), () => true)) return null;
  const beats = [spendOn(target, action, [attacker.id])];
  const { made, beat } = rollSave(
    battle,
    target,
    reacting.save,
    reacting.dc,
    { name: action.name, by: attacker.id },
    draw
  );
  beats.push(beat);
  return made ? { hit: { ...hit, damage: hit.damage.filter((roll) => !isWeight(roll)) }, beats } : { beats };
}
