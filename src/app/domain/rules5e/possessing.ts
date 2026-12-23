import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, fighterOf, foesOf, freshTurn, isDown, makesHelpless, settleBack } from '@axe/domain/rules5e/battle';
import { isCircledFrom } from '@axe/domain/rules5e/circles';
import { dropEffects, GONE, letGo, stopActing } from '@axe/domain/rules5e/conditions';
import { growInto } from '@axe/domain/rules5e/growing';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import type { Creature, CreatureAction, RulesEdition, SaveAsked } from '@axe/domain/rules5e/rules-data';
import { ABILITIES, modifierOf, proficiencyOf } from '@axe/domain/rules5e/rules-data';
import { takeSide } from '@axe/domain/rules5e/swaying';

/** Where the scores of the mind begin among those of a creature: intelligence, wisdom and charisma. */
const MIND = ABILITIES.indexOf('int');

/** What the older book has one in the body of another keep of its own proof against. */
const KEPT_PROOF = ['charmed', 'frightened'] as const;

/** Whether an effect is another's being in the body of the one it is on. */
function isOfPossession({ rides }: EffectOn): boolean {
  return rides === true;
}

/** Whether another is in the body of a fighter, and has the use of it (see {@link possess}). */
export function isPossessed({ effects }: Pick<Fighter, 'effects'>): boolean {
  return effects.some(isOfPossession);
}

/** Who is in the body of a fighter and has the use of it, if anybody. */
export function riderOf(battle: Battle, body: Fighter): Fighter | undefined {
  const on = body.effects.find(isOfPossession);
  return on && fighterOf(battle, on.from);
}

/** Whose body a fighter is in and has the use of, if anybody's. */
export function bodyOf({ fighters }: Pick<Battle, 'fighters'>, rider: Fighter): Fighter | undefined {
  if (!rider.gone) return undefined;
  return fighters.find((one) => one.effects.some((on) => isOfPossession(on) && on.from === rider.id));
}

/**
 * Whether one creature may go into the body of another: no one has yet, and nothing wards it from the kind of the one.
 */
export function mayPossess(battle: Battle, rider: Fighter, body: Fighter): boolean {
  if (body === rider || body.dead || body.gone || isDown(body) || isPossessed(body)) return false;
  if (isCircledFrom(battle, body, rider)) return false;
  return !boonsOf(body).some(({ wardedFrom }) => wardedFrom !== undefined && countsAsOneOf(rider.creature, wardedFrom));
}

/** Whether somebody does as an adventurer does, by a calling it has learnt, and not as the books have a creature do. */
function hasCalling({ origin, traits = [] }: Creature): boolean {
  return origin !== undefined || traits.some(({ of }) => of !== undefined);
}

/** What of the blows of a body is left to one that is practised in none of them, by the older rules. */
function unpractised(own: Creature, actions: readonly CreatureAction[] = []): CreatureAction[] {
  const isLearnt = hasCalling(own);
  return actions.flatMap((one): CreatureAction[] => {
    if (one.kind === 'attack') return [one.spell ? one : { ...one, bonus: one.bonus - proficiencyOf(own.cr) }];
    return isLearnt || one.kind === 'spells' ? [] : [one];
  });
}

/**
 * What the body of a creature is while another has the use of it. By the older rules it is what it was, without what
 * its calling has taught it and what it is practised at, with the mind of the other and its proof against being charmed
 * and frightened. By the newer the other does what it does of itself, by its own numbers but for how fast the body goes
 * and how strong, quick and hardy it is; and what is done to the body is done to it as it was, helpless as it is.
 */
export function possessedAs(own: Creature, rider: Creature, edition: RulesEdition): Creature {
  const scores = own.scores.map((score, at) => (at < MIND ? score : rider.scores[at]));
  const wise = modifierOf(scores[ABILITIES.indexOf('wis')]);
  const traits = hasCalling(own) ? (own.traits ?? []).filter(({ of }) => of === 'people') : own.traits;
  const bare = own.bare && possessedAs(own.bare, rider, edition);
  const both = { ...own, ...(bare ? { bare } : {}), alignment: rider.alignment, scores, traits };
  if (edition === '5.1') {
    const isOwn = !hasCalling(own);
    return {
      ...both,
      saves: scores.map((score) => modifierOf(score) + (own.everySave ?? 0)),
      skills: {},
      passivePerception: 10 + wise,
      conditionImmune: [...new Set([...(own.conditionImmune ?? []), ...KEPT_PROOF])],
      actions: unpractised(own, own.actions),
      bonus: unpractised(own, own.bonus),
      reactions: isOwn ? own.reactions : undefined,
    };
  }
  const isLeft = (one: CreatureAction): boolean =>
    one.kind !== 'crosses' &&
    one.kind !== 'flits' &&
    one.kind !== 'spells' &&
    !(one.kind === 'save' && one.fail?.possesses);
  return {
    ...both,
    senses: rider.senses,
    skills: rider.skills ?? {},
    passivePerception: rider.passivePerception,
    actions: (rider.actions ?? []).filter(isLeft),
    bonus: (rider.bonus ?? []).filter(isLeft),
    reactions: rider.reactions,
  };
}

/** Has a body be what it is while another has the use of it, in whatever shape and however large it is just now. */
export function beRidden(body: Fighter, rider: Pick<Fighter, 'creature'>, edition: RulesEdition): void {
  if (body.unridden) return;
  const own = body.unshaped ?? body.ungrown ?? body.creature;
  body.unridden = own;
  beWithin(body, possessedAs(own, rider.creature, edition), edition);
}

/** Has a fighter be something in place of what it is of itself, under the shape it is in and however it has grown. */
function beWithin(fighter: Fighter, creature: Creature, edition: RulesEdition): void {
  if (fighter.unshaped) {
    fighter.unshaped = creature;
    return;
  }
  const isGrown = fighter.ungrown !== undefined;
  fighter.ungrown = undefined;
  fighter.creature = creature;
  if (isGrown) growInto(fighter, edition);
}

/**
 * Has a creature go into the body of another and have the use of it, as a ghost does: the creature is gone from sight
 * and nothing gets at it but what goes for its kind (see {@link reachedWithin}); whose body it is does nothing more of
 * its own, and fights for the side of the one within on that one's turns. The rest of the turn it is done in goes on in
 * the body.
 */
export function possess(
  battle: Battle,
  rider: Fighter,
  body: Fighter,
  { name, inures }: Pick<EffectOn, 'name' | 'inures'>
): Beat[] {
  if (rider.gone || !mayPossess(battle, rider, body)) return [];
  const beats: Beat[] = [{ is: 'possess', who: body.id, by: rider.id, name, on: true }, ...stopActing(battle, body)];
  body.begun = undefined;
  body.poised = undefined;
  body.effects.push({ name, from: rider.id, rides: true, sways: true, ...(inures ? { inures } : {}) });
  takeSide(battle, body);
  beRidden(body, rider, battle.edition);
  body.spent = { ...rider.spent, hit: undefined, pending: undefined };
  body.reacted = rider.reacted;
  rider.effects.push({ name: GONE, from: body.id, riding: true });
  rider.gone = true;
  return [...beats, ...letGo(battle, rider)];
}

/**
 * Has whoever is in the body of a fighter come out of it, beside it, and the body be its own again. In the turn of the
 * one within, that one has the rest of it for itself.
 */
export function comeOutOf(battle: Battle, body: Fighter): Beat[] {
  const on = body.effects.find(isOfPossession);
  if (!on) return [];
  const rider = fighterOf(battle, on.from);
  const beats = [endOf(body.id, on), ...dropEffects(body, (one) => one === on)];
  if (body.unridden) {
    const own = body.unridden;
    body.unridden = undefined;
    beWithin(body, own, battle.edition);
  }
  if (!rider) return beats;
  if (battle.turn === body.id) rider.spent = { ...body.spent, hit: undefined, pending: undefined };
  rider.reacted = body.reacted;
  rider.at = body.at;
  return [...beats, ...comeBackOut(battle, rider)];
}

/** The telling of one being in the body of another no more. */
function endOf(body: string, { from, name }: Pick<EffectOn, 'from' | 'name'>): Beat {
  return { is: 'possess', who: body, by: from, name, on: false };
}

/** Has one that was in the body of another be there again, where nothing else keeps it out of the fight. */
function comeBackOut(battle: Battle, rider: Fighter): Beat[] {
  rider.effects = rider.effects.filter((one) => !one.riding);
  if (!rider.gone || rider.effects.some(({ name }) => name === GONE)) return [];
  rider.gone = undefined;
  return settleBack(battle, rider);
}

/** Has one that is in the body of nobody any more, for whatever put an end to that, be there again. */
export function comeAstray(battle: Battle, rider: Fighter): Beat[] {
  const on = rider.effects.find(({ riding }) => riding);
  if (!on || bodyOf(battle, rider)) return [];
  rider.at = fighterOf(battle, on.from)?.at ?? rider.at;
  return comeBackOut(battle, rider);
}

/** Ends whatever possession one that has died has a part in, as the one within or as the body. */
export function endPossession(battle: Battle, dead: Fighter): Beat[] {
  const body = isPossessed(dead) ? dead : battle.fighters.find((one) => riderOf(battle, one) === dead);
  return body ? comeOutOf(battle, body) : [];
}

/** Whether one in the body of another is able to do anything there itself, as one that is turned is not. */
export function isAbleWithin(rider: Fighter): boolean {
  return !rider.dead && rider.hp > 0 && !rider.effects.some(makesHelpless);
}

/** Whether whoever is in the body of a fighter may leave it now, with the bonus action of its turn. */
export function mayLeave(battle: Battle, body: Fighter): boolean {
  const rider = riderOf(battle, body);
  return rider !== undefined && !body.gone && isAbleWithin(rider) && !body.spent.bonus;
}

/** Has whoever is in the body of a fighter leave it, with its bonus action. */
export function leaveBody(battle: Battle, body: Fighter): Beat[] {
  if (!mayLeave(battle, body)) return [];
  body.spent.bonus = true;
  return comeOutOf(battle, body);
}

/**
 * Whether one that plays itself is better out of the body it is in: as nobody is left there for that to strike at, or
 * the body can do nothing.
 */
export function isBetterOut(battle: Battle, body: Fighter): boolean {
  if (!mayLeave(battle, body)) return false;
  return body.effects.some(makesHelpless) || foesOf(battle, body).length === 0;
}

/** Has the body one is in begin a turn of that one's, with all there is to spend in it. */
export function beginWithin(body: Fighter): void {
  body.spent = freshTurn();
  body.reacted = undefined;
  body.snapped = undefined;
  body.dodging = undefined;
}

/**
 * Who in the body of somebody something asks its save of in its place, if anybody: one of the kinds it is for alone,
 * where that is what gets at it there. By the older rules nothing does but what turns such a one.
 */
export function reachedWithin(
  battle: Battle,
  body: Fighter,
  { only, fail }: Pick<SaveAsked, 'only' | 'fail'>
): Fighter | undefined {
  const rider = only && riderOf(battle, body);
  if (!rider || !only.some((kind) => kind === rider.creature.type)) return undefined;
  return battle.edition === '5.1' && fail?.gives?.flees !== 'turned' ? undefined : rider;
}

/**
 * Does to one in the body of another what gets at it there. Killed by it or sent off to another plane, it is in the
 * body no more, nor, by the older rules, turned by it.
 */
export function throughBody(battle: Battle, body: Fighter, rider: Fighter, run: () => Beat[]): Beat[] {
  rider.gone = undefined;
  rider.at = body.at;
  const beats = run();
  const isOut =
    rider.dead ||
    rider.effects.some(({ name, riding }) => name === GONE && !riding) ||
    (battle.edition === '5.1' && rider.effects.some(({ flees }) => flees === 'turned'));
  if (!rider.dead) rider.gone = true;
  return isOut ? [...beats, ...comeOutOf(battle, body)] : beats;
}
