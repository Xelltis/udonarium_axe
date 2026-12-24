import type { TableWorldCap } from '@axe/domain/tabletop/world/table-world';
import {
  weatherGroundGeometry,
  type WeatherGroundSource,
  weatherHeightsOf,
} from '@axe/infrastructure/table-3d/weather/weather-ground';
import { PlaneGeometry } from 'three/webgpu';

const BOX = { x: 0, y: 0, width: 200, height: 100 };

function flatBoard(): PlaneGeometry {
  const plane = new PlaneGeometry(BOX.width, BOX.height);
  plane.rotateX(-Math.PI / 2);
  plane.translate(BOX.width / 2, 0, BOX.height / 2);
  return plane;
}

/** A top over a square of the board, a cell across from a corner. */
function top(x: number, y: number, zPx: number, more: Partial<TableWorldCap> = {}): TableWorldCap {
  const outline = [
    { x, y },
    { x: x + 50, y },
    { x: x + 50, y: y + 50 },
    { x, y: y + 50 },
  ];
  return { id: 'block:top', outline, zPx, facing: 'up', pictureUrl: '', tilePx: 0, glass: false, ...more };
}

function lying(caps: readonly TableWorldCap[], water: number[] = []): WeatherGroundSource {
  return { board: flatBoard, boardKey: 'flat', caps, water: Float32Array.from(water), box: BOX, gridSize: 50 };
}

/** How high the ground stands at a point, and whether that is water. */
function heightAt(source: WeatherGroundSource, x: number, y: number): [height: number, water: boolean] {
  const { heights, across, stepPx } = weatherHeightsOf(weatherGroundGeometry(source), source);
  const sample = Math.floor(y / stepPx) * across + Math.floor(x / stepPx);
  return [Math.round(heights[sample * 4]) + 0, heights[sample * 4 + 1] === 1];
}

describe('the ground weather lies on', () => {
  it('lies on the board and on the tops of the blocks, and lands as high as they stand', () => {
    const source = lying([top(50, 0, 80)]);

    expect(heightAt(source, 75, 25)).toEqual([80, false]);
    expect(heightAt(source, 25, 25)).toEqual([0, false]);
    expect(heightAt(source, 75, 75)).toEqual([0, false]);
  });

  it('follows a slope from its foot to its top', () => {
    const source = lying([top(0, 0, 0, { heights: [0, 50, 50, 0] })]);

    expect(heightAt(source, 6, 25)[0]).toBeLessThan(10);
    expect(heightAt(source, 44, 25)[0]).toBeGreaterThan(40);
  });

  it('lies on the highest of what stands over a point', () => {
    expect(heightAt(lying([top(50, 0, 30), top(50, 0, 90), top(50, 0, 60)]), 75, 25)[0]).toBe(90);
  });

  it('lies on nothing seen through, painted or put out of sight, nor under a block', () => {
    for (const more of [{ glass: true }, { colour: '#202020' }, { faint: true }, { facing: 'down' as const }]) {
      expect(heightAt(lying([top(50, 0, 80, more)]), 75, 25), JSON.stringify(more)).toEqual([0, false]);
    }
  });

  it('lands on water where that stands over the ground, and not on water under a block', () => {
    const pond = [0, 0, 25, 200, 0, 25, 0, 200, 25];

    expect(heightAt(lying([], pond), 25, 25)).toEqual([25, true]);
    expect(heightAt(lying([top(0, 0, 80)], pond), 25, 25)).toEqual([80, false]);
  });

  it('keeps a great board to a picture the graphics card takes', () => {
    const box = { x: 0, y: 0, width: 20_000, height: 10_000 };
    const source = { ...lying([]), box };
    const { across, down } = weatherHeightsOf(weatherGroundGeometry(source), source);

    expect(across).toBeLessThanOrEqual(512);
    expect(down).toBeLessThanOrEqual(512);
  });
});
