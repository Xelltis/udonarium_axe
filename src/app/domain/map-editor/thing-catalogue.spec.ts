import { bundledMapModels } from '@axe/core/storage/bundled-models';
import {
  bundledModelOf,
  bundledThing,
  cellsFilledBy,
  hasBack,
  isWall,
  roomModelThing,
  type ThingInHand,
} from '@axe/domain/map-editor/thing-catalogue';
import { PLACEABLE_MODELS, placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { TerrainViewState } from '@axe/domain/tabletop/terrain';

describe('the things a map is set out with', () => {
  it.each(PLACEABLE_MODELS)('sets $id down at its own size and in its own proportions', (model) => {
    const thing = bundledThing(model, '名前');

    expect(Math.max(thing.width, thing.depth)).toBeCloseTo(model.size, 9);
    expect(thing.width / thing.depth).toBeCloseTo(model.made.wide / model.made.deep, 6);
    expect(thing.look.height / thing.width).toBeCloseTo(model.made.tall / model.made.wide, 6);
    expect([thing.look.model, thing.look.name, thing.look.locked]).toEqual([model.id, '名前', true]);
  });

  it('lets what stands in the way be walked round and hide what is behind it, and the rest be stepped onto', () => {
    const oak = bundledThing(placeableModelOf('tree_oak')!, '');
    expect([oak.look.blocksClimb, oak.look.blocksSight, oak.look.blocksLight, oak.look.mode]).toEqual([
      true,
      true,
      true,
      TerrainViewState.ALL,
    ]);
    const bush = bundledThing(placeableModelOf('bush_round')!, '');
    expect([bush.look.blocksClimb, bush.look.blocksSight, bush.look.mode]).toEqual([
      false,
      false,
      TerrainViewState.FLOOR,
    ]);
  });

  it('knows a bundled model by the identifier the room holds it under as well', () => {
    const held = bundledMapModels()['prop_bookshelf'].padEnd(64, '0');

    expect(bundledModelOf('prop_bookshelf')?.id).toBe('prop_bookshelf');
    expect(bundledModelOf(held)?.id).toBe('prop_bookshelf');
    expect(bundledModelOf('somebody else')).toBeNull();
    expect(hasBack({ look: { model: held } })).toBe(true);
    expect(hasBack({ look: { model: 'prop_barrel' } })).toBe(false);
    expect(hasBack({ look: { model: '' } })).toBe(false);
  });

  it('tells walls from doors, arches, furniture and floors, whatever they are drawn as', () => {
    const wall = roomModelThing('wall_stoneDungeon', '');
    const kit = bundledMapModels()['wall_crypt'].padEnd(64, '0');
    const of = (over: Partial<ThingInHand['look']>, width = 1) =>
      isWall({ ...wall, width, look: { ...wall.look, ...over } });

    expect([of({}), of({ model: kit }), of({ model: 'stone_room_wall' }), of({ model: '', height: 2 }, 4)]).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect([
      of({ doorStyle: 'swing' }),
      of({ wallLook: 'arch' }),
      of({ model: 'prop_barrel' }),
      of({ model: '', height: 0.5 }),
      of({ model: '', height: 2 }, 1.5),
      of({ model: '', height: 2, blocksClimb: false }),
    ]).toEqual([false, false, false, false, false, false]);
  });

  it('tells which cells a wall fills, one turned aside too', () => {
    const wall = { ...roomModelThing('wall_crypt', ''), id: 'w', x: 4, y: 2.5, width: 2 };

    expect(cellsFilledBy(wall)).toEqual(['3,2', '4,2']);
    expect(cellsFilledBy({ ...wall, x: 3.5, y: 3, turn: 90 })).toEqual(['3,2', '3,3']);
  });

  it('sets a model of the room down a cell across, in the way of a walk but not of a look', () => {
    const thing = roomModelThing('sha', '像');

    expect([thing.width, thing.depth, thing.look.height, thing.look.blocksClimb, thing.look.blocksSight]).toEqual([
      1,
      1,
      1,
      true,
      false,
    ]);
  });
});
