import type { ReplayBoardPiece, ReplayBoardScene } from '@axe/domain/replay/replay-board-view';
import type { ReplayBoardSegment, ReplayMotion } from '@axe/domain/replay/video/replay-video-timeline';
import { PictureEffectPainter } from '@axe/infrastructure/replay/picture-effect-painter';
import type { ReplayFrameAssets } from '@axe/infrastructure/replay/replay-canvas';
import type { LayerFactory } from '@axe/infrastructure/replay/replay-darkness-painter';
import { paintReplayBoard, type ReplayBoardPaint } from '@axe/infrastructure/replay/video/replay-board-painter';
import { image, recorder } from '@axe/testing/canvas-recorder';

function piece(identifier: string, overrides: Partial<ReplayBoardPiece> = {}): ReplayBoardPiece {
  return {
    identifier,
    aliasName: 'character',
    x: 100,
    y: 100,
    z: 0,
    size: 1,
    rotate: 0,
    name: '',
    imageIdentifier: '',
    shape: 'figure',
    width: 1,
    height: 1,
    showsName: true,
    isConcealed: false,
    color: '',
    title: '',
    text: '',
    formatted: false,
    words: null,
    count: 0,
    openCells: [],
    tile: null,
    elevation: 0,
    view: 3,
    door: null,
    sideImageIdentifier: '',
    opacity: 1,
    pictureEffects: '',
    ...overrides,
  };
}

function scene(pieces: ReplayBoardPiece[], floorPictures: ReplayBoardPiece[] = []): ReplayBoardScene {
  return {
    width: 20,
    height: 20,
    gridSize: 50,
    gridType: 0,
    gridShow: false,
    gridColor: '',
    imageIdentifier: 'table',
    backgroundImageIdentifier: '',
    pieces,
    floorPictures,
    overlay: null,
    fog: null,
    named: new Set(),
  };
}

function beat(motions: Partial<ReplayMotion>[], pops: ReplayBoardSegment['pops'] = []): ReplayBoardSegment {
  return {
    kind: 'board',
    startMs: 0,
    durationMs: 2000,
    seq: 1,
    boardFrom: 0,
    boardTo: 1,
    chapter: '',
    background: '',
    focus: [],
    motions: motions.map((motion) => ({
      kind: 'path',
      targetId: 'a',
      startMs: 0,
      durationMs: 1000,
      route: [],
      fromAngle: 0,
      toAngle: 0,
      ...motion,
    })),
    pops,
    beams: [],
  };
}

const surface = image(1000, 1000);
const figure = image(100, 200);
const paving = image(64, 64);
const bricks = image(64, 64);
const torch = image(32, 32);
const pictures: Record<string, ReturnType<typeof image>> = {
  table: surface,
  fig: figure,
  paving,
  bricks,
  torch,
};
const assets: ReplayFrameAssets = { imageOf: (identifier) => pictures[identifier] ?? null };

function paint(overrides: Partial<ReplayBoardPaint>, pictureEffects: PictureEffectPainter | null = null) {
  const canvas = recorder();
  paintReplayBoard(
    canvas.ctx,
    {
      scene: scene([]),
      before: null,
      camera: { x: 0, y: 0, width: 1000, height: 1000 },
      area: { x: 0, y: 0, width: 1000, height: 1000 },
      beat: null,
      highlight: null,
      dim: 0,
      labelSize: 20,
      popSize: 40,
      fontFamily: 'sans-serif',
      clockMs: 0,
      ...overrides,
    },
    assets,
    undefined,
    pictureEffects
  );
  return canvas;
}

describe('the effects on a figure’s picture', () => {
  /** Where the figure's picture lands, drawn with the effects given at the moment given. */
  function figureAt(pictureEffects: string, clockMs: number, painter: PictureEffectPainter | null) {
    return paint(
      { scene: scene([piece('a', { imageIdentifier: 'fig', pictureEffects })]), clockMs },
      painter
    ).images.find((one) => one.image === figure)!;
  }

  it('moves the picture about its foot as the effects move it at the moment of the frame', () => {
    const painter = new PictureEffectPainter(() => null);
    const plain = figureAt('', 0, painter);
    const floated = figureAt('motion:float', 1200, painter);

    expect(floated.x).toBeCloseTo(plain.x);
    expect(floated.y).toBeCloseTo(plain.y - 0.09 * plain.height);
    expect(floated.shadowBlur).toBe(plain.shadowBlur);
  });

  it('draws a figure carrying no effects as it was drawn before, painter or none', () => {
    expect(figureAt('', 0, new PictureEffectPainter(() => null))).toEqual(figureAt('', 0, null));
  });

  it('draws the picture as it is where no painter is given, as for a recording made before effects', () => {
    expect(figureAt('motion:float', 1200, null)).toEqual(figureAt('', 0, null));
  });

  /**
   * How opaque the frame was as the figure's picture was drawn on it, its opacity kept and given back
   * with the rest of its state as a canvas keeps it.
   */
  function figureOpacity(overrides: Partial<ReplayBoardPiece>, clockMs: number): number {
    const canvas = recorder();
    const ctx = canvas.ctx as unknown as Record<'save' | 'restore' | 'drawImage', (...args: unknown[]) => void> & {
      globalAlpha: number;
    };
    const [save, restore, draw] = [ctx.save.bind(ctx), ctx.restore.bind(ctx), ctx.drawImage.bind(ctx)];
    const kept: number[] = [];
    let opacity = Number.NaN;
    ctx.save = () => {
      kept.push(ctx.globalAlpha);
      save();
    };
    ctx.restore = () => {
      ctx.globalAlpha = kept.pop() ?? 1;
      restore();
    };
    ctx.drawImage = (...args: unknown[]) => {
      if (args[0] === figure) opacity = ctx.globalAlpha;
      draw(...args);
    };
    paintReplayBoard(
      canvas.ctx,
      {
        scene: scene([piece('a', { imageIdentifier: 'fig', ...overrides })]),
        before: null,
        camera: { x: 0, y: 0, width: 1000, height: 1000 },
        area: { x: 0, y: 0, width: 1000, height: 1000 },
        beat: null,
        highlight: null,
        dim: 0,
        labelSize: 20,
        popSize: 40,
        fontFamily: 'sans-serif',
        clockMs,
      },
      assets,
      undefined,
      new PictureEffectPainter(() => null)
    );
    return opacity;
  }

  it('draws a figure in stealth as faint as the table draws it, its effects thinning it no further than they may', () => {
    expect(figureOpacity({}, 0)).toBe(1);
    expect(figureOpacity({ opacity: 0.5 }, 0)).toBe(0.5);
    expect(figureOpacity({ opacity: 0.5, pictureEffects: 'fade:ghost' }, 0)).toBeCloseTo(0.225);
    expect(figureOpacity({ opacity: 0.5, pictureEffects: 'blink:blink' }, 400)).toBeCloseTo(0.2);
  });
});

describe('drawing the board of a replay video', () => {
  it('lays the table picture over the whole table', () => {
    const drawn = paint({}).images.find((one) => one.image === surface)!;

    expect(drawn).toMatchObject({ x: 0, y: 0, width: 1000, height: 1000 });
  });

  it('sizes the shadow under a figure with the figure, closer in or further out', () => {
    const shadowAt = (width: number) =>
      paint({
        scene: scene([piece('a', { imageIdentifier: 'fig' })]),
        camera: { x: 0, y: 0, width, height: width },
      }).images.find((one) => one.image === figure)!.shadowBlur;

    expect(shadowAt(250)).toBeCloseTo(shadowAt(1000) * 4);
  });

  it('lifts the top of a raised block straight up the screen, however it is turned on the table', () => {
    const topAt = (rotate: number) =>
      paint({
        scene: scene([piece('t', { shape: 'terrain', width: 2, height: 2, elevation: 2, view: 3, rotate })]),
      }).fills.find((one) => one.color === '#5d6270')!;
    const square = topAt(0);
    const turned = topAt(90);

    expect(turned.y).toBeCloseTo(square.y);
  });

  it('writes the name of a figure under it', () => {
    const texts = paint({ scene: scene([piece('a', { name: '勇者' })]) }).texts.map((text) => text.text);

    expect(texts).toContain('勇者');
  });

  it('writes the face a die shows, or hides it when rolled in secret', () => {
    const shown = paint({ scene: scene([piece('d', { shape: 'die', text: '6' })]) }).texts.map((text) => text.text);
    const hidden = paint({ scene: scene([piece('d', { shape: 'die', isConcealed: true })]) }).texts.map(
      (text) => text.text
    );

    expect(shown).toContain('6');
    expect(hidden).toContain('?');
  });

  it('writes the words of the side a card shows over it, in the size and colour the card keeps', () => {
    const shown = { px: 27, color: '#ff0000' };
    const texts = paint({
      scene: scene([piece('k', { shape: 'card', height: 0, width: 2, text: '罠\n伏兵', words: shown })]),
    }).texts.filter((text) => text.color === '#ff0000');

    expect(texts.map((text) => [text.text, text.font])).toEqual([
      ['罠', '400 27px sans-serif'],
      ['伏兵', '400 27px sans-serif'],
    ]);
    expect(texts[0].y).toBeLessThan(texts[1].y);
  });

  it('says how many cards a pile holds', () => {
    const texts = paint({ scene: scene([piece('p', { shape: 'card', height: 0, count: 12 })]) }).texts;

    expect(texts.map((text) => text.text)).toContain('12');
  });

  it('writes the title of a note', () => {
    const texts = paint({
      scene: scene([piece('n', { shape: 'note', title: '覚え書き', width: 3, height: 2 })]),
    }).texts;

    expect(texts.map((text) => text.text)).toContain('覚え書き');
  });

  it('writes a note set to be formatted in the shape of its blocks, and the words within a line as typed', () => {
    const text = '# 洞窟\n- たいまつ\n3. **扉**\n> 碑文\n```\nコード\n```';
    const written = (formatted: boolean) =>
      paint({
        scene: scene([piece('n', { shape: 'note', title: '覚え書き', text, formatted, width: 6, height: 6 })]),
      }).texts.filter((one) => one.text !== '覚え書き');

    const drawn = written(true);
    expect(drawn.map((one) => one.text)).toEqual(['洞窟', '• たいまつ', '3. **扉**', '碑文', 'コード']);
    expect(drawn[0].font).toMatch(/^700 /);
    expect(drawn[4].font).toContain('monospace');
    expect(drawn[3].x).toBeGreaterThan(drawn[0].x);
    expect(drawn.map((one) => one.y)).toEqual([...drawn.map((one) => one.y)].sort((a, b) => a - b));

    const plain = written(false);
    expect(plain.map((one) => one.text)).toEqual(text.split('\n'));
    expect(new Set(plain.map((one) => one.font)).size).toBe(1);
    expect(plain[2].y - plain[1].y).toBeCloseTo(plain[1].y - plain[0].y);
  });

  it('carries a moving piece along its way through the beat', () => {
    const board = scene([piece('a', { x: 500, imageIdentifier: 'fig' })]);
    const move = beat([
      {
        route: [
          { x: 100, y: 100, z: 0 },
          { x: 500, y: 100, z: 0 },
        ],
      },
    ]);
    const before = scene([piece('a', { x: 100, imageIdentifier: 'fig' })]);
    const xAt = (localMs: number) =>
      paint({ scene: board, before, beat: { segment: move, localMs } }).images.find((one) => one.image === figure)!.x;

    expect(xAt(0)).toBeLessThan(xAt(500));
    expect(xAt(500)).toBeLessThan(xAt(1500));
  });

  it('brings a piece it did not draw as the beat began in where it ends up, showing nothing of where it set out', () => {
    const board = scene([piece('a', { x: 500, imageIdentifier: 'fig' })]);
    const move = beat([
      {
        route: [
          { x: 100, y: 100, z: 0 },
          { x: 500, y: 100, z: 0 },
        ],
      },
    ]);
    const drawnAt = (localMs: number) =>
      paint({ scene: board, before: scene([]), beat: { segment: move, localMs } })
        .images.filter((one) => one.image === figure)
        .map((one) => one.x);
    const setOut = paint({ scene: board, before: board, beat: { segment: move, localMs: 0 } }).images.find(
      (one) => one.image === figure
    )!.x;
    const settled = drawnAt(1500);

    expect(settled).toHaveLength(1);
    for (const localMs of [0, 300, 600, 900]) {
      for (const x of drawnAt(localMs)) expect(Math.abs(x - settled[0])).toBeLessThan(Math.abs(x - setOut));
    }
  });

  it('fades out a piece leaving the table and then draws it no more', () => {
    const before = scene([piece('a', { imageIdentifier: 'fig' })]);
    const leave = beat([{ kind: 'depart' }]);
    const figures = (localMs: number) =>
      paint({ scene: scene([]), before, beat: { segment: leave, localMs } }).images.filter(
        (one) => one.image === figure
      ).length;

    expect(figures(300)).toBe(1);
    expect(figures(1500)).toBe(0);
  });

  it('raises a change of value over its piece while the beat plays', () => {
    const board = scene([piece('a')]);
    const hurt = beat([], [{ targetId: 'a', label: 'HP', value: '7', delta: -3, startMs: 0 }]);
    const texts = (localMs: number) =>
      paint({ scene: board, beat: { segment: hurt, localMs } }).texts.map((text) => text.text);

    expect(texts(400)).toEqual(expect.arrayContaining(['-3', 'HP 7']));
    expect(texts(1900)).not.toContain('-3');
  });

  function tracedWith(board: ReplayBoardScene): { moves: number; lines: number } {
    const canvas = recorder();
    const moveTo = vi.spyOn(canvas.ctx, 'moveTo');
    const lineTo = vi.spyOn(canvas.ctx, 'lineTo');
    paintReplayBoard(
      canvas.ctx,
      {
        scene: board,
        before: null,
        camera: { x: 0, y: 0, width: 1000, height: 1000 },
        area: { x: 0, y: 0, width: 1000, height: 1000 },
        beat: null,
        highlight: null,
        dim: 0,
        labelSize: 20,
        popSize: 40,
        fontFamily: 'sans-serif',
        clockMs: 0,
      },
      assets
    );
    return { moves: moveTo.mock.calls.length, lines: lineTo.mock.calls.length };
  }

  it('rules the grid of a square table in straight lines when it is shown', () => {
    expect(tracedWith({ ...scene([]), gridShow: true })).toEqual({ moves: 38, lines: 38 });
    expect(tracedWith(scene([]))).toEqual({ moves: 0, lines: 0 });
  });

  it('draws the grid of a hex table as hexes', () => {
    const traced = tracedWith({ ...scene([]), gridShow: true, gridType: 1 });

    expect(traced.moves).toBeGreaterThan(100);
    expect(traced.lines).toBe(traced.moves * 5);
  });

  it('shapes a mask on a hex table out of hexes, leaving the scratched ones out', () => {
    const mask = piece('m', { shape: 'mask', width: 3, height: 2, color: '#000000', openCells: ['1:1'] });
    const traced = tracedWith({ ...scene([mask]), gridType: 2 });

    expect(traced.moves).toBe(5);
  });

  const wall = (overrides: Partial<ReplayBoardPiece> = {}) =>
    piece('w', {
      shape: 'terrain',
      width: 4,
      height: 1,
      elevation: 3,
      imageIdentifier: 'paving',
      sideImageIdentifier: 'bricks',
      showsName: false,
      ...overrides,
    });

  it('lifts a tall block and turns its front face to the viewer in the picture of its sides', () => {
    const drawn = paint({ scene: scene([wall()]) }).images;
    const top = drawn.find((one) => one.image === paving)!;
    const front = drawn.find((one) => one.image === bricks)!;

    expect(front).toBeDefined();
    expect(top.y).toBeLessThan(100);
    expect(front.y).toBeGreaterThan(top.y);
  });

  it('lays a block that shows only its floor flat, with no sides', () => {
    const drawn = paint({ scene: scene([wall({ view: 1 })]) }).images;

    expect(drawn.some((one) => one.image === bricks)).toBe(false);
    expect(drawn.find((one) => one.image === paving)!.y).toBe(100);
  });

  it('swings a door that stands open out of the way it barred', () => {
    const door = (open: boolean) =>
      wall({ width: 2, height: 0.2, door: { style: 'swing', open, mirrored: false }, imageIdentifier: 'paving' });
    const at = (open: boolean) => paint({ scene: scene([door(open)]) }).images.find((one) => one.image === paving)!;

    expect(at(true).x).not.toBeCloseTo(at(false).x, 1);
  });

  describe('in the dark', () => {
    const dark = (pieces: ReplayBoardPiece[]): ReplayBoardScene => ({
      ...scene(pieces),
      overlay: {
        darknessAlpha: 1,
        darknessColor: '#000000',
        baseRevealAlpha: 0,
        reveals: [],
        glows: [],
        shadows: [],
      },
    });
    const shroud = image(1, 1);
    const layer = Object.assign(recorder().ctx, { canvas: shroud });
    const orderOf = (pieces: ReplayBoardPiece[]) => {
      const canvas = recorder();
      const order: string[] = [];
      const drawImage = canvas.ctx.drawImage.bind(canvas.ctx);
      canvas.ctx.drawImage = ((picture: unknown, ...rest: number[]) => {
        order.push(picture === shroud ? 'darkness' : picture === torch ? 'piece' : 'other');
        return (drawImage as (...args: unknown[]) => void)(picture, ...rest);
      }) as typeof canvas.ctx.drawImage;
      paintReplayBoard(
        canvas.ctx,
        {
          scene: dark(pieces),
          before: null,
          camera: { x: 0, y: 0, width: 1000, height: 1000 },
          area: { x: 0, y: 0, width: 1000, height: 1000 },
          beat: null,
          highlight: null,
          dim: 0,
          labelSize: 20,
          popSize: 40,
          fontFamily: 'sans-serif',
          clockMs: 0,
        },
        assets,
        () => layer as unknown as ReturnType<LayerFactory>
      );
      return order.filter((one) => one !== 'other');
    };

    it.each([
      ['die', { shape: 'die', aliasName: 'dice-symbol' }],
      ['coin', { shape: 'coin', aliasName: 'coin' }],
      ['light', { shape: 'light', aliasName: 'light-source' }],
    ] as const)('darkens a %s with the ground, as the table does', (_kind, overrides) => {
      expect(orderOf([piece('k', { ...overrides, imageIdentifier: 'torch' })])).toEqual(['piece', 'darkness']);
    });

    it('stands a figure above it, as the board draws only those the seat sees', () => {
      expect(orderOf([piece('k', { imageIdentifier: 'torch' })])).toEqual(['darkness', 'piece']);
    });
  });

  it('lays the fog over the ground nobody has walked to, under the figures', () => {
    const fogged: ReplayBoardScene = {
      ...scene([]),
      fog: {
        color: '#8899aa',
        shapes: [
          [
            { x: 0, y: 0 },
            { x: 100, y: 0 },
            { x: 100, y: 50 },
            { x: 0, y: 50 },
          ],
        ],
      },
    };
    const canvas = recorder();
    const fills: unknown[] = [];
    const fill = canvas.ctx.fill.bind(canvas.ctx);
    canvas.ctx.fill = ((...args: unknown[]) => {
      fills.push(canvas.ctx.fillStyle);
      return (fill as (...rest: unknown[]) => void)(...args);
    }) as typeof canvas.ctx.fill;
    paintReplayBoard(
      canvas.ctx,
      {
        scene: fogged,
        before: null,
        camera: { x: 0, y: 0, width: 1000, height: 1000 },
        area: { x: 0, y: 0, width: 1000, height: 1000 },
        beat: null,
        highlight: null,
        dim: 0,
        labelSize: 20,
        popSize: 40,
        fontFamily: 'sans-serif',
        clockMs: 0,
      },
      assets
    );

    expect(fills).toContain('#8899aa');
  });

  it('stands a light in its picture over the table', () => {
    const drawn = paint({
      scene: scene([piece('l', { shape: 'light', imageIdentifier: 'torch', color: '#ffaa33' })]),
    }).images;

    expect(drawn.some((one) => one.image === torch)).toBe(true);
  });

  it('frames only what the camera sees, at the scale it sees it', () => {
    const drawn = paint({ camera: { x: 500, y: 500, width: 500, height: 500 } }).images.find(
      (one) => one.image === surface
    )!;

    expect(drawn).toMatchObject({ x: -1000, y: -1000, width: 2000, height: 2000 });
  });

  it('cuts the tiles of a tiled face from one pattern of its picture, placed anew for every frame', () => {
    vi.stubGlobal(
      'DOMMatrix',
      class {
        a = 1;
        b = 0;
        c = 0;
        d = 1;
        e = 0;
        f = 0;
      }
    );
    const cobbles = image(64, 64);
    const placed: { a: number; d: number; e: number; f: number }[] = [];
    const pattern = {
      setTransform: ({ a, d, e, f }: { a: number; d: number; e: number; f: number }) => placed.push({ a, d, e, f }),
    };
    const createPattern = vi.fn(() => pattern);
    const frame = () => {
      const canvas = recorder();
      Object.assign(canvas.ctx, { createPattern });
      paintReplayBoard(
        canvas.ctx,
        {
          scene: scene([wall({ view: 1, tile: { wide: 1, high: 1 }, imageIdentifier: 'cobbles', x: 150, y: 200 })]),
          before: null,
          camera: { x: 0, y: 0, width: 1000, height: 1000 },
          area: { x: 0, y: 0, width: 1000, height: 1000 },
          beat: null,
          highlight: null,
          dim: 0,
          labelSize: 20,
          popSize: 40,
          fontFamily: 'sans-serif',
          clockMs: 0,
        },
        { imageOf: (identifier) => (identifier === 'cobbles' ? cobbles : null) }
      );
      return canvas;
    };

    const first = frame();
    const second = frame();

    expect(first.fills.filter((one) => one.color === '[object Object]')).toHaveLength(1);
    expect(second.images.some((one) => one.image === cobbles)).toBe(false);
    expect(createPattern).toHaveBeenCalledTimes(1);
    // The tiles are cut a cell to one, from the block's own top left corner.
    expect(placed).toEqual([
      { a: 50 / 64, d: 50 / 64, e: -100, f: -25 },
      { a: 50 / 64, d: 50 / 64, e: -100, f: -25 },
    ]);
    vi.unstubAllGlobals();
  });

  it('cuts the tiles of a face as many cells across and down as the block asks', () => {
    vi.stubGlobal(
      'DOMMatrix',
      class {
        a = 1;
        b = 0;
        c = 0;
        d = 1;
        e = 0;
        f = 0;
      }
    );
    const cobbles = image(64, 64);
    const placed: { a: number; d: number }[] = [];
    const canvas = recorder();
    Object.assign(canvas.ctx, {
      createPattern: () => ({ setTransform: ({ a, d }: { a: number; d: number }) => placed.push({ a, d }) }),
    });

    paintReplayBoard(
      canvas.ctx,
      {
        scene: scene([wall({ view: 1, tile: { wide: 2, high: 3 }, imageIdentifier: 'cobbles', x: 150, y: 200 })]),
        before: null,
        camera: { x: 0, y: 0, width: 1000, height: 1000 },
        area: { x: 0, y: 0, width: 1000, height: 1000 },
        beat: null,
        highlight: null,
        dim: 0,
        labelSize: 20,
        popSize: 40,
        fontFamily: 'sans-serif',
        clockMs: 0,
      },
      { imageOf: (identifier) => (identifier === 'cobbles' ? cobbles : null) }
    );

    expect(placed).toEqual([{ a: 100 / 64, d: 150 / 64 }]);
    vi.unstubAllGlobals();
  });

  describe('a picture laid on the floor', () => {
    const rug = image(300, 200);
    const laid = (overrides: Partial<ReplayBoardPiece> = {}) =>
      piece('rug', {
        aliasName: 'floor-picture',
        shape: 'floor-picture',
        imageIdentifier: 'rug',
        x: 100,
        y: 50,
        width: 6,
        height: 4,
        showsName: false,
        ...overrides,
      });
    const withRug: ReplayFrameAssets = {
      imageOf: (identifier) => (identifier === 'rug' ? rug : assets.imageOf(identifier)),
    };
    const shroud = image(1, 1);

    /** What the board draws, in order, among the table's picture, the rug, the grid, a mask, the dark and a figure. */
    function orderOf(board: ReplayBoardScene): string[] {
      const canvas = recorder();
      const order: string[] = [];
      const drawImage = canvas.ctx.drawImage.bind(canvas.ctx);
      canvas.ctx.drawImage = ((picture: unknown, ...rest: number[]) => {
        const named = new Map<unknown, string>([
          [surface, 'table'],
          [rug, 'rug'],
          [shroud, 'darkness'],
          [paving, 'mask'],
          [figure, 'figure'],
        ]);
        order.push(named.get(picture) ?? 'other');
        return (drawImage as (...args: unknown[]) => void)(picture, ...rest);
      }) as typeof canvas.ctx.drawImage;
      const stroke = canvas.ctx.stroke.bind(canvas.ctx);
      canvas.ctx.stroke = ((...args: unknown[]) => {
        order.push('grid');
        return (stroke as (...rest: unknown[]) => void)(...args);
      }) as typeof canvas.ctx.stroke;
      paintReplayBoard(
        canvas.ctx,
        {
          scene: board,
          before: null,
          camera: { x: 0, y: 0, width: 1000, height: 1000 },
          area: { x: 0, y: 0, width: 1000, height: 1000 },
          beat: null,
          highlight: null,
          dim: 0,
          labelSize: 20,
          popSize: 40,
          fontFamily: 'sans-serif',
          clockMs: 0,
        },
        withRug,
        () => Object.assign(recorder().ctx, { canvas: shroud }) as unknown as ReturnType<LayerFactory>
      );
      return order.filter((one) => one !== 'other');
    }

    function drawnWith(board: ReplayBoardScene) {
      const canvas = recorder();
      const drawn: { alpha: number; turn: number; x: number; y: number; width: number; height: number }[] = [];
      const drawImage = canvas.ctx.drawImage.bind(canvas.ctx);
      canvas.ctx.drawImage = ((picture: unknown, x: number, y: number, width: number, height: number) => {
        if (picture === rug) {
          const { a, b, e, f } = canvas.ctx.getTransform();
          drawn.push({
            alpha: canvas.ctx.globalAlpha,
            turn: (Math.atan2(b, a) * 180) / Math.PI,
            x: e + x * a - y * b,
            y: f + x * b + y * a,
            width,
            height,
          });
        }
        return (drawImage as (...args: unknown[]) => void)(picture, x, y, width, height);
      }) as typeof canvas.ctx.drawImage;
      paintReplayBoard(
        canvas.ctx,
        {
          scene: board,
          before: null,
          camera: { x: 0, y: 0, width: 1000, height: 1000 },
          area: { x: 0, y: 0, width: 1000, height: 1000 },
          beat: null,
          highlight: null,
          dim: 0,
          labelSize: 20,
          popSize: 40,
          fontFamily: 'sans-serif',
          clockMs: 0,
        },
        withRug
      );
      return { drawn, clips: canvas.counts().clips };
    }

    it('lies over the table picture and under the grid, what lies on the ground, the dark and the figures', () => {
      const board: ReplayBoardScene = {
        ...scene(
          [
            piece('mask', { shape: 'mask', aliasName: 'table-mask', imageIdentifier: 'paving' }),
            piece('hero', { imageIdentifier: 'fig' }),
          ],
          [laid()]
        ),
        gridShow: true,
        overlay: {
          darknessAlpha: 1,
          darknessColor: '#000000',
          baseRevealAlpha: 0,
          reveals: [],
          glows: [],
          shadows: [],
        },
      };

      expect(orderOf(board)).toEqual(['table', 'rug', 'grid', 'mask', 'darkness', 'figure']);
    });

    it('is drawn as large, as turned about its middle and as opaque as it says', () => {
      const { drawn } = drawnWith(scene([], [laid({ rotate: 90, opacity: 0.4 })]));

      expect(drawn).toHaveLength(1);
      expect(drawn[0].alpha).toBeCloseTo(0.4, 5);
      expect(drawn[0].turn).toBeCloseTo(90, 5);
      expect(drawn[0]).toMatchObject({ width: 300, height: 200 });
      expect(drawn[0].x).toBeCloseTo(100 + 150 + 100, 5);
      expect(drawn[0].y).toBeCloseTo(50 + 100 - 150, 5);
    });

    it('is drawn back to front, in the order the board holds them', () => {
      const back = image(10, 10);
      const order: string[] = [];
      const canvas = recorder();
      const drawImage = canvas.ctx.drawImage.bind(canvas.ctx);
      canvas.ctx.drawImage = ((picture: unknown, ...rest: number[]) => {
        if (picture === rug) order.push('front');
        if (picture === back) order.push('back');
        return (drawImage as (...args: unknown[]) => void)(picture, ...rest);
      }) as typeof canvas.ctx.drawImage;
      paintReplayBoard(
        canvas.ctx,
        {
          scene: scene([], [laid({ identifier: 'map', imageIdentifier: 'map' }), laid()]),
          before: null,
          camera: { x: 0, y: 0, width: 1000, height: 1000 },
          area: { x: 0, y: 0, width: 1000, height: 1000 },
          beat: null,
          highlight: null,
          dim: 0,
          labelSize: 20,
          popSize: 40,
          fontFamily: 'sans-serif',
          clockMs: 0,
        },
        { imageOf: (identifier) => (identifier === 'map' ? back : withRug.imageOf(identifier)) }
      );

      expect(order).toEqual(['back', 'front']);
    });

    it('is cut to the board, and to its hexes on a table of hexes', () => {
      const square = drawnWith(scene([], [laid()]));
      const hexes = drawnWith({ ...scene([], [laid()]), gridType: 2 });
      const none = drawnWith(scene([]));

      expect(square.clips - none.clips).toBe(1);
      expect(hexes.clips - none.clips).toBe(2);
      expect(hexes.drawn).toHaveLength(1);
    });

    it('leaves out one whose picture is not to hand, and one seen wholly through', () => {
      expect(drawnWith(scene([], [laid({ imageIdentifier: 'gone' }), laid({ opacity: 0 })])).drawn).toEqual([]);
    });
  });
});
