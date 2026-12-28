import type { MapBlock, MapBlocks } from '@axe/domain/tabletop/map-blocks';
import { withClimb } from '@axe/domain/tabletop/map-climb';

describe('withClimb()', () => {
  const block = (more: Partial<MapBlock>): MapBlock => ({
    kind: 'prop',
    rect: { x: 0, y: 0, w: 1, h: 1 },
    blocksSight: false,
    locked: false,
    rooms: [],
    ...more,
  });
  const map = {
    blocks: [
      block({ thing: 'house', blocksClimb: true }),
      block({ thing: 'rock' }),
      block({ thing: 'crown', altitude: 1.5 }),
      block({ thing: 'bridge', blocksClimb: false, floorOnly: true }),
    ],
    paint: [],
  } as unknown as MapBlocks;
  const read = (of: MapBlocks) =>
    of.blocks.map(({ blocksClimb, passage }) => [blocksClimb === true, passage ?? 'auto']);

  it('leaves a map to its things as it is made', () => {
    expect(withClimb(map, 'own')).toBe(map);
  });

  it('has pieces get up on all of it, and changes nothing else', () => {
    const all = withClimb(map, 'all');
    expect(read(all)).toEqual([false, false, false, false].map((shut) => [shut, 'auto']));
    expect(all.paint).toBe(map.paint);
    expect(all.blocks.map(({ thing }) => thing)).toEqual(map.blocks.map(({ thing }) => thing));
  });

  it('has them get up on none of it, still over a bridge and under what hangs over the ground', () => {
    expect(read(withClimb(map, 'none'))).toEqual([
      [true, 'auto'],
      [true, 'auto'],
      [false, 'open'],
      [false, 'auto'],
    ]);
  });
});
