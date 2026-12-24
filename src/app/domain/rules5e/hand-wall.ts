import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { foundBy } from '@axe/domain/rules5e/hand';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { castingFrom } from '@axe/domain/rules5e/shared-senses';
import { shellSeen, type WallSeen, wallSeen } from '@axe/domain/rules5e/standing-looks';
import {
  drawWall,
  hungAbout,
  type WallChoices,
  wallChoicesOf,
  type WallDrawn,
  wallStartsOf,
} from '@axe/domain/rules5e/wall-hand';
import type { WallLaid } from '@axe/domain/rules5e/walls';

/** What a fighter settles as it lays the wall of what a key names, or nothing where that raises none. */
export function wallChoicesBy(battle: Battle, fighter: Fighter, key: string): WallChoices | null {
  return withWall(battle, fighter, key, (spell) => wallChoicesOf(spell, battle.ground, fighter));
}

/** Every cell a fighter may begin the wall at of what a key names (see `wallStartsOf`). */
export function wallStartsBy(
  battle: Battle,
  fighter: Fighter,
  key: string,
  laid: Pick<WallLaid, 'flat' | 'slopes' | 'up'>
): number[] {
  return withWall(battle, fighter, key, (spell) => wallStartsOf(battle, fighter, spell, laid)) ?? [];
}

/** The wall of what a key names as a fighter draws it to a cell from the points pressed so far (see `drawWall`). */
export function wallDrawnBy(
  battle: Battle,
  fighter: Fighter,
  key: string,
  laid: WallLaid,
  to?: number
): WallDrawn | null {
  return withWall(battle, fighter, key, (spell) => drawWall(battle, fighter, spell, laid, to));
}

/** The wall of what a key names as it would be seen standing, laid as a fighter has drawn it. */
export function wallSeenBy(battle: Battle, fighter: Fighter, key: string, drawn: WallDrawn): WallSeen | null {
  const { cells, laid, hung, up, across = 0 } = drawn;
  return withWall(battle, fighter, key, (spell) => {
    if (hung) return shellSeen(battle, spell, hung);
    const { form = 'straight', high = 0, gate } = spell.wall ?? {};
    const slopes = laid.slopes ? { from: laid.points[0] } : undefined;
    const flat = laid.flat ?? laid.slopes;
    return wallSeen(spell, { cells: [...cells], form, high: gate ? across : high, flat, slopes, up }, cells);
  });
}

/** Whom the globe of what a key names would be hung about begun at a cell, by their id (see `hungAbout`). */
export function hungAboutBy(battle: Battle, fighter: Fighter, key: string, cell: number): string | null {
  return withWall(battle, fighter, key, (spell) => hungAbout(battle, fighter, spell, cell)?.id ?? null);
}

/** Looks at the spell a key names that raises a wall, from where it is cast. */
function withWall<T>(battle: Battle, fighter: Fighter, key: string, look: (spell: Spell) => T): T | null {
  const use = foundBy(battle, fighter, key)?.use;
  const spell = use?.cast?.spell;
  return use && spell?.wall ? castingFrom(battle, fighter, use, () => look(spell)) : null;
}
