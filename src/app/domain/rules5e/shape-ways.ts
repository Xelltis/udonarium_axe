import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import type { SpellCast, Use } from '@axe/domain/rules5e/blows';
import type { Creature, Spell } from '@axe/domain/rules5e/rules-data';
import { formFor, formsFor, strongestFirst } from '@axe/domain/rules5e/shapes';
import { callWaysOf } from '@axe/domain/rules5e/summons';

/** What stands between the way of a spell's it is cast and the shape its caster chose, in the way of casting it. */
const INTO = '@';

/** What a way of casting a spell that turns somebody into a shape says: which of the ways of the spell, and what shape. */
export interface ShapeWay {
  how?: string;
  form?: string;
}

/** Reads the way a spell is cast that turns somebody into a shape its caster chose (see `pickedWaysOf`). */
export function readShapeWay({ ways }: Pick<Spell, 'ways'>, way: string | undefined): ShapeWay {
  if (way === undefined) return {};
  if (!way.includes(INTO)) return ways?.some(({ id }) => id === way) ? { how: way } : { form: way };
  const [how, form] = way.split(INTO);
  return { how, form };
}

/** Whether a spell has a hand choose the shape of whom it turns, or of whom it makes out of a thing. */
export function isPicked({ kind, shape, summon }: Spell): boolean {
  return kind === 'shape' ? shape?.picked === true : summon?.picked === true;
}

/** What of a caster's keeps somebody in a shape it may turn into another, by the name of the spell, where any does. */
export function reshapedBy(caster: Fighter, target: Fighter, spell?: string): EffectOn | undefined {
  if (target.dead || target.gone) return undefined;
  return target.effects.find(
    ({ reshapes, from, name }) => reshapes === true && from === caster.id && (spell === undefined || name === spell)
  );
}

/**
 * Those a spell that turns somebody into a shape may be meant for, wherever they stand; those it has turned, where it
 * is to turn them into another.
 */
function meantFor({ fighters }: Battle, caster: Fighter, { shape, id }: Spell, again: boolean): Fighter[] {
  if (again) return fighters.filter((one) => reshapedBy(caster, one, id) !== undefined);
  if (shape?.on === 'self') return [caster];
  const about = fighters.filter((one) => !one.dead && !one.gone);
  return shape?.on === 'allies' ? about.filter(({ side }) => side === caster.side) : about;
}

/**
 * What casts a spell one way, once for each shape its caster may choose by it, the strongest first: those anybody it may
 * be meant for could take as they stand, or those there are to come out of a thing. The one it is where there is nothing
 * to choose.
 */
export function pickedUsesOf(battle: Battle, caster: Fighter, use: Use): Use[] {
  const { cast, standing } = use;
  if (!cast || !isPicked(cast.spell)) return [use];
  const { spell, way } = cast;
  const named = (form: string): string => (way === undefined ? form : `${way}${INTO}${form}`);
  const { shape } = spell;
  if (spell.kind === 'summon' || !shape) {
    const called = callWaysOf(battle, spell, cast.level).map((one) => ({
      ...cast,
      spell: one.spell,
      way: named(one.way),
    }));
    return called.length > 0 ? called.map((one) => ({ ...use, cast: one })) : [use];
  }
  const whom = meantFor(battle, caster, spell, standing !== undefined);
  const forms = whom.flatMap((one) => formsFor(battle, caster, shape, one));
  const each = [...new Map(forms.map((one) => [one.id, one])).values()];
  const among = shape.things ? each : strongestFirst(each);
  return among.length > 0 ? among.map(({ id }) => ({ ...use, cast: { ...cast, way: named(id) } })) : [use];
}

/**
 * Whether somebody may be turned into the shape a hand chose for a spell; or into any, where none was chosen or the
 * spell turns others too, for each of whom one is chosen anew.
 */
export function mayTakeShape(battle: Battle, caster: Fighter, cast: SpellCast, target: Fighter, most: number): boolean {
  const { spell, way } = cast;
  if (!spell.shape) return true;
  const { form } = readShapeWay(spell, way);
  const forms = formsFor(battle, caster, spell.shape, target);
  return form === undefined || most > 1 ? forms.length > 0 : forms.some(({ id }) => id === form);
}

/**
 * The shape a spell turns one of those it is cast on into: the one its caster chose for the first of them, and one it is
 * asked for anew for each of the rest; or what serves it best, where nobody chose any (see `formFor`). Nothing for one it
 * has none for, but the one of an id where it is to be another.
 */
export function shapeFor(
  battle: Battle,
  caster: Fighter,
  { spell, way }: SpellCast,
  target: Fighter,
  isFirst: boolean,
  but?: string
): Creature | undefined {
  const { shape } = spell;
  if (!shape) return undefined;
  const { form } = readShapeWay(spell, way);
  if (form === undefined) return formFor(battle, caster, shape, target, but);
  const forms = strongestFirst(formsFor(battle, caster, shape, target)).filter(({ id }) => id !== but);
  const same = forms.find(({ id }) => id === form);
  if ((isFirst && same) || forms.length < 2) return same ?? forms[0];
  const options = forms.map(({ id, name }): AskOption => ({ id, name, form: id }));
  const about = { is: 'shapes', who: caster.id, at: target.id, name: spell.id } as const;
  const usual = same ?? formFor(battle, caster, shape, target, but) ?? forms[0];
  const picked = decide(battle, caster, about, options, () => usual.id);
  return picked === PASS ? usual : forms.find(({ id }) => id === picked);
}
