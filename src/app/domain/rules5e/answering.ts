import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, fighterOf, isTalkedOut, isUp, takeReaction } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import {
  type Aim,
  optionOfCast,
  rangeOfSpell,
  type ReactionCast,
  reactionSpells,
  takesHoldOf,
  type Use,
} from '@axe/domain/rules5e/blows';
import { canSee, traitOf } from '@axe/domain/rules5e/conditions';
import { takenBy } from '@axe/domain/rules5e/demon-possession';
import { type BareAction, bareHanded } from '@axe/domain/rules5e/grappling';
import { heedWhen } from '@axe/domain/rules5e/guardian-bond';
import { outlook, reaches } from '@axe/domain/rules5e/hand';
import { turnOnGiant } from '@axe/domain/rules5e/hunting';
import { crackedBy } from '@axe/domain/rules5e/madness';
import { inEachMastery } from '@axe/domain/rules5e/masteries';
import { comeNear, heedDone, heedFallen, heedFriend } from '@axe/domain/rules5e/poising';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { sickenedBy } from '@axe/domain/rules5e/sicknesses';
import { heedKept } from '@axe/domain/rules5e/spells-kept';
import { letOut } from '@axe/domain/rules5e/startled';
import { comeBeforeFaces } from '@axe/domain/rules5e/stone-faces';
import { perform } from '@axe/domain/rules5e/uses';
import { blowsInPassing } from '@axe/domain/rules5e/walking';

/** What was told already of what was done, for nobody to answer it twice where one thing is done in the middle of another. */
const heard = new WeakSet<Beat>();

/**
 * What becomes of the sickness, the madness and the demons of those there now that something is done (see `sickenedBy`,
 * `crackedBy` and `takenBy`), of a face of stone they came before (see `comeBeforeFaces`), and what those do with their
 * reactions, or let by: whoever was hurt by it back at whoever hurt them (see `hitBack`), those who were ready for it
 * (see `Fighter.poised`), and guardians that were to cast what they hold at it (see `heedWhen`); and what a spell kept
 * for somebody until then does (see `heedKept`).
 */
export function answered(battle: Battle, beats: readonly Beat[], draw: Draw): Beat[] {
  const fresh = beats.filter((beat) => !heard.has(beat));
  for (const beat of fresh) heard.add(beat);
  return [
    ...sickenedBy(battle, fresh, draw),
    ...crackedBy(battle, fresh, draw),
    ...takenBy(battle, fresh),
    ...comeBeforeFaces(battle, draw),
    ...fresh.flatMap((beat) => (beat.is === 'attack' ? turnOnGiant(battle, beat, draw) : [])),
    ...harmsIn(fresh).flatMap((harm) => hitBack(battle, harm, draw)),
    ...harmsIn(fresh, true).flatMap((harm) => startle(battle, harm, draw)),
    ...doneBy(battle, fresh, 'attacks').flatMap((foe) => heedDone(battle, foe, 'attacks', draw)),
    ...doneBy(battle, fresh, 'casts').flatMap((foe) => heedDone(battle, foe, 'casts', draw)),
    ...fresh.flatMap((beat) => heedOwn(battle, beat, draw)),
    ...comeNear(battle, draw),
    ...heedWhen(battle, fresh, draw),
    ...heedKept(battle, fresh, draw),
  ];
}

/** What those ready for a friend of theirs to attack, or to go down, do as one does. */
function heedOwn(battle: Battle, beat: Beat, draw: Draw): Beat[] {
  const friend = beat.is === 'attack' || beat.is === 'down' ? fighterOf(battle, beat.who) : undefined;
  if (!friend) return [];
  return beat.is === 'attack'
    ? heedFriend(battle, friend, fighterOf(battle, beat.target), draw)
    : heedFallen(battle, friend, draw);
}

/** Those who made an attack, or cast a spell, among what was done. */
function doneBy(battle: Battle, beats: readonly Beat[], what: 'attacks' | 'casts'): Fighter[] {
  const isCast = (id: string | undefined): boolean => id !== undefined && battle.spellOf(id)?.notSpell !== true;
  const who = beats.flatMap((beat) => {
    if (what === 'attacks') return beat.is === 'attack' ? [beat.who] : [];
    if (beat.is === 'poise') return isCast(beat.spell) ? [beat.who] : [];
    return beat.is === 'use' && beat.as !== 'trait' && !beat.uncast && isCast(beat.spell) ? [beat.who] : [];
  });
  return [...new Set(who)].flatMap((id) => fighterOf(battle, id) ?? []);
}

/** What somebody was hurt by at somebody's hands, in one thing done. */
interface Harm {
  readonly who: string;
  readonly by: string;
  readonly name: string;
  readonly total: number;
}

/** The harm somebody came to at the hands of others among what was done, or, where `any` is, by whatever there is. */
function harmsIn(beats: readonly Beat[], any = false): Harm[] {
  const harms = new Map<string, Harm>();
  for (const beat of beats) {
    if (beat.is !== 'hurt' || beat.loss || beat.amount <= 0) continue;
    const { who, by = any ? who : undefined, name } = beat;
    if (by === undefined || (!any && by === who)) continue;
    const key = `${who}/${by}`;
    harms.set(key, { who, by, name: harms.get(key)?.name ?? name, total: (harms.get(key)?.total ?? 0) + beat.amount });
  }
  return [...harms.values()];
}

/** What somebody that was harmed lets out about itself at that (see `letOut`). */
function startle(battle: Battle, { who, by, name, total }: Harm, draw: Draw): Beat[] {
  const self = fighterOf(battle, who);
  return self ? letOut(battle, self, 'harmed', { is: 'harmed', who: by, at: who, name, total }, draw) : [];
}

/**
 * Whether a spell one casts as it is hurt gets at whoever hurt it: some do as far as they reach, whatever is between.
 */
function reachesBack(battle: Battle, self: Fighter, use: ReactionCast, other: Fighter): boolean {
  const { spell } = use.cast;
  if (!spell.blindly) return reaches(battle, self, { use }, other);
  return feetBetween(battle.ground.grid, self, other) <= rangeOfSpell(spell);
}

/**
 * What somebody who was hurt does back at whoever hurt them with their reaction: strikes them from near, where a trait
 * lets it, or casts a spell cast as one is hurt. One left to itself does it to an enemy it harms so, out of the lowest
 * slot it takes.
 */
function hitBack(battle: Battle, { who, by, name, total }: Harm, draw: Draw): Beat[] {
  const self = fighterOf(battle, who);
  const other = fighterOf(battle, by);
  if (!self || !other || !isUp(other) || !canReact(self)) return [];
  const isBeside = feetBetween(battle.ground.grid, self, other) <= FEET_A_CELL;
  const strikes = isBeside && traitOf(self, 'retaliates') ? strikesAt(battle, self, other) : [];
  const sees = canSee(battle, self, other);
  const spells = reactionSpells(battle, self, ({ kind, blindly }) => kind === 'save' && (sees || blindly === true))
    .filter((use) => reachesBack(battle, self, use, other) && takesHoldOf(battle, self, other, use.cast.spell))
    .sort((a, b) => (a.cast.slot ?? 0) - (b.cast.slot ?? 0));
  const ways: { option: AskOption; use: Use }[] = [
    ...strikes.map((use) => ({ option: optionOf(use), use })),
    ...spells.map((use) => ({ option: optionOfCast(use), use })),
  ];
  if (ways.length < 1) return [];
  const best = ways.find(({ use }) => outlook(battle, self, { use }, other).amount > 0);
  const pick = decide(
    battle,
    self,
    { is: 'harmed', who: other.id, at: self.id, name, total },
    ways.map(({ option }) => option),
    () => (best && other.side !== self.side ? best.option.id : PASS)
  );
  const way = ways.find(({ option }) => option.id === pick);
  if (!way) return [];
  takeReaction(self);
  return react(battle, self, way.use, { targets: [other.id] }, draw);
}

/**
 * What a creature may do to one near it where it gets one attack from near: one of some blows, in each mastery it may
 * have for it, and by the newer rules, by which those are unarmed strikes, taking hold of one beside it or shoving it.
 */
function strikesAt(
  battle: Battle,
  fighter: Fighter,
  target: Fighter,
  blows: readonly AttackAction[] = blowsInPassing(battle, fighter, target)
): Struck[] {
  const isBeside = feetBetween(battle.ground.grid, fighter, target) <= FEET_A_CELL;
  const bare = battle.edition === '5.1' || !isBeside ? [] : bareHanded(battle, fighter);
  const holds = bare.filter((one) => one.kind === 'save' && takesHoldOf(battle, fighter, target, one));
  return [
    ...blows.flatMap((action) => inEachMastery({ as: 'reaction', action }) as Struck[]),
    ...holds.map((action): Struck => ({ as: 'reaction', action })),
  ];
}

/** An attack made with a reaction, or what may be done in place of an unarmed strike. */
type Struck = Use & { action: BareAction };

/** What an attack made with a reaction is picked by: its name, with the mastery it has where it may have several. */
function optionOf({ action: { name }, way }: Struck): AskOption {
  return { id: way === undefined ? name : `${name}:${way}`, name, ...(way ? { way } : {}), reaction: true };
}

/**
 * What a creature does to one about to leave its reach, with one of the blows it gets at them for it or another unarmed
 * strike in place of that (see `strikesAt`); nothing where it lets them go. One left to itself strikes the `best` of its
 * blows, where that is among them, but lets go whoever was talked out of the fight.
 */
export function snapOf(
  battle: Battle,
  fighter: Fighter,
  target: Fighter,
  blows: readonly AttackAction[],
  best: AttackAction | undefined
): Use | undefined {
  const uses = strikesAt(battle, fighter, target, blows);
  const own = best && uses.find(({ action }) => action.name === best.name);
  const itself = (): string => (own && !isTalkedOut(target) ? optionOf(own).id : PASS);
  const pick = decide(battle, fighter, { is: 'leaves', who: target.id }, uses.map(optionOf), itself);
  return uses.find((use) => optionOf(use).id === pick);
}

/** Does something with a reaction that is spent already, and all that comes of it. */
export function react(battle: Battle, fighter: Fighter, use: Use, aim: Aim, draw: Draw): Beat[] {
  const { name, kind } = use.action;
  const beats: Beat[] =
    kind === 'attack' ? [{ is: 'use', who: fighter.id, name, as: 'reaction', targets: aim.targets ?? [] }] : [];
  return [...beats, ...perform(battle, fighter, { ...use, as: 'reaction' }, aim, draw)];
}
