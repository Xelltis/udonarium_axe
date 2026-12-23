import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { dropStanding, freshTurn, homeOf } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { die } from '@axe/domain/rules5e/harm';
import { SOUL_FEET } from '@axe/domain/rules5e/jar-bodies';
import {
  goHome,
  goIntoJar,
  holdsSoul,
  hostOf,
  JAR_HP,
  leaveHost,
  leftBodyOf,
  MAGIC_JAR,
  placeOfJar,
} from '@axe/domain/rules5e/magic-jar';
import { ROUNDS_WITHOUT_END } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { freshMark, rightAfter } from '@axe/domain/rules5e/summons';

/**
 * Has the soul of a caster leave its body for a container that stands where it does: the body stays there, able to do
 * nothing and helped and harmed as any other, till the soul is back in it or it dies.
 */
export function leaveForJar(battle: Battle, caster: Fighter, spell: StandingSpell, draw: Draw): Beat[] {
  const { creature, at, span, hp, maxHp } = caster;
  const left: Fighter = {
    id: freshMark(battle, draw),
    side: homeOf(caster),
    ...{ creature, at, span, hp, maxHp },
    tempHp: 0,
    initiative: rightAfter(caster),
    effects: [],
    spent: freshTurn(),
    used: {},
    leftBy: caster.id,
  };
  battle.fighters.push(left);
  battle.standing.push({ ...spell, turns: ROUNDS_WITHOUT_END, jar: { hp: JAR_HP } });
  const beats = goIntoJar(battle, caster, left, spell.dc);
  left.effects.push({
    name: MAGIC_JAR,
    from: caster.id,
    level: spell.level,
    boon: { conditions: ['incapacitated'], speedTimes: 0 },
    turns: ROUNDS_WITHOUT_END,
  });
  return beats;
}

/**
 * Has the souls a spell keeps out of their bodies be back in those where it does so no more, the container broken or
 * what it does to one of them ended; a container whose soul is in its own body, or died, is there no more either.
 */
export function settleJars(battle: Battle, draw: Draw): Beat[] {
  const isEmpty = (from: string): boolean => battle.fighters.some(({ id, outside }) => id === from && !outside);
  const beats = dropStanding(battle, ({ jar, from }) => jar === undefined || !isEmpty(from));
  const over = battle.fighters.filter((one) => one.outside && !holdsSoul(battle, one));
  return [...beats, ...over.flatMap((soul) => endJar(battle, soul, draw))];
}

/**
 * Has each of the souls go back to its body as the spell ends: that of its caster from wherever it is, and that of the
 * one whose body the caster was in from the container. A body too far off for that, or dead, is the death of whoever
 * it belongs to.
 */
function endJar(battle: Battle, soul: Fighter, draw: Draw): Beat[] {
  const { grid } = battle.ground;
  const isNear = (one: Footing, other: Footing): boolean => feetBetween(grid, one, other) <= SOUL_FEET;
  const spell = battle.standing.find(({ jar, from }) => jar !== undefined && from === soul.id);
  const beats: Beat[] = spell ? [{ is: 'soul', who: soul.id, does: 'breaks' }] : [];
  const spot = { at: soul.at, span: soul.span };
  const jar = placeOfJar(battle, soul.id);
  const left = leftBodyOf(battle, soul);
  const isHome = !left || (!left.dead && isNear(spot, left));
  const host = hostOf(battle, soul);
  if (host) {
    beats.push(...leaveHost(battle, soul, host));
    if (jar && !isNear(jar, host)) beats.push(...die(battle, host, draw));
    else beats.push(...fallAsItself(battle, host, draw));
  }
  beats.push(...goHome(battle, soul));
  if (!isHome) beats.push(...dieAtHome(battle, soul, draw));
  return beats;
}

/** Has a foe that has its own body back with no hit points left in it die of that, as foes do. */
function fallAsItself(battle: Battle, host: Fighter, draw: Draw): Beat[] {
  return host.hp <= 0 && !host.dead && homeOf(host) === 'foes' ? die(battle, host, draw) : [];
}

/** Has one whose soul came to its body too late, or that lay dead already, be dead. */
export function dieAtHome(battle: Battle, soul: Fighter, draw: Draw): Beat[] {
  if (!soul.dead) return die(battle, soul, draw);
  soul.diedOn = battle.round;
  return [{ is: 'dead', who: soul.id }];
}
