import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import { renewUses } from '@axe/domain/rules5e/after-test';
import { blowDown } from '@axe/domain/rules5e/aloft';
import { letFall } from '@axe/domain/rules5e/aloft';
import { answered } from '@axe/domain/rules5e/answering';
import { decide, decides } from '@axe/domain/rules5e/asking';
import { avertEyes, lookBack, mayLookAgain } from '@axe/domain/rules5e/averting';
import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import {
  boonsOf,
  canAct,
  canReact,
  dropStanding,
  fighterOf,
  freshTurn,
  isDown,
  isStillCreature,
  isUndying,
  isUp,
  laysCondition,
  orderIn,
  takeReaction,
} from '@axe/domain/rules5e/battle';
import { cellsOfArea, feetBetween, footprintOf, hasSight, reachesUpTo } from '@axe/domain/rules5e/battle-ground';
import { againstWhatLies, rollSave } from '@axe/domain/rules5e/battle-rolls';
import { meetBeasts } from '@axe/domain/rules5e/beasts-met';
import { comeRound, goBerserk } from '@axe/domain/rules5e/berserk';
import { doSave, isReady, takesHoldOf } from '@axe/domain/rules5e/blows';
import { goBreathless } from '@axe/domain/rules5e/breath';
import { burnAround, burnInWebs, burnTies } from '@axe/domain/rules5e/burning-webs';
import { askToEnd, growCharges } from '@axe/domain/rules5e/charges';
import { roveToys } from '@axe/domain/rules5e/clockwork';
import { settleTurning } from '@axe/domain/rules5e/cloud-forms';
import { comeBackNear } from '@axe/domain/rules5e/coming-back';
import { heedNoLonger } from '@axe/domain/rules5e/commanding';
import { beDrawn, obey, waver } from '@axe/domain/rules5e/commands';
import { moveCompelled } from '@axe/domain/rules5e/compelled';
import {
  allOn,
  bringBack,
  canSee,
  dropEffects,
  endSaved,
  forfeitTurn,
  GONE,
  isSurprised,
  loosenHold,
  LOSES_TURN,
  scoreOf,
  stopHolding,
  stopMoving,
  traitOf,
} from '@axe/domain/rules5e/conditions';
import { actAddled } from '@axe/domain/rules5e/confusion';
import { cryOn, cryOut } from '@axe/domain/rules5e/cries';
import { endQuiet } from '@axe/domain/rules5e/cunning-strikes';
import { endCured } from '@axe/domain/rules5e/curing';
import { digest, throwUp } from '@axe/domain/rules5e/digesting';
import { missingOf } from '@axe/domain/rules5e/divided-healing';
import { tellAtEnd } from '@axe/domain/rules5e/dominating';
import { settleDrawn } from '@axe/domain/rules5e/drawn-through';
import { carryStuck } from '@axe/domain/rules5e/dropped-weapons';
import { eatenThrough } from '@axe/domain/rules5e/dug-ways';
import { endInSpace } from '@axe/domain/rules5e/entering';
import { festerOn } from '@axe/domain/rules5e/festering';
import { fleeInFear } from '@axe/domain/rules5e/fleeing';
import { isInWalls } from '@axe/domain/rules5e/gait';
import { comeThroughGate } from '@axe/domain/rules5e/gates';
import { restoreThings } from '@axe/domain/rules5e/had-things';
import {
  askSaves,
  bearWorn,
  die,
  heal,
  hurt,
  inflict,
  kindFor,
  laidAs,
  LOSES_ACTION,
  saveAgainstDeath,
} from '@axe/domain/rules5e/harm';
import { countThisTurn, settleWornOut } from '@axe/domain/rules5e/hastened';
import { comeHomeInTurn } from '@axe/domain/rules5e/homecoming';
import { isInRunningWater, isUnderwater } from '@axe/domain/rules5e/immersion';
import { drawMinutes } from '@axe/domain/rules5e/item-charges';
import { commandKin } from '@axe/domain/rules5e/kin-commands';
import { burnLying } from '@axe/domain/rules5e/lamp-stock';
import { settleStone } from '@axe/domain/rules5e/lasting-stone';
import { sunOn } from '@axe/domain/rules5e/light-sources';
import { breakOffCasting } from '@axe/domain/rules5e/long-casting';
import { regrow } from '@axe/domain/rules5e/lopping';
import { growHeads, severLimbs } from '@axe/domain/rules5e/lost-parts';
import { dreadIt } from '@axe/domain/rules5e/madness';
import { isInJar, isSoulInJar } from '@axe/domain/rules5e/magic-jar';
import { noteMet } from '@axe/domain/rules5e/met';
import { bideEscaped } from '@axe/domain/rules5e/misty-escape';
import { asTurnOf, mountLedBy, wentLed } from '@axe/domain/rules5e/mounted';
import { letTimePass } from '@axe/domain/rules5e/passing-time';
import { fadeAtTurn } from '@axe/domain/rules5e/phantasms';
import { flicker, flickerBack, settlePlanes } from '@axe/domain/rules5e/planes';
import { letLapse } from '@axe/domain/rules5e/poising';
import { beginWithin, bodyOf, comeAstray, isPossessed } from '@axe/domain/rules5e/possessing';
import { quakeOn } from '@axe/domain/rules5e/quakes';
import { coolOff } from '@axe/domain/rules5e/raging';
import { seesItself } from '@axe/domain/rules5e/reflections';
import { rollStonesBetween } from '@axe/domain/rules5e/rolling-stones';
import type { CreatureTrait, EffectArea } from '@axe/domain/rules5e/rules-data';
import { modifierOf } from '@axe/domain/rules5e/rules-data';
import { Draw, rollDice, rollDie } from '@axe/domain/rules5e/rules-dice';
import { endSpell, holdAtTurnOf, keepCount, noteSaved, runFull } from '@axe/domain/rules5e/save-holds';
import { catchNear } from '@axe/domain/rules5e/sicknesses';
import { singOn } from '@axe/domain/rules5e/singing';
import { wakeAtTurnOf } from '@axe/domain/rules5e/slain-rise';
import { beginOnSnares } from '@axe/domain/rules5e/snares';
import { soak } from '@axe/domain/rules5e/soaking';
import { stageStanding } from '@axe/domain/rules5e/spell-stages';
import { settleStanding } from '@axe/domain/rules5e/standing-settle';
import { driftStanding, enterWhereMoved, isInAreaOf, leftBehind, standIn } from '@axe/domain/rules5e/standing-spells';
import { endedBeside } from '@axe/domain/rules5e/startled';
import { comeOutOfPull, goToFace } from '@axe/domain/rules5e/stone-faces';
import { countStoppedTurn } from '@axe/domain/rules5e/stopped-time';
import { usesLeftOf } from '@axe/domain/rules5e/stores';
import { comeAlong } from '@axe/domain/rules5e/summons';
import { rageThroughSurprise } from '@axe/domain/rules5e/surprise';
import { takeSide } from '@axe/domain/rules5e/swaying';
import { shield } from '@axe/domain/rules5e/temp-hp';
import { lastTillDispelled } from '@axe/domain/rules5e/till-dispelled';
import { fillTrenches } from '@axe/domain/rules5e/trenches';
import { unmaskAtEnd } from '@axe/domain/rules5e/unmasking';
import { finishBegun } from '@axe/domain/rules5e/uses';
import { ebb, struggle } from '@axe/domain/rules5e/waves';
import { settleWellCast } from '@axe/domain/rules5e/well-cast';

/**
 * What happens as a fighter's turn begins, and the fighter made ready to act, with what others do about that with their
 * reactions.
 */
export function beginTurn(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const beats = [...openTurn(battle, fighter, draw), ...cryOut(battle), ...goneOff(battle, draw)];
  return [...beats, ...answered(battle, beats, draw)];
}

/** What comes of what was to go off as its spell ended, with a turn begun or over, where anything was. */
function goneOff(battle: Battle, draw: Draw): Beat[] {
  return battle.bursting ? settleStanding(battle, draw) : [];
}

function openTurn(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  battle.turn = fighter.id;
  countThisTurn(fighter);
  if (!isPossessed(fighter)) {
    fighter.spent = freshTurn();
    renewUses(fighter, 'turn');
    fighter.reacted = isSurprised(fighter) ? true : undefined;
    fighter.snapped = undefined;
    fighter.dodging = undefined;
    fighter.yields = undefined;
  }
  fighter.legendaryUsed = undefined;
  fighter.legendaryTaken = undefined;
  const { begun } = fighter;
  fighter.begun = undefined;
  for (const standing of battle.standing) standing.caught = undefined;
  for (const one of battle.fighters) {
    one.spent.cleaved = undefined;
    one.spent.sneaked = undefined;
    one.spent.spread = undefined;
    one.spent.preyed = undefined;
    one.spent.dulled = undefined;
    one.spent.savaged = undefined;
    one.spent.followed = undefined;
    one.spent.entered = undefined;
    one.spent.slid = undefined;
    one.harmed = undefined;
    if (traitOf(one, 'reactive') && !isSurprised(one)) one.reacted = undefined;
  }
  flickerBack(fighter);
  meetBeasts(battle);
  const beats: Beat[] = [
    { is: 'turn', who: fighter.id, round: battle.round },
    ...letLapse(battle, fighter),
    ...settleStanding(battle, draw),
    ...takeSide(battle, fighter),
    ...comeAstray(battle, fighter),
    ...comeThroughGate(battle, fighter),
    ...settleDrawn(battle, fighter),
    ...wakeAtTurnOf(battle, fighter, draw),
  ];
  beats.push(...fadeAtTurn(battle, fighter), ...endAtStart(battle, fighter.id));
  beats.push(...holdAtTurnOf(battle, fighter.id, draw));
  beats.push(...dropEffects(fighter, (one) => one.until === 'targetStart' && !one.later));
  beats.push(...beginLed(battle, fighter, draw));
  if (fighter.dead) return beats;
  beats.push(...restoreThings(fighter, 'turn'));
  if (fighter.gone) {
    beats.push(...seekWayOut(battle, fighter, draw), ...comeHomeInTurn(battle, fighter, draw));
    const body = bodyOf(battle, fighter);
    if (body && !body.gone) {
      beginWithin(body);
      beats.push(...recover(fighter, draw));
    }
    if (isSoulInJar(fighter)) {
      fighter.gone = undefined;
      return [...beats, ...recover(fighter, draw)];
    }
    if (fighter.gone) return beats;
    fighter.spent.action = true;
  }
  beats.push(...festerOn(battle, fighter, 'start', draw), ...digest(battle, fighter, 'start', draw));
  if (fighter.dead) return beats;
  beats.push(...mendAtStart(battle, fighter), ...regrow(fighter, 1));
  if (fighter.escaped) return [...beats, ...bideEscaped(battle, fighter, 1, draw).beats];
  if (isDown(fighter) && !isUndying(fighter)) {
    return [...beats, ...saveAgainstDeath(battle, fighter, draw), ...lieAmidst(battle, fighter, draw)];
  }
  const lay = isDown(fighter);
  if (lay) beats.push(...closeWounds(battle, fighter));
  if (isDown(fighter)) return [...beats, ...die(battle, fighter, draw)];
  beats.push(...comeDue(battle, fighter, (one) => one.until === 'targetStart', draw));
  beats.push(...goBreathless(battle, fighter, 'start', draw));
  beats.push(...burnAtStart(battle, fighter, draw), ...burnInWebs(battle, fighter, draw));
  beats.push(...burnTies(battle, fighter, draw));
  if (!lay) beats.push(...closeWounds(battle, fighter));
  beats.push(...burnInSun(battle, fighter, draw));
  beats.push(...rally(battle, fighter));
  beats.push(...hearten(battle, fighter));
  beats.push(...recover(fighter, draw));
  cryOn(battle, fighter, draw);
  beats.push(...commandKin(battle, fighter));
  beats.push(...comeAlong(battle, fighter, draw));
  beats.push(...comeRound(battle, fighter), ...goBerserk(fighter, draw));
  beats.push(...eatenThrough(battle, fighter));
  beats.push(...harmAround(battle, fighter, 'start', draw));
  for (const other of battle.fighters) beats.push(...askedNear(battle, other, fighter, draw));
  beats.push(...meetOwnGaze(battle, fighter, draw));
  const swept = stageStanding(battle, fighter, draw);
  beats.push(...swept, ...enterWhereMoved(battle, swept, draw), ...quakeOn(battle, fighter, 'start', draw));
  beats.push(...driftStanding(battle, fighter, draw));
  roveToys(battle, fighter, draw);
  beats.push(...settleStanding(battle, draw), ...struggle(battle, fighter, draw));
  beats.push(...beginOnSnares(battle, fighter, draw), ...catchNear(battle, fighter, draw));
  const before = new Set(fighter.effects);
  beats.push(...standIn(battle, fighter, 'start', draw), ...keepCount(battle, fighter, draw, 'start', before));
  beats.push(...rageThroughSurprise(battle, fighter, draw), ...beginLed(battle, fighter, draw));
  if (isPossessed(fighter)) return beats;
  if (fighter.effects.some((one) => one.name === LOSES_TURN)) {
    forfeitTurn(fighter);
  } else if (fighter.effects.some((one) => one.name === LOSES_ACTION)) {
    fighter.spent.action = true;
  }
  beats.push(...singOn(battle, fighter));
  beats.push(...waver(battle, fighter, draw));
  const obeyed = obey(battle, fighter, draw);
  beats.push(...obeyed.beats);
  if (obeyed.isOver) return [...beats, ...finishBegun(battle, fighter, begun, draw)];
  beats.push(...actAddled(battle, fighter, draw));
  beats.push(...dreadIt(battle, fighter, draw), ...fleeInFear(battle, fighter, draw));
  beats.push(...beDrawn(battle, fighter, draw), ...goToFace(battle, fighter, draw));
  if (battle.edition !== '5.1') beats.push(...moveCompelled(battle, fighter, draw));
  beats.push(...finishBegun(battle, fighter, begun, draw));
  return beats;
}

/**
 * Has the turn begin, within that of whoever leads it, of the mount that one leads: once a round. For one that has had
 * its turn already nothing of a turn begins: it moves and acts `anew` all the same as somebody has just got on it, and
 * is done till the next round, its turn `over`, as only the reins of it are taken.
 */
export function beginLed(battle: Battle, rider: Fighter, draw: Draw, gone?: 'anew' | 'over'): Beat[] {
  const mount = mountLedBy(battle, rider);
  if (!mount || (!gone && wentLed(battle, mount))) return [];
  mount.ledIn = { by: rider.id, round: battle.round, ...(gone ? { again: true as const } : {}) };
  if (!gone) return asTurnOf(battle, mount, () => openTurn(battle, mount, draw).filter(({ is }) => is !== 'turn'));
  mount.spent = { ...freshTurn(), ...(gone === 'over' ? { action: true, bonus: true } : {}) };
  if (gone === 'over') stopMoving(mount);
  return [];
}

/** Has the turn end of whatever took one within that of somebody (see `beginLed`), be it still ridden or not. */
function endLed(battle: Battle, rider: Fighter, draw: Draw): Beat[] {
  const went = battle.fighters.filter(({ ledIn }) => ledIn?.by === rider.id && ledIn.round === battle.round);
  return went
    .filter(({ ledIn }) => !ledIn?.again)
    .flatMap((mount) => asTurnOf(battle, mount, () => endTurn(battle, mount, draw)));
}

/**
 * Has one kept out of the fight spend its action looking for the way back, where there is one: a check
 * against how hard the way is to find. Finding it ends the spell that keeps it away.
 */
function seekWayOut(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const on = fighter.effects.find((one) => one.name === GONE && one.wayOut !== undefined);
  if (!on?.wayOut) return [];
  const { ability, dc, skill, knows, name } = on.wayOut;
  const beats: Beat[] = [];
  let made = knows?.includes(fighter.creature.id) === true;
  if (!made) {
    const roll = rollCheck(battle, fighter, { ability, skill, dc, name }, draw);
    made = roll.total >= dc;
    beats.push({ is: 'save', who: fighter.id, name, ability, dc, roll, made });
  }
  if (!made) return beats;
  const caster = fighterOf(battle, on.from);
  if (caster?.holding !== undefined && on.held) return [...beats, ...stopHolding(battle, caster)];
  beats.push(...dropEffects(fighter, (one) => one === on), ...bringBack(battle, fighter));
  return beats;
}

/**
 * The turn somebody takes right after another of its own while time stands still for everybody else (see `stopTime`):
 * the one it had ends, and the next begins.
 */
export function goOnInStoppedTime(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const over = endTurn(battle, fighter, draw);
  return [...over, ...beginTurn(battle, fighter, draw), ...countStoppedTurn(fighter)];
}

/** What happens as a fighter's turn ends, with what others do about that with their reactions. */
export function endTurn(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const beats = endLed(battle, fighter, draw);
  beats.push(...closeTurn(battle, fighter, draw), ...endedBeside(battle, fighter, draw), ...goneOff(battle, draw));
  beats.push(...askToEnd(battle, fighter.id, draw));
  return [...beats, ...answered(battle, beats, draw)];
}

function closeTurn(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [...tellAtEnd(battle, fighter), ...fadeAtTurn(battle, fighter)];
  heedNoLonger(fighter);
  if (isSurprised(fighter)) fighter.reacted = undefined;
  if (isInJar(fighter)) fighter.gone = true;
  beats.push(...unmaskAtEnd(fighter));
  fighter.spent.pending = undefined;
  beats.push(...ebb(battle, fighter), ...breakOffCasting(battle, fighter), ...moveCompelled(battle, fighter, draw));
  beats.push(...festerOn(battle, fighter, 'end', draw));
  if (isUp(fighter)) {
    beats.push(...comeDue(battle, fighter, (one) => one.until === 'targetEnd' && !one.fresh, draw));
    beats.push(...standIn(battle, fighter, 'end', draw), ...quakeOn(battle, fighter, 'end', draw));
    beats.push(...shakeOff(battle, fighter, draw), ...beRidOf(battle, fighter, draw));
    beats.push(...keepCount(battle, fighter, draw), ...comeOutOfPull(battle, fighter, draw));
    beats.push(
      ...harmAround(battle, fighter, 'end', draw),
      ...askAround(battle, fighter, draw),
      ...digest(battle, fighter, 'end', draw)
    );
    beats.push(...endInWalls(battle, fighter, draw), ...endInSpace(battle, fighter));
    beats.push(...soak(battle, fighter, 'endsInRunning', draw));
  } else if (isDown(fighter)) {
    beats.push(...standIn(battle, fighter, 'end', draw));
  }
  beats.push(...blowDown(battle, fighter, draw), ...goBreathless(battle, fighter, 'end', draw));
  beats.push(...letTimePass(battle, fighter, 1, draw, { isFighting: true }));
  beats.push(...coolOff(fighter), ...wearOff(battle, fighter.id, draw), ...flicker(battle, fighter, draw));
  beats.push(...growHeads(battle, fighter), ...severLimbs(battle, draw), ...throwUp(battle, draw));
  for (const one of battle.fighters) {
    beats.push(...bearWorn(battle, one, draw));
    one.harmed = undefined;
  }
  endQuiet(battle);
  noteMet(battle);
  carryStuck(battle);
  return beats;
}

/**
 * Rids a fighter of one of the conditions its features do as its turn ends (see `CreatureTrait.rids`), whatever laid
 * it: the one it picks, where it is under several of them.
 */
function beRidOf(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  return (fighter.creature.traits ?? []).flatMap(({ name, rids = [] }) => {
    const under = rids.filter((one) => fighter.effects.some((on) => laysCondition(on, one)));
    if (under.length < 1) return [];
    const options = under.map((condition) => ({ id: condition, name, condition }));
    const about = { is: 'rids' as const, who: fighter.id, name };
    const picked = under.length < 2 ? under[0] : decide(battle, fighter, about, options, () => under[0]);
    const over = fighter.effects.filter((on) => under.some((one) => one === picked && laysCondition(on, one)));
    if (over.length < 1) return [];
    const used: Beat = { is: 'use', who: fighter.id, name, as: 'trait', targets: [fighter.id] };
    return [used, ...endCured(battle, fighter, over, draw)];
  });
}

/** What one that goes through walls takes for ending its turn inside one. */
function endInWalls(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const through = traitOf(fighter, 'incorporeal');
  if (!through?.fail || !isInWalls(battle, fighter)) return [];
  return inflict(battle, fighter, fighter, through.fail, { name: through.name, by: fighter.id }, {}, draw);
}

/**
 * Has the turns go by, between that of one who acts in a fight and that of another after it, of those who take none any
 * more, being dead or off the board: what they brought lasts by their turns all the same. The order is that of the
 * fight, or one given with more turns to it (see `orderWithSecond`).
 */
export function passTurns(
  battle: Battle,
  after: string,
  till: string,
  draw: Draw,
  order: readonly string[] = orderIn(battle)
): Beat[] {
  const from = order.indexOf(after);
  const to = order.indexOf(till);
  if (from < 0 || to < 0) return [];
  const beats: Beat[] = [];
  for (let at = from, isOver = false; !isOver;) {
    const next = (at + 1) % order.length;
    beats.push(...rollStonesBetween(battle, order, order[at], order[next], draw));
    isOver = next === to;
    const one = fighterOf(battle, order[next]);
    if (!isOver && (!one || one.dead)) beats.push(...passTurn(battle, order[next], draw));
    at = next;
  }
  return beats;
}

/** Has the turn go by of one who takes none any more, being dead or off the board (see `passTurns`). */
export function passTurn(battle: Battle, who: string, draw: Draw): Beat[] {
  const one = fighterOf(battle, who);
  if (one) flickerBack(one);
  const beats = [...endAtStart(battle, who), ...holdAtTurnOf(battle, who, draw), ...wearOff(battle, who, draw)];
  return [...beats, ...goneOff(battle, draw)];
}

/** Ends what lasts till the turn of somebody begins that begins now, but on those no time goes by for. */
function endAtStart(battle: Battle, who: string): Beat[] {
  const byWhom = countsBy(battle, who);
  return battle.fighters.flatMap((on) => {
    const isOver = (one: EffectOn): boolean => one.until === 'sourceStart' && !on.frozen && byWhom(one, on);
    const near = on.effects.find((one) => one.back && isOver(one));
    if (!on.effects.some(isOver)) return [];
    return [...dropEffects(on, isOver), ...(near ? comeBackNear(battle, on, near) : bringBack(battle, on))];
  });
}

/**
 * Whether what lies on somebody counts by the turns of a fighter: as it does for what that one brought, and for what
 * lies on that one itself from somebody who is no part of the fight, as from a trap, or from a foe of a fight before.
 */
function countsBy(battle: Battle, who: string): (one: EffectOn, on: Fighter) => boolean {
  const order = orderIn(battle);
  return (one, on) => one.from === who || (on.id === who && !order.includes(one.from));
}

/**
 * What befalls one that starts its turn with no hit points left, being a creature still: what is on it comes due and
 * burns, and what is about it, a creature’s or a spell’s, asks of it what it asks of anybody.
 */
function lieAmidst(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (fighter.dead) return [];
  return [
    ...comeDue(battle, fighter, (one) => one.until === 'targetStart', draw),
    ...burnAtStart(battle, fighter, draw),
    ...burnInWebs(battle, fighter, draw),
    ...burnTies(battle, fighter, draw),
    ...battle.fighters.flatMap((other) => askedNear(battle, other, fighter, draw)),
    ...catchNear(battle, fighter, draw),
    ...standIn(battle, fighter, 'start', draw),
  ];
}

/** Whether what is about a creature asks a save of whoever starts its turn in it, as a fighter would be now. */
function isAsking(battle: Battle, source: Fighter, fighter: Fighter, aura: CreatureTrait): boolean {
  const { does, save, at } = aura;
  if (does !== 'aura' || !save || at === 'ownEnd' || !isStillCreature(fighter)) return false;
  if (!isInAura(battle, source, fighter, aura)) return false;
  return takesHoldOf(battle, source, fighter, aura);
}

/** Has a creature that sees itself in a mirror as it starts its turn be asked what its look asks of others. */
function meetOwnGaze(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const gazes = (fighter.creature.traits ?? []).filter(({ does, mirrored }) => does === 'aura' && mirrored);
  if (gazes.length < 1 || !canAct(fighter) || !seesItself(battle, fighter)) return [];
  return gazes.flatMap((gaze) => askedByAura(battle, fighter, fighter, gaze, draw));
}

function askedByAura(battle: Battle, source: Fighter, fighter: Fighter, aura: CreatureTrait, draw: Draw): Beat[] {
  const { save, name } = aura;
  return save ? askSaves(battle, source, [fighter], { ...aura, save }, { name, origin: source }, draw) : [];
}

/**
 * Has a fighter look again at those it kept its eyes off (see `avertEyes`), each of whom that has it make the save for
 * looking at once.
 */
export function lookAgain(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (!mayLookAgain(fighter)) return [];
  const { beats, at } = lookBack(battle, fighter);
  const asked = at.flatMap((source) =>
    (source.creature.traits ?? []).flatMap((aura) =>
      aura.averts && isAsking(battle, source, fighter, aura) ? askedByAura(battle, source, fighter, aura, draw) : []
    )
  );
  return [...beats, ...asked];
}

/**
 * What one is asked as it starts its turn near another: by what is about that one, and by what it answers that with.
 */
function askedNear(battle: Battle, source: Fighter, fighter: Fighter, draw: Draw): Beat[] {
  const beats = (source.creature.traits ?? []).flatMap((aura) =>
    isAsking(battle, source, fighter, aura)
      ? (avertEyes(battle, source, fighter, aura) ?? askedByAura(battle, source, fighter, aura, draw))
      : []
  );
  for (const answer of source.creature.reactions ?? []) {
    if (answer.kind !== 'save' || answer.asReaction !== 'turnNear' || source.side === fighter.side) continue;
    if (!isUp(fighter) || !canReact(source) || !isReady(source, answer)) continue;
    if (feetBetween(battle.ground.grid, source, fighter) > (answer.range ?? 5)) continue;
    if (!hasSight(battle.ground, source, fighter) || !takesHoldOf(battle, source, fighter, answer)) continue;
    const option = { id: answer.name, name: answer.name, reaction: true };
    if (!decides(battle, source, { is: 'near', who: fighter.id }, option, () => true)) continue;
    takeReaction(source);
    beats.push(...doSave(battle, source, answer, { targets: [fighter.id] }, 'reaction', draw));
  }
  return beats;
}

/** Has what goes on spreading about whoever let it out reach farther, as so many more rounds have gone by. */
function spreadOn(battle: Battle, standing: StandingSpell): void {
  const { swells, area, lasts } = battle.spellOf(standing.spell) ?? {};
  if (!swells || !area || standing.settled) return;
  const gone = (lasts ?? 0) - standing.turns;
  standing.spread = Math.min(swells.most - area.size, Math.floor(gone / swells.every) * swells.by);
}

/**
 * What the aura of a fighter does to those in it as its own turn starts, or ends, by when it does it, no save asked.
 */
function harmAround(battle: Battle, fighter: Fighter, when: 'start' | 'end', draw: Draw): Beat[] {
  const auras = (fighter.creature.traits ?? []).filter(
    ({ does, save, at = 'end' }) => does === 'aura' && !save && at === when
  );
  return auras.flatMap((aura) => {
    const { name, fail } = aura;
    if (!fail) return [];
    const harmed = battle.fighters.flatMap((other) =>
      isStillCreature(other) && isInAura(battle, fighter, other, aura)
        ? inflict(battle, fighter, other, fail, { name, by: fighter.id }, { magical: true }, draw)
        : []
    );
    return isKeptUp(fighter, aura) ? [...harmed, ...burnAround(battle, fighter, aura)] : harmed;
  });
}

/** Asks those in what is about a fighter that asks a save as a turn of its own ends (see `CreatureTrait.at`) for it. */
function askAround(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  return (fighter.creature.traits ?? []).flatMap((aura) => {
    const { does, save, at, name } = aura;
    if (does !== 'aura' || !save || at !== 'ownEnd') return [];
    const near = battle.fighters.filter((other) => isStillCreature(other) && isInAura(battle, fighter, other, aura));
    const asked = askSaves(battle, fighter, near, { ...aura, save }, { name, origin: fighter }, draw);
    return isKeptUp(fighter, aura) ? [...asked, ...burnAround(battle, fighter, aura)] : asked;
  });
}

/** Whether a fighter is there to have about it what it does, and does so, where it has to be able to act for that. */
function isKeptUp(fighter: Fighter, { whileAble }: CreatureTrait): boolean {
  return isUp(fighter) && (!whileAble || canAct(fighter));
}

/**
 * Whether somebody is in the aura of another, as that one keeps it up, and of those it is for: any, or its foes alone
 * where it chooses.
 */
function isInAura(battle: Battle, source: Fighter, other: Fighter, trait: CreatureTrait): boolean {
  const { area, choosy, grips, whileAble, whileSeeing, whileUnder } = trait;
  if (source === other || !isUp(source) || (choosy && source.side === other.side)) return false;
  if (trait.whileLeft !== undefined && usesLeftOf(source, trait.whileLeft) < 1) return false;
  if (trait.whileRidden && !battle.fighters.some(({ riding }) => riding?.on === source.id)) return false;
  if ((whileAble && !canAct(source)) || (whileUnder && !isUnderwater(battle, source))) return false;
  if (whileSeeing && !battle.fighters.some((one) => one !== source && isUp(one) && canSee(battle, source, one)))
    return false;
  if (grips) return isGrappling(other, source) || (grips === 'either' && isGrappling(source, other));
  return isAround(battle, source, other, area);
}

/** Whether a creature has another grappled. */
function isGrappling(holder: Fighter, held: Fighter): boolean {
  return held.effects.some(({ condition, from }) => condition === 'grappled' && from === holder.id);
}

/**
 * Whether one lies in the area about another, or in the five feet about it where none is said, as high as it reaches.
 */
function isAround(battle: Battle, source: Fighter, other: Fighter, given: EffectArea | undefined): boolean {
  const area = given ?? { shape: 'emanation', size: 5 };
  const cells = new Set(cellsOfArea(battle.ground, area, source, source.at));
  return (
    footprintOf(battle.ground.grid, other).some((cell) => cells.has(cell)) &&
    reachesUpTo(battle.ground, area, source, source.at, other)
  );
}

function comeDue(battle: Battle, fighter: Fighter, which: (one: EffectOn) => boolean, draw: Draw): Beat[] {
  const due = fighter.effects.filter((one) => one.later && which(one));
  fighter.effects = fighter.effects.filter((one) => !due.includes(one));
  return due.flatMap((one) => {
    const source = fighterOf(battle, one.from) ?? fighter;
    const from = { name: one.name, by: one.from };
    return inflict(battle, source, fighter, { damage: one.later }, from, { magical: true }, draw);
  });
}

/**
 * What the spells that lie on a fighter and burn it deal it as its turn begins (see `Burning`): each, where it is under
 * the condition of that spell it is dealt under, if any; then the save each asks, which ends that spell where it is
 * made.
 */
function burnAtStart(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const one of fighter.effects.filter(({ burns }) => burns !== undefined)) {
    const { damage, save, while: under } = one.burns ?? { damage: [] };
    const ofIt = (each: EffectOn): boolean => each.name === one.name && each.from === one.from;
    if (!isStillCreature(fighter) || (under && !fighter.effects.some((each) => ofIt(each) && each.condition === under)))
      continue;
    const source = fighterOf(battle, one.from) ?? fighter;
    const from = { name: one.name, by: one.from };
    beats.push(...inflict(battle, source, fighter, { damage }, from, { magical: true }, draw));
    if (!save || !isStillCreature(fighter)) continue;
    const rolled = rollSave(battle, fighter, save.ability, save.dc, { ...from, spell: true }, draw);
    beats.push(rolled.beat);
    if (rolled.made) beats.push(...endSpell(battle, one.from, one.name));
  }
  return beats;
}

/**
 * What one who regenerates gets back as its turn begins: nothing where it was hurt so as stops that since its last
 * turn, nor while it is in sunlight (see `sunOn`) or in water that runs, where that stops it.
 */
function closeWounds(battle: Battle, fighter: Fighter): Beat[] {
  const beats = closeOver(battle, fighter, 1);
  fighter.hurtBy = undefined;
  return beats;
}

/** What one who regenerates gets back over so many turns that go by so for it as this one (see `closeWounds`). */
export function closeOver(battle: Battle, fighter: Fighter, turns: number): Beat[] {
  const trait = traitOf(fighter, 'regeneration');
  const sunlit = trait?.stoppedIn?.includes('sunlight') === true && sunOn(battle, fighter) !== undefined;
  const drenched = trait?.stoppedIn?.includes('runningWater') === true && isInRunningWater(battle, fighter);
  const stopped = sunlit || drenched || (trait?.stoppedBy?.some((type) => fighter.hurtBy?.includes(type)) ?? false);
  const missing = missingOf(fighter);
  if (!trait?.heals || stopped || missing <= 0) return [];
  const amount = turns > 1 ? Math.min(missing, trait.heals * turns) : trait.heals;
  return heal(battle, fighter, amount, trait.name, fighter.id);
}

/**
 * What one under a spell that has it regain hit points gets back as its turn begins (see `BoonGiven.mends`), or one that
 * lies fallen under what brings the fallen round (see `BoonGiven.revives`).
 */
function mendAtStart(battle: Battle, fighter: Fighter): Beat[] {
  if (missingOf(fighter) < 1) return [];
  const revived = isDown(fighter)
    ? fighter.effects.find(({ boon, from }) => boon?.revives && from !== fighter.id)
    : undefined;
  if (revived) return heal(battle, fighter, revived.boon?.revives ?? 0, revived.name, revived.from);
  const [mending] = fighter.effects.filter(({ boon }) => boon?.mends);
  return mending ? heal(battle, fighter, mending.boon?.mends ?? 0, mending.name, mending.from) : [];
}

/** What sunlight does to one who cannot bear it at all as its turn begins in it, told as done by whose light it is. */
function burnInSun(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const trait = traitOf(fighter, 'sunlightHypersensitivity');
  const sun = trait?.hit?.damage ? sunOn(battle, fighter) : undefined;
  if (!trait?.hit?.damage || !sun) return [];
  const harms = trait.hit.damage.map((roll) => {
    const thrown = rollDice(roll.dice, draw);
    return { type: kindFor(fighter, roll.type, 'radiant', false), amount: thrown.total, thrown };
  });
  return hurt(battle, fighter, harms, { by: sun.from, name: trait.name, sunlit: true }, draw);
}

/** What one who will not fall gets back as its turn begins, while it has no more than half its hit points. */
function rally(battle: Battle, fighter: Fighter): Beat[] {
  const trait = traitOf(fighter, 'survivor');
  if (!trait || fighter.hp <= 0 || fighter.hp * 2 > fighter.maxHp) return [];
  return heal(battle, fighter, 5 + modifierOf(scoreOf(fighter, 'con')), trait.name, fighter.id);
}

/**
 * The temporary hit points a boon gives one again as its turn begins, where it has fewer; those of one that takes them
 * back are lost as it ends (see `BoonGiven.tempHpLent`).
 */
function hearten(battle: Battle, fighter: Fighter): Beat[] {
  const amount = Math.max(0, ...boonsOf(fighter).map((boon) => boon.heartens ?? 0));
  const by = fighter.effects.find(({ boon }) => boon?.heartens === amount);
  const lender = by?.boon?.tempHpLent ? by : undefined;
  const beats = shield(battle, fighter, amount, { name: by?.name ?? '', isLent: lender !== undefined });
  if (beats.length > 0 && lender) lender.shielded = amount;
  return beats;
}

/** Rolls for what comes back only on a good enough die, once for all that is counted under one name (`pool`). */
function recover(fighter: Fighter, draw: Draw): Beat[] {
  const { actions = [], bonus = [], reactions = [] } = fighter.creature;
  const leasts = new Map<string, number>();
  for (const { name, pool, recharge } of [...actions, ...bonus, ...reactions]) {
    if (recharge !== undefined && fighter.used[pool ?? name]) leasts.set(pool ?? name, recharge);
  }
  return [...leasts].map(([name, least]) => {
    const face = rollDie(6, draw);
    const ready = face >= least;
    if (ready) delete fighter.used[name];
    return { is: 'recharge', who: fighter.id, name, face, ready };
  });
}

/**
 * Ends what is over as a turn ends out of sight of whoever brought it, or too far off that one, and rolls the saves
 * made then to be rid of what asks for one; failing some makes it worse. With no fight on, so many rounds have `gone`
 * by before, in which what lay on it for no longer than those is over.
 */
function shakeOff(battle: Battle, fighter: Fighter, draw: Draw, gone = 0): Beat[] {
  const beats = dropEffects(
    fighter,
    (one) => (one.endsUnseen === true && !hasSourceInSight(battle, fighter, one)) || isTooFarOff(battle, fighter, one)
  );
  const asked = new Map<string, EffectOn>();
  for (const one of fighter.effects) if (isStillShaken(one, gone)) asked.set(`${one.from} ${one.name}`, one);
  for (const [key, one] of asked) {
    if (!one.save || !isUp(fighter)) continue;
    if (one.save.later) {
      for (const { save, name, from } of fighter.effects) if (save && `${from} ${name}` === key) delete save.later;
      continue;
    }
    if (one.save.unseen && hasSourceInSight(battle, fighter, one)) continue;
    if (one.save.outside && isInAreaOf(battle, fighter, one)) continue;
    const same = (other: EffectOn): boolean => `${other.from} ${other.name}` === key && other.save !== undefined;
    const brings = fighter.effects.filter(same).flatMap(({ condition }) => condition ?? []);
    const hindered = one.save.worseSeen === true && hasSourceInSight(battle, fighter, one);
    const against = againstWhatLies(battle, one, { brings, grave: true, hindered });
    const save = rollSave(battle, fighter, one.save.ability, one.save.dc, against, draw);
    beats.push(save.beat);
    if (save.made) {
      noteSaved(battle, one.from, one.name, fighter.id);
      beats.push(...endSaved(fighter, same));
      continue;
    }
    if (!one.worse) continue;
    const { worse } = one;
    const source = fighterOf(battle, one.from) ?? fighter;
    beats.push(...dropEffects(fighter, same));
    const from = { ...laidAs(one), save: one.save };
    beats.push(...inflict(battle, source, fighter, worse, from, { magical: true }, draw));
  }
  return beats;
}

/** Whether something is saved against at the end of a turn once so many rounds have gone by since it was as it is. */
function isStillShaken({ save, turns = Infinity }: EffectOn, gone: number): boolean {
  return save !== undefined && turns > gone;
}

/**
 * Has one with no fight on roll, once for each of so many rounds, the saves made at the end of a turn against what lies
 * on it, till none is left; tells of the rounds that changed anything, and of the last of them.
 */
export function shakeOffMeanwhile(battle: Battle, fighter: Fighter, rounds: number, draw: Draw): Beat[] {
  const told: Beat[] = [];
  let last: Beat[] = [];
  const isShaken = (gone: number): boolean => fighter.effects.some((one) => isStillShaken(one, gone));
  for (let gone = 0; gone < rounds && isUp(fighter) && isShaken(gone); gone++) {
    last = shakeOff(battle, fighter, draw, gone);
    if (!last.some((beat) => beat.is !== 'save' || beat.made)) continue;
    told.push(...last);
    last = [];
  }
  return [...told, ...last];
}

/** Whether something ends as the one it is on ends its turn as far off whoever brought it as it does. */
function isTooFarOff({ ground, fighters }: Battle, fighter: Fighter, { from, endsBeyond }: EffectOn): boolean {
  const source = endsBeyond === undefined ? undefined : fighters.find(({ id }) => id === from);
  return source !== undefined && feetBetween(ground.grid, source, fighter) > (endsBeyond ?? Infinity);
}

/** Whether a fighter has whoever brought something it is under in its line of sight, as its turn ends. */
function hasSourceInSight(battle: Battle, fighter: Fighter, { from }: EffectOn): boolean {
  const source = fighterOf(battle, from);
  return source !== undefined && !source.gone && hasSight(battle.ground, fighter, source);
}

/**
 * Has what gives hit points back besides on the turn it was cast on alone, as it does by the newer rules, do so no more
 * as that turn is over (see `gentleOf`).
 */
function soothesNoMore({ edition, standing, fighters }: Battle): void {
  if (edition === '5.1') return;
  for (const one of standing) one.gentle = undefined;
  for (const one of fighters.flatMap(({ effects }) => effects)) {
    if (one.boon?.gentle) one.boon = { ...one.boon, gentle: undefined };
  }
}

/**
 * Counts a turn off everything that runs out with the turns of somebody whose turn ends, and lays what a spell
 * leaves for good of what runs out with its whole time; whoever that held up off the ground falls. Nothing runs out on
 * those no time goes by for (see `Fighter.frozen`).
 */
export function wearOff(battle: Battle, who: string, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  const byWhom = countsBy(battle, who);
  const isOver = (one: EffectOn, on: Fighter): boolean => {
    if (one.until === 'turnEnd') return true;
    if (one.until === 'targetEnd' && on.id === who) {
      if (!one.fresh) return true;
      one.fresh = undefined;
      return false;
    }
    if (!byWhom(one, on)) return false;
    if (one.until === 'sourceEnd') {
      if (!one.fresh) return true;
      one.fresh = undefined;
      return false;
    }
    if (one.turns === undefined) return false;
    if (one.fresh) {
      one.fresh = undefined;
      return false;
    }
    one.turns--;
    if (one.from === on.id) drawMinutes(on, one.name, one.turns, battle.edition);
    return one.turns <= 0;
  };
  for (const other of battle.fighters) {
    if (other.frozen) continue;
    const over = new Set(allOn(other).filter((one) => isOver(one, other)));
    beats.push(...lastTillDispelled(other, over));
    if (over.size === 0) continue;
    beats.push(...dropEffects(other, (one) => over.has(one)));
    if ([...over].some(({ full }) => full?.damage)) beats.push(...bringBack(battle, other));
    beats.push(...runFull(battle, other, over, draw), ...takeSide(battle, other));
    beats.push(...bringBack(battle, other));
  }
  growCharges(battle, who);
  soothesNoMore(battle);
  for (const standing of battle.standing) {
    if (standing.from !== who) continue;
    standing.turns--;
    spreadOn(battle, standing);
  }
  beats.push(...burnLying(battle, 1, who));
  fillTrenches(battle);
  beats.push(...settleStone(battle));
  const out = dropStanding(battle, (one) => one.turns > 0);
  beats.push(...out, ...enterWhereMoved(battle, out, draw), ...leftBehind(battle), ...settlePlanes(battle, draw));
  beats.push(...settleTurning(battle));
  beats.push(...settleWornOut(battle));
  beats.push(...letFall(battle, draw));
  const holder = fighterOf(battle, who);
  if (holder) loosenHold(holder, battle.fighters, [...battle.standing, ...(battle.aside ?? [])]);
  settleWellCast(battle);
  return beats;
}
