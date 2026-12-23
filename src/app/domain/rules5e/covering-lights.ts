import {
  type Battle,
  type Beat,
  canAct,
  type Fighter,
  fighterOf,
  isUp,
  spellLeft,
  type StandingSpell,
} from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, type Footing, footprintOf, hasLine } from '@axe/domain/rules5e/battle-ground';
import { isLightWorse } from '@axe/domain/rules5e/conditions';
import { hasHands } from '@axe/domain/rules5e/grappling';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { handleLamp, lampDeeds } from '@axe/domain/rules5e/lamp-deeds';
import { coverOf, magicDarkness, placesOf } from '@axe/domain/rules5e/light-sources';
import type { LitThingDeed, SmallAction } from '@axe/domain/rules5e/rules-data';
import { sensesOf } from '@axe/domain/rules5e/sensing';

/** What each thing done with what a spell of light or darkness is on goes by, as no book has a name for it. */
const NAME_OF: Readonly<Record<LitThingDeed['does'], HouseName>> = {
  covers: 'cover-light',
  bares: 'bare-light',
  takes: 'take-light-up',
  puts: 'put-light-down',
};

/** The ways of casting a spell of light or darkness that put it on a thing, and not at a point of the air. */
const ON_THINGS: readonly string[] = ['held', 'laid'];

/**
 * Whether what a spell left is on a thing, so that its light or its darkness goes about with that, and is kept in by
 * covering it with something no light comes through.
 */
export function isOnThing(battle: Battle, standing: StandingSpell): boolean {
  if (standing.way === undefined || !ON_THINGS.includes(standing.way)) return false;
  return battle.spellOf(standing.spell)?.kind === 'light';
}

/** What a fighter may do with the thing a spell of light or darkness is on, from where the two of them are. */
function waysToHandle(battle: Battle, fighter: Fighter, standing: StandingSpell): LitThingDeed['does'][] {
  if (!isOnThing(battle, standing) || !hasHands(battle, fighter)) return [];
  const turns: LitThingDeed['does'][] = [standing.covered ? 'bares' : 'covers'];
  if (standing.carried === fighter.id) return [...turns, 'puts'];
  const [spot]: (Footing | undefined)[] = placesOf(battle, standing);
  if (!spot || !isBeside(battle, fighter, spot)) return [];
  if (standing.carried === undefined) return [...turns, 'takes'];
  const carrier = fighterOf(battle, standing.carried);
  return !carrier || carrier.side === fighter.side || !canAct(carrier) ? turns : [];
}

function isBeside({ ground }: Battle, fighter: Fighter, spot: Footing): boolean {
  return feetBetween(ground.grid, fighter, spot) <= FEET_A_CELL && hasLine(ground, fighter, spot);
}

/**
 * What a fighter may do with the things beside it, or in its own hands, that spells of light or darkness are on, at no
 * cost, as it may handle one thing in its turn, or with its action: cover one with something no light comes through, as
 * its cloak, or bare it again; take one up that nobody carries, or put down the one it does. What somebody carries is
 * covered by none but those of its own side, as long as it can do anything about that. Of several it may do the same
 * with, what it carries itself comes first, and what was cast last then.
 */
function spellLightDeeds(battle: Battle, fighter: Fighter, as: 'action' | 'free'): SmallAction[] {
  if (as !== (fighter.spent.handled ? 'action' : 'free')) return [];
  const own = battle.standing.filter(({ carried }) => carried === fighter.id);
  const others = battle.standing.filter(({ carried }) => carried !== fighter.id);
  const deeds = [...own.reverse(), ...others.reverse()].flatMap((standing) =>
    waysToHandle(battle, fighter, standing).map((does): SmallAction => ({
      kind: 'covers',
      name: NAME_OF[does],
      text: '',
      ...(as === 'free' ? { free: true } : {}),
      lit: { nth: battle.standing.indexOf(standing), does },
    }))
  );
  return deeds.filter(({ name }, nth) => deeds.findIndex((one) => one.name === name) === nth);
}

/**
 * What a fighter may do with its action, or at no cost, with the things that shed light about it: those that spells are
 * on, and then the flames the party sees by (see `lampDeeds`).
 */
export function litThingDeeds(battle: Battle, fighter: Fighter, as: 'action' | 'free'): SmallAction[] {
  return [...spellLightDeeds(battle, fighter, as), ...lampDeeds(battle, fighter, as)];
}

/** The thing with a spell of light or darkness on it something is done with, where that may be done now. */
function litThingFor(battle: Battle, fighter: Fighter, { nth, does }: LitThingDeed): StandingSpell | undefined {
  const standing = battle.standing[nth];
  return standing && waysToHandle(battle, fighter, standing).includes(does) ? standing : undefined;
}

/**
 * Has a fighter do something with a thing a spell of light or darkness is on, or with a flame, which it may turn toward
 * a cell. What is covered sheds no light, or keeps its darkness in, till it is bared again; what is put down lies where
 * whoever carried it stands.
 */
export function handleLitThing(battle: Battle, fighter: Fighter, action: SmallAction, at?: number): Beat[] {
  if (action.lamp) return handleLamp(battle, fighter, action, at);
  const { lit, free } = action;
  const standing = lit && litThingFor(battle, fighter, lit);
  if (!lit || !standing) return [];
  if (free) fighter.spent.handled = true;
  turnTo(battle, fighter, standing, lit.does);
  return [{ is: 'litThing', who: fighter.id, spell: standing.spell, does: lit.does }];
}

function turnTo(battle: Battle, { id, at }: Fighter, standing: StandingSpell, does: LitThingDeed['does']): void {
  switch (does) {
    case 'covers':
      standing.covered = true;
      return;
    case 'bares':
      standing.covered = undefined;
      return;
    case 'takes':
      Object.assign(standing, { cells: undefined, centre: undefined, carried: id });
      return;
    case 'puts': {
      Object.assign(standing, { centre: at, carried: undefined });
      const spell = spellLeft(battle.spellOf, standing);
      if (spell?.dark && !standing.covered) standing.cells = coverOf(battle, standing, spell);
    }
  }
}

/**
 * How much better off covering a thing, or baring it, leaves a fighter's side than the other: by how many the fewer of
 * its own the magical darkness keeps from seeing, or light they cannot bear makes worse, and how many more of its foes;
 * nothing for doing anything else with it.
 */
export function gainOfLitThing(battle: Battle, fighter: Fighter, { lit }: SmallAction): number {
  const standing = lit && litThingFor(battle, fighter, lit);
  if (!lit || !standing || (lit.does !== 'covers' && lit.does !== 'bares')) return 0;
  const before = hinderedBy(battle, fighter);
  const was = standing.covered;
  standing.covered = lit.does === 'covers' ? true : undefined;
  const after = hinderedBy(battle, fighter);
  standing.covered = was;
  return before - after;
}

/** How many more of a fighter's own side than of its foes see nothing for magical darkness, or cannot bear the light. */
function hinderedBy(battle: Battle, { side }: Fighter): number {
  const dark = magicDarkness(battle);
  const isBlinded = (one: Fighter): boolean => {
    const { truesight = 0, blindsight = 0, darkSight = 0 } = sensesOf(one);
    if (Math.max(truesight, blindsight, darkSight) > 0) return false;
    return footprintOf(battle.ground.grid, one).some((cell) => dark.has(cell));
  };
  return battle.fighters
    .filter((one) => isUp(one) && (isBlinded(one) || isLightWorse(battle, one, 'attack')))
    .reduce((sum, one) => sum + (one.side === side ? 1 : -1), 0);
}
