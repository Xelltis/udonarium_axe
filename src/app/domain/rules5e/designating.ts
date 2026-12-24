import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { canSee } from '@axe/domain/rules5e/conditions';
import type { DamageKind, Spell } from '@axe/domain/rules5e/rules-data';

/**
 * Those a caster may have a spell about it leave alone, wherever they are as it is cast (see `Spell.designates`): the
 * others it sees, or anybody else, of whom its caster knows of its own side and of those it sees.
 */
export function designableBy(battle: Battle, caster: Fighter, { designates }: Pick<Spell, 'designates'>): Fighter[] {
  if (!designates) return [];
  const isKnown = (one: Fighter): boolean =>
    (designates === 'anybody' && one.side === caster.side) || canSee(battle, caster, one);
  return battle.fighters.filter((one) => one.id !== caster.id && !one.dead && !one.gone && isKnown(one));
}

/**
 * Those a spell about its caster leaves alone for as long as it lasts, by their names: those of all it may that its
 * caster `spared`, or its own side where it told nobody; nothing for a spell that takes in all alike or whose caster
 * tells nobody as it is cast.
 */
export function designatedBy(
  battle: Battle,
  caster: Fighter,
  spell: Pick<Spell, 'designates'>,
  spared?: readonly string[]
): string[] | undefined {
  if (!spell.designates) return undefined;
  return designableBy(battle, caster, spell)
    .filter((one) => (spared ? spared.includes(one.id) : one.side === caster.side))
    .map(({ id }) => id);
}

/** The kind of damage a spell deals in place of another by what its caster is, for one the evil turn to their own. */
export function turnedByCaster(
  { creature }: Pick<Fighter, 'creature'>,
  { ofEvil }: Pick<Spell, 'ofEvil'>
): { from: DamageKind; to: DamageKind } | undefined {
  return creature.alignment.endsWith('evil') ? ofEvil : undefined;
}
