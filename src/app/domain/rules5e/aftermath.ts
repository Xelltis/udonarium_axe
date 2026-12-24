import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, fighterOf, homeOf, isUp, orderIn } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, reachOf } from '@axe/domain/rules5e/battle-ground';
import { surfaceAll } from '@axe/domain/rules5e/burrowing';
import { standingAt } from '@axe/domain/rules5e/choose';
import { speedOf } from '@axe/domain/rules5e/conditions';
import { spareMinutes } from '@axe/domain/rules5e/dismissing';
import { tendingOf } from '@axe/domain/rules5e/festering';
import { isDying, mayAid } from '@axe/domain/rules5e/first-aid';
import { bearWorn } from '@axe/domain/rules5e/harm';
import { keepAlive } from '@axe/domain/rules5e/keeping-alive';
import { isKnockedOut } from '@axe/domain/rules5e/knocked-out';
import { gatherLamps } from '@axe/domain/rules5e/lamp-deeds';
import { outlastFight } from '@axe/domain/rules5e/lasting-areas';
import { endRage, rageOn } from '@axe/domain/rules5e/raging';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { beginTurn, endTurn, passTurn, wearOff } from '@axe/domain/rules5e/turn-bounds';
import { doPlain, mayRouse } from '@axe/domain/rules5e/uses';

/** How many rounds a party sees to itself after a fight at the most: ten minutes, by which what goes on yet is let be. */
const MOST_ROUNDS = 100;

/** What became of a party that saw to itself after a fight, and how many rounds it took. */
export interface Aftermath {
  beats: Beat[];
  rounds: number;
}

/**
 * Has a party that has won a fight see to itself till nothing the fight left on it goes on turn by turn (see
 * `goesOn`): the turns go on, on each of which a wound that bleeds or a fire that burns deals its harm and what a save
 * ends is saved against, and those who can act walk over to one another to put an end to such things and to wake
 * whoever sleeps. Those who lie dying go on with their death saves the while, and whoever gets to them does what it can
 * for them (see `keepAlive`). A rage that goes on by fighting ends first, with nobody left to fight, as does what
 * goes on out of the minutes of a thing somebody left to itself wears, and whoever is in the ground comes up out of it.
 * They have gone out of whatever a spell keeps up, which does nothing to them, and lasts on as long as it would (see
 * `outlastFight`). The lights left on the floor are taken up again (see `gatherLamps`).
 */
export function seeToAfter(fought: Battle, draw: Draw): Aftermath {
  const party = fought.fighters.filter((one) => homeOf(one) === 'party' && !one.dead);
  const battle: Battle = { ...fought, fighters: party, standing: [], aside: fought.standing, order: orderIn(fought) };
  const isOver = (): boolean => !party.some((one) => isUnsettled(battle, one));
  const calmed = party.filter((one) => rageOn(one)?.boon.rage.kept).flatMap((one) => endRage(one));
  for (const one of party) calmed.push(...bearWorn(battle, one, draw), ...spareMinutes(battle, one));
  calmed.push(...surfaceAll(battle));
  if (isOver()) return { beats: [...calmed, ...outlastFight(fought, 0), ...gatherLamps(fought)], rounds: 0 };
  const last = fighterOf(battle, battle.turn);
  const ended = last ? endTurn(battle, last, draw) : wearOff(battle, battle.turn, draw);
  const { beats, rounds } = goOn(battle, isOver, draw);
  fought.lights = battle.lights;
  const gathered = [...outlastFight(fought, rounds), ...gatherLamps(fought)];
  return { beats: [...calmed, ...toldOf(ended), ...beats, ...gathered], rounds };
}

/**
 * Has those of a party who lie dying with no fight on, brought down by a trap or by what went on harming them, go on
 * with their death saves, and the rest see to them, till none of them is dying (see {@link seeToAfter}).
 */
export function seeToDying(about: Battle, draw: Draw): Aftermath {
  const party = about.fighters.filter((one) => homeOf(one) === 'party' && !one.dead);
  const isOver = (): boolean => !party.some(isDying);
  if (isOver()) return { beats: [], rounds: 0 };
  const battle: Battle = { ...about, fighters: party, standing: [], aside: about.standing, order: orderIn(about) };
  const { beats, rounds } = goOn(battle, isOver, draw);
  about.lights = battle.lights;
  return { beats: [...beats, ...outlastFight(about, rounds)], rounds };
}

/** Has turns go on from whose it was, till that is over or so long that it is let be, and tells how many rounds it took. */
function goOn(battle: Battle, isOver: () => boolean, draw: Draw): Aftermath {
  const order = orderIn(battle);
  const from = order.indexOf(battle.turn);
  const beats: Beat[] = [];
  let turns = 0;
  while (turns < MOST_ROUNDS * order.length && !isOver()) {
    turns++;
    beats.push(...turnOf(battle, order[(from + turns) % order.length], Math.ceil(turns / order.length), draw));
  }
  return { beats: toldOf(beats), rounds: Math.ceil(turns / order.length) };
}

/** What is told of those turns, which are nobody's to play. */
function toldOf(beats: readonly Beat[]): Beat[] {
  return beats.filter(({ is }) => is !== 'turn');
}

/** Whether something a fight left on one of a party goes on turn by turn, or keeps it asleep with somebody there to wake it. */
function isUnsettled({ fighters }: Battle, fighter: Fighter): boolean {
  if (fighter.dead) return false;
  if (isDying(fighter)) return true;
  if (fighter.effects.some(({ festers, out }) => out === true || (festers?.damage.length ?? 0) > 0)) return true;
  if (!isUp(fighter)) return false;
  const mayWake = (): boolean => fighters.some(canAct);
  return fighter.effects.some(
    (one) => goesOn(one) || ((one.shaken === true || isKnockedOut({ effects: [one] })) && mayWake())
  );
}

/** Whether what lies on one who is up does something on a turn of it, or asks a save each turn that ends it. */
function goesOn({ save, hold, burns, later }: EffectOn): boolean {
  return (save !== undefined && !save.unseen) || hold !== undefined || burns !== undefined || later !== undefined;
}

/** The turn of one who acted in a fight that is over, one of its foes among them, in some round after it. */
function turnOf(battle: Battle, who: string, round: number, draw: Draw): Beat[] {
  const fighter = fighterOf(battle, who);
  if (!fighter || fighter.dead) return passTurn(battle, who, draw);
  const beats = beginTurn(battle, fighter, draw);
  if (canAct(fighter)) beats.push(...lookAfter(battle, fighter, round, draw));
  return [...beats, ...endTurn(battle, fighter, draw)];
}

/**
 * Has one of a party do what it can for one of them that lies dying it has had the time to walk to, the nearest to
 * death first, what goes on harming that one before all; or spend its action on what goes on harming one of them,
 * itself among them, those worst off first; or else on waking one of them, or bringing one round that was knocked out.
 */
function lookAfter(battle: Battle, fighter: Fighter, round: number, draw: Draw): Beat[] {
  const near = walkedTo(battle, fighter, speedOf(battle, fighter) * round);
  const friends = battle.fighters
    .filter(({ dead }) => !dead)
    .map((one) => ({ one, at: near(one) }))
    .filter((each): each is { one: Fighter; at: number } => each.at !== undefined)
    .sort((a, b) => a.one.hp - b.one.hp);
  const dying = friends.filter(({ one }) => one !== fighter && isDying(one));
  for (const { one, at } of dying.sort((a, b) => (b.one.failed ?? 0) - (a.one.failed ?? 0))) {
    const beats = standingAt(battle, fighter, at, () =>
      tendingOf(battle, fighter, one)
        ? doPlain(battle, fighter, 'tend', 'action', draw, one.id)
        : keepAlive(battle, fighter, one, draw)
    );
    if (beats) return beats;
  }
  for (const { one, at } of friends) {
    const beats = standingAt(battle, fighter, at, () =>
      tendingOf(battle, fighter, one) ? doPlain(battle, fighter, 'tend', 'action', draw, one.id) : undefined
    );
    if (beats) return beats;
  }
  for (const { one, at } of friends) {
    const beats = standingAt(battle, fighter, at, () => {
      if (one === fighter) return undefined;
      if (mayRouse(battle, fighter, one)) return doPlain(battle, fighter, 'rouse', 'action', draw, one.id);
      return mayAid(battle, fighter, one) ? doPlain(battle, fighter, 'aid', 'action', draw, one.id) : undefined;
    });
    if (beats) return beats;
  }
  return [];
}

/** Where a fighter that has walked so many feet from where it stands comes to within reach of somebody, by the shortest way. */
function walkedTo(battle: Battle, fighter: Fighter, feet: number): (to: Fighter) => number | undefined {
  const { ground } = battle;
  const { span } = fighter;
  const reach = reachOf(ground, { at: fighter.at, span, opens: true }, feet);
  return (to) => {
    let nearest: number | undefined;
    for (let at = 0; at < reach.feet.length; at++) {
      if (!(reach.feet[at] <= feet) || (nearest !== undefined && reach.feet[at] >= reach.feet[nearest])) continue;
      if (feetBetween(ground.grid, { at, span }, to) <= FEET_A_CELL) nearest = at;
    }
    return nearest;
  };
}
