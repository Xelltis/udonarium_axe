import { ObjectFactory } from '@axe/core/sync/object-factory';
import { BoardStash } from '@axe/domain/tabletop/board-switch/concealment';
import {
  FloorPicture,
  floorPictureBoxOf,
  floorPictureCellsAtScale,
  floorPictureCellsOf,
  floorPictureLetGoAt,
  floorPictureNameOf,
  floorPictureSizeKeptInProportion,
  hasRoomForFloorPicture,
  hasRoomToBringBackFloorPicture,
  laidFloorPicturesOf,
  MAX_FLOOR_PICTURES,
} from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { GridType } from '@axe/domain/tabletop/grid-type';

describe('FloorPicture', () => {
  let picture: FloorPicture;

  beforeEach(() => {
    picture = FloorPicture.create('地下牢', 'map-picture', 6, 3);
  });

  afterEach(() => picture.destroy());

  it('is made named, laying its picture, its size in cells, wholly opaque, unturned, unlocked and at the bottom', () => {
    expect([picture.name, picture.imageIdentifier, picture.width, picture.height]).toEqual([
      '地下牢',
      'map-picture',
      6,
      3,
    ]);
    expect([picture.opacity, picture.opacityPercent, picture.rotate, picture.isLock, picture.zindex]).toEqual([
      1,
      100,
      0,
      false,
      0,
    ]);
  });

  it('is made by the object factory under its kind', () => {
    const made = ObjectFactory.instance.create('floor-picture');

    expect(made).toBeInstanceOf(FloorPicture);
    made?.destroy();
  });

  it('keeps how opaque it is to the range, and leaves it alone for what is no number', () => {
    picture.opacityPercent = 40;
    expect(picture.opacity).toBe(0.4);

    picture.opacityPercent = 250;
    expect(picture.opacityPercent).toBe(100);

    picture.opacityPercent = -5;
    expect(picture.opacityPercent).toBe(0);

    picture.opacityPercent = Number.NaN;
    expect(picture.opacityPercent).toBe(0);
  });

  it('reads an opacity with no maximum as out of a hundred', () => {
    const opacity = picture.commonDataElement!.getFirstElementByName('opacity')!;
    opacity.value = '';
    opacity.currentValue = 25;

    expect(picture.opacity).toBe(0.25);
  });

  it('reads a size that is no size as one cell', () => {
    for (const written of ['', 0, -2, 'wide']) {
      picture.width = written as never;
      expect(picture.width, String(written)).toBe(1);
    }
  });

  it('changes its picture and its size', () => {
    picture.imageIdentifier = 'other';
    picture.width = 2.5;
    picture.height = 8;

    expect([picture.imageIdentifier, picture.width, picture.height]).toEqual(['other', 2.5, 8]);
  });

  it('lies in the box its corner and its size in cells give, in table pixels', () => {
    picture.location = { name: 'table', x: 100, y: 40 };

    expect(floorPictureBoxOf(picture, 50)).toEqual({ x: 100, y: 40, width: 300, height: 150 });
  });
});

describe('floorPictureCellsOf', () => {
  it('lays the longer side four cells long and the other in proportion', () => {
    expect(floorPictureCellsOf({ width: 1000, height: 500 })).toEqual({ width: 4, height: 2 });
    expect(floorPictureCellsOf({ width: 300, height: 1200 })).toEqual({ width: 1, height: 4 });
  });

  it('lays a picture of no known size square', () => {
    expect(floorPictureCellsOf(null)).toEqual({ width: 4, height: 4 });
    expect(floorPictureCellsOf({ width: 0, height: 300 })).toEqual({ width: 4, height: 4 });
  });
});

describe('floorPictureLetGoAt', () => {
  const square = { gridType: GridType.SQUARE, gridSize: 50 };
  const size = { width: 200, height: 100 };

  it('puts the corner it shows at the top left on the nearest crossing of a square grid', () => {
    expect(floorPictureLetGoAt({ x: 112, y: 38 }, size, 0, square)).toEqual({ x: 100, y: 50 });
    expect(floorPictureLetGoAt({ x: 112, y: 38 }, size, 180, square)).toEqual({ x: 100, y: 50 });
  });

  it('puts the corner it shows on a crossing however a quarter turn lays it', () => {
    const at = floorPictureLetGoAt({ x: 112, y: 38 }, size, 90, square);
    const shownLeft = at.x + size.width / 2 - size.height / 2;
    const shownTop = at.y + size.height / 2 - size.width / 2;

    expect([shownLeft % 50, shownTop % 50]).toEqual([0, 0]);
    expect(floorPictureLetGoAt({ x: 112, y: 38 }, size, -270, square)).toEqual(at);
  });

  it('leaves it where it was let go of turned off the square, on hexes and on no grid', () => {
    const at = { x: 112, y: 38 };

    expect(floorPictureLetGoAt(at, size, 30, square)).toEqual(at);
    expect(floorPictureLetGoAt(at, size, 0, { gridType: GridType.HEX_VERTICAL, gridSize: 50 })).toEqual(at);
    expect(floorPictureLetGoAt(at, size, 0, { gridType: GridType.HEX_HORIZONTAL, gridSize: 50 })).toEqual(at);
    expect(floorPictureLetGoAt(at, size, 0, { gridType: GridType.NONE, gridSize: 50 })).toEqual(at);
  });
});

describe('floorPictureCellsAtScale', () => {
  it('covers as many cells as the picture has pixels to a cell', () => {
    expect(floorPictureCellsAtScale({ width: 1200, height: 600 }, 100)).toEqual({ width: 12, height: 6 });
  });

  it('answers nothing for a picture of no known size or a scale of none', () => {
    expect(floorPictureCellsAtScale(null, 100)).toBeNull();
    expect(floorPictureCellsAtScale({ width: 1200, height: 600 }, 0)).toBeNull();
  });
});

describe('floorPictureSizeKeptInProportion', () => {
  it('lets the other side follow in the proportions of the picture', () => {
    expect(floorPictureSizeKeptInProportion('width', 6, { width: 4, height: 4 }, { width: 300, height: 100 })).toEqual({
      width: 6,
      height: 2,
    });
    expect(floorPictureSizeKeptInProportion('height', 3, { width: 4, height: 4 }, { width: 300, height: 100 })).toEqual(
      {
        width: 9,
        height: 3,
      }
    );
  });

  it('keeps the proportions it lies in where the picture’s size is not known', () => {
    expect(floorPictureSizeKeptInProportion('width', 2, { width: 4, height: 1 }, null)).toEqual({
      width: 2,
      height: 0.5,
    });
  });
});

describe('floorPictureNameOf', () => {
  it('names a picture after its file without the kind the file is of', () => {
    expect(floorPictureNameOf('地下牢.webp')).toBe('地下牢');
    expect(floorPictureNameOf('town.map.PNG')).toBe('town.map');
  });

  it('keeps a name whose last dot starts no kind of file', () => {
    expect(floorPictureNameOf('第1.5層')).toBe('第1.5層');
    expect(floorPictureNameOf('map')).toBe('map');
  });
});

describe('how many pictures a table holds on its floor', () => {
  let table: GameTable;
  let stash: BoardStash;

  beforeEach(() => {
    table = new GameTable();
    table.initialize();
    stash = new BoardStash();
    stash.initialize();
    table.appendChild(stash);
  });

  afterEach(() => table.destroy());

  function holding(laid: number, putAway: number): void {
    for (let count = 0; count < laid; count++) table.appendChild(FloorPicture.create('敷物', 'rug', 1, 1));
    for (let count = 0; count < putAway; count++) stash.appendChild(FloorPicture.create('伏せた敷物', 'rug', 1, 1));
  }

  it('has room for one more while it holds fewer than it may, counting those put out of sight', () => {
    holding(MAX_FLOOR_PICTURES - 2, 1);
    expect(hasRoomForFloorPicture(table)).toBe(true);

    holding(0, 1);
    expect(hasRoomForFloorPicture(table)).toBe(false);
    expect(hasRoomToBringBackFloorPicture(table)).toBe(true);
  });

  it('has room to bring one back while it lays fewer than it may, whatever it holds out of sight', () => {
    holding(MAX_FLOOR_PICTURES, 1);

    expect(hasRoomToBringBackFloorPicture(table)).toBe(false);
    expect(hasRoomForFloorPicture(table)).toBe(false);
  });
});

describe('laidFloorPicturesOf', () => {
  const inOrder = (identifier: string, zindex: number) => ({ identifier, zindex });

  it('lays every picture of a floor holding no more than it may, as it holds them', () => {
    const pictures = Array.from({ length: MAX_FLOOR_PICTURES }, (_, index) => inOrder(`p${index}`, -index));

    expect(laidFloorPicturesOf(pictures)).toBe(pictures);
  });

  it('lays those in front of a floor holding more, kept in the order it holds them', () => {
    const pictures = Array.from({ length: MAX_FLOOR_PICTURES + 2 }, (_, index) => inOrder(`p${index}`, -index));

    const laid = laidFloorPicturesOf(pictures);

    expect(laid).toEqual(pictures.slice(0, MAX_FLOOR_PICTURES));
  });

  it('breaks a tie of order by identifier, as every seat does', () => {
    const pictures = [
      ...Array.from({ length: MAX_FLOOR_PICTURES - 1 }, (_, index) => inOrder(`m${index}`, 5)),
      inOrder('b', 0),
      inOrder('a', 0),
    ];

    expect(laidFloorPicturesOf(pictures).map((picture) => picture.identifier)).not.toContain('a');
    expect(laidFloorPicturesOf(pictures).map((picture) => picture.identifier)).toContain('b');
  });
});
