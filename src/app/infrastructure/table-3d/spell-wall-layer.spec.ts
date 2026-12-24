import { SPELL_STUFFS, type SpellStuff, type TableWorldSpellWall } from '@axe/domain/tabletop/world/spell-walls';
import { SpellWallLayer } from '@axe/infrastructure/table-3d/spell-wall-layer';
import type { DarknessTaking } from '@axe/infrastructure/table-3d/veil';
import type { Material, Mesh } from 'three/webgpu';

/**
 * The most attributes a point may carry for a graphics card to draw it through WebGPU, which takes eight buffers at
 * least.
 */
const MOST_ATTRIBUTES = 8;

const wallOf = (stuff: SpellStuff, over: Partial<TableWorldSpellWall> = {}): TableWorldSpellWall => ({
  id: stuff,
  stuff,
  shape: {
    is: 'sheet',
    points: [
      { x: 0, y: 10, z: 5 },
      { x: 100, y: 10, z: 5 },
    ],
    thickPx: 20,
    closed: false,
  },
  highPx: 100,
  faint: false,
  ...over,
});

describe('the walls of magic on a table drawn on a canvas', () => {
  let dressed: [Material, DarknessTaking][];
  let layer: SpellWallLayer;

  beforeEach(() => {
    dressed = [];
    layer = new SpellWallLayer((material, taking) => dressed.push([material, taking]));
  });
  afterEach(() => layer.dispose());

  const meshes = () => layer.group.children as Mesh[];

  it('draws a wall of every stuff there is, from no more attributes than a graphics card takes', () => {
    layer.set(
      SPELL_STUFFS.map((stuff) => wallOf(stuff)),
      50,
      true
    );
    expect(layer.shown).toBe(SPELL_STUFFS.length);
    expect(new Set(meshes().map(({ material }) => material)).size).toBe(SPELL_STUFFS.length);
    for (const { geometry } of meshes()) {
      expect(Object.keys(geometry.attributes).length).toBeLessThanOrEqual(MOST_ATTRIBUTES);
    }
    expect(dressed.map(([, taking]) => taking)).toContain('glow');
  });

  it('stands a wall up in the axes of the scene, its height along the second of them', () => {
    layer.set([wallOf('ice')], 50, true);
    const [{ geometry }] = meshes();
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    expect([min.x, min.y, min.z]).toEqual([0, 5, 0]);
    expect([max.x, max.y, max.z]).toEqual([100, 105, 20]);
  });

  it('shares one material between the walls of a stuff, with another for those drawn faintly', () => {
    layer.set(
      [wallOf('flame'), wallOf('flame', { id: 'other' }), wallOf('flame', { id: 'faint', faint: true })],
      50,
      true
    );
    const [one, other, faint] = meshes().map(({ material }) => material as Material);
    expect(other).toBe(one);
    expect(faint).not.toBe(one);
  });

  it('lets nothing be seen through a wall of stone that stands, and through one that would stand', () => {
    layer.set([wallOf('stone'), wallOf('stone', { id: 'faint', faint: true })], 50, true);
    const [solid, faint] = meshes();
    expect([(solid.material as Material).transparent, (faint.material as Material).transparent]).toEqual([false, true]);
    expect(solid.renderOrder).toBeLessThan(faint.renderOrder);
  });

  it('builds a wall again only as it changes, and takes away one that is gone', () => {
    const [fire, ice] = [wallOf('flame'), wallOf('ice')];
    layer.set([fire, ice], 50, true);
    const [first, second] = meshes();
    layer.set([{ ...fire }, wallOf('ice', { highPx: 50 })], 50, true);
    expect(meshes()).toContain(first);
    expect(meshes()).not.toContain(second);
    layer.set([ice], 50, true);
    expect(layer.shown).toBe(1);
    layer.set([], 50, true);
    expect(meshes()).toEqual([]);
  });

  it('moves only while there is something that flickers, things may move, and the table is drawn in full', () => {
    layer.set([wallOf('stone')], 50, true);
    expect(layer.advance(1000)).toBe(false);
    layer.set([wallOf('flame')], 50, true);
    expect(layer.advance(1000)).toBe(true);
    layer.setStanding(false);
    expect(layer.advance(2000)).toBe(false);
    layer.setStanding(true);
    layer.set([wallOf('flame')], 50, false);
    expect(layer.advance(3000)).toBe(false);
  });

  it('asks to be drawn as it changes and as it moves, and not again till then', () => {
    const walls = [wallOf('flame')];
    layer.set(walls, 50, true);
    expect([layer.takeChanged(), layer.takeChanged()]).toEqual([true, false]);
    layer.set(walls, 50, true);
    expect(layer.takeChanged()).toBe(false);
    layer.advance(1000);
    expect(layer.takeChanged()).toBe(true);
  });

  it('colours each band of a wall by its own colour', () => {
    layer.set([wallOf('prism', { bands: ['#ff0000', '#0000ff'] })], 50, true);
    const tint = meshes()[0].geometry.getAttribute('tint');
    const colours = new Set(
      Array.from({ length: tint.count }, (_, nth) => [tint.getX(nth), tint.getY(nth), tint.getZ(nth)].join())
    );
    expect(colours).toEqual(new Set(['1,0,0', '0,0,1']));
  });
});
