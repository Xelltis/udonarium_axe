import { withFieldMaterials } from '@axe/application/tabletop/map-generation/field-materials';
import { DEFAULT_MAP_SETTINGS, fieldPlanOf, fieldShapeOf } from '@axe/application/tabletop/map-generation/map-settings';
import { FIELD_ATMOSPHERES } from '@axe/domain/tabletop/field/field-atmosphere';
import { planField } from '@axe/domain/tabletop/field/field-generator';
import { MapBlock, MapBlocks, MapMaterial } from '@axe/domain/tabletop/map-blocks';

function block(sideId: string, topId: string): MapBlock {
  return {
    kind: 'prop',
    rect: { x: 0, y: 0, w: 1, h: 1 },
    blocksSight: false,
    locked: false,
    rooms: [],
    skin: { side: { kind: 'texture', id: sideId }, top: { kind: 'texture', id: topId } },
    height: 1,
  };
}

function blocksOf(...list: MapBlock[]): MapBlocks {
  return { blocks: list, paint: [], ambiences: [], traps: [], torchRooms: [], torchSpots: [], lights: [] };
}

describe('withFieldMaterials', () => {
  const ground: MapMaterial = { kind: 'texture', id: 'sand' };
  const prop: MapMaterial = { kind: 'texture', id: 'wall_sandstone' };

  it('dresses a post in the material the panel asked for', () => {
    const result = withFieldMaterials(blocksOf(block('wall_timber', 'black_soil')), ground, prop);

    expect(result.blocks[0].skin!.side).toEqual(prop);
  });

  it('leaves a cactus in its own skin', () => {
    const result = withFieldMaterials(blocksOf(block('cactus_skin', 'cactus_skin')), ground, prop);

    expect(result.blocks[0].skin!.side).toEqual({ kind: 'texture', id: 'cactus_skin' });
  });

  it('leaves foliage alone, since it wears a ground texture', () => {
    const result = withFieldMaterials(blocksOf(block('forest', 'forest')), ground, prop);

    expect(result.blocks[0].skin!.side).toEqual({ kind: 'texture', id: 'forest' });
  });

  it('lays the chosen ground wherever the preset has its own, and leaves the fields of a village as they are', () => {
    const { blocks, atmosphere, layout } = planField({ atmosphere: 'village', size: 40, density: 50, seed: 42 });
    const { paint } = withFieldMaterials(blocks, ground, prop);
    const own = blocks.paint.map(({ isOwnGround }) => isOwnGround === true);

    expect(own).toContain(true);
    paint.forEach(({ material }, at) => expect(material).toEqual(own[at] ? ground : blocks.paint[at].material));
    const covered = blocks.paint.filter((_, at) => own[at]).reduce((sum, { rect }) => sum + rect.w * rect.h, 0);
    expect(covered).toBe(layout.ground.filter((band) => atmosphere.bands[band].texture === 'steppe').length);
    expect(withFieldMaterials(blocks, null, null)).toEqual(blocks);
  });

  it('leaves every piece in the skin the preset gave it until a material is chosen', () => {
    const slum = FIELD_ATMOSPHERES.slum;
    const plan = planField({ atmosphere: 'slum', size: 48, density: 100, seed: 42 });
    const result = withFieldMaterials(plan.blocks, ground, null);

    expect(result.blocks).toBe(plan.blocks.blocks);
    const facades = new Set(
      result.blocks.filter((each) => each.thing === 'building').map((each) => (each.skin!.side as { id: string }).id)
    );
    expect(facades).toEqual(new Set(slum.town!.skins.map((skin) => skin.side)));
  });

  it('dresses the buildings of a town in the material asked for, and leaves what stands on their roofs in steel', () => {
    const plan = planField({ atmosphere: 'city', size: 40, density: 100, seed: 42 });
    const glass: MapMaterial = { kind: 'library', identifier: 'glass' };
    const result = withFieldMaterials(plan.blocks, ground, glass);

    for (const block of result.blocks.filter((each) => each.thing === 'building'))
      expect(block.skin!.side).toEqual(glass);
    const units = result.blocks.filter((each) => each.thing === 'roofUnit');
    expect(units.length).toBeGreaterThan(0);
    for (const unit of units) expect(unit.skin!.side).toEqual({ kind: 'texture', id: 'metal_grate' });
  });
});

describe('fieldPlanOf', () => {
  it('leaves the ground a floor was chosen for to be seen, with nothing painted over it', () => {
    const settings = { ...DEFAULT_MAP_SETTINGS, kind: 'field', fieldAtmosphere: 'coast', seed: 42 } as const;
    const shape = fieldShapeOf(settings);
    const painted = (plan: { layout: { relief?: { paint?: Uint8Array } | null } }) =>
      plan.layout.relief!.paint!.reduce((sum, share) => sum + share, 0);

    expect(fieldPlanOf(shape, settings).layout).toBe(shape.layout);
    const chosen = fieldPlanOf(shape, { ...settings, floor: { kind: 'texture', id: 'marble' } });

    expect(painted(chosen)).toBeGreaterThan(0);
    expect(painted(chosen)).toBeLessThan(painted(shape));
    expect(chosen.blocks.paint.some(({ material }) => material?.kind === 'texture' && material.id === 'marble')).toBe(
      true
    );
  });
});
