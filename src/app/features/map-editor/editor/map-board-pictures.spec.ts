import {
  type CellLayer,
  createLayer,
  createScene,
  type FillStyle,
  type FunctionLayer,
  type MapScene,
  type TextLayer,
} from '@axe/domain/map-editor/scene';
import { storeysLaid } from '@axe/domain/map-editor/storeys';
import { FLAT_GROUND } from '@axe/domain/tabletop/ground/ground-surface';
import { MapBoardPictures } from '@axe/features/map-editor/editor/map-board-pictures';

const RED: FillStyle = { type: 'solid', color: '#f00' };

/** A canvas that takes down what is filled on it and the pictures laid on it. */
function canvasOf(width = 0, height = 0) {
  const canvas = { width, height };
  const drawn = { rects: [] as number[][], pictures: [] as unknown[], texts: [] as string[] };
  let matrix = [1, 0, 0, 1, 0, 0];
  const acts: Record<string, unknown> = {
    canvas,
    rect: (...box: number[]) => drawn.rects.push(box),
    fillRect: (...box: number[]) => drawn.rects.push(box),
    fillText: (text: string) => drawn.texts.push(text),
    drawImage: (picture: unknown) => drawn.pictures.push(picture),
    measureText: () => ({ width: 10 }),
    getTransform: () => ({ a: matrix[0], b: matrix[1], c: matrix[2], d: matrix[3], e: matrix[4], f: matrix[5] }),
    setTransform: (...to: number[]) => void (matrix = to),
  };
  const ctx = new Proxy(acts, { get: (_, key: string) => acts[key] ?? (() => {}) });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn };
}

describe('the parts of the map seen from above', () => {
  const kept: ReturnType<typeof canvasOf>[] = [];
  const images = { helpersFor: () => ({ texturePattern: () => null, stampImage: () => null }), tick: () => 0 };
  let pictures: MapBoardPictures;

  beforeEach(() => {
    kept.length = 0;
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => {
      kept.push(canvasOf());
      return kept[kept.length - 1].ctx as never;
    });
    pictures = new MapBoardPictures(images as never);
  });
  afterEach(() => vi.restoreAllMocks());

  const drawnOn = () => kept.reduce((sum, { drawn }) => sum + drawn.rects.length + drawn.texts.length, 0);

  function painted(): { scene: MapScene; floor: CellLayer; trap: FunctionLayer } {
    const scene = createScene(10, 8, 50);
    const [floor, trap] = [createLayer('cell', 'floor') as CellLayer, createLayer('function', 'trap') as FunctionLayer];
    floor.cells['1,1'] = RED;
    trap.cells['2,2'] = true;
    scene.layers = [floor, trap];
    return { scene, floor, trap };
  }

  it('paints the floor and what its cells do again only where the one or the other was changed', () => {
    const { scene, floor, trap } = painted();
    const draw = () => {
      const before = drawnOn();
      const board = canvasOf(500, 400);
      pictures.drawFloor(board.ctx, scene, null);
      return { anew: drawnOn() > before, laid: board.drawn.pictures.length };
    };

    expect(draw()).toEqual({ anew: true, laid: 2 });
    expect(draw()).toEqual({ anew: false, laid: 2 });
    floor.cells['4,4'] = RED;
    expect(draw().anew).toBe(true);
    expect(draw().anew).toBe(false);
    trap.cells['5,5'] = true;
    expect(draw().anew).toBe(true);
    trap.visible = false;
    draw();
    expect(draw()).toEqual({ anew: false, laid: 2 });
  });

  it('leaves out the text that is being written, and shows it again once it is not', () => {
    const scene = createScene(10, 8, 50);
    const layer = createLayer('text', 'names') as TextLayer;
    layer.items = [
      { id: 'one', x: 10, y: 10, text: 'cellar', fontSize: 20, color: '#000', bold: false, italic: false, rotation: 0 },
    ] as unknown as TextLayer['items'];
    scene.layers = [layer];
    const textsWith = (writing: string | null) => {
      const before = kept.flatMap(({ drawn }) => drawn.texts).length;
      pictures.drawFloor(canvasOf(500, 400).ctx, scene, writing);
      return kept.flatMap(({ drawn }) => drawn.texts).length - before;
    };
    expect([textsWith('one'), textsWith(null), textsWith(null)]).toEqual([0, 1, 0]);
  });

  it('draws the storeys under the one in hand once, and again as one of them was worked on', () => {
    const { scene, floor } = painted();
    scene.upper = [{ ...createScene(10, 8, 50), floorAt: 2 }];
    const paint = vi.fn();
    let laid = storeysLaid(scene, FLAT_GROUND);
    const at = (storey: number) => {
      laid = storeysLaid(scene, FLAT_GROUND, laid);
      pictures.drawUnder(canvasOf(500, 400).ctx, laid.slice(0, storey - 1), paint);
    };

    at(2);
    at(2);
    expect(paint).toHaveBeenCalledTimes(1);
    at(1);
    // A cell painted over in another colour leaves the layer the very same.
    floor.cells['1,1'] = { type: 'solid', color: '#00f' };
    at(2);
    expect(paint).toHaveBeenCalledTimes(2);
    floor.visible = false;
    at(2);
    expect(paint).toHaveBeenCalledTimes(3);
  });

  it('draws what stands there again as a thing, a piece or a look comes, and keeps none of it once let go of', () => {
    const paint = vi.fn();
    const [things, guests] = [[], []];
    const board = createScene(10, 8, 50);
    const draw = (standing: object) =>
      pictures.drawStanding(canvasOf(500, 400).ctx, board, { things, guests, looks: [], ...standing }, paint);

    draw({});
    draw({});
    expect(paint).toHaveBeenCalledTimes(1);
    draw({ things: [{}] });
    draw({ looks: [{ kind: 'swamp', color: '', cells: new Set([1]) }] });
    expect(paint).toHaveBeenCalledTimes(3);
    pictures.forget();
    draw({ looks: [{ kind: 'swamp', color: '', cells: new Set([1]) }] });
    expect(paint).toHaveBeenCalledTimes(4);
  });
});
