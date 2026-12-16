import { type Doorway, doorwayPickTarget } from '@axe/domain/tabletop/pick/doorway-pick';
import { pickAll, type PickTarget } from '@axe/domain/tabletop/pick/pick-index';

describe('doorwayPickTarget()', () => {
  const door: PickTarget = { id: 'door', layer: 'terrain', order: 0, shapes: [] };
  const leaves = [
    { x: -0.43, z: 0.18, deg: -112 },
    { x: 0.43, z: 0.18, deg: 112 },
  ];
  /** A doorway a cell wide standing at (100, 100) on cells of 50, two cells tall, in a wall running east. */
  const doorway = (fields: Partial<Doorway> = {}): Doorway => ({
    gap: { look: 'door', cells: 1, deg: 0 },
    middle: { x: 100, y: 100 },
    cellPx: 50,
    open: false,
    leaves,
    ...fields,
  });
  /** Whether a level line of sight looking north from the south of the board meets the doorway, over a place and a height. */
  const metFrom = (fields: Partial<Doorway>) => {
    const target = doorwayPickTarget(door, 0, 100, doorway(fields));
    return (x: number, z: number) =>
      pickAll([target], { origin: { x, y: 500, z }, direction: { x: 0, y: -1, z: 0 } }).map((hit) =>
        Math.round(hit.point.y)
      );
  };

  it('is the whole of it while it is shut, from the pier at one end to the pier at the other', () => {
    const met = metFrom({});

    expect([met(51, 10), met(100, 10), met(149, 95)]).toEqual([[110], [110], [110]]);
    expect([met(49, 10), met(151, 10), met(100, 101)]).toEqual([[], [], []]);
  });

  it('lets a press through the opening of it open, and keeps the stone either side of that and over it', () => {
    const met = metFrom({ open: true });

    expect(met(100, 10)).toEqual([]);
    expect([met(60, 10), met(140, 10), met(100, 90)]).toEqual([[110], [110], [110]]);
  });

  it('takes a press on each leaf where it has swung to, out of the side it hangs on', () => {
    const met = metFrom({ open: true });
    const ends = [met(72, 40)[0], met(128, 40)[0]];

    for (const end of ends) expect(end).toBeGreaterThan(112);
    expect(
      metFrom({ open: true, leaves: leaves.map((leaf) => ({ ...leaf, z: -leaf.z, deg: -leaf.deg })) })(72, 40)
    ).toEqual([110]);
  });

  it('turns with the wall it stands in, and widens with its gap', () => {
    const turned = metFrom({ gap: { look: 'door', cells: 1, deg: 90 } });
    expect([turned(100, 10), turned(115, 10)]).toEqual([[150], []]);

    const wide = metFrom({ gap: { look: 'door', cells: 3, deg: 0 }, open: true });
    expect([wide(65, 10), wide(135, 10)]).toEqual([[], []]);
    expect(wide(5, 10)).toEqual([110]);
  });
});
