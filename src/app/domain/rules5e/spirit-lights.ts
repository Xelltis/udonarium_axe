import { throwFor } from '@axe/domain/rules5e/inspired-dice';
import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { scaled, type SpellCast } from '@axe/domain/rules5e/blows';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { heal, tellOf } from '@axe/domain/rules5e/harm';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { type Draw, highestOf } from '@axe/domain/rules5e/rules-dice';

/** The lights the pillar of a spirit shines with, the one that heals and the one its spell asks its save for. */
export const LIGHTS = ['healing-light', 'searing-light'] as const;

/** One of the lights the pillar of a spirit shines with. */
export type Light = (typeof LIGHTS)[number];

/**
 * Which of its lights a caster has a spell shine on one in its area (see `Spell.orHeals`): by itself the healing one on
 * those of its own side, and the searing one on any other. One it `maySpare` it may leave alone as well, as it does one
 * of its own side with nothing to heal, about whom it is not asked.
 */
export function lightOn(
  battle: Battle,
  caster: Fighter,
  target: Fighter,
  name: string,
  maySpare: boolean
): Light | undefined {
  const isFriend = target.side === caster.side;
  if (maySpare && isFriend && target.hp >= target.maxHp) return undefined;
  const lights = isFriend ? LIGHTS : [...LIGHTS].reverse();
  const options = lights.map((way): AskOption => ({ id: way, name, way }));
  const about = { is: 'ways', who: caster.id, at: target.id, name } as const;
  const pick = decide(battle, caster, about, options, () => lights[0]);
  if (pick === PASS) return maySpare ? undefined : lights[0];
  return lights.find((one) => one === pick);
}

/** Those a spell with two lights heals of the ones in its area as it is cast, and those it asks its save of. */
export function litBy(
  battle: Battle,
  caster: Fighter,
  { id, orHeals }: Pick<Spell, 'id' | 'orHeals'>,
  those: Fighter[]
): { healed: Fighter[]; seared: Fighter[] } {
  if (!orHeals) return { healed: [], seared: those };
  const healed = those.filter((one) => lightOn(battle, caster, one, id, false) === 'healing-light');
  return { healed, seared: those.filter((one) => !healed.includes(one)) };
}

/** The dice of hit points the healing light of a spell gives back, cast at a level. */
export function lightHeals(caster: Fighter, { spell, level }: Pick<SpellCast, 'spell' | 'level'>): string {
  const cast = {
    spell: { ...spell, dice: spell.orHeals },
    known: { spell: spell.id },
    level,
    dc: 0,
    bonus: 0,
    plus: 0,
  };
  return scaled(caster, cast).dice ?? '0';
}

/** Has the healing light of a spell shine on somebody, who regains `plus` more than its dice come to. */
export function healInLight(
  battle: Battle,
  caster: Fighter,
  target: Fighter,
  { spell, level, plus }: Pick<SpellCast, 'spell' | 'level' | 'plus'>,
  draw: Draw
): Beat[] {
  const dice = lightHeals(caster, { spell, level });
  const beats: Beat[] = [];
  const thrown = traitOf(caster, 'supremeHealing')
    ? highestOf(dice)
    : throwFor(battle, caster, dice, spell.id, draw, tellOf(beats));
  const told = { ...thrown, plus: thrown.plus + plus };
  return [...beats, ...heal(battle, target, thrown.total + plus, spell.id, caster.id, told)];
}
