import { effect, Injector, signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { type HudAnchor, HudFrameService } from '@axe/application/tabletop/hud-frame.service';
import { StandingGroundService } from '@axe/application/tabletop/standing-ground.service';
import { Table3dService } from '@axe/application/tabletop/table-3d.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TablePiecesService } from '@axe/application/tabletop/table-pieces.service';
import { TableSurfaceService } from '@axe/application/tabletop/table-surface.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { Matrix3D } from '@axe/core/transform/matrix-3d';
import { DEFAULT_TABLE_CAMERA_VIEW } from '@axe/domain/tabletop/camera/table-camera';
import { GROUND_CHUNK_SAMPLE_COUNT } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { FLAT_GROUND, type GroundSurface, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { TableWorldSprite } from '@axe/domain/tabletop/world/table-sprites';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const FLAT = { across: { x: 1, y: 0, z: 0 }, down: { x: 0, y: 1, z: 0 } };

function lying(id: string, x: number, y: number, z: number, size: number): TableWorldSprite {
  return {
    id,
    owner: id.split('#')[0],
    kind: 'dice-symbol',
    centre: { x, y, z },
    widthPx: size,
    heightPx: size,
    facing: FLAT,
    look: { kind: 'picture', url: 'a.png' },
    brightness: 1,
    twoSided: false,
  };
}

describe('HudFrameService', () => {
  let frame: HudFrameService;
  const sprites = signal<readonly TableWorldSprite[]>([]);
  const ground = signal<GroundSurface>(FLAT_GROUND);
  const elements: HTMLElement[] = [];

  function element(): HTMLElement {
    const made = document.createElement('div');
    elements.push(made);
    return made;
  }

  beforeEach(() => {
    sprites.set([lying('die#frame', 100, 100, 0, 50), lying('die#picture', 100, 60, 10, 20)]);
    ground.set(FLAT_GROUND);
    TestBed.configureTestingModule({
      providers: [
        { provide: TablePiecesService, useValue: { sprites, coins: signal([]) } },
        { provide: TablePickService, useValue: { targets: () => [], targetsOf: () => [] } },
        {
          provide: StandingGroundService,
          useValue: { surface: ground, heightPxAt: (x: number, y: number) => ground().heightAt(x / 50, y / 50) * 50 },
        },
        { provide: TabletopService, useValue: { currentTable: { gridSize: 50 } } },
        { provide: Table3dService, useValue: { world: sprites } },
        {
          provide: TableCameraService,
          useValue: {
            version: signal(0),
            view: DEFAULT_TABLE_CAMERA_VIEW,
            layout: { left: 0, top: 0, width: 800, height: 600, boardWidth: 1000, boardHeight: 1000 },
            sceneMatrix: () => new Matrix3D().identity(),
          },
        },
      ],
    });
    frame = TestBed.inject(HudFrameService);
  });

  afterEach(() => {
    elements.splice(0);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('hides an element put against a piece until the frame puts it where the piece is drawn', () => {
    const put = element();
    frame.place(put, { owner: 'die' });

    expect(put.style.visibility).toBe('hidden');
    frame.writeNow();
    expect(put.style.visibility).toBe('');
    expect(put.style.transform).toBe('translate(75px, 50px)');
  });

  it('keeps an element shown where it is while it is put against a piece afresh', () => {
    const put = element();
    const stop = frame.place(put, { owner: 'die' });
    frame.writeNow();
    stop();
    frame.place(put, { owner: 'die', part: 'picture' });

    expect(put.style.visibility).toBe('');
  });

  it('writes nothing in a frame it asked for before it was taken down', async () => {
    const writing = vi.spyOn(frame, 'boxesNow');
    frame.place(element(), { owner: 'die' });
    TestBed.resetTestingModule();

    await new Promise(requestAnimationFrame);
    expect(writing).not.toHaveBeenCalled();
  });

  it('may be asked to put an element from within an effect', () => {
    const put = element();
    effect(() => frame.place(put, { owner: 'die' }), { injector: TestBed.inject(Injector) });

    expect(() => TestBed.tick()).not.toThrow();
    frame.writeNow();
    expect(put.style.transform).toBe('translate(75px, 50px)');
  });

  it('puts the root of a piece within the screen over the table, wherever the table lies on the page', () => {
    (TestBed.inject(TableCameraService) as unknown as { layout: object }).layout = {
      left: 20,
      top: 10,
      width: 800,
      height: 600,
      boardWidth: 1000,
      boardHeight: 1000,
    };
    const root = element();
    frame.place(root, { owner: 'die' });
    frame.writeNow();

    expect(root.style.transform).toBe('translate(55px, 40px)');
  });

  it('puts the root of a piece over the box round all of it', () => {
    const root = element();
    frame.place(root, { owner: 'die' });
    frame.writeNow();

    expect(root.style.transform).toBe('translate(75px, 50px)');
    expect(root.style.width).toBe('50px');
    expect(root.style.height).toBe('75px');
  });

  it('puts a part over its own box, within the root', () => {
    const part = element();
    frame.place(part, { owner: 'die', part: 'picture' });
    frame.writeNow();

    expect(part.style.transform).toBe('translate(15px, 0px)');
    expect(part.style.width).toBe('20px');
    expect(part.style.height).toBe('20px');
  });

  it('hangs a label over the middle of a part, at the size the part is drawn at', () => {
    const label = element();
    frame.place(label, { owner: 'die', part: 'picture', place: 'above' });
    frame.writeNow();

    expect(label.style.transform).toBe('translate(25px, 0px) scale(1) translate(-50%, -100%)');
  });

  describe('a label hung under a piece clearing the outline its pedestal stands on', () => {
    /** An outline of the frame, in its own pixels, reaching past its box on every side as a hex one does. */
    const outline = {
      part: 'frame',
      points: [
        { x: -5, y: 0 },
        { x: 25, y: -10 },
        { x: 55, y: 0 },
        { x: 55, y: 50 },
        { x: 25, y: 60 },
        { x: -5, y: 50 },
      ],
    };

    it('hangs under the part alone where it is asked to clear nothing', () => {
      const label = element();
      frame.place(label, { owner: 'die', part: 'picture', place: 'below' });
      frame.writeNow();

      expect(label.style.transform).toBe('translate(25px, 20px) scale(1) translate(-50%, 0)');
    });

    it('hangs under the outline where it reaches lower than the part, in the middle under it', () => {
      const label = element();
      frame.place(label, { owner: 'die', part: 'picture', place: 'below', clears: outline });
      frame.writeNow();

      expect(label.style.transform).toBe('translate(25px, 85px) scale(1) translate(-50%, 0)');
    });

    it('leaves a label hung over the part where it was, and one asked to clear a part not drawn under the part', () => {
      const over = element();
      const missing = element();
      frame.place(over, { owner: 'die', part: 'picture', place: 'above', clears: outline });
      frame.place(missing, { owner: 'die', part: 'picture', place: 'below', clears: { ...outline, part: 'nothing' } });
      frame.writeNow();

      expect(over.style.transform).toBe('translate(25px, 0px) scale(1) translate(-50%, -100%)');
      expect(missing.style.transform).toBe('translate(25px, 20px) scale(1) translate(-50%, 0)');
    });
  });

  it('lays an element on a part, its own box drawn onto the corners of the part, leaving its size alone', () => {
    const laid = element();
    laid.style.width = '20px';
    Object.defineProperty(laid, 'offsetWidth', { value: 20 });
    Object.defineProperty(laid, 'offsetHeight', { value: 20 });
    frame.place(laid, { owner: 'die', part: 'picture', place: 'face' });
    frame.writeNow();

    expect(laid.style.transform).toBe('matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 15, 0, 0, 1)');
    expect(laid.style.width).toBe('20px');
  });

  it('reads how large an element laid on a part is once, and again only as its size changes', async () => {
    let tell: (entries: { target: HTMLElement }[]) => void = () => undefined;
    const watched = new Set<HTMLElement>();
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(told: typeof tell) {
          tell = told;
        }
        observe = (target: HTMLElement) => watched.add(target);
        unobserve = (target: HTMLElement) => watched.delete(target);
        disconnect = () => watched.clear();
      }
    );
    const frames = TestBed.runInInjectionContext(() => new HudFrameService());
    const laid = element();
    const read = vi.fn(() => 20);
    Object.defineProperty(laid, 'offsetWidth', { get: read });
    Object.defineProperty(laid, 'offsetHeight', { get: () => 20 });
    const stop = frames.place(laid, { owner: 'die', part: 'picture', place: 'face' });
    frames.writeNow();
    sprites.set([lying('die#frame', 120, 100, 0, 50), lying('die#picture', 120, 60, 10, 20)]);
    frames.writeNow();
    expect(read).toHaveBeenCalledTimes(1);
    const before = laid.style.transform;

    read.mockReturnValue(40);
    tell([{ target: laid }]);
    await new Promise((resolve) => requestAnimationFrame(resolve));
    expect(laid.style.transform).not.toBe(before);
    expect(laid.style.transform).toContain('matrix3d(0.5, 0, 0, 0, 0, 1,');

    expect(watched).toEqual(new Set([laid]));
    stop();
    expect(watched.size).toBe(0);
  });

  describe('a piece nothing of which is seen or pressed', () => {
    const moveTo = (x: number) => sprites.set([lying('die#frame', x, 100, 0, 50), lying('die#picture', x, 60, 10, 20)]);
    const aFrame = async () => {
      TestBed.tick();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    };

    it('is put where it is drawn once the view rests, and not in every frame before', async () => {
      const [root, top] = [element(), element()];
      frame.place(root, { owner: 'die' });
      frame.place(top, { owner: 'die', part: 'picture', inert: true });
      frame.writeNow();
      const [before, topBefore] = [root.style.transform, top.style.transform];
      expect(before).not.toBe('');

      moveTo(140);
      await aFrame();
      moveTo(180);
      await aFrame();
      expect([root.style.transform, top.style.transform]).toEqual([before, topBefore]);

      await vi.waitFor(() => expect(root.style.transform).toBe('translate(155px, 50px)'));
    });

    it('goes with the frames all the same where there is anything else on it', async () => {
      const [root, top, label] = [element(), element(), element()];
      frame.place(root, { owner: 'die' });
      frame.place(top, { owner: 'die', part: 'picture', inert: true });
      const takeOff = frame.place(label, { owner: 'die', part: 'picture', place: 'above' });
      await aFrame();
      moveTo(140);
      await aFrame();
      expect(root.style.transform).toBe('translate(115px, 50px)');

      takeOff();
      moveTo(180);
      await aFrame();
      expect(root.style.transform).toBe('translate(115px, 50px)');
      frame.writeNow();
      expect(root.style.transform).toBe('translate(155px, 50px)');
    });
  });

  describe('a piece of which nothing is seen but which a press reaches', () => {
    const moveTo = (x: number) => sprites.set([lying('die#frame', x, 100, 0, 50), lying('die#picture', x, 60, 10, 20)]);
    const aFrame = async () => {
      TestBed.tick();
      await new Promise((resolve) => requestAnimationFrame(resolve));
    };
    let root: HTMLElement;

    beforeEach(() => {
      root = element();
      frame.place(root, { owner: 'die' });
      frame.place(element(), { owner: 'die', part: 'picture', unseen: true });
      frame.writeNow();
    });

    it('goes with every frame, stays for as long as a hand has the table, and is there at once as it lets go', async () => {
      moveTo(140);
      await aFrame();
      const before = 'translate(115px, 50px)';
      expect(root.style.transform).toBe(before);

      frame.hold();
      moveTo(160);
      await aFrame();
      moveTo(180);
      await aFrame();
      expect(root.style.transform).toBe(before);
      frame.letGo();
      expect(root.style.transform).toBe('translate(155px, 50px)');

      moveTo(140);
      await aFrame();
      expect(root.style.transform).toBe(before);
    });

    it('is put where it goes once the view rests though the hand still has the table', async () => {
      frame.hold();
      moveTo(180);
      await aFrame();
      await vi.waitFor(() => expect(root.style.transform).toBe('translate(155px, 50px)'));
    });

    it('goes with the hand all the same while it is selected, as an outline is drawn round it', async () => {
      TestBed.inject(SelectionSignalService).replaceSelection(['die']);
      frame.hold();
      moveTo(180);
      await aFrame();
      expect(root.style.transform).toBe('translate(155px, 50px)');
    });
  });

  it('covers a part with an element laid on its corners at the size the part is on the table', () => {
    sprites.set([{ ...lying('card#face', 100, 100, 0, 40), heightPx: 20 }]);
    const cover = element();
    Object.defineProperty(cover, 'offsetWidth', { value: 10 });
    Object.defineProperty(cover, 'offsetHeight', { value: 10 });
    frame.place(cover, { owner: 'card', part: 'face', place: 'cover' });
    frame.writeNow();

    expect(cover.style.transform).toBe('matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)');
    expect(cover.style.width).toBe('40px');
    expect(cover.style.height).toBe('20px');
  });

  it('puts the middle of an element on a point of a face, within the root', () => {
    vi.spyOn(TestBed.inject(TableSurfaceService), 'pageOf').mockReturnValue({ x: 100, y: 80 });
    const handle = element();
    frame.place(handle, { owner: 'die', at: { surface: 'floor', x: 1, y: 2, height: 3 } });
    frame.writeNow();

    expect(TestBed.inject(TableSurfaceService).pageOf).toHaveBeenCalledWith('floor', 1, 2, 3);
    expect(handle.style.transform).toBe('translate(25px, 30px) translate(-50%, -50%)');
  });

  it('lays an element on a rectangle lying on a face, its own box drawn onto where the corners are drawn', () => {
    vi.spyOn(TestBed.inject(TableSurfaceService), 'pageOf').mockImplementation((_surface, x, y) => ({
      x: 75 + x,
      y: 50 + y,
    }));
    const frameBox = element();
    frame.place(frameBox, {
      owner: 'die',
      lay: {
        surface: 'floor',
        corners: [
          { x: 0, y: 0 },
          { x: 40, y: 0 },
          { x: 40, y: 20 },
          { x: 0, y: 20 },
        ],
        height: 3,
        width: 40,
        depth: 20,
      },
    });
    frame.writeNow();

    expect(TestBed.inject(TableSurfaceService).pageOf).toHaveBeenCalledWith('floor', 40, 20, 3);
    expect(frameBox.style.transform).toBe('matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)');
    expect(frameBox.style.width).toBe('40px');
    expect(frameBox.style.height).toBe('20px');
  });

  it('lays an element as a line from a point of a face down to another, within the root', () => {
    vi.spyOn(TestBed.inject(TableSurfaceService), 'pageOf').mockImplementation((_surface, _x, _y, height = 0) => ({
      x: 100,
      y: 120 - height,
    }));
    const guide = element();
    frame.place(guide, {
      owner: 'die',
      at: { surface: 'floor', x: 1, y: 2, height: 40 },
      reach: { surface: 'floor', x: 1, y: 2, height: 0 },
    });
    frame.writeNow();

    expect(guide.style.transform).toBe('translate(25px, 30px) rotate(0deg)');
    expect(guide.style.height).toBe('40px');
  });

  it('draws an element put on a point at the size the table is drawn at there, where asked', () => {
    vi.spyOn(TestBed.inject(TableSurfaceService), 'pageOf').mockImplementation((_surface, x) => ({
      x: 100 + x * 0.5,
      y: 80,
    }));
    const orbit = element();
    frame.place(orbit, { owner: 'die', at: { surface: 'floor', x: 0, y: 0, height: 0 }, scaled: true });
    frame.writeNow();

    expect(orbit.style.transform).toBe('translate(25px, 30px) scale(0.5) translate(-50%, -50%)');
  });

  it('puts the middle of an element on a corner of a part', () => {
    const handle = element();
    frame.place(handle, { owner: 'die', part: 'picture', corner: 2 });
    frame.writeNow();

    expect(handle.style.transform).toBe('translate(35px, 20px) translate(-50%, -50%)');
  });

  it('puts the middle of an element on the middle of an edge of a part', () => {
    const foot = element();
    const side = element();
    frame.place(foot, { owner: 'die', part: 'picture', edge: 'bottom' });
    frame.place(side, { owner: 'die', part: 'picture', edge: 'right' });
    frame.writeNow();

    expect(foot.style.transform).toBe('translate(25px, 20px) translate(-50%, -50%)');
    expect(side.style.transform).toBe('translate(35px, 10px) translate(-50%, -50%)');
  });

  it('puts what goes with a block against the block, by the shapes it is picked by', () => {
    const targetsOf = vi.spyOn(TestBed.inject(TablePickService), 'targetsOf').mockReturnValue([
      {
        id: 'block',
        layer: 'terrain',
        order: 0,
        shapes: [
          {
            kind: 'prism',
            outline: [
              { x: 200, y: 200 },
              { x: 260, y: 200 },
              { x: 260, y: 240 },
              { x: 200, y: 240 },
            ],
            base: 0,
            top: 50,
          },
        ],
      },
    ]);
    const root = element();
    const handle = element();
    frame.place(root, { owner: 'block' });
    frame.place(handle, { owner: 'block', part: 'top', corner: 2 });
    frame.writeNow();

    expect(root.style.transform).toBe('translate(200px, 200px)');
    expect(handle.style.transform).toBe('translate(60px, 40px) translate(-50%, -50%)');
    expect(targetsOf).toHaveBeenLastCalledWith(new Set(['block']));
  });

  it('hands the raised ground to the blocks it boxes, so a floor tile on it lies on the ground', () => {
    const heights = new Int16Array(GROUND_CHUNK_SAMPLE_COUNT).fill(64);
    ground.set(groundSurfaceOf([{ cx: 0, cy: 0, heights, paint: null }]));
    const tile = {
      id: 'tile',
      layer: 'terrain',
      order: 0,
      shapes: [
        {
          kind: 'prism' as const,
          outline: [
            { x: 100, y: 100 },
            { x: 150, y: 100 },
            { x: 150, y: 150 },
            { x: 100, y: 150 },
          ],
          base: 50,
          top: 50.5,
        },
      ],
    };
    vi.spyOn(TestBed.inject(TablePickService), 'targetsOf').mockReturnValue([tile]);
    frame.place(element(), { owner: 'tile' });

    expect(frame.boxesNow()!.get('tile')!.onGround).toBe(true);
  });

  it('draws the root of a nearer piece over the root of one further off', () => {
    sprites.update((drawn) => [...drawn, lying('near#frame', 300, 300, 40, 50)]);
    const far = element();
    const near = element();
    frame.place(far, { owner: 'die' });
    frame.place(near, { owner: 'near' });
    frame.writeNow();

    expect(Number(near.style.zIndex)).toBeGreaterThan(Number(far.style.zIndex));
  });

  it('draws a raised root over the root of every piece, its own piece’s among them', () => {
    sprites.update((drawn) => [...drawn, lying('near#frame', 300, 300, 40, 50)]);
    const near = element();
    const own = element();
    const raised = element();
    frame.place(near, { owner: 'near' });
    frame.place(own, { owner: 'die' });
    frame.place(raised, { owner: 'die', raised: true });
    frame.writeNow();

    expect(Number(own.style.zIndex)).toBeLessThan(Number(near.style.zIndex));
    expect(Number(raised.style.zIndex)).toBeGreaterThan(Number(near.style.zIndex));
    expect(raised.style.transform).toBe(own.style.transform);
  });

  it('hides what goes with a piece or a part not drawn, and shows it again once drawn', () => {
    const part = element();
    frame.place(part, { owner: 'die', part: 'pedestal' });
    frame.writeNow();
    expect(part.style.visibility).toBe('hidden');

    sprites.update((drawn) => [...drawn, lying('die#pedestal', 100, 100, 0, 40)]);
    frame.writeNow();
    expect(part.style.visibility).toBe('');
    expect(part.style.width).toBe('40px');
  });

  describe('the boxes of the pieces', () => {
    it('are the very same for a piece that has not moved, and worked out anew for one that has', () => {
      const die = sprites();
      sprites.set([...die, lying('other#frame', 300, 300, 0, 50)]);
      const first = frame.boxesNow()!;
      sprites.set([...die, lying('other#frame', 360, 300, 0, 50)]);
      const then = frame.boxesNow()!;

      expect(then.get('die')).toBe(first.get('die'));
      expect(then.get('other')!.whole.left).toBe(first.get('other')!.whole.left + 60);
    });

    it('leave a piece that has not moved drawn over one that has come to lie further off', () => {
      const die = sprites();
      sprites.set([...die, lying('near#frame', 300, 300, 40, 50)]);
      const still = element();
      const near = element();
      frame.place(still, { owner: 'die' });
      frame.place(near, { owner: 'near' });
      frame.writeNow();
      expect(Number(near.style.zIndex)).toBeGreaterThan(Number(still.style.zIndex));

      sprites.set([...die, lying('near#frame', 300, 300, 5, 50)]);
      frame.writeNow();

      expect(Number(still.style.zIndex)).toBeGreaterThan(Number(near.style.zIndex));
    });

    it('are worked out anew once the camera turns, and what is put against them put again', () => {
      const root = element();
      frame.place(root, { owner: 'die' });
      frame.writeNow();
      const camera = TestBed.inject(TableCameraService) as unknown as {
        version: WritableSignal<number>;
        sceneMatrix: () => Matrix3D;
      };
      const halved = new Matrix3D().identity();
      halved.m11 = 0.5;
      halved.m22 = 0.5;
      camera.sceneMatrix = () => halved;
      camera.version.update((version) => version + 1);
      frame.writeNow();

      expect(root.style.transform).toBe('translate(37.5px, 25px)');
    });

    it('are worked out anew once the ground under them is raised', () => {
      sprites.update((drawn) => [...drawn, { ...lying('card#face', 125, 125, 0, 50), order: 0 }]);
      expect(frame.boxesNow()!.get('card')!.onGround).toBe(true);

      const heights = new Int16Array(GROUND_CHUNK_SAMPLE_COUNT).fill(64);
      ground.set(groundSurfaceOf([{ cx: 0, cy: 0, heights, paint: null }]));

      expect(frame.boxesNow()!.get('card')!.onGround).toBeUndefined();
    });
  });

  describe('a piece lying far off the view', () => {
    /** Draws the die at a distance across the table, its box from 25px short of it. */
    function dieAt(x: number): void {
      sprites.set([lying('die#frame', x, 100, 0, 50), lying('die#picture', x, 60, 10, 20)]);
    }

    /** A root of the die with an element within it, put against the die. */
    function rootHolding(child: HTMLElement, anchor: Omit<HudAnchor, 'owner'>): HTMLElement {
      const root = element();
      root.appendChild(child);
      frame.place(root, { owner: 'die' });
      frame.place(child, { owner: 'die', ...anchor });
      return root;
    }

    function sized(width: () => number): HTMLElement {
      const made = element();
      Object.defineProperty(made, 'offsetWidth', { get: width });
      Object.defineProperty(made, 'offsetHeight', { get: () => 10 });
      return made;
    }

    it('leaves out of the page what lies within its root, still putting the root, and brings it back once near', () => {
      dieAt(1300);
      const part = element();
      const root = rootHolding(part, { part: 'picture' });
      frame.writeNow();

      expect(root.style.contentVisibility).toBe('hidden');
      expect(root.style.transform).toBe('translate(1275px, 50px)');
      expect(part.style.transform).toBe('');

      dieAt(100);
      frame.writeNow();
      expect(root.style.contentVisibility).toBe('');
      expect(part.style.transform).toBe('translate(15px, 0px)');
    });

    it('reads nothing of how large what lies within its root is laid out', () => {
      dieAt(1300);
      const read = vi.fn(() => 20);
      const laid = sized(read);
      rootHolding(laid, { part: 'picture', place: 'face' });
      frame.writeNow();
      frame.writeNow();

      expect(read).not.toHaveBeenCalled();
    });

    it('is kept near by as far as an element hung over it reaches', () => {
      dieAt(1300);
      const root = rootHolding(
        sized(() => 600),
        { part: 'picture', place: 'above' }
      );
      frame.writeNow();

      expect(root.style.contentVisibility).toBe('');
    });

    it('is kept near by a point an element of it is put on within the view', () => {
      dieAt(1300);
      const pageOf = vi.spyOn(TestBed.inject(TableSurfaceService), 'pageOf').mockReturnValue({ x: 100, y: 80 });
      const root = rootHolding(element(), { at: { surface: 'floor', x: 1, y: 2, height: 30 } });
      frame.writeNow();
      expect(root.style.contentVisibility).toBe('');

      pageOf.mockReturnValue({ x: 1300, y: 80 });
      frame.writeNow();
      expect(root.style.contentVisibility).toBe('hidden');
    });

    it('reads again how large its elements are once something within its root changes, and not before', async () => {
      dieAt(1300);
      let width = 10;
      const label = sized(() => width);
      const root = rootHolding(label, { part: 'picture', place: 'above' });
      frame.writeNow();
      expect(root.style.contentVisibility).toBe('hidden');

      width = 600;
      frame.writeNow();
      expect(root.style.contentVisibility).toBe('hidden');

      label.append('longer');
      await new Promise((resolve) => setTimeout(resolve));
      frame.writeNow();
      expect(root.style.contentVisibility).toBe('');
    });

    it('is never left out while something within its root has the focus', () => {
      dieAt(1300);
      const button = document.createElement('button');
      const root = rootHolding(button, { part: 'picture' });
      document.body.appendChild(root);
      try {
        button.focus();
        frame.writeNow();
        expect(root.style.contentVisibility).toBe('');

        button.blur();
        frame.writeNow();
        expect(root.style.contentVisibility).toBe('hidden');
      } finally {
        root.remove();
      }
    });

    it('is no longer left out once its root is no longer put', () => {
      dieAt(1300);
      const root = element();
      const stop = frame.place(root, { owner: 'die' });
      frame.writeNow();
      expect(root.style.contentVisibility).toBe('hidden');

      stop();
      expect(root.style.contentVisibility).toBe('');
    });
  });

  it('leaves an element where it was once it is no longer put', () => {
    const root = element();
    const stop = frame.place(root, { owner: 'die' });
    frame.writeNow();
    stop();

    sprites.set([lying('die#frame', 500, 500, 0, 50)]);
    frame.writeNow();

    expect(root.style.transform).toBe('translate(75px, 50px)');
  });
});
