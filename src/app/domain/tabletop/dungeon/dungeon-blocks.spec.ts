import type { Side } from '@axe/domain/tabletop/cell-steps';
import { atmosphereById } from '@axe/domain/tabletop/dungeon/dungeon-atmosphere';
import { type DungeonBlockOptions, layoutToBlocks } from '@axe/domain/tabletop/dungeon/dungeon-blocks';
import { generateDungeon } from '@axe/domain/tabletop/dungeon/dungeon-generator';
import { cellAt, DungeonCell } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { GridType } from '@axe/domain/tabletop/grid-type';
import type { MapBlock } from '@axe/domain/tabletop/map-blocks';

describe('building a place of halls', () => {
  const cathedral = atmosphereById('cathedral');
  const layout = generateDungeon({ atmosphere: 'cathedral', roomCount: 14, seed: 6 });
  const build = (options: Partial<DungeonBlockOptions> = {}) =>
    layoutToBlocks(layout, cathedral, { placeDoors: true, placeStairs: true, models: true, ...options });
  const ofKind = (blocks: MapBlock[], kind: MapBlock['kind']) => blocks.filter((block) => block.kind === kind);

  it('builds its walls, its arches and its doors out of its kit', () => {
    const { blocks } = build();

    expect(ofKind(blocks, 'wall').every((block) => block.model === 'wall_cathedral')).toBe(true);
    expect(ofKind(blocks, 'door').every((block) => block.model === 'wall_cathedral')).toBe(true);
    expect(ofKind(blocks, 'door').every((block) => block.modelTurn === undefined)).toBe(true);
    expect(blocks.filter((block) => block.look === 'arch')).toHaveLength(layout.arches!.length);
  });

  it('hangs an arch over the floor it spans, up to the top of the walls and in nobody’s way', () => {
    for (const arch of build().blocks.filter((block) => block.look === 'arch')) {
      expect(cellAt(layout, arch.rect.x, arch.rect.y)).toBe(DungeonCell.Corridor);
      expect(arch).toMatchObject({ kind: 'prop', floorOnly: true, upToWalls: true, blocksSight: false });
      expect(arch.altitude).toBeGreaterThanOrEqual(1);
    }
  });

  it('builds each look of its stone by itself, seen past where there is nothing but bars or glass', () => {
    const walls = ofKind(build().blocks, 'wall');
    const looks = new Set(layout.stones!.map((stone) => stone.look));
    expect([...looks]).toEqual(expect.arrayContaining(['pier', 'stump', 'grate', 'window', 'ruin']));

    for (const look of looks) {
      const cells = walls.filter((wall) => wall.look === look).reduce((sum, { rect }) => sum + rect.w * rect.h, 0);
      expect(cells).toBe(layout.stones!.filter((stone) => stone.look === look).length);
    }
    for (const wall of walls.filter(({ look }) => look === 'grate' || look === 'window' || look === 'ruin')) {
      expect(wall.blocksSight).toBe(false);
    }
    const piers = walls.filter((wall) => wall.look === 'pier');
    expect(piers.length).toBeGreaterThan(0);
    for (const pier of piers) expect(pier).toMatchObject({ footprint: { w: 0.5, d: 0.5 }, blocksSight: true });
  });

  it('builds a pier that broke off half as high as the walls, seen over, of its kit or of blocks', () => {
    for (const options of [{}, { models: false }]) {
      const stumps = ofKind(build(options).blocks, 'wall').filter((wall) => wall.thing === 'stump');

      expect(stumps).toHaveLength(layout.stones!.filter((stone) => stone.look === 'stump').length);
      expect(stumps.length).toBeGreaterThan(0);
      for (const stump of stumps) {
        expect(stump).toMatchObject({ footprint: { w: 0.5, d: 0.5 }, blocksSight: false, wallShare: 0.5 });
        expect(stump.height).toBeUndefined();
      }
    }
  });

  it('builds nothing past its outer walls, and paints the ground under them, the dark past them worked out', () => {
    const { blocks, paint, wallGround } = build();
    for (const { rect } of ofKind(blocks, 'wall')) {
      for (let y = rect.y; y < rect.y + rect.h; y++) {
        for (let x = rect.x; x < rect.x + rect.w; x++) expect(layout.outside![y * layout.width + x]).toBe(0);
      }
    }

    const painted = new Set<string>();
    for (const { rect } of paint) {
      for (let y = rect.y; y < rect.y + rect.h; y++)
        for (let x = rect.x; x < rect.x + rect.w; x++) {
          expect(painted).not.toContain(`${x},${y}`);
          painted.add(`${x},${y}`);
        }
    }
    expect(painted.size).toBe(layout.cells.length - layout.outside!.reduce((sum, value) => sum + value, 0));
    expect(wallGround!.past.length).toBeGreaterThan(0);
    expect(wallGround!.feet.length).toBeGreaterThan(0);
  });

  it('paves the halls and the deepest room in a pattern, unless a floor was chosen for the whole place', () => {
    const patterned = build().paint.filter(
      (patch) => patch.material?.kind === 'texture' && patch.material.id === 'flagstone_inlaid'
    );
    const hall = layout.rooms.find((room) => room.role === 'hall')!;

    expect(
      patterned.some(
        ({ rect }) => hall.x >= rect.x && hall.y >= rect.y && hall.x < rect.x + rect.w && hall.y < rect.y + rect.h
      )
    ).toBe(true);
    expect(build({ floorChosen: true }).paint.every((patch) => patch.material === undefined)).toBe(true);
  });

  it('builds blocks instead where no models are drawn or a wall was chosen, low where its walls are seen through', () => {
    for (const options of [{ models: false }, { wallChosen: true }]) {
      const { blocks, wallGround } = build(options);
      const walls = ofKind(blocks, 'wall');

      expect(walls.some((wall) => wall.model || wall.look)).toBe(false);
      expect(blocks.some((block) => block.thing === 'arch')).toBe(false);
      expect(wallGround).toBeUndefined();
      expect(walls.filter((wall) => wall.thing === 'grate').every((wall) => wall.height! < 1)).toBe(true);
      expect(walls.filter((wall) => wall.thing === 'pier').every((wall) => wall.footprint!.w === 0.5)).toBe(true);
    }
  });

  it('hangs the door that was chosen in a wall of the kit', () => {
    const doors = ofKind(build({ door: 'door_wood' }).blocks, 'door');

    expect(doors.length).toBeGreaterThan(0);
    expect(doors.some((door) => door.model === 'wall_cathedral')).toBe(false);
  });

  it('joins its walls on hexes too, with doors of their own and no arches, whose spans run along no line of hexes', () => {
    const { blocks, wallGround } = build({ gridType: GridType.HEX_VERTICAL, mergeSpan: 1 });

    expect(ofKind(blocks, 'wall').every((block) => block.model === 'wall_cathedral')).toBe(true);
    expect(ofKind(blocks, 'door').some((block) => block.model === 'wall_cathedral')).toBe(false);
    expect(blocks.some((block) => block.look === 'arch')).toBe(false);
    expect(wallGround!.past.length).toBeGreaterThan(0);
    expect(wallGround!.feet.length).toBeGreaterThan(0);
  });

  it('stands the stair up as steps run down into the room, and the stair down as a well in the floor', () => {
    const { blocks } = build();
    const [up, down] = [ofKind(blocks, 'stairUp')[0], ofKind(blocks, 'stairDown')[0]];

    expect(up).toMatchObject({ model: 'stone_stairsUp', slopeTo: layout.stairsFrom!.up, height: 1.12 });
    expect(up.modelTurn ?? 0).toBe({ s: 0, w: 90, n: 180, e: 270 }[layout.stairsFrom!.up!]);
    expect(down).toMatchObject({ model: 'stone_stairsDown', slopeTo: layout.stairsFrom!.down, height: 0.2 });
    for (const stair of ofKind(build({ models: false }).blocks, 'stairUp')) {
      expect([stair.model, stair.height, stair.slopeTo]).toEqual([undefined, undefined, undefined]);
    }
  });

  it('turns the steps the way they are climbed, whichever wall they stand against', () => {
    for (const [from, turn] of Object.entries({ s: undefined, w: 90, n: 180, e: 270 })) {
      const turned = { ...layout, stairsFrom: { up: from as Side, down: from as Side } };
      const { blocks } = layoutToBlocks(turned, cathedral, { placeDoors: true, placeStairs: true, models: true });
      for (const kind of ['stairUp', 'stairDown'] as const) {
        const [stair] = ofKind(blocks, kind);
        expect([stair.slopeTo, stair.modelTurn], kind).toEqual([from, turn]);
      }
    }
  });

  it('burns no light on the steps', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const floor = generateDungeon({ atmosphere: 'cathedral', roomCount: 8, seed });
      const { lights } = layoutToBlocks(floor, cathedral, { placeDoors: true, placeStairs: true, models: true });
      for (const { x, y } of [floor.entrance, floor.exit]) {
        expect(
          lights.some((light) => light.x === x && light.y === y),
          `${seed}`
        ).toBe(false);
      }
    }
  });

  it('stands its furniture as old, dark models, and the furniture of a place not so old as it was made', () => {
    const chest = { piece: 'treasureChest', x: 3, y: 3, w: 1, h: 1, spin: 0 } as const;
    const modelsIn = (atmosphere: typeof cathedral) =>
      layoutToBlocks({ ...layout, furnishings: [chest] }, atmosphere, {
        placeDoors: false,
        placeStairs: false,
        models: true,
      }).blocks.flatMap((block) => (block.model?.endsWith('_treasureChest') ? [block.model] : []));

    expect(modelsIn(cathedral)).toEqual(['aged_treasureChest']);
    expect(modelsIn({ ...cathedral, aged: undefined })).toEqual(['prop_treasureChest']);
  });
});
