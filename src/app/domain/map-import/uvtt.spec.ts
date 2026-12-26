import { readUvtt, uvttColorOf } from '@axe/domain/map-import/uvtt';

const FILE = {
  format: 0.3,
  resolution: { map_origin: { x: 1, y: 2 }, map_size: { x: 10, y: 8 }, pixels_per_grid: 70 },
  line_of_sight: [
    [
      { x: 1, y: 2 },
      { x: 4, y: 2 },
      { x: 4, y: 5 },
    ],
  ],
  portals: [
    {
      position: { x: 5, y: 2 },
      bounds: [
        { x: 4.5, y: 2 },
        { x: 5.5, y: 2 },
      ],
      rotation: 0,
      closed: true,
    },
    {
      position: { x: 8, y: 2 },
      bounds: [
        { x: 7.5, y: 2 },
        { x: 8.5, y: 2 },
      ],
      rotation: 0,
      closed: false,
    },
  ],
  lights: [{ position: { x: 3, y: 4 }, range: 6, intensity: 1, color: 'ffeccd8b', shadows: true }],
  image: 'UklGRg==',
};

const read = (over: object) => readUvtt(JSON.stringify({ ...FILE, ...over }));

describe('readUvtt', () => {
  it('reads the size, the walls, the doors and the lights, in squares from the corner of the map', () => {
    const map = readUvtt(JSON.stringify(FILE))!;

    expect([map.cols, map.rows, map.pixelsPerSquare, map.picture, map.skipped]).toEqual([10, 8, 70, 'UklGRg==', 0]);
    expect(map.walls).toEqual([
      { from: { x: 0, y: 0 }, to: { x: 3, y: 0 } },
      { from: { x: 3, y: 0 }, to: { x: 3, y: 3 } },
    ]);
    expect(map.doors.map(({ from, to, isOpen }) => [from.x, to.x, isOpen])).toEqual([
      [3.5, 4.5, false],
      [6.5, 7.5, true],
    ]);
    expect(map.lights).toEqual([{ at: { x: 2, y: 2 }, range: 6, color: '#eccd8b' }]);
  });

  it('tells the things that stand on the map from its walls, and is content without either', () => {
    const map = read({ line_of_sight: undefined, objects_line_of_sight: FILE.line_of_sight })!;

    expect([map.walls.length, map.things.length]).toEqual([0, 2]);
  });

  it('leaves out what it cannot read, and counts it', () => {
    const map = read({
      line_of_sight: [
        [{ x: 1, y: 2 }],
        [
          { x: 1, y: 2 },
          { x: 'far', y: 2 },
        ],
        [
          { x: 3, y: 3 },
          { x: 3, y: 3 },
        ],
      ],
      portals: [{ bounds: [] }],
      lights: [{ position: { x: 1, y: 1 }, range: 0 }, 'lamp'],
    })!;

    expect([map.walls, map.doors, map.lights, map.skipped]).toEqual([[], [], [], 6]);
  });

  it('draws what stands on a map a little off whole squares out with its picture', () => {
    const map = read({ resolution: { map_size: { x: 9.5, y: 8 }, pixels_per_grid: 70 } })!;

    expect(map.cols).toBe(10);
    expect(map.walls[0].to.x).toBeCloseTo((4 * 10) / 9.5);
  });

  it('reads a map written without a picture', () => {
    expect([read({ image: '' })!.picture, read({ image: undefined })!.picture]).toEqual(['', '']);
  });

  it('answers null for a file without a size that makes sense, and for no file of this kind', () => {
    expect(read({ resolution: { map_size: { x: 0, y: 8 } } })).toBeNull();
    expect(read({ resolution: { map_size: { x: 100000, y: 8 } } })).toBeNull();
    expect(readUvtt('[]')).toBeNull();
    expect(readUvtt('not json')).toBeNull();
  });
});

describe('uvttColorOf', () => {
  it('finds the opacity at either end, and takes it for the first two letters where that is not told', () => {
    expect(uvttColorOf('ffeccd8b')).toBe('#eccd8b');
    expect(uvttColorOf('eccd8bff')).toBe('#eccd8b');
    expect(uvttColorOf('80eccd8b')).toBe('#eccd8b');
    expect(uvttColorOf('#ECCD8B')).toBe('#eccd8b');
    expect(uvttColorOf('ffRGBA(0.250, 0.500, 0.750, 0.500)')).toBe('#4080bf');
    expect(uvttColorOf('RGBA(250, 128, 0, 255)')).toBeNull();
    expect(uvttColorOf('white')).toBeNull();
    expect(uvttColorOf(undefined)).toBeNull();
  });
});
