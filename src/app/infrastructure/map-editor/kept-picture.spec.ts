import { KeptPicture } from '@axe/infrastructure/map-editor/kept-picture';

/** A canvas that takes down the pictures laid on it, and where its drawing stands. */
function canvasOf(width: number, height: number) {
  const laid: unknown[] = [];
  let matrix = { a: 2, b: 0, c: 0, d: 2, e: 5, f: 0 };
  const kept: (typeof matrix)[] = [];
  const canvas = { width, height };
  const ctx = {
    canvas,
    getTransform: () => matrix,
    setTransform: (a: number, b: number, c: number, d: number, e: number, f: number) =>
      void (matrix = { a, b, c, d, e, f }),
    drawImage: (picture: unknown) => laid.push(picture),
    save: () => void kept.push(matrix),
    restore: () => void (matrix = kept.pop()!),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, laid, canvas, matrix: () => matrix };
}

describe('KeptPicture', () => {
  let own: ReturnType<typeof canvasOf>;

  beforeEach(() => {
    own = canvasOf(0, 0);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => own.ctx as never);
  });
  afterEach(() => vi.restoreAllMocks());

  it('is drawn once for as long as nothing it is drawn from changes, and laid down each time', () => {
    const board = canvasOf(300, 200);
    const picture = new KeptPicture();
    const paint = vi.fn();
    const things = [{}];
    const draw = (by: readonly unknown[]) => picture.draw(board.ctx, by, paint);

    draw([things, 1]);
    draw([things, 1]);
    expect(paint).toHaveBeenCalledTimes(1);
    expect(paint).toHaveBeenLastCalledWith(own.ctx);
    expect([own.canvas, own.matrix()]).toEqual([
      { width: 300, height: 200 },
      { a: 2, b: 0, c: 0, d: 2, e: 5, f: 0 },
    ]);

    draw([[...things], 1]);
    expect(paint).toHaveBeenCalledTimes(2);
    board.ctx.setTransform(1, 0, 0, 1, 0, 0);
    draw([things, 1]);
    expect(paint).toHaveBeenCalledTimes(3);
    expect(board.laid).toEqual([own.canvas, own.canvas, own.canvas, own.canvas]);
  });

  it('is drawn on the canvas itself where that is too large to keep another of', () => {
    const board = canvasOf(8000, 8000);
    const paint = vi.fn();
    const picture = new KeptPicture();
    picture.draw(board.ctx, [1], paint);
    picture.draw(board.ctx, [1], paint);

    expect(paint.mock.calls).toEqual([[board.ctx], [board.ctx]]);
    expect(board.laid).toEqual([]);
  });
});
