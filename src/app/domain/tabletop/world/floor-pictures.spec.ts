import { FloorPicture, laidFloorPicturesOf, MAX_FLOOR_PICTURES } from '@axe/domain/tabletop/floor-picture';
import { floorPicturesOf } from '@axe/domain/tabletop/world/floor-pictures';

describe('the pictures laid on a floor, as the scene lays them', () => {
  const made: FloorPicture[] = [];
  const pictureOf = (identifier: string) => (identifier ? `blob:${identifier}` : '');

  function picture(identifier: string, options: Partial<{ zindex: number; image: string }> = {}): FloorPicture {
    const laid = FloorPicture.create(identifier, options.image ?? 'map', 4, 2, identifier);
    laid.location = { name: 'table', x: 100, y: 50 };
    laid.zindex = options.zindex ?? 0;
    made.push(laid);
    return laid;
  }

  afterEach(() => {
    for (const laid of made.splice(0)) laid.destroy();
  });

  it('lays each by its middle, its size before it is turned and its turn, in table pixels', () => {
    const laid = picture('a');
    laid.rotate = 30;
    laid.opacityPercent = 50;

    expect(floorPicturesOf([laid], 50, pictureOf)).toEqual([
      { id: 'a', pictureUrl: 'blob:map', x: 200, y: 100, widthPx: 200, depthPx: 100, rotateDeg: 30, opacity: 0.5 },
    ]);
  });

  it('lays one this seat holds where it is held, ahead of where it says it lies', () => {
    const held = picture('held');
    const still = picture('still');

    const laid = floorPicturesOf([held, still], 50, pictureOf, (each) => (each === held ? { x: 300, y: 0 } : null));

    expect(laid.map((each) => [each.id, each.x, each.y])).toEqual([
      ['held', 400, 50],
      ['still', 200, 100],
    ]);
  });

  it('lays them back to front by their order, those of one order by their identifiers, whatever order the room holds them in', () => {
    const laid = [picture('c', { zindex: 1 }), picture('b', { zindex: 1 }), picture('a', { zindex: 2 }), picture('d')];

    const order = (pictures: FloorPicture[]) => floorPicturesOf(pictures, 50, pictureOf).map((each) => each.id);

    expect(order(laid)).toEqual(['d', 'b', 'c', 'a']);
    expect(order([...laid].reverse())).toEqual(['d', 'b', 'c', 'a']);
  });

  it('leaves out one off the table, one with no picture to show and one seen wholly through', () => {
    const away = picture('away');
    away.location = { name: 'graveyard', x: 0, y: 0 };
    const blank = picture('blank', { image: '' });
    const clear = picture('clear');
    clear.opacityPercent = 0;
    const shown = picture('shown');

    expect(floorPicturesOf([away, blank, clear, shown], 50, pictureOf).map((each) => each.id)).toEqual(['shown']);
  });

  it('lays those of a floor holding more than it may that the table lays, those in front', () => {
    const laid = Array.from({ length: MAX_FLOOR_PICTURES + 2 }, (_, index) =>
      picture(`p${String(index).padStart(3, '0')}`, { zindex: index })
    );

    const drawn = floorPicturesOf(laidFloorPicturesOf(laid), 50, pictureOf);

    expect(drawn).toHaveLength(MAX_FLOOR_PICTURES);
    expect(drawn[0].id).toBe('p002');
    expect(drawn[drawn.length - 1].id).toBe(`p${String(MAX_FLOOR_PICTURES + 1).padStart(3, '0')}`);
  });
});
