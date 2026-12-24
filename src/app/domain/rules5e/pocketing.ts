import type { Battle, Beat, Fighter, Pocketed } from '@axe/domain/rules5e/battle';
import { othersAbout } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, hasRoom } from '@axe/domain/rules5e/battle-ground';
import { vanish } from '@axe/domain/rules5e/conditions';
import { sendServant } from '@axe/domain/rules5e/conjured-helpers';
import { switchSenses } from '@axe/domain/rules5e/doubles';
import { familiarOf, isInTouch } from '@axe/domain/rules5e/familiars';
import { grant } from '@axe/domain/rules5e/harm';
import { sizeMet } from '@axe/domain/rules5e/own-shapes';
import type { BoonGiven, Creature, SmallAction } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { sharedWith } from '@axe/domain/rules5e/shared-senses';
import { bringIn } from '@axe/domain/rules5e/summons';

/** The name of what calls a familiar back that was sent off. */
export const CALL_BACK = 'Call Familiar Back';
/** How far off whoever calls a familiar back that may come to stand, in feet. */
const BACK_WITHIN = 30;

const PRESSED = 'It sees through the eyes of its familiar and hears what it hears until the start of its next turn';
const SENSES: SmallAction = {
  kind: 'companion',
  name: 'Familiar Senses',
  text: `${PRESSED}, blind and deaf to its own surroundings meanwhile.`,
  bids: 'senses',
  through: 'senses',
  gives: { conditions: ['blinded', 'deafened'], until: 'sourceStart' },
};
const SENSES_WELL: SmallAction = {
  ...SENSES,
  text: `${PRESSED}.`,
  gives: { until: 'sourceStart' },
};
const SENDS_OFF: SmallAction = {
  kind: 'companion',
  name: 'Dismiss Familiar',
  text: 'Its familiar goes to a place of its own until it is called back.',
  bids: 'off',
  magic: true,
};
const CALLS_BACK: SmallAction = {
  kind: 'companion',
  name: CALL_BACK,
  text: 'The familiar it has dismissed comes back to an unoccupied space within 30 feet.',
  bids: 'back',
  magic: true,
};
const RELEASES: SmallAction = {
  kind: 'companion',
  name: 'Release Familiar',
  text: 'It dismisses its familiar for good.',
  bids: 'gone',
  magic: true,
};

/**
 * What somebody may do with the familiar it has, or has sent off, one way: perceive through its senses, by the older
 * rules with its action and by the newer ones with a bonus action; send it off for a while or for good; and call it
 * back. With no fight on there is nothing to perceive for so short a time, and it comes back beside whoever calls it.
 */
export function familiarDeeds(battle: Battle, caller: Fighter, as: 'action' | 'bonus'): SmallAction[] {
  const familiar = familiarOf(battle, caller);
  const newer = battle.edition !== '5.1';
  const senses = familiar && !battle.leisure && isInTouch(battle, caller, familiar) ? familiar : undefined;
  if (as === 'bonus') return senses && newer ? [SENSES_WELL] : [];
  const back = battle.leisure ? CALLS_BACK : { ...CALLS_BACK, range: BACK_WITHIN };
  return [
    ...(senses && !newer ? [SENSES] : []),
    ...(familiar ? [SENDS_OFF] : []),
    ...(caller.pocketed ? [back] : []),
    ...(familiar || caller.pocketed ? [RELEASES] : []),
  ];
}

/**
 * Has somebody do with its familiar what one of {@link familiarDeeds} is, aimed at a cell where it is called back; or
 * send its servant to one (see `servantDeeds`), or make up its mind about the copy it has made (see `repairDeeds`), or
 * turn to the senses of the double it has made of itself (see `doubleDeeds`).
 */
export function bidFamiliar(
  battle: Battle,
  caller: Fighter,
  action: SmallAction,
  at: number | undefined,
  draw: Draw
): Beat[] {
  const familiar = familiarOf(battle, caller);
  switch (action.bids) {
    case 'senses': {
      const gives: BoonGiven = sharedWith(action, action.gives ?? {}, familiar);
      return familiar ? grant(battle, caller, gives, { name: action.name, by: caller.id }, draw) : [];
    }
    case 'off':
      return familiar ? sendOff(caller, familiar) : [];
    case 'gone':
      caller.pocketed = undefined;
      return familiar ? vanish(familiar) : [];
    case 'back':
      return callBack(battle, caller, at, draw);
    case 'moves':
      return sendServant(battle, caller, at);
    case 'double':
      return switchSenses(battle, caller);
    case 'repairs':
      caller.repairs = caller.repairs ? undefined : true;
      return [];
    default:
      return [];
  }
}

/** Sends a familiar off to a place of its own, with nothing on it but what binds it to whoever called it. */
function sendOff(caller: Fighter, familiar: Fighter): Beat[] {
  const { called, hp, used, effects } = familiar;
  const bound = effects.filter(({ binds }) => binds);
  if (!called || bound.length < 1) return [];
  caller.pocketed = { spell: bound[0].name, called, hp, used: { ...used }, effects: structuredClone(bound) };
  return vanish(familiar).map((beat): Beat => (beat.is === 'vanish' ? { ...beat, off: true } : beat));
}

/** The familiar somebody has sent off, as the books have it, where there is one. */
function waitingOf({ bestiary }: Battle, { pocketed }: Fighter): (Pocketed & { creature: Creature }) | undefined {
  const creature = pocketed && bestiary?.of(pocketed.called);
  return pocketed && creature ? { ...pocketed, creature } : undefined;
}

/** Whether the familiar somebody has sent off may come back to a cell: near enough to its caller, and free. */
export function mayComeBackTo(battle: Battle, caller: Fighter, at: number): boolean {
  const found = waitingOf(battle, caller);
  if (!found) return false;
  const { creature } = found;
  const spot = { at, span: CELLS_OF_SIZE[sizeMet(creature)] };
  const { ground } = battle;
  if (feetBetween(ground.grid, caller, spot) > BACK_WITHIN) return false;
  if (!hasRoom(ground, spot, (creature.speed.fly ?? 0) > 0)) return false;
  const cells = new Set(footprintOf(ground.grid, spot));
  return ![caller, ...othersAbout(battle, caller)].some((one) =>
    footprintOf(ground.grid, one).some((cell) => cells.has(cell))
  );
}

/** Calls the familiar somebody has sent off back to a cell, or to the nearest there is room at, as it went. */
function callBack(battle: Battle, caller: Fighter, aimed: number | undefined, draw: Draw): Beat[] {
  const found = waitingOf(battle, caller);
  if (!found) return [];
  const { grid } = battle.ground;
  const far = (at: number): number => feetBetween(grid, caller, { at, span: 1 });
  const [at] =
    aimed !== undefined && mayComeBackTo(battle, caller, aimed)
      ? [aimed]
      : [...battle.ground.cells.keys()]
          .filter((cell) => mayComeBackTo(battle, caller, cell))
          .sort((a, b) => far(a) - far(b));
  if (at === undefined) return [];
  const { spell, called, creature, hp, used, effects } = found;
  const initiative = rollDie(20, draw) + creature.initiative;
  const { fighter, beat } = bringIn(battle, caller, { called, creature }, { at, initiative, spell }, draw);
  Object.assign(fighter, { called, calledBy: caller.id, familiar: true, hp, used: { ...used } });
  fighter.effects.push(...structuredClone([...effects]));
  caller.pocketed = undefined;
  const isHurt = beat.is === 'summon' && hp < fighter.maxHp;
  return [isHurt ? { ...beat, left: hp } : beat];
}
