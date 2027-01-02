import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TableCoverService } from '@axe/application/tabletop/table-cover.service';
import { TableVeilService } from '@axe/application/tabletop/table-veil.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { PERF_HEX_SURFACE_CELLS, perfCounters } from '@axe/core/util/perf-counters';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import type { OverlayVision, SceneViewer, VisionScene } from '@axe/domain/tabletop/vision-scene';
import { TableVisionOverlayComponent } from '@axe/features/tabletop/table-vision-overlay/table-vision-overlay.component';
import { BorrowedGlobals } from '@axe/testing/borrowed-globals';
import { contextThatTakesAnything } from '@axe/testing/fake-canvas-context';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

function hexScene(partial: Partial<VisionScene> = {}): VisionScene {
  return {
    darknessEnabled: true,
    fogEnabled: false,
    darknessLevel: 0.9,
    ambientColor: '#05060a',
    globalIllumination: 0,
    gridSize: 50,
    gridType: GridType.HEX_VERTICAL,
    widthPx: 500,
    heightPx: 400,
    lights: [],
    visionSources: [],
    sightSegments: [],
    lightSegments: [],
    shadowCasters: [],
    ...partial,
  };
}

/** The fog over the hex scene's board, ten cells across and eight down, none of them seen yet. */
function fogVision(): OverlayVision {
  return {
    grid: cellGridOf(10, 8, 50, GridType.HEX_VERTICAL),
    visible: new CellBits(80),
    explored: new CellBits(80),
    clipReveals: false,
    fogEnabled: true,
    fogColor: '#aeb9c4',
    veilColor: '#000000',
    veilAlpha: 0.3,
    unexploredAlpha: 1,
    blurPx: 17.5,
    rememberSeen: true,
    clearedStaysLit: false,
  };
}

/** A lamp in the middle of the board, standing still, that lights so far. */
function lampReaching(dimPx: number): VisionScene['lights'][number] {
  return {
    x: 200,
    y: 200,
    z: 25,
    brightPx: dimPx / 2,
    dimPx,
    color: '#ffaa55',
    angle: 360,
    direction: 0,
    pitch: 0,
    revealToAll: false,
    castShadows: false,
    ignoreOcclusion: false,
    animation: 'none',
    sourceId: 'lamp',
    surface: 'floor',
  };
}

describe('TableVisionOverlayComponent on a hex table', () => {
  let fixture: ComponentFixture<TableVisionOverlayComponent>;
  let borrowed: BorrowedGlobals;
  const scene = signal<VisionScene | null>(null);
  const viewer = signal<SceneViewer>({ userId: 'gm', isGameMaster: true });
  const overlayVision = signal<OverlayVision | null>(null);

  beforeEach(async () => {
    borrowed = new BorrowedGlobals();
    borrowed.lendOn(HTMLCanvasElement.prototype, 'getContext', () => contextThatTakesAnything());
    scene.set(null);
    overlayVision.set(null);
    TestBed.configureTestingModule({
      imports: [TableVisionOverlayComponent],
      providers: [
        ...TEST_PROVIDERS,
        { provide: VisionService, useValue: { scene, sceneFromAbove: scene, viewer, overlayVision } },
      ],
    });
    fixture = TestBed.createComponent(TableVisionOverlayComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    perfCounters.enabled = true;
    perfCounters.clear();
  });

  afterEach(() => {
    perfCounters.enabled = false;
    perfCounters.clear();
    fixture.destroy();
    borrowed.giveBack();
  });

  async function show(next: VisionScene): Promise<void> {
    scene.set(next);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  it('builds the board surface once while the scene is rebuilt on the same board', async () => {
    await show(hexScene());
    await show(hexScene({ darknessLevel: 0.5 }));
    await show(hexScene({ darknessLevel: 0.7 }));

    expect(perfCounters.drain().get(PERF_HEX_SURFACE_CELLS)).toBe(1);
  });

  it('stands no canvas on a table with nothing to draw over it', async () => {
    const canvasNow = (): HTMLCanvasElement | null => (fixture.nativeElement as HTMLElement).querySelector('canvas');
    expect(canvasNow()).toBeNull();

    await show(hexScene());
    expect(canvasNow()?.width).toBeGreaterThan(0);

    scene.set(null);
    fixture.detectChanges();
    await fixture.whenStable();
    expect(canvasNow()).toBeNull();

    await show(hexScene());
    expect(canvasNow()?.width).toBeGreaterThan(0);
  });

  it('builds it again for a board of another size', async () => {
    await show(hexScene());
    await show(hexScene({ widthPx: 600 }));

    expect(perfCounters.drain().get(PERF_HEX_SURFACE_CELLS)).toBe(2);
  });

  it('keeps its canvas out of sight, and hands the table’s canvas the fog and the darkness apart', async () => {
    const veil = TestBed.inject(TableVeilService);
    overlayVision.set(fogVision());
    await show(hexScene());
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('canvas')!;
    const first = veil.lightMap()?.revision ?? 0;
    await show(hexScene({ darknessLevel: 0.5 }));

    expect(canvas.classList.contains('invisible')).toBe(true);
    expect(veil.veil()?.canvas).toBe(canvas);
    expect(veil.lightMap()!.revision).toBeGreaterThan(first);
    expect(veil.veil()!.box.width).toBeGreaterThan(0);
    expect(veil.lightMap()?.canvas).not.toBe(canvas);
    expect(veil.lightMap()!.box).toEqual(veil.veil()!.box);
    expect(veil.lightMap()!.darkness).toBeGreaterThan(0);

    await show(hexScene({ darknessEnabled: false, fogEnabled: true }));

    expect(veil.lightMap()).toBeNull();
  });

  it('hands over the glow of a lamp the scene does not light itself, apart from the darkness', async () => {
    const veil = TestBed.inject(TableVeilService);
    const lamp = lampReaching(200);

    await show(hexScene({ lights: [lamp] }));

    expect(veil.glow()?.canvas).not.toBe(veil.lightMap()?.canvas);
    await show(hexScene());

    expect(veil.glow()).toBeNull();
  });

  it('keeps the fog and the darkness at one size however far the lamps reach, and the glow as far out as they do', async () => {
    const veil = TestBed.inject(TableVeilService);
    overlayVision.set(fogVision());
    const sizes: { dark: number[]; fog: number[]; glow: number }[] = [];
    const { gridSize } = hexScene();
    for (const reach of [100, 400]) {
      await show(hexScene({ lights: [lampReaching(reach)] }));
      const [dark, fog, glow] = [veil.lightMap()!, veil.veil()!, veil.glow()!];
      sizes.push({
        dark: [dark.canvas.width, dark.box.x],
        fog: [fog.canvas.width, fog.box.x],
        glow: glow.box.width - dark.box.width,
      });
      expect(glow.canvas.width / glow.box.width).toBeCloseTo(dark.canvas.width / dark.box.width / 2, 2);
    }

    expect(sizes[1].dark).toEqual(sizes[0].dark);
    expect(sizes[1].fog).toEqual(sizes[0].dark);
    expect(sizes.map(({ glow }) => glow)).toEqual([2 * (100 - gridSize), 2 * (400 - gridSize)]);
  });

  it('leaves the fog as it lies while only what is lit changes, and draws it again once more is seen', async () => {
    const veil = TestBed.inject(TableVeilService);
    const drawn = () => [veil.veil()!.revision, veil.lightMap()!.revision];
    overlayVision.set(fogVision());
    await show(hexScene({ lights: [lampReaching(100)] }));
    const [fog, dark] = drawn();

    await show(hexScene({ lights: [lampReaching(200)] }));
    expect(drawn()).toEqual([fog, dark + 1]);

    const walked = new CellBits(80);
    walked.set(3);
    overlayVision.set({ ...fogVision(), explored: walked });
    await show(hexScene({ lights: [lampReaching(200)] }));
    expect(drawn()).toEqual([fog + 1, dark + 2]);

    await show(hexScene({ lights: [lampReaching(200)], widthPx: 600 }));
    expect(drawn()).toEqual([fog + 2, dark + 3]);
  });

  it('draws the glow of a flickering lamp again and again, but not while something lies over the table', async () => {
    const veil = TestBed.inject(TableVeilService);
    const cover = TestBed.inject(TableCoverService);
    const lamp = { ...lampReaching(200), animation: 'flicker' as const };
    await show(hexScene({ lights: [lamp] }));
    const drawn = () => veil.glow()!.revision;

    cover.cover('call', true);
    const held = drawn();
    await new Promise((resolve) => setTimeout(resolve, 160));
    expect(drawn()).toBe(held);

    cover.cover('call', false);
    await new Promise((resolve) => setTimeout(resolve, 160));
    expect(drawn()).toBeGreaterThan(held);
  });

  it('lays no veil over a table without fog, nor holds a canvas of the board’s size for one', async () => {
    const veil = TestBed.inject(TableVeilService);
    await show(hexScene());
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('canvas')!;

    expect(veil.veil()).toBeNull();
    expect([canvas.width, canvas.height]).toEqual([1, 1]);
    expect(veil.lightMap()!.canvas.width).toBeGreaterThan(1);

    overlayVision.set(fogVision());
    await show(hexScene({ darknessLevel: 0.5 }));

    expect(veil.veil()?.canvas).toBe(canvas);
    expect([canvas.width, canvas.height]).toEqual([veil.lightMap()!.canvas.width, veil.lightMap()!.canvas.height]);

    overlayVision.set(null);
    await show(hexScene({ darknessLevel: 0.6 }));

    expect(veil.veil()).toBeNull();
    expect([canvas.width, canvas.height]).toEqual([1, 1]);
  });
});
