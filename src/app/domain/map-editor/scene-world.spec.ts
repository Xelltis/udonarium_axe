import { levelledTo, treadsOfCells } from '@axe/domain/map-editor/ground-shapes';
import { keepRelief } from '@axe/domain/map-editor/relief';
import {
  createLayer,
  createScene,
  type FunctionLayer,
  type MapScene,
  type ReliefLayer,
} from '@axe/domain/map-editor/scene';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { sceneGroundOf, sceneWorldOf, type SceneWorldSources } from '@axe/domain/map-editor/scene-world';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';
import { DoorStyle } from '@axe/domain/tabletop/terrain';

const TERRACE = { height: 2, face: 'rock', digs: false } as const;
const SOURCES: SceneWorldSources = {
  floorUrl: 'blob:floor',
  pictureOf: (identifier) => `blob:${identifier}`,
  modelUrlOf: (model) => (model === 'to come' ? '' : `blob:${model}`),
  isJoined: (url) => url.includes('wall'),
};

function thing(id: string, x: number, y: number, model = 'tree_oak'): SceneThing {
  const made = bundledThing(placeableModelOf('tree_oak')!, id);
  return { ...made, id, x, y, width: 1, depth: 1, look: { ...made.look, model } };
}

function drawn(over: Partial<MapScene>, held: SceneThing | null = null) {
  const scene = { ...createScene(20, 15, 50), ...over };
  return sceneWorldOf(scene, held, sceneGroundOf(scene), SOURCES);
}

describe('sceneWorldOf()', () => {
  it('lays the board as large as the map, wearing the floor painted for it', () => {
    const { board } = drawn({});

    expect(board).toMatchObject({
      widthPx: 1000,
      depthPx: 750,
      gridSize: 50,
      pictureUrl: 'blob:floor',
      groundSurface: FLAT_GROUND,
    });
  });

  it('stands each thing where it is, as its model, or by its faces where it is drawn as none', () => {
    const block = thing('block', 3.5, 2.5, '');
    const images = { ...block.look.images, wall: 'stone', floor: 'moss' };

    const world = drawn({ things: [thing('oak', 4, 6), { ...block, look: { ...block.look, images } }] });

    expect(world.models.map(({ owner, url, foot }) => [owner, url, foot.x, foot.y])).toEqual([
      ['oak', 'blob:tree_oak', 200, 300],
    ]);
    expect(world.caps.some(({ pictureUrl }) => pictureUrl === 'blob:moss')).toBe(true);
    expect(world.walls.length).toBe(4);
  });

  it('has the very faces it had of a block nothing was done to, and new ones of one that was or lies on ground that was', () => {
    const block = (id: string, x: number, picture = 'stone') => {
      const made = thing(id, x, 2.5, '');
      return { ...made, look: { ...made.look, images: { ...made.look.images, wall: picture, floor: picture } } };
    };
    const [one, other, sheet] = [block('one', 3.5), block('other', 7.5), block('sheet', 9.5)];
    const lying = { ...sheet, look: { ...sheet.look, height: 0 } };
    const facesOf = (world: ReturnType<typeof drawn>, owner: string) =>
      [...world.walls, ...world.caps].filter(({ id }) => id.startsWith(`${owner}:`));
    const before = drawn({ things: [one, other, lying] });
    expect(facesOf(before, 'sheet')).toHaveLength(1);

    const after = drawn({ things: [one, { ...other, x: 8.5 }, lying] });
    expect(facesOf(after, 'one').every((face, at) => face === facesOf(before, 'one')[at])).toBe(true);
    expect(facesOf(after, 'other')[0]).not.toEqual(facesOf(before, 'other')[0]);

    // The picture it wears has come, or is another by now.
    const scene = { ...createScene(20, 15, 50), things: [one] };
    const worn = sceneWorldOf(scene, null, sceneGroundOf(scene), { ...SOURCES, pictureOf: () => 'blob:new' });
    expect(worn.walls.every(({ pictureUrl }) => pictureUrl === 'blob:new')).toBe(true);
    const relief = createLayer('relief', 'ground') as ReliefLayer;
    keepRelief(
      relief,
      levelledTo([], FLAT_GROUND, treadsOfCells(new Set([2 * 20 + 3]), cellGridOf(20, 15, 50, 0)), TERRACE)
    );
    const lifted = drawn({ layers: [relief], things: [one] });
    expect(Math.min(...lifted.walls.map(({ basePx }) => basePx))).toBe(100);
  });

  it('has the very models it had while a hand is at what is drawn as none, and new ones as a wall comes beside one', () => {
    const [one, two] = [thing('a', 2.5, 2.5, 'wall_crypt'), thing('b', 3.5, 2.5, 'wall_crypt')];
    const oak = thing('oak', 9, 9);
    const before = drawn({ things: [one, two, oak] });
    expect(drawn({ things: [one, two, oak, thing('box', 6.5, 6.5, '')] }).models).toBe(before.models);

    const joined = drawn({ things: [one, two, oak, thing('c', 4.5, 2.5, 'wall_crypt')] }).models;
    const same = joined.filter((model) => before.models.includes(model)).map(({ owner }) => owner);
    expect(joined.find(({ owner }) => owner === 'b')!.joins![0].arms).toHaveLength(2);
    expect(same).toContain('oak');
    expect(same).not.toContain('b');
  });

  it('joins walls to the walls beside them, and stands nothing in for a model still to come', () => {
    const world = drawn({
      things: [thing('a', 2.5, 2.5, 'wall_crypt'), thing('b', 3.5, 2.5, 'wall_crypt'), thing('c', 9, 9, 'to come')],
    });

    expect(world.models.map(({ owner, joins }) => [owner, joins?.[0].arms.length])).toEqual([
      ['a', 1],
      ['b', 1],
    ]);
    expect([world.walls.length, world.caps.length]).toEqual([0, 0]);
  });

  it('runs walls up to a door in them however it is drawn, and to no lid in the floor beside them', () => {
    const wall = thing('a', 2.5, 2.5, 'wall_crypt');
    const door = (model: string, height = 2): SceneThing => {
      const block = thing('door', 3.5, 2.5, model);
      return { ...block, depth: 0.25, look: { ...block.look, doorStyle: DoorStyle.SLIDE, height } };
    };
    const armsBeside = (beside: SceneThing) => {
      const { models } = drawn({ things: [wall, beside] });
      return models.find(({ owner }) => owner === 'a')!.joins?.[0].arms.map(({ deg }) => deg);
    };

    for (const model of ['door_bulkhead', 'wall_crypt', 'to come', '']) expect(armsBeside(door(model))).toEqual([0]);
    expect(armsBeside(door('prop_floorHatch', 0.16))).toBeUndefined();
  });

  it('draws what is held faint, and what a brush painted to stand on the map as well', () => {
    const walls = createLayer('function', '壁') as FunctionLayer;
    walls.role = 'terrain';
    walls.cells = { '5,5': true };
    walls.spec = { ...walls.spec, terrain: { ...walls.spec.terrain, model: 'wall_crypt', height: 2 } };

    const world = drawn({ layers: [walls] }, thing('hand', 8, 8));

    expect(world.models.map(({ owner, opacity }) => [owner, opacity ?? 1])).toEqual([
      ['painted-0', 1],
      ['hand', 0.8],
    ]);
  });
});
