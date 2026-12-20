import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { othersAbout } from '@axe/domain/rules5e/battle';
import { footprintOf, hasRoom } from '@axe/domain/rules5e/battle-ground';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import type { Creature, ShapeAsked } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE } from '@axe/domain/rules5e/rules-data';
import { mightOf } from '@axe/domain/rules5e/summons';

/** The scores of the mind, by their places among the six. */
const OF_THE_MIND = [3, 4, 5];
/** The kinds nobody is turned into by a spell that does not say what kinds it turns one into. */
const NEVER = ['construct', 'undead'];

/**
 * A creature in the shape of another: everything the shape is, with its own mind where it keeps that. How
 * hard it is to beat and what beating it is worth stay its own.
 */
export function shapedOf(own: Creature, form: Creature, mind: boolean): Creature {
  const kept = (from: readonly number[], shape: readonly number[]): number[] =>
    shape.map((value, at) => (mind && OF_THE_MIND.includes(at) ? from[at] : value));
  return {
    ...form,
    alignment: own.alignment,
    scores: kept(own.scores, form.scores),
    saves: kept(own.saves, form.saves),
    cr: own.cr,
    xp: own.xp,
  };
}

function fitsAt(battle: Battle, target: Fighter, form: Creature): boolean {
  const spot = { at: target.at, span: CELLS_OF_SIZE[form.size] };
  if (spot.span <= target.span) return true;
  if (!hasRoom(battle.ground, spot, (form.speed.fly ?? 0) > 0)) return false;
  const taken = new Set(othersAbout(battle, target).flatMap((one) => footprintOf(battle.ground.grid, one)));
  return !footprintOf(battle.ground.grid, spot).some((cell) => taken.has(cell));
}

/**
 * The shape a spell turns somebody into as its caster would have it: the strongest it allows for one of its
 * own side, the weakest for one it is against, of those there is room for where it stands.
 */
export function formFor(battle: Battle, caster: Fighter, asked: ShapeAsked, target: Fighter): Creature | undefined {
  if (target.effects.some((one) => one.keepsShape)) return undefined;
  const own = target.unshaped ?? target.creature;
  const most = asked.most === 'own' ? own.cr : asked.most === 'caster' ? caster.creature.cr : asked.most;
  const forms = (battle.bestiary?.all ?? []).filter(
    (one) =>
      !one.swarm &&
      one.cr <= most &&
      (asked.kinds ? asked.kinds.includes(one.type) : !NEVER.includes(one.type)) &&
      fitsAt(battle, target, one)
  );
  const friendly = target.side === caster.side;
  return forms.sort(
    (a, b) => (friendly ? mightOf(b) - mightOf(a) : mightOf(a) - mightOf(b)) || a.id.localeCompare(b.id)
  )[0];
}

/** Turns somebody into a shape by what something does, for as long as that lasts or the shape has hit points. */
export function shapeInto(
  target: Fighter,
  form: Creature,
  from: { name: string; by: string; held?: boolean; turns?: number; mind?: boolean; hp?: number }
): Beat[] {
  const beats = dropEffects(target, (one) => one.shapes === true);
  const own = target.creature;
  target.unshaped = own;
  target.creature = shapedOf(own, form, from.mind ?? false);
  const hp = from.hp ?? form.hp;
  target.form = { id: form.id, hp, maxHp: hp, ...(from.mind ? { mind: true } : {}) };
  target.span = CELLS_OF_SIZE[form.size];
  target.effects.push({
    name: from.name,
    from: from.by,
    shapes: true,
    ...(from.held ? { held: true } : {}),
    ...(from.turns === undefined ? {} : { turns: from.turns }),
  });
  return [...beats, { is: 'shape', who: target.id, name: from.name, into: form.id, by: from.by, called: form.name }];
}

/** What a caster would gain by a spell that turns somebody into a shape, were it cast on that one. */
export function worthOfShape(battle: Battle, caster: Fighter, { spell }: SpellCast, target: Fighter): number {
  const asked = spell.shape;
  if (!asked || target.form) return 0;
  const form = formFor(battle, caster, asked, target);
  if (!form) return 0;
  if (target.side !== caster.side) return Math.max(0, mightOf(target.creature) - mightOf(form));
  return form.hp * 0.5 + Math.max(0, mightOf(form) - mightOf(target.creature));
}
