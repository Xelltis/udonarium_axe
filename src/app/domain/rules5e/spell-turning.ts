import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, takeReaction, traitBoonsOf, traitCounts } from '@axe/domain/rules5e/battle';
import { rollSave, type SaveAgainst } from '@axe/domain/rules5e/battle-rolls';
import type { Ability } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** The highest level of a spell that what somebody wears keeps off them, and turns back. */
const MOST_LEVEL = 7;

/** A save somebody has made or failed against a spell. */
export interface SpellMetBySave {
  readonly name: string;
  readonly level?: number;
  /** Whether it was aimed at whoever made that save alone, and at no area. */
  readonly alone?: boolean;
  readonly made: boolean;
  /** What the die the save was rolled by stands at; nothing where none was rolled. */
  readonly face?: number;
}

/** What something worn makes of a spell its wearer saved against: nothing comes of it, and it goes back, or not. */
export interface SpellKeptOff {
  readonly isBack: boolean;
  readonly beats: Beat[];
}

/**
 * What something somebody wears does about a spell they have rolled a save against (see `BoonGiven.turnsSpells`), or
 * nothing where it does nothing about it. One left to itself turns back whatever a foe has cast at it.
 */
export function keptOff(
  battle: Battle,
  target: Fighter,
  caster: Fighter,
  { name, level = 0, alone = false, made, face }: SpellMetBySave
): SpellKeptOff | undefined {
  if (level > MOST_LEVEL || caster === target) return undefined;
  const ring = traitBoonsOf(target.creature).find((one) => one.boon.turnsSpells && traitCounts(target, one));
  if (!ring) return undefined;
  const off = (isBack: boolean): SpellKeptOff => {
    const turned = isBack ? { turned: { by: ring.name, to: caster.id } } : {};
    return { isBack, beats: [{ is: 'unmoved', who: target.id, name, ...turned }] };
  };
  if (ring.boon.turnsSpells === 'twenty') return alone && face === 20 ? off(true) : undefined;
  if (!made) return undefined;
  const about = { is: 'deflects', who: caster.id, at: target.id, name } as const;
  const option = { id: ring.name, name: ring.name, reaction: true };
  const isOpen = alone && !caster.dead && !caster.gone && canReact(target);
  if (!isOpen || !decides(battle, target, about, option, () => caster.side !== target.side)) return off(false);
  takeReaction(target);
  return off(true);
}

/**
 * Whom a spell takes hold of that asks one save of one creature by itself, as a sphere of force or another shape does:
 * the one it is cast at, whoever cast it where that one turns it back, or nobody.
 */
export function heldBySave(
  battle: Battle,
  caster: Fighter,
  target: Fighter,
  { save, dc }: { readonly save: Ability; readonly dc: number },
  against: SaveAgainst,
  draw: Draw
): { readonly one?: Fighter; readonly beats: Beat[] } {
  const { made, face, beat } = rollSave(battle, target, save, dc, against, draw);
  const off = keptOff(battle, target, caster, { ...against, made, face });
  const beats = [beat, ...(off?.beats ?? [])];
  if (!off) return made ? { beats } : { beats, one: target };
  if (!off.isBack) return { beats };
  const own = rollSave(battle, caster, save, dc, against, draw);
  return { beats: [...beats, own.beat], ...(own.made ? {} : { one: caster }) };
}
