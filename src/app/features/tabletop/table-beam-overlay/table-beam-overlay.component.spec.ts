import { TestBed } from '@angular/core/testing';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { Matrix3D } from '@axe/core/transform/matrix-3d';
import { DEFAULT_TABLE_CAMERA_VIEW, TableLayout } from '@axe/domain/tabletop/camera/table-camera';
import { LightBeam, LightGlow } from '@axe/domain/tabletop/vision-scene';
import { TableBeamOverlayComponent } from '@axe/features/tabletop/table-beam-overlay/table-beam-overlay.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const layout: TableLayout = { left: 0, top: 30, width: 1280, height: 770, boardWidth: 1000, boardHeight: 1000 };

const beam: LightBeam = {
  width: 120,
  height: 200,
  clip: 'polygon(50% 0%, 0% 100%, 100% 100%)',
  color: '#ffcc66',
  fins: ['matrix3d(1,0,0,0,0,0,-1,0,0,1,0,0,240,300,150,1)', 'matrix3d(0,1,0,0,0,0,-1,0,-1,0,0,0,300,240,150,1)'],
  origin: { x: 300, y: 300, z: 150 },
};

const floorGlow: LightGlow = { x: 500, y: 400, z: 60, size: 40, color: '#ffeeaa', transform: null };

const wallGlow: LightGlow = {
  x: 0,
  y: 300,
  z: 80,
  size: 40,
  color: '#ffeeaa',
  transform: 'matrix3d(0,1,0,0,0,0,-1,0,1,0,0,0,0,280,100,1)',
};

describe('TableBeamOverlayComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [TableBeamOverlayComponent], providers: [...TEST_PROVIDERS] });
    const vision = TestBed.inject(VisionService);
    vi.spyOn(vision, 'lightBeams').mockReturnValue([beam]);
    vi.spyOn(vision, 'lightGlows').mockReturnValue([floorGlow, wallGlow]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function overlay(withCamera = true): HTMLElement {
    if (withCamera) {
      const camera = TestBed.inject(TableCameraService);
      camera.setLayout(layout);
      camera.showView(DEFAULT_TABLE_CAMERA_VIEW);
    }
    const fixture = TestBed.createComponent(TableBeamOverlayComponent);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('lays the fins of a beam on the screen, carried through the camera from where they hang', () => {
    const laid = TestBed.inject(TableCameraService);
    const [first, second] = Array.from(overlay().querySelectorAll<HTMLElement>('div'));

    const onScreen = laid.screenMatrixOf()!;
    expect(first.style.transform).toBe(onScreen(new Matrix3D().setCSS(beam.fins[0])));
    expect(second.style.transform).toBe(onScreen(new Matrix3D().setCSS(beam.fins[1])));
    expect(first.style.clipPath).toBe(beam.clip);
  });

  it('stands a glow facing the screen where the canvas draws its light, and lays one on a wall flat against it', () => {
    const camera = TestBed.inject(TableCameraService);
    const [, , floor, wall] = Array.from(overlay().querySelectorAll<HTMLElement>('div'));

    const at = camera.screenOf()!(floorGlow.x, floorGlow.y, floorGlow.z);
    expect(floor.style.transform).toBe(`translate(${at.x}px, ${at.y}px) scale(${at.scale}) translate(-50%, -50%)`);
    expect(wall.style.transform).toBe(camera.screenMatrixOf()!(new Matrix3D().setCSS(wallGlow.transform!)));
  });

  it('puts out the glows and the beams whose light a block stands before, and has them back once it does not', () => {
    const hides = vi.spyOn(TestBed.inject(TablePickService), 'hiddenByBlocks').mockReturnValue([true, false, true]);
    const camera = TestBed.inject(TableCameraService);
    const host = overlay();
    const opacities = () => Array.from(host.querySelectorAll<HTMLElement>('div')).map((each) => each.style.opacity);

    expect(opacities()).toEqual(['0', '0', '0.55', '0']);
    expect(hides).toHaveBeenLastCalledWith([beam.origin, floorGlow, wallGlow]);

    hides.mockReturnValue([false, true, false]);
    camera.showView({ ...DEFAULT_TABLE_CAMERA_VIEW, rotateZ: 100 });
    TestBed.tick();
    expect(opacities()).toEqual(['0.16', '0.16', '0', '0.55']);
  });

  it('does not ask again what stands before the lights as a view without perspective is slid or brought nearer', () => {
    const hides = vi.spyOn(TestBed.inject(TablePickService), 'hiddenByBlocks').mockReturnValue([false, false, false]);
    const camera = TestBed.inject(TableCameraService);
    const flat = { ...DEFAULT_TABLE_CAMERA_VIEW, orthographic: true };
    overlay();
    camera.showView(flat);
    TestBed.tick();
    const asked = hides.mock.calls.length;

    camera.showView({ ...flat, positionX: 300, positionZ: -500 });
    TestBed.tick();
    expect(hides).toHaveBeenCalledTimes(asked);

    camera.showView({ ...flat, rotateZ: 100 });
    TestBed.tick();
    expect(hides).toHaveBeenCalledTimes(asked + 1);

    camera.setLayout({ ...layout, boardWidth: 1500 });
    camera.showView({ ...flat, rotateZ: 100 });
    TestBed.tick();
    expect(hides).toHaveBeenCalledTimes(asked + 2);
  });

  it('asks again what stands before the lights as a view in perspective is slid', () => {
    const hides = vi.spyOn(TestBed.inject(TablePickService), 'hiddenByBlocks').mockReturnValue([false, false, false]);
    const camera = TestBed.inject(TableCameraService);
    overlay();
    const asked = hides.mock.calls.length;

    camera.showView({ ...DEFAULT_TABLE_CAMERA_VIEW, positionX: 300 });
    TestBed.tick();

    expect(hides).toHaveBeenCalledTimes(asked + 1);
  });

  it('lays nothing before the camera is set', () => {
    expect(overlay(false).querySelectorAll('div')).toHaveLength(0);
  });
});
