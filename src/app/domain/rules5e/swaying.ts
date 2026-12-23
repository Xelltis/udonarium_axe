import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, homeOf } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';

/**
 * Whether an effect has the one it is on do as another has it as things stand: for good, by a curse that made it what
 * it is; otherwise only while the one who brought it is alive to be heeded, and near enough where it is to be.
 */
function leads(battle: Battle, fighter: Fighter, { sways, swaysWithin, boon, from }: EffectOn): boolean {
  if (!sways) return false;
  if (boon?.turnsInto) return true;
  const source = fighterOf(battle, from);
  if (!source || source.dead) return false;
  return swaysWithin === undefined || feetBetween(battle.ground.grid, fighter, source) <= swaysWithin;
}

/**
 * Has a fighter take the side it fights for as things stand: that of whoever has it do their will (see
 * `ConditionGiven.sways`), or its own again where nobody does.
 */
export function takeSide(battle: Battle, fighter: Fighter): Beat[] {
  if (fighter.dead || fighter.side === 'wild') return [];
  fighter.idle = undefined;
  const own = homeOf(fighter);
  const on = fighter.effects.find((one) => leads(battle, fighter, one));
  if (on?.boon?.turnsInto) return [];
  if (on?.commanded) fighter.master = fighterOf(battle, on.from);
  const side = (on && fighterOf(battle, on.from)?.side) ?? own;
  if (side === fighter.side) return [];
  const by = on?.from ?? fighter.effects.find((one) => one.sways)?.from ?? fighter.id;
  fighter.side = side;
  fighter.home = side === own ? undefined : own;
  return [{ is: 'sway', who: fighter.id, by, on: side !== own }];
}

/** Has everybody who heeds another only while near that one take the side it fights for now that somebody has moved. */
export function takeSides(battle: Battle): Beat[] {
  const heeds = ({ effects }: Fighter): boolean => effects.some((one) => one.swaysWithin !== undefined);
  return battle.fighters.filter(heeds).flatMap((one) => takeSide(battle, one));
}

/** What tells whether a fighter, standing at a cell, still does as whoever has it do their will has it: always, for one nobody has. */
export function staysLed(battle: Battle, fighter: Fighter): (cell: number) => boolean {
  const on = fighter.home === undefined ? undefined : fighter.effects.find((one) => leads(battle, fighter, one));
  const source = on && fighterOf(battle, on.from);
  const within = on?.swaysWithin;
  if (!source || within === undefined) return () => true;
  return (cell) => feetBetween(battle.ground.grid, { at: cell, span: fighter.span }, source) <= within;
}

/** Gives their own will back to those one who has died had do as it would, whatever else of that stays on them. */
export function leaveUnled(battle: Battle, dead: Fighter): Beat[] {
  return battle.fighters.flatMap((one) => {
    const led = one.effects.filter(({ sways, from, boon }) => sways && from === dead.id && !boon?.turnsInto);
    if (led.length < 1) return [];
    const beats = takeSide(battle, one);
    for (const effect of led) delete effect.sways;
    return beats;
  });
}
