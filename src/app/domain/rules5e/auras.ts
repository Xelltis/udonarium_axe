import { type Battle, type Fighter, isHere, type StandingSpell } from '@axe/domain/rules5e/battle';
import { type Footing } from '@axe/domain/rules5e/battle-ground';
import { canSee, canSeeAt } from '@axe/domain/rules5e/conditions';
import { cellsOfSnare, everybody, feetToSpot, hasLinePastDoors, type Spot } from '@axe/domain/rules5e/floor-facts';
import { gearOn } from '@axe/domain/rules5e/item-charges';
import type { SnareKind } from '@axe/domain/rules5e/snares';

/** The schools of magic a spell may be of. */
export const SCHOOLS = [
  'abjuration',
  'conjuration',
  'divination',
  'enchantment',
  'evocation',
  'illusion',
  'necromancy',
  'transmutation',
] as const;
export type School = (typeof SCHOOLS)[number];

/** The traps that are magic, and the school their aura is of where the books tell of one. */
export const MAGIC_TRAPS: Readonly<Partial<Record<SnareKind, readonly School[]>>> = {
  statue: ['evocation'],
  maw: [],
  terrors: ['illusion'],
  rift: ['conjuration'],
};

/** The faint aura about something seen that bears magic: about whom or what, and of what schools, where of any. */
export type Aura = { readonly schools: readonly School[] } & (
  | { readonly who: string }
  /** What a spell left lying somewhere. */
  | { readonly spell: string }
  | { readonly snare: SnareKind }
  /** A thing on the floor, by the kind it is of. */
  | { readonly thing: string }
);

/** How far off an aura is seen, in feet. */
const AURA_FEET = 30;

/**
 * The auras somebody sees who looks for them: about each creature and each thing in its sight near it that bears magic,
 * itself and its own party with them, but for that of the spell it looks `by`.
 */
export function aurasAbout(battle: Battle, seer: Fighter, by: string): Aura[] {
  const schoolOf = (id: string): School[] => SCHOOLS.filter((one) => one === battle.spellOf(id)?.school);
  const isNear = (spot: Spot): boolean => feetToSpot(battle, seer, spot).feet <= AURA_FEET;
  const seesCell = (at: number): boolean => {
    const to: Footing = { at, span: 1 };
    return canSeeAt(battle, seer, to) && hasLinePastDoors(battle, seer, to);
  };
  const isSeen = (cells: readonly number[]): boolean =>
    cells.some((cell) => isNear({ cells: [cell] }) && (cell === seer.at || seesCell(cell)));
  const creatures = everybody(battle)
    .filter((one) => isHere(one) && isNear({ cells: [one.at], fighter: one }))
    .filter((one) => one === seer || canSee(battle, seer, one))
    .flatMap((one): Aura[] => {
      const spells = one.effects.flatMap(({ name, from }) => (name === by && from === seer.id ? [] : [name]));
      const bears = spells.some((name) => battle.spellOf(name)) || gearOn(one).length > 0 || one.called !== undefined;
      return bears ? [{ who: one.id, schools: [...new Set(spells.flatMap(schoolOf))] }] : [];
    });
  const left = battle.standing
    .filter((one) => isSeen(cellsLeft(one)))
    .map(({ spell }): Aura => ({ spell, schools: schoolOf(spell) }));
  const traps = (battle.snares ?? []).flatMap((snare): Aura[] => {
    const schools = MAGIC_TRAPS[snare.kind];
    const cells = snare.from === undefined ? cellsOfSnare(snare) : [snare.from];
    return schools && isSeen(cells) ? [{ snare: snare.kind, schools }] : [];
  });
  const things = (battle.floor?.things() ?? [])
    .filter(({ magic, cells }) => magic === 'itself' && isSeen(cells))
    .map(({ kind }): Aura => ({ thing: kind, schools: [] }));
  return [...creatures, ...left, ...traps, ...things];
}

/** The cells what a spell left lies on, or none for one that goes about with somebody. */
export function cellsLeft({ cells, at }: Pick<StandingSpell, 'cells' | 'at'>): readonly number[] {
  return cells ?? (at === undefined ? [] : [at]);
}
