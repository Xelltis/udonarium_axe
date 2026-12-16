import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { HudAnchor, HudFrameService } from '@axe/application/tabletop/hud-frame.service';
import { TableCameraService } from '@axe/application/tabletop/table-camera.service';
import { Matrix3D } from '@axe/core/transform/matrix-3d';
import { BlockFacePlane } from '@axe/domain/tabletop/board-switch/block-face';
import { tableSceneMatrix } from '@axe/domain/tabletop/camera/table-camera';
import { FaintPressService } from '@axe/features/tabletop/board-switch/faint-press.service';
import {
  FaceMark,
  FaintMark,
  HostMarks,
  SwitchMarksService,
} from '@axe/features/tabletop/board-switch/switch-marks.service';
import { TableSwitchMarksComponent } from '@axe/features/tabletop/board-switch/table-switch-marks.component';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('TableSwitchMarksComponent', () => {
  const marks = signal<readonly HostMarks[]>([]);
  const faintMarks = signal<readonly FaintMark[]>([]);
  let press: ReturnType<typeof vi.fn>;
  let openMenu: ReturnType<typeof vi.fn>;
  let entryOf: ReturnType<typeof vi.fn>;
  const scene = signal<Matrix3D | null>(new Matrix3D());
  let placed: [HTMLElement, HudAnchor][];

  beforeEach(() => {
    marks.set([]);
    faintMarks.set([]);
    press = vi.fn();
    openMenu = vi.fn();
    entryOf = vi.fn(() => ({ element: null, press, openMenu }));
    scene.set(new Matrix3D());
    placed = [];
    TestBed.configureTestingModule({
      providers: [
        ...TEST_PROVIDERS,
        { provide: SwitchMarksService, useValue: { marks, faintMarks } },
        { provide: FaintPressService, useValue: { entryOf } },
        {
          provide: TableCameraService,
          useValue: {
            version: signal(0),
            sceneMatrix: () => scene(),
            inverseSceneMatrix: () => scene()?.invert(new Matrix3D()) ?? null,
            layout: { left: 10, top: 20 },
          },
        },
        {
          provide: HudFrameService,
          useValue: {
            place: (element: HTMLElement, anchor: HudAnchor) => {
              placed.push([element, anchor]);
              return () => undefined;
            },
          },
        },
      ],
    });
  });

  function render(): HTMLElement {
    const fixture = TestBed.createComponent(TableSwitchMarksComponent);
    fixture.detectChanges();
    return fixture.nativeElement;
  }

  function chips(root: Element): string[] {
    return [...root.querySelectorAll('[data-testid="switch-mark"]')].map((chip) => chip.textContent!.trim());
  }

  /** The top of a block 100 wide and 50 deep standing at (100, 100), as the camera looks straight down on it. */
  const TOP: BlockFacePlane = {
    middle: { x: 150, y: 125, z: 160 },
    outward: { x: 0, y: 0, z: 1 },
    corners: [
      { x: 100, y: 100, z: 160 },
      { x: 200, y: 100, z: 160 },
      { x: 200, y: 150, z: 160 },
      { x: 100, y: 150, z: 160 },
    ],
  };
  /** The east side of that block, which a camera looking straight down sees edge on. */
  const EAST: BlockFacePlane = {
    middle: { x: 200, y: 125, z: 110 },
    outward: { x: 1, y: 0, z: 0 },
    corners: [
      { x: 200, y: 100, z: 60 },
      { x: 200, y: 150, z: 60 },
      { x: 200, y: 150, z: 160 },
      { x: 200, y: 100, z: 160 },
    ],
  };

  function wallWith(...faces: FaceMark[]): HostMarks {
    return { owner: 'wall', whole: { id: 'lever', label: 'レバー', faded: false }, faces, middle: null };
  }

  function placedOnFaces(): HudAnchor[] {
    return placed.filter(([element]) => element.matches('[data-testid="switch-mark-on-face"]')).map(([, at]) => at);
  }

  it('puts the mark of a face the camera sees with room for it on the middle of the face, and lists the rest under the thing', () => {
    marks.set([
      wallWith(
        { id: 'hatch', label: '扉', faded: true, face: TOP },
        { id: 'door', label: '隠し通路（東の面）', faded: false, face: EAST }
      ),
    ]);

    const root = render();
    const host = root.querySelector('[data-testid="switch-marks"]')!;

    expect(host.getAttribute('data-owner')).toBe('wall');
    expect(chips(host.querySelector('[data-testid="switch-marks-listed"]')!)).toEqual([
      'touch_appレバー',
      'touch_app隠し通路（東の面）',
    ]);
    expect(chips(host.querySelector('[data-testid="switch-mark-on-face"]')!)).toEqual(['touch_app扉']);
    expect(placed.find(([element]) => element === host)?.[1]).toEqual({ owner: 'wall' });
    expect(placedOnFaces()).toEqual([{ owner: 'wall', at: { surface: 'floor', x: 150, y: 125, height: 160 } }]);
    expect(host.querySelector('[data-faded]')!.textContent).toContain('扉');
  });

  it('lists the mark of a face too small on the screen for it, and of a face turned from the camera', () => {
    marks.set([
      wallWith(
        { id: 'long', label: 'とても長い名前の隠し扉です', faded: false, face: TOP },
        { id: 'under', label: '底', faded: false, face: { ...TOP, outward: { x: 0, y: 0, z: -1 } } }
      ),
    ]);

    const root = render();

    expect(chips(root.querySelector('[data-testid="switch-marks-listed"]')!)).toEqual([
      'touch_appレバー',
      'touch_appとても長い名前の隠し扉です',
      'touch_app底',
    ]);
    expect(placedOnFaces()).toEqual([]);
  });

  it('lists the marks of the faces before the table has a camera', () => {
    scene.set(null);
    marks.set([wallWith({ id: 'hatch', label: '扉', faded: false, face: TOP })]);

    expect(chips(render())).toEqual(['touch_appレバー', 'touch_app扉']);
    expect(placedOnFaces()).toEqual([]);
  });

  it('lists the mark of a face behind the eye, or reaching round behind it with the camera brought right up to it', () => {
    const behind = new Matrix3D();
    behind.m44 = -1;
    const near = tableSceneMatrix(
      { positionX: 0, positionY: 150, positionZ: 2846, rotateX: 20, rotateY: 0, rotateZ: 0, orthographic: false },
      { left: 0, top: 0, width: 1280, height: 800, boardWidth: 300, boardHeight: 250 }
    );

    for (const camera of [behind, near]) {
      scene.set(camera);
      placed = [];
      marks.set([wallWith({ id: 'hatch', label: '扉', faded: false, face: TOP })]);

      expect(chips(render())).toEqual(['touch_appレバー', 'touch_app扉']);
      expect(placedOnFaces()).toEqual([]);
    }
  });

  it('puts the mark of a thing the table draws no box round where its middle is drawn on the screen', () => {
    marks.set([
      {
        owner: 'field',
        whole: { id: 'swamp', label: '毒の沼', faded: false },
        faces: [],
        middle: { x: 150, y: 90, z: 0 },
      },
    ]);

    const root = render();
    const chip = root.querySelector('[data-testid="switch-mark"]')!;
    const at = chip.parentElement!;

    expect(root.querySelector('[data-testid="switch-marks"]')).toBeNull();
    expect(chip.textContent).toContain('毒の沼');
    expect([at.style.left, at.style.top]).toEqual(['140px', '70px']);
    expect(placed).toEqual([]);
  });

  it('draws no mark for a thing behind the eye, as one walking about in first person leaves behind', () => {
    const behind = new Matrix3D();
    behind.m44 = -1;
    scene.set(behind);
    marks.set([
      {
        owner: 'field',
        whole: { id: 'swamp', label: '毒の沼', faded: false },
        faces: [],
        middle: { x: 150, y: 90, z: 0 },
      },
    ]);

    expect(chips(render())).toEqual([]);
  });

  it('draws no mark before the table has a camera', () => {
    scene.set(null);
    marks.set([
      {
        owner: 'field',
        whole: { id: 'swamp', label: '毒の沼', faded: false },
        faces: [],
        middle: { x: 150, y: 90, z: 0 },
      },
    ]);

    expect(chips(render())).toEqual([]);
  });

  describe('the faint mark of a thing put out of sight', () => {
    function faintAt(pressable: boolean): FaintMark {
      return {
        owner: 'ruler',
        mark: { id: 'lever', label: '目盛りのレバー', faded: false },
        pressable,
        middle: { x: 150, y: 90, z: 0 },
      };
    }

    it('is a button at the middle of the thing, which presses its switch on a click and opens its menu on a right click', () => {
      faintMarks.set([faintAt(true)]);

      const root = render();
      const button = root.querySelector<HTMLButtonElement>('[data-testid="faint-mark"]')!;
      const click = new MouseEvent('click', { bubbles: true });
      button.dispatchEvent(click);
      const right = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
      button.dispatchEvent(right);

      expect(button.textContent).toContain('touch_app');
      expect(button.textContent).toContain('目盛りのレバー');
      expect([button.style.left, button.style.top]).toEqual(['140px', '70px']);
      expect(entryOf).toHaveBeenCalledWith('ruler');
      expect(press).toHaveBeenCalledWith(click);
      expect(openMenu).toHaveBeenCalledTimes(1);
      expect(right.defaultPrevented).toBe(true);
    });

    it('shows a closed eye where the thing carries no switch to press', () => {
      faintMarks.set([faintAt(false)]);

      expect(render().querySelector('[data-testid="faint-mark"]')!.textContent).toContain('visibility_off');
    });

    it('is drawn for none behind the eye', () => {
      const behind = new Matrix3D();
      behind.m44 = -1;
      scene.set(behind);
      faintMarks.set([faintAt(true)]);

      expect(render().querySelector('[data-testid="faint-mark"]')).toBeNull();
    });
  });
});
