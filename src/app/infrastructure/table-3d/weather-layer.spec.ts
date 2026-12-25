import { SKY_AMBIENCE_KINDS } from '@axe/domain/effect/ambience/ambience-kind';
import type { Table3dWeather } from '@axe/infrastructure/table-3d/table-3d-port';
import type { WeatherGroundSource } from '@axe/infrastructure/table-3d/weather/weather-ground';
import { WeatherLayer } from '@axe/infrastructure/table-3d/weather-layer';
import { type Material, type Mesh, PerspectiveCamera, PlaneGeometry } from 'three/webgpu';

const BOX = { x: 0, y: 0, width: 1000, height: 800 };

function ground(boardKey = 'flat'): WeatherGroundSource {
  return {
    board: () => new PlaneGeometry(BOX.width, BOX.height).rotateX(-Math.PI / 2),
    boardKey,
    caps: NO_CAPS,
    water: NO_WATER,
    box: BOX,
    gridSize: 50,
  };
}
const NO_CAPS: WeatherGroundSource['caps'] = [];
const NO_WATER = new Float32Array(0);

function weather(change: Partial<Table3dWeather> = {}): Table3dWeather {
  return {
    kind: 'rain',
    density: 0.6,
    ground: 0.5,
    wind: 90,
    tint: { own: '#bcd8f0', chosen: null },
    ceilingPx: 500,
    still: false,
    ...change,
  };
}

/** A camera standing over the middle of the board, looking straight down at it from a height. */
function lookingDown(height: number): PerspectiveCamera {
  const camera = new PerspectiveCamera(50, 1.6, 1, 100_000);
  camera.position.set(500, height, 400);
  camera.lookAt(500, 0, 400);
  camera.updateMatrixWorld(true);
  return camera;
}

describe('the weather over a table drawn on a canvas', () => {
  let layer: WeatherLayer;

  beforeEach(() => {
    layer = new WeatherLayer();
    layer.layOver(ground());
  });

  afterEach(() => layer.dispose());

  /** The meshes laid now, once drawn from a height. */
  function drawn(change: Partial<Table3dWeather>, height = 800): Mesh[] {
    layer.set(weather(change));
    layer.advance(1000, lookingDown(height));
    return [...layer.group.children] as Mesh[];
  }

  it('lets nothing fall until weather is laid, and stops once it is taken away', () => {
    expect(layer.advance(0, lookingDown(800))).toBe(false);
    expect(layer.shown).toBe(0);

    layer.set(weather());
    expect(layer.advance(16, lookingDown(800))).toBe(true);
    expect(layer.shown).toBeGreaterThan(0);

    layer.set(null);
    expect(layer.advance(32, lookingDown(800))).toBe(false);
    expect(layer.shown).toBe(0);
  });

  it('draws every kind of weather offered', () => {
    for (const kind of SKY_AMBIENCE_KINDS) {
      expect(drawn({ kind }).length, kind).toBeGreaterThan(0);
      for (const mesh of drawn({ kind })) {
        expect(mesh.geometry.getAttribute('position'), kind).toBeDefined();
      }
    }
  });

  it('drops as many as fall over the whole board for a camera taking it all in, and fewer for one drawn in close', () => {
    drawn({}, 50_000);
    const whole = layer.shown;
    layer.advance(0, lookingDown(100));

    expect(layer.shown).toBeLessThan(whole / 4);
    expect(layer.shown).toBeGreaterThan(0);
  });

  it('builds nothing again as it is laid thicker, in another colour or with another wind', () => {
    const before = drawn({}).map((mesh) => mesh.material as Material);
    const after = drawn({
      density: 1,
      ground: 0.9,
      wind: 270,
      tint: { own: '#bcd8f0', chosen: '#ff0000' },
    }).map((mesh) => mesh.material as Material);

    expect(after).toEqual(before);
    expect(layer.takeChanged()).toBe(true);
  });

  it('lays nothing on the ground where that is left as it is, and still lets the rain fall', () => {
    const laid = drawn({}).length;
    const bare = drawn({ ground: 0 }).length;

    expect(bare).toBeGreaterThan(0);
    expect(bare).toBeLessThan(laid);
  });

  it('draws less of it, and no splashes, where the table is drawn sparingly', () => {
    const full = drawn({ kind: 'storm' }).length;
    const many = layer.shown;
    layer.setDetail('light');

    expect(drawn({ kind: 'storm' }).length).toBeLessThan(full);
    expect(layer.shown).toBeLessThan(many * 0.55);
    expect(drawn({ kind: 'fog' })).toHaveLength(2);
  });

  it('holds still where nothing may move, with the fog left hanging and no drops in the air', () => {
    layer.set(weather({ kind: 'fog', still: true }));
    expect(layer.advance(16, lookingDown(800))).toBe(false);
    expect(layer.group.children).toHaveLength(5);

    layer.takeChanged();
    layer.advance(5000, lookingDown(800));
    expect(layer.takeChanged()).toBe(false);

    expect(drawn({ kind: 'petals', still: true })).toHaveLength(1);
  });

  it('works the lamps out for what is in the air on a dark table alone', () => {
    const taken: string[] = [];
    const covered = new WeatherLayer((_material, taking) => taken.push(taking));
    covered.layOver(ground());
    covered.set(weather({ kind: 'fog' }));
    expect(new Set(taken.splice(0))).toEqual(new Set(['undimmed']));

    covered.setAmbient(0.2);
    expect(new Set(taken.splice(0))).toEqual(new Set(['unlit']));

    covered.setAmbient(0.1);
    expect(taken).toEqual([]);
    covered.dispose();
  });

  it('is drawn as seldom as water where all of it goes slowly', () => {
    layer.set(weather({ kind: 'fog' }));
    expect(layer.advance(16, lookingDown(800))).toBe('slowly');
  });

  it('flashes with the lightning of a storm alone, and is dark once the storm is over', () => {
    const flashes = (kind: Table3dWeather['kind']) => {
      layer.set(weather({ kind }));
      let most = 0;
      for (let time = 0; time < 10_400; time += 20) {
        layer.advance(time, lookingDown(800));
        most = Math.max(most, layer.flash);
      }
      return most;
    };
    expect(flashes('storm')).toBeGreaterThan(0.3);
    expect(flashes('rain')).toBe(0);
    layer.set(null);
    expect(layer.flash).toBe(0);
  });

  it('lies on the ground again once the ground changes, and only then', () => {
    const shapeOf = (timeMs = 16) => {
      layer.advance(timeMs, lookingDown(800));
      return (layer.group.children as Mesh[]).find((mesh) => !('instanceCount' in mesh.geometry))!.geometry;
    };
    layer.set(weather({ kind: 'snow' }));
    const before = shapeOf();
    layer.layOver(ground());
    expect(shapeOf()).toBe(before);

    layer.layOver(ground('raised'));
    expect(shapeOf(1000)).not.toBe(before);
  });

  it('lays the ground again only once in a while as a block is dragged over it, and does not forget to', () => {
    const count = vi.fn(ground().board);
    const dragged = (step: number) => ({ ...ground(`step ${step}`), board: count });
    layer.set(weather({ kind: 'snow', still: true }));
    for (let step = 0; step < 20; step++) {
      layer.layOver(dragged(step));
      layer.advance(step * 16, lookingDown(800));
    }
    expect(count.mock.calls.length).toBeLessThan(4);

    // Nothing of it moves, so it has to ask for the frame that lays the ground as it was left.
    expect(layer.advance(310, lookingDown(800))).toBe('slowly');
    const laid = count.mock.calls.length;
    expect(layer.advance(600, lookingDown(800))).toBe(false);
    expect(count.mock.calls.length).toBe(laid + 1);
  });

  it('shows nothing while no table is laid', () => {
    drawn({});
    layer.layOver(null);
    expect(layer.group.visible).toBe(false);
    layer.layOver(ground());
    expect(layer.group.visible).toBe(true);
  });
});
