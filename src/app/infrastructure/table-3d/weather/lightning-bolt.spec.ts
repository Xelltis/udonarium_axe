import { LightningBolt } from '@axe/infrastructure/table-3d/weather/lightning-bolt';
import { SharedNoise, WeatherNodes } from '@axe/infrastructure/table-3d/weather/weather-nodes';
import { Vector3 } from 'three/webgpu';

const BOARD = { x: 0, y: 0, width: 1600, height: 1000 };
const EYE = new Vector3(800, 900, 2400);

describe('a stroke of lightning', () => {
  const nodes = new WeatherNodes(new SharedNoise());
  afterAll(() => nodes.dispose());

  /** The corners of the stretches laid for a strike, seen from a side of the board. */
  function cornersOf(far: Vector3, nth = 1): Vector3[] {
    const bolt = new LightningBolt(nodes, 0);
    bolt.strike({ nth, power: 1 }, EYE, far, BOARD);
    const points = bolt.mesh.geometry.getAttribute('position');
    return Array.from({ length: points.count }, (_, at) => new Vector3().fromBufferAttribute(points, at)).filter(
      (corner) => corner.lengthSq() > 0
    );
  }

  it('stands past the far edge of the board, whichever side it is seen from', () => {
    for (const corner of cornersOf(new Vector3(0, 0, -1))) expect(corner.z).toBeLessThan(0);
    for (const corner of cornersOf(new Vector3(1, 0, 0))) expect(corner.x).toBeGreaterThan(BOARD.width);
  });

  it('comes down from high over the board, another way each time and the same way for one strike', () => {
    const heights = cornersOf(new Vector3(0, 0, -1)).map((corner) => corner.y);
    expect(Math.max(...heights)).toBeGreaterThan(900);
    expect(Math.min(...heights)).toBeLessThan(300);
    expect(cornersOf(new Vector3(0, 0, -1), 1)).toEqual(cornersOf(new Vector3(0, 0, -1), 1));
    expect(cornersOf(new Vector3(0, 0, -1), 2)).not.toEqual(cornersOf(new Vector3(0, 0, -1), 1));
  });

  it('is gone between the strikes', () => {
    const bolt = new LightningBolt(nodes, 0);
    bolt.strike({ nth: 1, power: 0 }, EYE, new Vector3(0, 0, -1), BOARD);
    expect(bolt.mesh.visible).toBe(false);
  });
});
