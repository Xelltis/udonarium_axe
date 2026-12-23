import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canReact, takeReaction, traitBoonsOf, traitCounts } from '@axe/domain/rules5e/battle';
import { rollSave, type SaveAgainst } from '@axe/domain/rules5e/battle-rolls';
import { castingOfSpell } from '@axe/domain/rules5e/casting-numbers';
import { isAtHand } from '@axe/domain/rules5e/grips';
import { rollForLast, spareCharges } from '@axe/domain/rules5e/item-charges';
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
  /** How hard it is to resist as it goes back, where it does as though its wearer had cast it (see `castsBack`). */
  readonly asOwn?: number;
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
  met: SpellMetBySave,
  draw: Draw
): SpellKeptOff | undefined {
  const { name, level = 0, alone = false, made, face } = met;
  if (caster === target) return undefined;
  const cast = castBack(battle, target, caster, met, draw);
  if (cast || level > MOST_LEVEL) return cast;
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
 * What somebody has that casts a spell back at whoever aimed it at them alone, once they have saved against it (see
 * `CreatureTrait.castsBack`): with their reaction, for what it costs, and as though they had cast it themselves. One
 * left to itself does so to any spell of a foe's.
 */
function castBack(
  battle: Battle,
  target: Fighter,
  caster: Fighter,
  { name, alone, made }: SpellMetBySave,
  draw: Draw
): SpellKeptOff | undefined {
  if (!alone || !made || !canReact(target)) return undefined;
  const { school = '', notSpell } = battle.spellOf(name) ?? {};
  const way = target.creature.traits?.find((one) => one.castsBack?.includes(school) && isAtHand(target, one));
  if (!way || notSpell || caster.dead || caster.gone) return undefined;
  const { pool = way.name, cost = 1, perDay = 0 } = way;
  const left = perDay - (target.used[pool] ?? 0);
  const about = { is: 'deflects', who: caster.id, at: target.id, name } as const;
  const option = { id: way.name, name: way.name, reaction: true, left };
  if (left < cost || !decides(battle, target, about, option, () => caster.side !== target.side)) return undefined;
  takeReaction(target);
  target.used[pool] = (target.used[pool] ?? 0) + cost;
  const { dc } = castingOfSpell(target, { kind: 'spells', name: pool, text: '', spells: [] }, { spell: name });
  const turned = { by: way.name, to: caster.id };
  const spared = spareCharges(battle, target, pool, cost, draw);
  const told: Beat = { is: 'unmoved', who: target.id, name, turned };
  return { isBack: true, asOwn: dc, beats: [told, ...spared, ...rollForLast(battle, target, pool, draw)] };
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
  const off = keptOff(battle, target, caster, { ...against, made, face }, draw);
  const beats = [beat, ...(off?.beats ?? [])];
  if (!off) return made ? { beats } : { beats, one: target };
  if (!off.isBack) return { beats };
  const own = rollSave(battle, caster, save, dc, against, draw);
  return { beats: [...beats, own.beat], ...(own.made ? {} : { one: caster }) };
}
