import { musterParty } from '@axe/domain/adventure/muster';
import { type BattleGround, footprintOf, GROUND, hasRoom, openGround } from '@axe/domain/rules5e/battle-ground';
import { generateDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import { DungeonCell } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { describe, expect, it } from 'vitest';

describe('where a party of any size stands as it comes in', () => {
  const layout = generateDungeon({ atmosphere: 'cathedral', roomCount: 6, seed: 3 });

  function groundOf(): BattleGround {
    const ground = openGround(layout.width, layout.height);
    layout.cells.forEach((cell, at) => {
      if (cell === DungeonCell.Rock) ground.cells[at] = GROUND.solid;
    });
    return ground;
  }

  const muster = (spans: readonly number[], ground = groundOf()) => musterParty(layout, ground, layout.entrance, spans);

  it('gives each of them ground of their own that they have room for', () => {
    const ground = groundOf();
    const spans = [1, 2, 1, 3, 1, 2];
    const stands = muster(spans, ground);
    const feet = stands.map((at, index) => ({ at, span: spans[index] }));
    expect(feet.every((one) => hasRoom(ground, one))).toBe(true);
    const stoodOn = feet.flatMap((one) => footprintOf(ground.grid, one));
    expect(new Set(stoodOn).size).toBe(1 + 4 + 1 + 9 + 1 + 4);
  });

  it('finds room for the biggest before the rest, whoever is named first', () => {
    expect(muster([1, 1, 2])[2]).toBe(muster([2])[0]);
  });

  it('stands nobody where something stands in the way', () => {
    const ground = groundOf();
    const [first] = muster([1]);
    ground.cells[first] |= GROUND.solid;
    expect(muster([1], ground)[0]).not.toBe(first);
  });

  it('stands one there is no room for all of where a smaller one would stand', () => {
    expect(muster([40])).toEqual(muster([1]));
    expect(muster([])).toEqual([]);
  });
});
