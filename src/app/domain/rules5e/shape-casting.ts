import type { Battle, Beat, EffectOn, Fighter, StandingSpell } from '@axe/domain/rules5e/battle';
import type { SpellCast, Use } from '@axe/domain/rules5e/blows';
import { stopActing, traitOf } from '@axe/domain/rules5e/conditions';
import type { Creature, SmallAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { reshapedBy, shapeFor } from '@axe/domain/rules5e/shape-ways';
import { type ShapedBy, shapeInto, takeOn, tempHpOf } from '@axe/domain/rules5e/shapes';
import { isUnmoved } from '@axe/domain/rules5e/spell-proof';
import { heldBySave } from '@axe/domain/rules5e/spell-turning';
import { shield } from '@axe/domain/rules5e/temp-hp';
import { gearInShape, shed } from '@axe/domain/rules5e/worn-in-shape';

/**
 * Turns those a spell is cast on into the shapes its caster has for them, each of them that is against it but where it
 * makes the save, which `bends` has its caster bend first: for as long as the spell lasts, or till what the shape has of
 * hit points is gone. Those that no magic changes, and those the spell is nothing to, are told of.
 */
export function castShape(
  battle: Battle,
  caster: Fighter,
  cast: SpellCast,
  targets: readonly Fighter[],
  bends: (target: Fighter) => Beat[],
  draw: Draw
): Beat[] {
  const { spell, level } = cast;
  const { shape: asked } = spell;
  if (!asked) return [];
  const beats: Beat[] = [];
  const whom = asked.on === 'self' ? [caster] : targets;
  for (const [nth, target] of whom.entries()) {
    if (target.dead) continue;
    const from = { by: caster.id, name: spell.id, level };
    if (traitOf(target, 'immutable') || isUnmoved(battle, target, caster.id, from, true)) {
      beats.push({ is: 'unmoved', who: target.id, name: spell.id });
      continue;
    }
    const form = shapeFor(battle, caster, cast, target, nth === 0);
    if (!form) continue;
    if (target.side !== caster.side) {
      const against = { ...from, spell: true, grave: true, alone: whom.length === 1 };
      beats.push(...bends(target));
      const met = heldBySave(battle, caster, target, { save: spell.save ?? 'wis', dc: cast.dc }, against, draw);
      beats.push(...met.beats);
      if (met.one !== target) {
        const own = met.one && shapeFor(battle, caster, cast, met.one, true);
        if (met.one) beats.push(...turn(battle, caster, cast, met.one, own ?? form));
        continue;
      }
    }
    beats.push(...turn(battle, caster, cast, target, form));
  }
  return beats;
}

/** Has a spell turn somebody into a shape, with the temporary hit points it brings, which go with it. */
function turn(battle: Battle, caster: Fighter, cast: SpellCast, target: Fighter, form: Creature): Beat[] {
  const { spell, level } = cast;
  const asked = spell.shape!;
  const by: ShapedBy = {
    name: spell.id,
    by: caster.id,
    held: spell.concentration,
    mind: asked.mind,
    keeps: asked.keeps,
    while: asked.while,
    level,
    asked,
    outlasts: spell.outlasts,
    ...(asked.temp ? { hp: 'own' as const } : asked.hp === 'level' ? { hp: Math.floor(caster.creature.cr) } : {}),
    ...(spell.lasts ? { turns: spell.lasts } : {}),
  };
  const gear = asked.wears ? gearInShape(battle, target, form, spell) : undefined;
  const beats = shapeInto(target, form, { ...by, gear }, battle.edition);
  if (gear === 'fallen') beats.push(...shed(battle, target));
  const temp = tempHpOf(asked, caster, form);
  const isLent = asked.temp === 'form';
  const shielded = shield(battle, target, temp, { name: spell.id, isLent });
  const laid = shapeLaidOn(target);
  if (isLent && laid && shielded.length > 0) laid.shielded = temp;
  beats.push(...shielded);
  return asked.things ? [...beats, ...stopActing(battle, target)] : beats;
}

/** What keeps somebody in the shape it is in, where that may be turned into another (see `reshapingsOf`). */
function shapeLaidOn({ effects }: Fighter): EffectOn | undefined {
  return effects.find(({ shapes }) => shapes === true);
}

/**
 * Turning those a spell of a fighter's keeps in a shape into others with its action, once for each spell that lets it
 * (see `ShapeAsked.again`): it is cast no more for that, and lasts no longer.
 */
export function reshapingsOf(battle: Battle, fighter: Fighter): Use[] {
  const laid = new Map<string, EffectOn>();
  for (const one of battle.fighters) {
    const by = reshapedBy(fighter, one);
    if (by && !laid.has(by.name)) laid.set(by.name, by);
  }
  return [...laid.values()].flatMap(({ name, level, turns = 0 }): Use[] => {
    const found = battle.spellOf(name);
    if (!found?.shape) return [];
    const spell = { ...found, stays: { as: 'again' as const } };
    const own = { level: level ?? spell.level, dc: 0, bonus: 0, plus: 0 };
    const standing: StandingSpell = { spell: name, from: fighter.id, turns, ...own };
    const action: SmallAction = { kind: 'gives', name: spell.name, text: spell.text };
    return [{ as: 'action', action, cast: { spell, known: { spell: name }, ...own }, standing }];
  });
}

/**
 * Turns those a spell keeps in a shape into others of its caster's choosing. By the newer rules they keep the temporary
 * hit points they have left, and get no more. By the older each has the hit points of its new shape, but for one that
 * turned itself, which has no more of them than it had in the last.
 */
export function reshape(battle: Battle, caster: Fighter, cast: SpellCast, targets: readonly Fighter[]): Beat[] {
  const { spell } = cast;
  const { shape: asked } = spell;
  if (!asked) return [];
  const whom = asked.on === 'self' ? [caster] : targets;
  return whom.flatMap((target, nth): Beat[] => {
    const { form: was } = target;
    if (!was || !reshapedBy(caster, target, spell.id)) return [];
    const form = shapeFor(battle, caster, cast, target, nth === 0, was.id);
    if (!form) return [];
    const { id: _, hp, maxHp: __, ...how } = was;
    const gear = asked.wears ? gearInShape(battle, target, form, spell) : undefined;
    const most = asked.on === 'self' ? Math.min(hp ?? form.hp, form.hp) : form.hp;
    const own = hp === undefined ? {} : { hp: most, maxHp: form.hp };
    takeOn(target, form, { ...how, ...own, ...(gear ? { gear } : {}) }, battle.edition);
    return [
      { is: 'shape', who: target.id, name: spell.id, into: form.id, by: caster.id, called: form.name },
      ...(gear === 'fallen' ? shed(battle, target) : []),
    ];
  });
}

/** Ending with the bonus action the shape a spell keeps a fighter in, where that lets it (see `ShapeAsked.quits`). */
export function quittingsOf({ effects }: Fighter): SmallAction[] {
  return effects
    .filter(({ quits }) => quits)
    .map(({ name }) => ({ kind: 'ends', name: 'regain-form', text: '', ends: [name] }));
}
