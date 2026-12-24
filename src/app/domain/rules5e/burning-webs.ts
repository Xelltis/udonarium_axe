import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, spellLeft } from '@axe/domain/rules5e/battle';
import { cellsOfArea, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { BURNING } from '@axe/domain/rules5e/burning';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { type DamagePart, inflict, kindsOf, partsOf } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { OIL_ALIGHT, OIL_POURED } from '@axe/domain/rules5e/laid-gear';
import type { CreatureTrait, DamageRoll } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';
import { cellsOfStanding } from '@axe/domain/rules5e/standing-spells';
import { harmThing, ownOf, thingIn, tieIdOf } from '@axe/domain/rules5e/struck-things';
import { sectionKindOf } from '@axe/domain/rules5e/wall-sections';
import { isDue } from '@axe/domain/rules5e/winds';

/** What webs on fire deal each creature that begins its turn in them. */
const WEB_FIRE: DamageRoll[] = [{ dice: '2d4', type: 'fire' }];

const BURNS: HouseName = 'burning';

/** Whether what a spell left is webs, which burn. */
function isWebs(battle: Battle, standing: StandingSpell): boolean {
  return standing.cells !== undefined && spellLeft(battle.spellOf, standing)?.madeOf === 'webs';
}

/** The cells of the webs a spell left that are on fire. */
export function cellsAlight({ alight = [] }: StandingSpell): Set<number> {
  return new Set(alight.flatMap(({ cells }) => cells));
}

/** Sets the oil somebody poured out alight where it lies, to burn for as long as that says (see `laidGearOf`). */
export function lightOil(battle: Battle, standing: StandingSpell): Beat[] {
  standing.spell = OIL_ALIGHT;
  standing.turns = battle.spellOf(OIL_ALIGHT)?.lasts ?? 1;
  return [{ is: 'alight', who: standing.from, spell: standing.spell, cells: [...(standing.cells ?? [])] }];
}

/**
 * Has the webs spells left burn wherever fire has come to some cells: those of each space of theirs that is not on fire
 * already, which is burnt away a round later (see `burnDown`). A space on fire sets no other one so. The oil somebody
 * poured out there burns too.
 */
export function exposeToFire(battle: Battle, cells: Iterable<number>): Beat[] {
  const reached = new Set(cells);
  return battle.standing.flatMap((standing): Beat[] => {
    if (standing.spell === OIL_POURED)
      return standing.cells?.some((cell) => reached.has(cell)) ? lightOil(battle, standing) : [];
    if (!isWebs(battle, standing)) return [];
    const lit = cellsAlight(standing);
    const caught = [...cellsOfStanding(battle, standing)].filter((cell) => reached.has(cell) && !lit.has(cell));
    if (caught.length < 1) return [];
    standing.alight = [...(standing.alight ?? []), { cells: caught, round: battle.round + 1, turn: battle.turn }];
    return [{ is: 'alight', who: standing.from, spell: standing.spell, cells: caught }];
  });
}

/**
 * Has the webs a creature is in burn where that is dealt fire, as fire comes to those with it; but not by their own.
 */
export function exposeBeside(battle: Battle, target: Fighter, parts: readonly DamagePart[], name: string): Beat[] {
  if (battle.standing.length < 1 || target.within !== undefined) return [];
  if (!parts.some(({ type, amount }) => type === 'fire' && amount > 0)) return [];
  if (battle.spellOf(name)?.madeOf === 'webs') return [];
  return exposeToFire(battle, footprintOf(battle.ground.grid, target));
}

/**
 * Sets alight what of a thing holds somebody whose space lies on any of some cells, where that is flammable, as nobody
 * wears or carries it: for what sets alight all that is so in its area (see `ActionBase.ignites`).
 */
export function igniteTies(battle: Battle, cells: Iterable<number>): Beat[] {
  const reached = new Set(cells);
  return battle.fighters
    .filter((one) => one.within === undefined && footprintOf(battle.ground.grid, one).some((cell) => reached.has(cell)))
    .flatMap((one) => one.effects.flatMap((on) => (ownOf(on) ? ignite(battle, tieIdOf(one.id, on)) : [])));
}

/**
 * What the fire of something about a creature does to the things there, besides what it does to anybody: the webs of a
 * spell burn (see `exposeToFire`), and what it says it sets alight is so (see `igniteTies`).
 */
export function burnAround(
  battle: Battle,
  fighter: Fighter,
  { area, fail, ignites }: Pick<CreatureTrait, 'area' | 'fail' | 'ignites'>
): Beat[] {
  if (!area || fighter.within !== undefined) return [];
  const cells = cellsOfArea(battle.ground, area, fighter, fighter.at);
  return [
    ...(kindsOf(fail).includes('fire') ? exposeToFire(battle, cells) : []),
    ...(ignites ? igniteTies(battle, cells) : []),
  ];
}

/** Sets one thing alight, by its name as a target, where it is flammable, still there, and not on fire already. */
export function ignite(battle: Battle, id: string): Beat[] {
  const who = fighterOf(battle, thingIn(battle, id)?.holds ?? '');
  const on = who?.effects.find((one) => ownOf(one) && tieIdOf(who.id, one) === id);
  const own = on && ownOf(on);
  if (!on || !own?.flammable || own.alight) return [];
  on.thing = { ...own, alight: true };
  return [{ is: 'alight', who: id, cells: [] }];
}

/**
 * Has what of the webs is on fire be burnt away once a round has gone by, or all of it `now`; a web all burnt is over.
 */
export function burnDown(battle: Battle, now = false): Beat[] {
  const beats: Beat[] = [];
  for (const standing of [...battle.standing]) {
    const { alight = [], cells } = standing;
    const over = alight.filter((one) => now || isDue(battle, one));
    if (over.length < 1 || !cells) continue;
    const gone = new Set(over.flatMap((one) => one.cells));
    const left = alight.filter((one) => !over.includes(one));
    standing.cells = cells.filter((cell) => !gone.has(cell));
    standing.alight = left.length > 0 ? left : undefined;
    if (standing.cells.length < 1) beats.push(...endSpell(battle, standing.from, standing.spell, standing));
  }
  return beats;
}

/** What the fire of burning webs deals a creature that begins its turn in it, once for all the webs of a spell. */
export function burnInWebs(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (fighter.within !== undefined) return [];
  const space = footprintOf(battle.ground.grid, fighter);
  return battle.standing.flatMap((standing) => {
    const lit = cellsAlight(standing);
    if (!space.some((cell) => lit.has(cell))) return [];
    const source = fighterOf(battle, standing.from) ?? fighter;
    const from = { name: standing.spell, by: standing.from };
    return inflict(battle, source, fighter, { damage: WEB_FIRE }, from, {}, draw);
  });
}

/** Frees a creature of the things on fire that hold it, burnt up as the time for that goes by with no turns taken. */
export function burnOff(fighter: Fighter): Beat[] {
  return dropEffects(fighter, (on) => ownOf(on)?.alight === true);
}

/**
 * What the things on fire that hold a creature are dealt as its turn begins, as they have no turn of their own: what
 * anything burning is by the newer rules, and by the older, which have a thing catch fire and say no more of it.
 */
export function burnTies(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  return fighter.effects.flatMap((on) => {
    if (!ownOf(on)?.alight) return [];
    const struck = thingIn(battle, tieIdOf(fighter.id, on));
    if (!struck) return [];
    const dealt = partsOf(
      battle,
      { damage: BURNING.damage },
      fighter,
      undefined,
      {},
      draw,
      sectionKindOf(struck.takes)
    );
    return harmThing(battle, struck, dealt, { name: BURNS });
  });
}
