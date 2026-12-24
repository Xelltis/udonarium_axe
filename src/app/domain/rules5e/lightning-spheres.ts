import type { Battle, Beat, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import { fighterOf, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, hasLine } from '@axe/domain/rules5e/battle-ground';
import { askSaves } from '@axe/domain/rules5e/harm';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { endSpell } from '@axe/domain/rules5e/save-holds';

/** What each sphere of lightning deals, by how many of them were put up at once: the fewer, the more. */
const BY_COUNT = ['4d12', '5d4', '2d6', '2d4'] as const;

/** What each of so many spheres of lightning put up at once deals. */
export function diceOfSpheres(count: number): string {
  return BY_COUNT[Math.min(BY_COUNT.length, Math.max(1, count)) - 1];
}

/**
 * Has the spheres of lightning that hover about go off at whoever has come within five feet of one, or one has come
 * within five feet of, but for whoever put them up: each at one creature, the nearest, and gone with that (see
 * `Spell.sparks`). The last of them ends the spell.
 */
export function settleSpheres(battle: Battle, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const left of [...battle.standing]) {
    const caster = fighterOf(battle, left.from);
    if (!caster || !battle.spellOf(left.spell)?.sparks) continue;
    left.sparks ??= left.points?.length ?? 1;
    for (const at of [...(left.points ?? [])]) {
      const near = nearestTo(battle, caster, at);
      if (!near || !battle.standing.includes(left)) continue;
      left.points = left.points?.filter((one) => one !== at);
      left.centre = left.points?.[0] ?? left.centre;
      beats.push(...goOff(battle, caster, left, at, near, draw));
    }
    if ((left.points ?? []).length < 1 && battle.standing.includes(left)) {
      beats.push(...endSpell(battle, left.from, left.spell, left));
    }
  }
  return beats;
}

function nearestTo({ fighters, ground }: Battle, caster: Fighter, at: number): Fighter | undefined {
  const spot = { at, span: 1 };
  return fighters
    .filter((one) => one !== caster && isUp(one) && !one.gone && feetBetween(ground.grid, one, spot) <= FEET_A_CELL)
    .find((one) => hasLine(ground, one, spot));
}

function goOff(
  battle: Battle,
  caster: Fighter,
  { spell, dc, sparks = 1 }: StandingSpell,
  at: number,
  near: Fighter,
  draw: Draw
): Beat[] {
  const damage = [{ dice: diceOfSpheres(sparks), type: 'lightning' as const }];
  const asked = {
    save: 'dex' as const,
    dc,
    fail: { damage },
    byMagic: true as const,
    ...(battle.edition === '5.1' ? {} : { half: true }),
  };
  return askSaves(battle, caster, [near], asked, { name: spell, origin: { at, span: 1 } }, draw);
}
