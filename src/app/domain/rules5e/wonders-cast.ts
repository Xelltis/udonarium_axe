import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { Aim, SpellCast, Use } from '@axe/domain/rules5e/blows';
import { spellInWay, type SpellKnown } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { type WonderEntry, type WonderTable } from '@axe/domain/rules5e/wonder-tables';

/** Has a die settle what something does as it is used, and that settled again where the table says so. */
function settle(
  who: Fighter,
  name: string,
  table: WonderTable,
  draw: Draw
): { readonly entry: WonderEntry; readonly beats: Beat[] } {
  const face = rollDie(table.sides, draw);
  const entry = table.entries.find(({ upTo }) => face <= upTo) ?? table.entries[table.entries.length - 1];
  const told: Beat = { is: 'wonder', who: who.id, name, sides: table.sides, face, came: entry.id };
  if (!entry.again) return { entry, beats: [told] };
  const { entry: last, beats } = settle(who, name, entry.again, draw);
  return { entry: last, beats: [told, ...beats] };
}

/** The creature nearest to a cell, whoever used the thing among them; or the one standing on it alone. */
function creatureBy(battle: Battle, at: number, isThere: boolean): Fighter | undefined {
  const { grid } = battle.ground;
  const spot = { at, span: 1 };
  const here = battle.fighters.filter((one) => !one.dead && !one.gone);
  if (isThere) return here.find((one) => footprintOf(grid, one).includes(at));
  return [...here].sort((a, b) => feetBetween(grid, a, spot) - feetBetween(grid, b, spot))[0];
}

/**
 * Has a die settle what something does as it is used at a place, and has whoever uses it cast that where the table has it
 * be a spell: at the place, at themselves, or at whoever is there or nearest to it (see {@link WonderEntry}). What the
 * table only tells of is left to whoever runs the adventure.
 */
export function castWonder(
  battle: Battle,
  caster: Fighter,
  use: Use & { readonly cast: SpellCast },
  table: WonderTable,
  aim: Aim,
  draw: Draw,
  castIt: (use: Use, aim: Aim) => Beat[]
): Beat[] {
  const { entry, beats } = settle(caster, use.cast.spell.id, table, draw);
  const at = aim.at ?? fighterOf(battle, aim.targets?.[0] ?? '')?.at ?? caster.at;
  const there = entry.on === 'there' ? creatureBy(battle, at, true) : undefined;
  const known: SpellKnown | undefined = entry.on === 'there' && !there ? entry.otherwise : entry.casts;
  const found = known && battle.spellOf(known.spell);
  if (!known || !found) return beats;
  const isOnSelf = entry.on === 'self' || (entry.on === 'there' && !there);
  const target = isOnSelf ? caster : (there ?? creatureBy(battle, at, entry.on !== 'nearest'));
  const spell = { ...spellInWay(found, known.way), ...known.as };
  const cast: SpellCast = {
    ...use.cast,
    spell,
    known,
    level: Math.max(found.level, known.level ?? 0),
    ...(known.way ? { way: known.way } : {}),
  };
  const place = isOnSelf ? caster.at : entry.on === 'nearest' ? (target?.at ?? at) : at;
  return [...beats, ...castIt({ ...use, cast }, { ...aim, at: place, targets: target ? [target.id] : [] })];
}
