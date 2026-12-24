import { GROUND_AMBIENCE_KINDS } from '@axe/domain/effect/ambience/ambience-kind';
import { AreaLayer } from '@axe/infrastructure/table-3d/areas/area-layer';
import type { Table3dArea } from '@axe/infrastructure/table-3d/table-3d-port';
import type { WeatherGroundSource } from '@axe/infrastructure/table-3d/weather/weather-ground';
import { type InstancedBufferGeometry, type Mesh, PerspectiveCamera, PlaneGeometry } from 'three/webgpu';

const BOX = { x: 0, y: 0, width: 1000, height: 800 };
const NO_CAPS: WeatherGroundSource['caps'] = [];
const NO_WATER = new Float32Array(0);

function ground(boardKey = 'flat'): WeatherGroundSource {
  return {
    board: () => new PlaneGeometry(BOX.width, BOX.height).rotateX(-Math.PI / 2).translate(500, 0, 400),
    boardKey,
    caps: NO_CAPS,
    water: NO_WATER,
    box: BOX,
    gridSize: 50,
  };
}

function area(change: Partial<Table3dArea> = {}): Table3dArea {
  return {
    identifier: 'marsh',
    kind: 'swamp',
    colour: null,
    density: 0.6,
    left: 100,
    top: 100,
    width: 200,
    height: 150,
    seed: 7,
    ...change,
  };
}

const camera = new PerspectiveCamera(50, 1.6, 1, 100_000);
camera.position.set(500, 800, 400);
camera.lookAt(500, 0, 400);

describe('the areas laid over parts of a table drawn on a canvas', () => {
  let layer: AreaLayer;
  let shadowsMoved: ReturnType<typeof vi.fn<() => void>>;

  beforeEach(() => {
    shadowsMoved = vi.fn();
    layer = new AreaLayer(undefined, { coverLit: () => undefined, shadowsMoved });
    layer.layOver(ground());
  });

  afterEach(() => layer.dispose());

  function meshes(): Mesh[] {
    const found: Mesh[] = [];
    layer.group.traverse((one) => {
      if ((one as Mesh).isMesh) found.push(one as Mesh);
    });
    return found;
  }

  it('draws nothing until an area is laid, and stops once it is taken away', () => {
    expect(layer.advance(0, camera, 800)).toBe(false);

    layer.set([area()], true);
    expect(layer.advance(16, camera, 800)).not.toBe(false);
    expect(layer.shown).toBe(1);
    expect(meshes().length).toBeGreaterThan(0);

    layer.set([], true);
    expect(layer.advance(32, camera, 800)).toBe(false);
    expect(layer.shown).toBe(0);
    expect(meshes()).toEqual([]);
  });

  it('draws every kind of area offered but water, which is drawn as water', () => {
    let at = 0;
    for (const kind of GROUND_AMBIENCE_KINDS) {
      layer.set([area({ kind })], true);
      layer.advance((at += 100), camera, 800);
      if (kind === 'water') {
        expect(layer.shown).toBe(0);
        continue;
      }
      expect(meshes().length, kind).toBeGreaterThan(0);
      for (const mesh of meshes()) {
        const { count } = mesh.geometry.getAttribute('position');
        const things = (mesh.geometry as InstancedBufferGeometry).instanceCount ?? 1;
        expect(count * things, kind).toBeGreaterThan(0);
      }
    }
  });

  it('draws the areas of a kind together, and those of another colour apart', () => {
    layer.set([area(), area({ identifier: 'second', left: 400 })], true);
    layer.advance(0, camera, 800);
    const together = meshes().length;
    expect(layer.shown).toBe(1);

    layer.set([area(), area({ identifier: 'second', left: 400, colour: '#ff0000' })], true);
    layer.advance(100, camera, 800);
    expect(layer.shown).toBe(2);
    expect(meshes()).toHaveLength(together * 2);
  });

  it('keeps what it draws with as an area is moved, laid thicker or made larger', () => {
    layer.set([area()], true);
    layer.advance(0, camera, 800);
    const before = meshes().map((mesh) => mesh.material);

    layer.set([area({ left: 300, density: 1, width: 400 })], true);
    layer.advance(100, camera, 800);

    expect(meshes().map((mesh) => mesh.material)).toEqual(before);
    const xs = [...meshes()[0].geometry.getAttribute('position').array].filter((_, at) => at % 3 === 0);
    expect(Math.min(...xs)).toBeCloseTo(300);
    expect(Math.max(...xs)).toBeCloseTo(700);
  });

  it('lays an area dragged about no more often than the eye can follow, and where it ends up in the end', () => {
    layer.set([area()], true);
    layer.advance(0, camera, 800);
    const laid = () => meshes()[0].geometry;
    const first = laid();

    layer.set([area({ left: 120 })], true);
    layer.advance(16, camera, 800);
    expect(laid()).toBe(first);

    layer.advance(80, camera, 800);
    expect(laid()).not.toBe(first);
  });

  it('stands still once laid where nothing may move', () => {
    layer.set([area()], false);
    layer.advance(0, camera, 800);
    expect(layer.takeChanged()).toBe(true);

    expect(layer.advance(100, camera, 800)).toBe(false);
    expect(layer.takeChanged()).toBe(false);
  });

  it('is drawn as often as the screen is only for what goes fast, and not where that is much at once', () => {
    layer.set([area()], true);
    expect(layer.advance(0, camera, 800)).toBe('slowly');

    layer.set([area({ kind: 'insects' })], true);
    expect(layer.advance(100, camera, 800)).toBe(true);

    layer.set(
      GROUND_AMBIENCE_KINDS.map((kind) => area({ identifier: kind, kind })),
      true
    );
    expect(layer.advance(200, camera, 800)).toBe('slowly');
  });

  it('sets out half as much where the table is drawn sparingly', () => {
    const things = () =>
      meshes().reduce((count, mesh) => count + ((mesh.geometry as InstancedBufferGeometry).instanceCount ?? 0), 0);
    layer.set([area({ kind: 'grass', width: 500, height: 500 })], true);
    layer.advance(0, camera, 800);
    const full = things();

    layer.setDetail('light');
    layer.advance(100, camera, 800);
    expect(things()).toBeLessThan(full * 0.6);
  });

  it('has the shadows drawn again for what throws them as it comes and goes, and for nothing else', () => {
    layer.set([area()], true);
    layer.advance(0, camera, 800);
    expect(shadowsMoved).not.toHaveBeenCalled();

    layer.set([area({ kind: 'mushrooms' })], true);
    layer.advance(100, camera, 800);
    expect(shadowsMoved).toHaveBeenCalledTimes(1);

    layer.set([], true);
    expect(shadowsMoved).toHaveBeenCalledTimes(2);
  });
});
