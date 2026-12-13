import { FirstPersonScreen } from '@axe/features/first-person/first-person-screen';
import { describe, expect, it } from 'vitest';

const WIDTH = 800;
const HEIGHT = 600;

describe('FirstPersonScreen', () => {
  function screenAt(scale: number, pitch = 0): FirstPersonScreen {
    const screen = new FirstPersonScreen();
    screen.show({
      camera: { x: 100, y: 200, z: 40, yaw: 90, pitch },
      focalPx: 400,
      widthPx: WIDTH,
      heightPx: HEIGHT,
      scale,
    });
    return screen;
  }

  it('casts no line of sight before the view has an eye', () => {
    expect(new FirstPersonScreen().rayAt(WIDTH / 2, HEIGHT / 2)).toBeNull();
  });

  for (const scale of [1, 2.5]) {
    it(`runs the line through the middle of the view from the eye the way it looks, at a scale of ${scale}`, () => {
      const ray = screenAt(scale).rayAt(WIDTH / 2, HEIGHT / 2)!;
      const eye = {
        x: ray.origin.x + ray.direction.x * ray.from!,
        y: ray.origin.y + ray.direction.y * ray.from!,
        z: ray.origin.z + ray.direction.z * ray.from!,
      };

      expect(eye.x).toBeCloseTo(100, 6);
      expect(eye.y).toBeCloseTo(200, 6);
      expect(eye.z).toBeCloseTo(40, 6);
      expect(ray.direction.x).toBeCloseTo(1, 6);
      expect(ray.direction.y).toBeCloseTo(0, 6);
      expect(ray.direction.z).toBeCloseTo(0, 6);
    });
  }

  it('runs the line through a point below the middle down to the floor as far off as the view draws it', () => {
    const ray = screenAt(1).rayAt(WIDTH / 2, HEIGHT / 2 + 100)!;
    const along = -ray.origin.z / ray.direction.z;
    const floor = { x: ray.origin.x + ray.direction.x * along, y: ray.origin.y + ray.direction.y * along };

    expect(floor.x).toBeCloseTo(100 + (40 * 400) / 100, 6);
    expect(floor.y).toBeCloseTo(200, 6);
  });

  it('runs the line through the middle of a view tipped down onto the floor ahead', () => {
    const ray = screenAt(1, -45).rayAt(WIDTH / 2, HEIGHT / 2)!;

    expect(ray.direction.x).toBeCloseTo(Math.SQRT1_2, 6);
    expect(ray.direction.z).toBeCloseTo(-Math.SQRT1_2, 6);
  });
});
