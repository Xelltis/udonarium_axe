import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { canSeeAt } from '@axe/domain/rules5e/conditions';
import type { Spell } from '@axe/domain/rules5e/rules-data';

/** The living plants, none of them a creature, that somebody sees within reach of a spell. */
function plantsInReach(battle: Battle, caster: Fighter, { range = 0 }: Pick<Spell, 'range'>): Footing[] {
  const { grid, plants = [] } = battle.ground;
  return plants.filter((one) => feetBetween(grid, caster, one) <= range && canSeeAt(battle, caster, one));
}

/** Whether there is any plant for a spell to wither where its caster stands. */
export function mayWither(battle: Battle, caster: Fighter, spell: Pick<Spell, 'range'>): boolean {
  return plantsInReach(battle, caster, spell).length > 0;
}

/** The plant on a cell a spell may wither, where there is one within its reach. */
export function plantToWither(
  battle: Battle,
  caster: Fighter,
  spell: Pick<Spell, 'range'>,
  cell: number
): Footing | undefined {
  const { grid } = battle.ground;
  return plantsInReach(battle, caster, spell).find((one) => footprintOf(grid, one).includes(cell));
}

/** The ways a spell is cast that harms a creature or else withers a plant (see `Spell.withers`). */
const ON_CREATURE = 'creature';
const ON_PLANT = 'plant';

/** What of a spell a plant has nothing to do with, which neither saves nor is harmed, but dies. */
const WITH_NO_SAVE: Partial<Spell> = {
  save: undefined,
  fail: undefined,
  half: undefined,
  slot: undefined,
  sighted: undefined,
  harderOn: undefined,
  mostOn: undefined,
  failedBy: undefined,
  spares: undefined,
};

/**
 * The ways one spell that may wither a plant in place of harming a creature is cast where there is one for it: on
 * either of the two. Nothing for any other, or where no plant is within its reach.
 */
export function plantWaysOf(battle: Battle, caster: Fighter, spell: Spell): { spell: Spell; way: string }[] {
  if (!spell.withers || !mayWither(battle, caster, spell)) return [];
  return [
    { spell, way: ON_CREATURE },
    { spell: { ...spell, ...WITH_NO_SAVE, kind: 'works', works: { does: 'withers' } }, way: ON_PLANT },
  ];
}

/** Withers the plant on a cell, which makes no save: it is dead where it stands. */
export function witherAt(battle: Battle, caster: Fighter, spell: Pick<Spell, 'id' | 'range'>, cell: number): Beat[] {
  const plant = plantToWither(battle, caster, spell, cell);
  if (!plant) return [];
  const isAlive = (one: Footing): boolean => one.at !== plant.at;
  const { plants, trees } = battle.ground;
  battle.ground = { ...battle.ground, plants: plants?.filter(isAlive), trees: trees?.filter(isAlive) };
  return [{ is: 'works', who: caster.id, name: spell.id, wrought: { is: 'withered', at: plant.at } }];
}
