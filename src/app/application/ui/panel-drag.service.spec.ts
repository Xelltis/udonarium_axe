import { TestBed } from '@angular/core/testing';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { PanelDragService, PanelDropFrame } from '@axe/application/ui/panel-drag.service';
import { PanelDropZone } from '@axe/application/ui/panel-drag-helpers';
import { DOCK_EDGE_PX, type PanelDocking } from '@axe/domain/ui/panel-dock';
import { DOCKING_PROVIDERS, dockingAtHand, dockStandIns, lateDocking } from '@axe/testing/docked-stand-ins';

function frameAt(
  key: string,
  zone: PanelDropZone | null,
  mayDock = true,
  docking: PanelDocking | null = null
): PanelDropFrame {
  return {
    frameKey: key,
    openTab: (() => ({})) as unknown as PanelDropFrame['openTab'],
    setInitialRotation: () => undefined,
    claimSelf: () => undefined,
    closeTab: () => undefined,
    measureDropZone: () => zone,
    mayDock: () => mayDock,
    handOverAll: () => [],
    takeIn: () => undefined,
    panelCount: () => 1,
    frameSize: () => ({ width: 100, height: 28 }),
    frameDocument: () => document,
    dismissFrame: () => undefined,
    bringForward: () => undefined,
    heldPanels: () => [],
    frontPanel: () => null,
    handOver: () => null,
    arrangeTabs: () => undefined,
    restingBox: () => ({ left: 0, top: 0, width: 100, height: 28 }),
    pose: () => ({ box: { left: 0, top: 0, width: 100, height: 28 }, folded: false, rotation: 0 }),
    isFolded: () => false,
    isShrunk: () => false,
    isAtRest: () => true,
    standAt: () => undefined,
    stackOrder: () => 0,
    raise: () => undefined,
    docking: () => docking,
    dockAt: () => false,
    undock: () => undefined,
  };
}

const bar = { left: 0, top: 0, right: 100, bottom: 28 };

describe('PanelDragService', () => {
  let service: PanelDragService;

  beforeEach(async () => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1280);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(800);
    TestBed.configureTestingModule({ providers: [...DOCKING_PROVIDERS] });
    service = TestBed.inject(PanelDragService);
    await dockingAtHand();
  });

  /** A frame docked at a place of the left column, offered to the dock and to the drag, its bar drawn where given. */
  function dockedLeft(key: string, order: number, barTop: number): PanelDropFrame {
    const docking: PanelDocking = {
      spot: { side: 'left', order },
      before: { left: 0, top: 0, width: 300, height: 300 },
    };
    const frame = frameAt(
      key,
      { bar: { left: 0, top: barTop, right: 300, bottom: barTop + 28 }, strip: null, z: 0 },
      true,
      docking
    );
    TestBed.inject(PanelDockService).register(frame);
    TestBed.inject(PanelDockService).setColumnWidth('left', 300);
    service.register(frame);
    return frame;
  }

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  it('holds nothing until a drag begins', () => {
    expect(service.held()).toBeNull();
    expect(service.target()).toBeNull();
    expect(service.dockAim()).toBeNull();
  });

  it('finds the frame the pointer is over', () => {
    const held = frameAt('held', { bar, strip: null, z: 1 });
    const other = frameAt('other', { bar, strip: null, z: 1 });
    service.register(held);
    service.register(other);

    service.begin(held);
    service.move(50, 14);

    expect(service.target()).toBe(other);
  });

  it('never lands a frame on itself', () => {
    const held = frameAt('held', { bar, strip: null, z: 1 });
    service.register(held);

    service.begin(held);
    service.move(50, 14);

    expect(service.target()).toBeNull();
  });

  it('passes over a frame that will take nothing in', () => {
    const held = frameAt('held', { bar, strip: null, z: 1 });
    service.register(held);
    service.register(frameAt('shut', null));

    service.begin(held);
    service.move(50, 14);

    expect(service.target()).toBeNull();
  });

  it('says where the drag landed, and forgets it', () => {
    const held = frameAt('held', { bar, strip: null, z: 1 });
    const other = frameAt('other', { bar, strip: null, z: 1 });
    service.register(held);
    service.register(other);
    service.begin(held);
    service.move(50, 14);

    expect(service.end()).toEqual({ frame: other, dock: null });
    expect(service.held()).toBeNull();
    expect(service.target()).toBeNull();
  });

  it('lands nothing where the pointer ended up over no bar and near no edge', () => {
    const held = frameAt('held', { bar, strip: null, z: 1 });
    service.register(held);
    service.register(frameAt('other', { bar, strip: null, z: 1 }));
    service.begin(held);
    service.move(50, 14);

    service.move(50, 400);

    expect(service.end()).toEqual({ frame: null, dock: null });
  });

  it('aims a panel carried near an edge at that side, as wide as it is carried, and docks it there once let go of', () => {
    const held = frameAt('held', { bar, strip: null, z: 1 });
    service.register(held);
    service.begin(held, () => ({ width: 360, height: 300 }));

    service.move(1280 - DOCK_EDGE_PX, 400);
    expect(service.dockAim()).toEqual({
      landing: { side: 'right', place: 0, join: false },
      size: { width: 360, height: 300 },
    });

    service.move(640, 400);
    expect(service.dockAim()).toBeNull();

    service.move(4, 400);
    expect(service.end()).toEqual({ frame: null, dock: { side: 'left', place: 0, join: false } });
    expect(service.dockAim()).toBeNull();
  });

  it('aims a panel carried beside a panel docked alone at the place nearest the pointer', () => {
    dockStandIns({ left: 300 });
    const held = frameAt('held', { bar, strip: null, z: 1 });
    service.register(held);
    service.begin(held);

    service.move(4, 100);
    expect(service.dockAim()?.landing).toEqual({ side: 'left', place: 0, join: false });
    service.move(4, 700);
    expect(service.end().dock).toEqual({ side: 'left', place: 1, join: false });
  });

  /** A left column as full as it is drawn on this screen: six panels, which leave no room for a seventh. */
  function fullLeft(): PanelDropFrame[] {
    return [0, 133, 267, 400, 533, 667].map((top, order) => dockedLeft(`docked-${order}`, order, top));
  }

  it('lands a panel carried beside a full column in the panel docked under the pointer, rather than docking it', () => {
    const column = fullLeft();
    const held = frameAt('held', { bar, strip: null, z: 1 });
    service.register(held);
    service.begin(held);

    service.move(4, 200);
    expect(service.target()).toBe(column[1]);
    expect(service.dockAim()?.landing).toEqual({ side: 'left', place: 1, join: true });

    service.move(4, 700);
    expect(service.end()).toEqual({ frame: column[5], dock: null });
  });

  it('aims nothing at a full column whose panel under the pointer is the one carried out of', () => {
    const column = fullLeft();

    service.begin(column[0]);
    service.move(4, 50);

    expect(service.target()).toBeNull();
    expect(service.dockAim()).toBeNull();
    expect(service.end()).toEqual({ frame: null, dock: null });
  });

  it('docks a panel carried right against the top beside the panel docked there, and takes it in by the bar a little below', () => {
    const docking: PanelDocking = {
      spot: { side: 'top', order: 0 },
      before: { left: 0, top: 0, width: 300, height: 300 },
    };
    const band = frameAt(
      'band',
      { bar: { left: 0, top: 0, right: 1280, bottom: 28 }, strip: null, z: 0 },
      true,
      docking
    );
    TestBed.inject(PanelDockService).register(band);
    TestBed.inject(PanelDockService).setColumnWidth('top', 200);
    service.register(band);
    const held = frameAt('held', { bar, strip: null, z: 1 });
    service.register(held);
    service.begin(held);

    service.move(1000, 2);
    expect(service.target()).toBeNull();
    expect(service.dockAim()?.landing).toEqual({ side: 'top', place: 1, join: false });

    service.move(1000, 14);
    expect(service.target()).toBe(band);
    expect(service.dockAim()).toBeNull();
  });

  it('takes a panel carried over the bar of a floating frame at an edge in, rather than docking it', () => {
    const floating = frameAt('floating', { bar: { left: 0, top: 300, right: 300, bottom: 328 }, strip: null, z: 0 });
    service.register(floating);
    const held = frameAt('held', { bar, strip: null, z: 1 });
    service.register(held);
    service.begin(held);

    service.move(4, 310);

    expect(service.target()).toBe(floating);
    expect(service.dockAim()).toBeNull();
  });

  it('aims nothing until the docking code is at hand', () => {
    TestBed.resetTestingModule();
    const fresh = TestBed.inject(PanelDragService);
    const held = frameAt('held', { bar, strip: null, z: 1 });
    fresh.register(held);
    fresh.begin(held);

    fresh.move(4, 400);

    expect(fresh.dockAim()).toBeNull();
    expect(fresh.end().dock).toBeNull();
  });

  describe('when the docking code comes while something is carried', () => {
    let arrive: () => Promise<void>;
    let late: PanelDragService;

    beforeEach(() => {
      TestBed.resetTestingModule();
      const docking = lateDocking();
      TestBed.configureTestingModule({ providers: docking.providers });
      late = TestBed.inject(PanelDragService);
      arrive = docking.arrive;
    });

    it('aims a panel held still at an edge there once the code is at hand', async () => {
      const held = frameAt('held', { bar, strip: null, z: 1 });
      late.register(held);
      late.begin(held, () => ({ width: 360, height: 300 }));
      late.move(4, 400);
      expect(late.dockAim()).toBeNull();

      await arrive();

      expect(late.dockAim()).toEqual({
        landing: { side: 'left', place: 0, join: false },
        size: { width: 360, height: 300 },
      });
      expect(late.end().dock).toEqual({ side: 'left', place: 0, join: false });
    });

    it('aims a tool held still at an edge there once the code is at hand', async () => {
      late.beginTool(() => ({ width: 200, height: 40 }));
      late.moveTool(4, 400);
      expect(late.dockAim()).toBeNull();

      await arrive();

      expect(late.dockAim()).toEqual({
        landing: { side: 'left', place: 0, join: false },
        size: { width: 200, height: 40 },
        tool: true,
      });
      expect(late.endTool()).toEqual({ side: 'left', place: 0, join: false });
    });

    it('aims nothing for a carry let go of before the code came, nor for one not moved yet', async () => {
      const held = frameAt('held', { bar, strip: null, z: 1 });
      late.register(held);
      late.begin(held);
      late.move(4, 400);
      late.end();
      await arrive();
      expect(late.dockAim()).toBeNull();

      late.beginTool(() => ({ width: 200, height: 40 }));
      await arrive();
      expect(late.dockAim()).toBeNull();
    });
  });

  it('lands a panel let go of on a bar at the edge in that frame, rather than docking it', () => {
    const held = frameAt('held', { bar, strip: null, z: 1 });
    const other = frameAt('other', { bar, strip: null, z: 1 });
    service.register(held);
    service.register(other);
    service.begin(held);

    service.move(4, 14);

    expect(service.dockAim()).toBeNull();
    expect(service.end()).toEqual({ frame: other, dock: null });
  });

  it('docks nothing that may not be docked', () => {
    const shut = frameAt('shut', { bar, strip: null, z: 1 }, false);
    service.register(shut);
    service.begin(shut);
    service.move(4, 400);

    expect(service.dockAim()).toBeNull();
    expect(service.end().dock).toBeNull();
  });

  it('forgets a frame that has gone, drag and all', () => {
    const held = frameAt('held', { bar, strip: null, z: 1 });
    const other = frameAt('other', { bar, strip: null, z: 1 });
    service.register(held);
    const forget = service.register(other);
    service.begin(held);
    service.move(50, 14);

    forget();
    service.move(50, 14);

    expect(service.target()).toBeNull();
  });

  it('gives up the drag when it is called off', () => {
    const held = frameAt('held', { bar, strip: null, z: 1 });
    service.register(held);
    service.begin(held);
    service.move(4, 400);

    service.cancel();

    expect(service.held()).toBeNull();
    expect(service.dockAim()).toBeNull();
  });
});
