import { AMBIENCE_PICK_LAYER } from '@axe/domain/tabletop/pick/ambience-pick';
import { pressedAmongFaint } from '@axe/domain/tabletop/pick/faint-pick';
import { FLOOR_PICTURE_PICK_LAYER } from '@axe/domain/tabletop/pick/floor-picture-pick';
import type { PickHit } from '@axe/domain/tabletop/pick/pick-index';
import { TERRAIN_PICK_LAYER } from '@axe/domain/tabletop/pick/terrain-pick';

function hit(id: string, layer: string, t: number): PickHit {
  return { target: { id, layer, order: 0, shapes: [] }, t, point: { x: 0, y: 0, z: 0 }, shapeIndex: 0 };
}

describe('what a press takes among the things drawn faint', () => {
  it('takes the faint thing where nothing on the table takes the press, and the thing on the table where no faint thing is there', () => {
    const faint = hit('chest', TERRAIN_PICK_LAYER, 10);
    const onTable = hit('hero', 'character', 10);

    expect(pressedAmongFaint(null, faint)).toBe(faint);
    expect(pressedAmongFaint(onTable, null)).toBe(onTable);
    expect(pressedAmongFaint(null, null)).toBeNull();
  });

  it('takes the faint thing standing in front of a block, a look laid over the ground or a picture on the floor', () => {
    const faint = hit('chest', 'character', 10);

    for (const layer of [TERRAIN_PICK_LAYER, AMBIENCE_PICK_LAYER, FLOOR_PICTURE_PICK_LAYER]) {
      expect(pressedAmongFaint(hit('wall', layer, 20), faint), layer).toBe(faint);
      expect(pressedAmongFaint(hit('wall', layer, 5), faint), layer).not.toBe(faint);
    }
  });

  it('gives way to every piece on the table, standing in front of it or behind it', () => {
    const hero = hit('hero', 'character', 20);
    const die = hit('die', 'dice-symbol', 30);

    expect(pressedAmongFaint(hero, hit('chest', TERRAIN_PICK_LAYER, 10))).toBe(hero);
    expect(pressedAmongFaint(die, hit('ghost', 'character', 5))).toBe(die);
  });
});
