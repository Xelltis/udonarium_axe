import { type AskAbout, decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween, hasSight } from '@axe/domain/rules5e/battle-ground';
import { hears } from '@axe/domain/rules5e/hushed';
import { lampOf, lampShinesOn, reachOf } from '@axe/domain/rules5e/lamps';
import { cellsWithin, gleamOf, glowOf, glowsOf, isBrightWithin, litBy } from '@axe/domain/rules5e/light-sources';
import type { Reacting } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice } from '@axe/domain/rules5e/rules-dice';
import { optionOfReaction, reactionOf, spendOn } from '@axe/domain/rules5e/stood-by';

type Cry = Extract<Reacting, { is: 'cry' }>;

/** What a creature cries out by, whether it may do so now or not. */
function cryOf({ creature }: Fighter): { readonly name: string; readonly cry: Cry } | undefined {
  for (const { kind, name, ...one } of creature.reactions ?? []) {
    const reacts = kind === 'reacts' && 'reacts' in one ? one.reacts : undefined;
    if (reacts?.is === 'cry') return { name, cry: reacts };
  }
  return undefined;
}

/** The cry a creature is giving out, as it lies on that one (see `Reacting`); nothing while it gives none. */
export function cryingOf(fighter: Fighter): EffectOn | undefined {
  const given = isUp(fighter) ? cryOf(fighter) : undefined;
  return given && fighter.effects.find(({ name, from }) => name === given.name && from === fighter.id);
}

/** What moved as somebody did something: a creature, or a light a spell left that was sent somewhere else. */
export interface Stirred {
  readonly who?: Fighter;
  readonly light?: StandingSpell;
}

/** What has a creature cry out: somebody close by, or bright light alone; and whether that is of the others’ doing. */
interface Disturbance {
  readonly who?: string;
  readonly isTheirs: boolean;
}

/**
 * Whether somebody has a creature that cries out do so from where they stand, by the words of what it does: come as near
 * as that or, by the older rules, with bright light about them that is.
 */
export function startles(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  const given = cryOf(fighter);
  if (!given || other.id === fighter.id || other.dead || other.gone) return false;
  const { feet } = given.cry;
  return feetBetween(battle.ground.grid, fighter, other) <= feet || lightsUp(battle, fighter, other, feet);
}

/** Whether bright light somebody carries with them falls as near to a creature as that, by the older rules. */
function lightsUp(battle: Battle, fighter: Fighter, other: Fighter, feet: number): boolean {
  if (battle.edition !== '5.1') return false;
  const { ground } = battle;
  const { grid } = ground;
  const bright = brightOf(battle, other);
  if (bright <= 0 || feetBetween(grid, fighter, other) - bright > feet) return false;
  return cellsWithin(grid, other, bright).some((at) => {
    const spot = { at, span: 1 };
    return feetBetween(grid, fighter, spot) <= feet && hasSight(ground, other, spot);
  });
}

/** How far the bright light goes that somebody carries with them: their own, a flame’s, or that of a spell on them. */
function brightOf(battle: Battle, other: Fighter): number {
  const glows = glowsOf(battle).filter(({ on, standing }) => (on?.id ?? standing?.carried) === other.id);
  const shed = glows.map((glow) => ('bright' in glow.shed ? glow.shed.bright : 0));
  const lamp = lampOf(other);
  return Math.max(0, gleamOf(other)?.bright ?? 0, lamp ? reachOf(lamp).bright : 0, ...shed);
}

/**
 * Whether bright light of the others that nobody carries, of what a spell of theirs left or of a flame they left on the
 * floor, falls near a creature.
 */
function isLitByOthers(battle: Battle, fighter: Fighter, feet: number): boolean {
  if (isLitByLying(battle, fighter, feet)) return true;
  return glowsOf(battle).some((glow) => {
    if (glow.on || glow.standing?.carried !== undefined || !isOfOthers(battle, fighter, glow.from)) return false;
    return litBy(battle, glow, true).some((at) => feetBetween(battle.ground.grid, fighter, { at, span: 1 }) <= feet);
  });
}

/** Whether a flame of the others that burns on the floor sheds bright light near a creature. */
function isLitByLying(battle: Battle, fighter: Fighter, feet: number): boolean {
  const { grid } = battle.ground;
  return (battle.lights?.lying ?? []).some((lamp) => {
    if (!isOfOthers(battle, fighter, lamp.by)) return false;
    const spot = { at: lamp.at, span: 1 };
    if (feetBetween(grid, fighter, spot) - reachOf(lamp).bright > feet) return false;
    return cellsWithin(grid, fighter, feet).some((at) => lampShinesOn(battle, { lamp, spot }, at, true));
  });
}

function isOfOthers(battle: Battle, { side }: Fighter, id: string): boolean {
  return fighterOf(battle, id)?.side !== side;
}

/**
 * What has a creature cry out now, that of the others first. By the older rules it is somebody or bright light being
 * near: one of the others at any time, but one of its own side only as they move or its own turn begins, and light that is
 * nobody’s only as light is moved or its turn begins, not to have it make up its mind about them at every step anybody
 * takes. By the newer it is either moving there, in the first round whatever was near as the fight came about too.
 */
function disturbanceOf(battle: Battle, fighter: Fighter, { cry }: { cry: Cry }, stirred: Stirred): Disturbance | null {
  const { feet } = cry;
  const isOld = battle.edition === '5.1';
  const isItsTurn = isOld && battle.turn === fighter.id;
  const near = battle.fighters.filter((one) => startles(battle, fighter, one));
  const other = near.find((one) => one.side !== fighter.side && (isOld || battle.round <= 1 || one === stirred.who));
  if (other) return { who: other.id, isTheirs: true };
  const { who, light } = stirred;
  if (isOld && isLitByOthers(battle, fighter, feet)) return { isTheirs: true };
  if (light && isMovedBy(battle, fighter, light, feet)) {
    return { isTheirs: isOfOthers(battle, fighter, light.from) };
  }
  const own = near.find((one) => one === who || isItsTurn);
  if (own) return { who: own.id, isTheirs: false };
  const isAsked = isItsTurn || (isOld && light !== undefined);
  return isAsked && isBrightWithin(battle, fighter, feet) ? { isTheirs: false } : null;
}

/** Whether a light that was moved sheds bright light, and what sheds it is near a creature now. */
function isMovedBy(battle: Battle, fighter: Fighter, light: StandingSpell, feet: number): boolean {
  const glow = glowOf(battle, light);
  if (!glow) return false;
  const { shed, places, cells = [] } = glow;
  const isSource = 'fills' in shed ? shed.fills === 'bright' : shed.bright > 0;
  const from = 'fills' in shed ? cells.map((at) => ({ at, span: 1 })) : places;
  return isSource && from.some((place) => feetBetween(battle.ground.grid, fighter, place) <= feet);
}

/** Whether somebody hears the cry another gives out, from however far off that is heard. */
export function hearsCry(battle: Battle, fighter: Fighter, crier: Fighter): boolean {
  const given = cryOf(crier);
  if (!given || fighter === crier || !isUp(fighter)) return false;
  return feetBetween(battle.ground.grid, fighter, crier) <= given.cry.heard && hears(battle, fighter, crier);
}

/**
 * Has those that cry out as somebody comes near, or bright light does, do so with their reactions, each that is still and
 * settles on it. One left to itself cries out at the others and at lights of theirs, and lets those of its own side go
 * about it with nothing said, or it would never be still.
 */
export function cryOut(battle: Battle, stirred: Stirred = {}): Beat[] {
  return battle.fighters.flatMap((one) => {
    const found = isUp(one) && !cryingOf(one) ? reactionOf(one, 'cry') : undefined;
    const by = found && disturbanceOf(battle, one, { cry: found.reacting }, stirred);
    if (!found || !by) return [];
    const { action, reacting } = found;
    const about: AskAbout = by.who === undefined ? { is: 'lit', who: one.id } : { is: 'close', who: by.who };
    if (!decides(battle, one, about, optionOfReaction(one, action), () => by.isTheirs)) return [];
    const turns = reacting.rounds === undefined ? {} : { turns: reacting.rounds };
    one.effects = [...one.effects, { name: action.name, from: one.id, criesAt: by.who ?? '', ...turns }];
    return [spendOn(one, action, [])];
  });
}

/**
 * Has a cry that goes on for as long as what it went up at is near go on as the turn of whoever gives it out begins, or
 * begin to die away once that is gone and none of the others is near either, the turns it takes to rolled then.
 */
export function cryOn(battle: Battle, fighter: Fighter, draw: Draw): void {
  const crying = cryingOf(fighter);
  const cry = cryOf(fighter)?.cry;
  if (!crying || cry?.more === undefined) return;
  const isStill = (one: Fighter): boolean => one.side !== fighter.side || one.id === crying.criesAt;
  const isDisturbed =
    battle.fighters.some((one) => isStill(one) && startles(battle, fighter, one)) ||
    isLitByOthers(battle, fighter, cry.feet) ||
    (crying.criesAt === '' && isBrightWithin(battle, fighter, cry.feet));
  if (isDisturbed) crying.turns = undefined;
  else crying.turns ??= rollDice(cry.more, draw).total;
}
