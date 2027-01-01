import { isBundledModel } from '@axe/core/storage/bundled-models';
import { hasBack, isWall } from '@axe/domain/map-editor/thing-catalogue';
import { SHELF_THINGS, shelfOfModel, THING_SHELVES, thingOffShelf } from '@axe/domain/map-editor/thing-shelves';
import { DUNGEON_MODEL_IDS } from '@axe/domain/tabletop/dungeon/dungeon-models';
import { PLACEABLE_MODELS } from '@axe/domain/tabletop/placeable-models';
import { TerrainViewState } from '@axe/domain/tabletop/terrain';
import { parseSlopeSides } from '@axe/domain/tabletop/terrain-slope';

describe('the shelves of the map editor', () => {
  it('keeps every bundled model on one shelf, each once, and leaves no shelf empty or overfull', () => {
    expect(new Set(SHELF_THINGS.map(({ id }) => id)).size).toBe(SHELF_THINGS.length);
    expect(SHELF_THINGS.filter((thing) => thing.kind === 'model' && !thing.worn)).toHaveLength(PLACEABLE_MODELS.length);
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
    ['stone_room_wall', 'houseWall'],
    ['stone_wall_battlement', 'wall'],
    ['stone_tower_round', 'building'],
    ['market_stall_cloth', 'village'],
    ['mount_low', 'rock'],
    ['roof_solar', 'modern'],
    ['prop_car', 'street'],
    ['prop_cartRuts', 'laid'],
    ['prop_sofa', 'home'],
    ['prop_safe', 'storage'],
    ['prop_barrelRack', 'tavern'],
    ['prop_harp', 'tavern'],
    ['prop_catapult', 'war'],
    ['prop_loom', 'village'],
    ['span_ice', 'bridge'],
    ['prop_floorHatch', 'door'],
    ['prop_shuttle', 'space'],
    ['prop_landingPad', 'laid'],
    ['prop_andon', 'light'],
    ['prop_bamboo', 'tree'],
    ['prop_torii', 'wafu'],
    ['prop_grandPiano', 'school'],
    ['shoji_wall', 'houseWall'],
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

  it('hands out a door that is no wall, wearing the picture of its kind where no model is drawn', () => {
    const door = off('door_pressure', { wall: 'held', top: 'held' });
    expect(isWall(door)).toBe(false);
    expect(door).toMatchObject({ width: 1, depth: 0.25, look: { model: 'door_pressure', images: { wall: 'held' } } });
  });

  it('has a pad to be stood on walked into at the height of the floor, and a crate walked round', () => {
    expect(off('prop_transporter').look).toMatchObject({ passage: 'open', blocksClimb: false });
    expect(off('prop_cargoPod').look).toMatchObject({ passage: 'auto', blocksClimb: true });
  });

  it('has a gate gone through at the height of the ground, however tall its beam', () => {
    expect(off('prop_torii').look).toMatchObject({ passage: 'open', blocksClimb: false });
  });

  it('lights what burns or shines as it is set down, and nothing else', () => {
    const lit = ['prop_andon', 'prop_stoneLantern', 'prop_streetLamp', 'lamp_post', 'prop_irori', 'prop_fireplace'];
    for (const id of lit) expect([id, off(id).look.light.enabled]).toEqual([id, true]);
    expect(off('prop_andon').look.light.dimRadius).toBeLessThan(off('prop_streetLamp').look.light.dimRadius);
    for (const id of ['prop_bookshelf', 'prop_zataku', 'plaster_wall']) {
      expect([id, off(id).look.light.enabled]).toEqual([id, false]);
    }
  });

  it('leaves out nothing a generated dungeon is furnished with', () => {
    const held = new Set(SHELF_THINGS.map(({ id }) => id));
    expect(DUNGEON_MODEL_IDS.filter((id) => !held.has(id))).toEqual([]);
  });

  it('hands out old furniture as large as it is new, as low as it is once broken, and with its back to a wall', () => {
    const [shelf, old] = [off('prop_bookshelf'), off('aged_bookshelf')];
    expect([old.width, old.depth, old.look.height]).toEqual([shelf.width, shelf.depth, shelf.look.height]);
    expect([hasBack(old), hasBack(off('aged_treasureChest_open')), hasBack(off('aged_barrel'))]).toEqual([
      true,
      true,
      false,
    ]);
    expect(off('aged_barrel_open').look).toMatchObject({ height: expect.closeTo(0.29, 6), blocksClimb: false });
    expect(off('aged_wardrobe_open').look).toMatchObject({ height: expect.closeTo(1.7, 6), blocksClimb: true });
  });

  it('hands out a flight of stairs to be walked up from the front', () => {
    const { look } = off('stone_stairsUp');
    expect(look).toMatchObject({ height: 1.12, slope: true, mode: TerrainViewState.FLOOR });
    expect(parseSlopeSides(look.slopeSides, look.slopeDirection)).toEqual(['s']);
  });

  it('hands out a lamp lit, drawn as the model every seat has, and in nobody’s way', () => {
    const torch = off('light_torch').look;
    expect(isBundledModel(torch.model)).toBe(true);
    expect(torch).toMatchObject({ passage: 'open', blocksClimb: false, light: { enabled: true, preset: 'torch' } });
  });
});
