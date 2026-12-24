import { type Battle, type Beat, type Fighter, flies, isUp, type StandingSpell } from '@axe/domain/rules5e/battle';
import { cellsOfArea, feetBetween, footprintOf, GROUND, hasLine } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import type { EffectArea, Spell } from '@axe/domain/rules5e/rules-data';
import { keptAs } from '@axe/domain/rules5e/spells-kept';
import { type Asked, type GlyphTrigger, TRIGGERS } from '@axe/domain/rules5e/telling';
import { witnessesOf } from '@axe/domain/rules5e/trodden-ground';
import { openCells } from '@axe/domain/rules5e/wards';

/** How near it each trigger has a glyph go off, in feet: at none, only as somebody steps on it. */
const FEET_OF: Readonly<Record<GlyphTrigger, number>> = {
  steps: 0,
  within10: 10,
  within20: 20,
  within30: 30,
  within60: 60,
};

/** The way of a glyph that keeps another spell, whichever that is. */
const KEEPING = 'stored';

/** The ground a glyph covers, which is no more than ten feet across. */
const GLYPH: EffectArea = { shape: 'sphere', size: 5 };

/** Whether a glyph may be put on the ground at a cell by somebody from where it stands. */
export function mayInscribeAt({ ground }: Battle, caster: Fighter, { range = 0 }: Spell, at: number): boolean {
  const spot = { at, span: 1 };
  if (at < 0 || at >= ground.cells.length || (ground.cells[at] & (GROUND.solid | GROUND.gap)) !== 0) return false;
  return feetBetween(ground.grid, caster, spot) <= range && hasLine(ground, caster, spot);
}

/**
 * Has somebody put a glyph on the ground at a cell, to go off once somebody of the other side does what sets it off,
 * for as long as nothing ends it, with the spell cast into it, where it keeps one. Only those who saw it made know it is there, and whoever finds it since.
 */
export function inscribe(
  battle: Battle,
  caster: Fighter,
  { way, ...left }: StandingSpell,
  at: number,
  { asked, keeps }: { readonly asked?: Asked; readonly keeps?: SpellCast } = {}
): Beat[] {
  const trigger = TRIGGERS.find((one) => asked?.of.includes(one)) ?? 'steps';
  const cells = cellsOfArea(battle.ground, GLYPH, caster, at);
  battle.standing.push({
    ...left,
    ...(keeps ? { way: KEEPING } : way === undefined ? {} : { way }),
    cells,
    centre: at,
    glyph: { within: FEET_OF[trigger], ...(keeps ? { keeps: keptAs(caster, keeps) } : {}) },
    knownTo: witnessesOf(battle, caster, cells),
  });
  return [{ is: 'works', who: caster.id, name: left.spell, wrought: { is: 'inscribed', at } }];
}

/**
 * Whether a creature that has just moved sets off a glyph that has not gone off: one of the other side than whoever
 * made it, stepping on it, which one leaping over it or in the air does not, or coming as near it as sets it off with
 * nothing solid in between. One whose magic is kept off all of its ground does not go off.
 */
export function isSetOffBy(battle: Battle, standing: StandingSpell, one: Fighter, skims: boolean | 'lands'): boolean {
  const { glyph, centre, from } = standing;
  if (!glyph || centre === undefined || !isUp(one) || one.within !== undefined) return false;
  if (battle.fighters.find(({ id }) => id === from)?.side === one.side) return false;
  const cells = new Set(openCells(battle, standing));
  if (cells.size < 1) return false;
  const { grid } = battle.ground;
  const isOn =
    skims !== true && !flies(one) && !(one.up ?? 0) && footprintOf(grid, one).some((cell) => cells.has(cell));
  if (isOn) return true;
  const spot = { at: centre, span: 1 };
  return glyph.within > 0 && feetBetween(grid, spot, one) <= glyph.within && hasLine(battle.ground, spot, one);
}
