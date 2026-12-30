import { isBundledModel } from '@axe/core/storage/bundled-models';
import { isWall } from '@axe/domain/map-editor/thing-catalogue';
import { SHELF_THINGS, shelfOfModel, THING_SHELVES, thingOffShelf } from '@axe/domain/map-editor/thing-shelves';
import { PLACEABLE_MODELS } from '@axe/domain/tabletop/placeable-models';

describe('the shelves of the map editor', () => {
  it('keeps every bundled model on one shelf, each once, and leaves no shelf empty or overfull', () => {
    expect(new Set(SHELF_THINGS.map(({ id }) => id)).size).toBe(SHELF_THINGS.length);
    expect(SHELF_THINGS.filter(({ kind }) => kind === 'model')).toHaveLength(PLACEABLE_MODELS.length);
    for (const shelf of THING_SHELVES) {
      const held = SHELF_THINGS.filter((thing) => thing.shelf === shelf).length;
      expect([shelf, held >= 4 && held <= 40]).toEqual([shelf, true]);
    }
  });

  it.each([
    ['prop_bookshelf', 'storage'],
    ['prop_bed', 'furniture'],
    ['prop_barrel', 'storage'],
    ['prop_barTable', 'tavern'],
    ['prop_throneSigil', 'magic'],
    ['stone_room_wall', 'wall'],
    ['stone_wall_battlement', 'wall'],
    ['stone_tower_round', 'building'],
    ['market_stall_cloth', 'village'],
    ['mount_low', 'rock'],
    ['roof_solar', 'modern'],
  ])('keeps %s on the shelf %s', (model, shelf) => {
    expect(shelfOfModel(model)).toBe(shelf);
  });

  const off = (id: string, pictures: { wall: string; top: string } | null = null) =>
    thingOffShelf(
      SHELF_THINGS.find((thing) => thing.id === id)!,
      id,
      pictures
    );

  it('hands out a wall a cell wide that things stand against, whether of a kit or a plain block', () => {
    for (const wall of [off('wall_crypt'), off('wall_brick', { wall: 'held', top: 'top' })]) {
      expect(isWall(wall)).toBe(true);
      expect(wall).toMatchObject({ width: 1, depth: 1, look: { height: 2, blocksSight: true } });
    }
    expect(off('wall_brick', { wall: 'held', top: 'top' }).look.images).toMatchObject({ wall: 'held', floor: 'top' });
    expect(off('clear').look.images).toMatchObject({ wall: '', floor: '' });
  });

  it('hands out a lamp lit, drawn as the model every seat has, and in nobody’s way', () => {
    const torch = off('light_torch').look;
    expect(isBundledModel(torch.model)).toBe(true);
    expect(torch).toMatchObject({ passage: 'open', blocksClimb: false, light: { enabled: true, preset: 'torch' } });
  });
});
