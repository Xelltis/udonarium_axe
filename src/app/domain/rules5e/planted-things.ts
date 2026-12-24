import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, foesOf, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, hasLine } from '@axe/domain/rules5e/battle-ground';
import { isHanded } from '@axe/domain/rules5e/grappling';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import { partOf } from '@axe/domain/rules5e/item-stores';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';
import { endSpell } from '@axe/domain/rules5e/save-holds';

/** Pulling something planted in the ground out of it, which no book has a name for. */
const PULLING: HouseName = 'pull-out';

/** What it is worth to one left to itself that a foe has the good of what stands planted there no longer. */
const EACH = 2.6;

/** What taking up the staff a tree has grown out of goes by, a part of what the staff does. */
const TAKING_UP = 'back';

/** What stands planted in the ground within reach of a fighter that it may take out of it (see `Spell.planted`). */
function plantedBeside({ standing, spellOf, ground }: Battle, fighter: Fighter): StandingSpell | undefined {
  return standing.find(({ spell, centre, from }) => {
    const { planted, rooted } = spellOf(spell) ?? {};
    if (centre === undefined || planted === undefined || (rooted && from !== fighter.id)) return false;
    const spot = { at: centre, span: 1 };
    return feetBetween(ground.grid, fighter, spot) <= FEET_A_CELL && (rooted || hasLine(ground, fighter, spot));
  });
}

/**
 * What anybody with hands may do about what stands planted beside them: pull it out, with their action, or have a tree
 * be the staff again it grew out of, where it is theirs.
 */
export function uprootings(battle: Battle, fighter: Fighter): SmallAction[] {
  if (battle.standing.length < 1 || !isHanded(fighter.creature, battle.edition)) return [];
  const left = plantedBeside(battle, fighter);
  if (!left) return [];
  const { planted = '', rooted } = battle.spellOf(left.spell) ?? {};
  return [{ kind: 'ends', name: rooted ? partOf(planted, TAKING_UP) : PULLING, text: '', uproots: true, magic: true }];
}

/** Has a fighter pull out what stands planted beside it, which puts an end to all that did. */
export function uproot(battle: Battle, fighter: Fighter, name: string): Beat[] {
  const left = plantedBeside(battle, fighter);
  if (!left) return [];
  const told: Beat = { is: 'use', who: fighter.id, name, as: 'action', targets: [] };
  return [told, ...endSpell(battle, left.from, left.spell, left)];
}

/** What pulling out what stands planted beside it is worth to a fighter: what it gives each of those it fights there. */
export function worthOfUprooting(battle: Battle, fighter: Fighter): number {
  const left = plantedBeside(battle, fighter);
  if (!left || fighterOf(battle, left.from)?.side === fighter.side) return 0;
  const helped = foesOf(battle, fighter).filter(
    (foe) => isUp(foe) && foe.effects.some((one) => one.name === left.spell)
  );
  return EACH * helped.length;
}
