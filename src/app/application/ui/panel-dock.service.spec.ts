import { computed, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DockingChoiceService } from '@axe/application/ui/docking-choice.service';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { PanelDockService, TABLE_LEFT_PROPERTY, TABLE_RIGHT_PROPERTY } from '@axe/application/ui/panel-dock.service';
import {
  type DockableFrame,
  PANEL_DOCK_DRIVER_LOADER,
  type PanelDockDriver,
} from '@axe/application/ui/panel-dock-driver';
import { COMPACT_VIEWPORT_QUERY, ViewportService } from '@axe/application/ui/viewport.service';
import {
  DOCK_ISLAND_GAP_PX,
  DOCK_SCREEN_LEAST_PX,
  DOCK_STOWED_PX,
  DOCK_TABLE_LEAST_PX,
  DOCK_TOOL_COLUMN_MOST_PX,
  type DockSide,
  type PanelDocking,
} from '@axe/domain/ui/panel-dock';
import { dockStandIns } from '@axe/testing/docked-stand-ins';

/** How far the table stands in beside a column, past the column itself: the gaps either side of its island. */
const GAPS = 2 * DOCK_ISLAND_GAP_PX;

describe('PanelDockService', () => {
  const compact = signal(false);
  const overlay = signal(false);
  const chosen = signal(true);

  function setup(width = 1280, height = 800, loader: (() => Promise<PanelDockDriver>) | null = null): PanelDockService {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(width);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(height);
    TestBed.configureTestingModule({
      providers: [
        { provide: ViewportService, useValue: { isCompact: compact } },
        { provide: OverlayModeService, useValue: { active: overlay } },
        { provide: DockingChoiceService, useValue: { chosen } },
        { provide: PANEL_DOCK_DRIVER_LOADER, useValue: loader },
      ],
    });
    return TestBed.inject(PanelDockService);
  }

  /** A frame offered to the dock, docked where it is told to be, its column made as wide as asked. */
  function frameOf(dock: PanelDockService) {
    const docking = signal<PanelDocking | null>(null);
    const leave = dock.register({ docking, isFolded: () => false });
    return {
      dockAt: (side: DockSide, width = 300) => {
        dock.setColumnWidth(side, width);
        docking.set({ spot: { side, order: 0 }, before: { left: 40, top: 60, width, height: 400 } });
      },
      undock: () => docking.set(null),
      leave,
    };
  }

  /** A tool docked at a side, laid out at the size given, standing at the order given there. */
  function toolAt(dock: PanelDockService, side: DockSide, size: { width: number; height: number }, order = 0) {
    const docking: PanelDocking = { spot: { side, order }, before: { left: 40, top: 60, ...size } };
    return dock.register({
      docking: () => docking,
      isFolded: () => false,
      toolName: () => `tool-${order}`,
      toolTitle: () => `tool ${order}`,
      toolWidth: () => size.width,
      toolHeight: () => size.height,
    } as DockableFrame);
  }

  function written(): { left: string; right: string } {
    const style = document.documentElement.style;
    return { left: style.getPropertyValue(TABLE_LEFT_PROPERTY), right: style.getPropertyValue(TABLE_RIGHT_PROPERTY) };
  }

  afterEach(() => {
    compact.set(false);
    overlay.set(false);
    chosen.set(true);
    TestBed.resetTestingModule();
    document.documentElement.style.removeProperty(TABLE_LEFT_PROPERTY);
    document.documentElement.style.removeProperty(TABLE_RIGHT_PROPERTY);
    vi.restoreAllMocks();
  });

  it('leaves the table the whole window, and writes nothing, while nothing is docked', () => {
    const dock = setup();
    frameOf(dock);
    TestBed.tick();

    expect(dock.columns()).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
    expect(dock.docked()).toBe(false);
    expect(dock.tableRange()).toEqual({ left: 0, top: 0, right: 1280, bottom: 800, width: 1280, height: 800 });
    expect(written()).toEqual({ left: '', right: '' });
  });

  it('draws a column as wide as kept at each side a panel is docked at, and leaves the table the rest', () => {
    const dock = setup();
    frameOf(dock).dockAt('left', 300);
    frameOf(dock).dockAt('right', 200);
    TestBed.tick();

    expect(dock.docked()).toBe(true);
    expect(dock.tableRange()).toEqual({
      left: 300 + GAPS,
      top: 0,
      right: 1280 - 200 - GAPS,
      bottom: 800,
      width: 1280 - 300 - 200 - 2 * GAPS,
      height: 800,
    });
    expect(written()).toEqual({ left: `${300 + GAPS}px`, right: `${200 + GAPS}px` });
  });

  it('draws no column at a side kept a width where no panel is docked', () => {
    const dock = setup();
    dock.setColumnWidth('left', 300);

    expect(dock.columns()).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
    expect(dock.asked()).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
  });

  it('takes a column away with the panel docked in it, however the panel goes, and what it wrote with it', () => {
    const dock = setup();
    const undocked = frameOf(dock);
    const closed = frameOf(dock);
    undocked.dockAt('left');
    closed.dockAt('right', 320);
    TestBed.tick();

    undocked.undock();
    closed.leave();
    TestBed.tick();

    expect(dock.docked()).toBe(false);
    expect(dock.dockedFrames()).toEqual([]);
    expect(written()).toEqual({ left: '', right: '' });
    expect(dock.tableRange().width).toBe(1280);
  });

  describe('putting a column away', () => {
    it('draws a column put away as its strip and gives the table the rest, keeping how wide it opens again', () => {
      const dock = setup();
      frameOf(dock).dockAt('left', 360);
      frameOf(dock).dockAt('right', 200);
      TestBed.tick();

      dock.stow('left');
      TestBed.tick();

      expect(dock.isStowed('left')).toBe(true);
      expect(dock.columns()).toEqual({ left: DOCK_STOWED_PX, right: 200, top: 0, bottom: 0 });
      expect(dock.openColumns()).toEqual({ left: 360, right: 200, top: 0, bottom: 0 });
      expect(dock.tableRange().left).toBe(DOCK_STOWED_PX + GAPS);
      expect(written()).toEqual({ left: `${DOCK_STOWED_PX + GAPS}px`, right: `${200 + GAPS}px` });

      dock.unstow('left');
      TestBed.tick();

      expect(dock.isStowed('left')).toBe(false);
      expect(dock.columns()).toEqual({ left: 360, right: 200, top: 0, bottom: 0 });
      expect(written()).toEqual({ left: `${360 + GAPS}px`, right: `${200 + GAPS}px` });
    });

    it('puts nothing away on a screen no column is drawn on, and puts it away again once one is', () => {
      const dock = setup();
      frameOf(dock).dockAt('left', 360);
      dock.stow('left');

      compact.set(true);
      expect(dock.isStowed('left')).toBe(false);

      compact.set(false);
      expect(dock.isStowed('left')).toBe(true);
      expect(dock.columns().left).toBe(DOCK_STOWED_PX);
    });

    it('puts nothing away at an edge no panel is docked at', () => {
      const dock = setup();
      frameOf(dock).dockAt('right', 200);

      dock.stow('left');

      expect(dock.stowed()).toEqual([]);
      expect(dock.columns().left).toBe(0);
    });

    it('puts away an edge where only tools stand, and stops drawing its strip once the last tool goes', () => {
      const dock = setup();
      const leave = toolAt(dock, 'right', { width: 240, height: 120 });

      expect(dock.holdsAny('right')).toBe(true);
      expect(dock.holdsPanel('right')).toBe(false);

      dock.stow('right');

      expect(dock.stowed()).toEqual(['right']);
      expect(dock.columns().right).toBe(DOCK_STOWED_PX);
      expect(dock.openColumns().right).toBe(240);

      leave();

      expect(dock.holdsAny('right')).toBe(false);
      expect(dock.stowed()).toEqual([]);
      expect(dock.columns().right).toBe(0);
    });

    it('stops drawing the strip once the last panel at the edge goes', () => {
      const dock = setup();
      const first = frameOf(dock);
      first.dockAt('left', 360);
      dock.stow('left');
      first.undock();

      expect(dock.stowed()).toEqual([]);
      expect(dock.columns().left).toBe(0);
    });
  });

  it('keeps a strip under the table while something is docked, and gives it back as it is asked for no longer', () => {
    const dock = setup();
    const chat = frameOf(dock);
    dock.setStrip(276);
    expect(dock.columns().under).toBeUndefined();

    chat.dockAt('right', 472);
    expect(dock.columns().under).toBe(276);
    expect(dock.tableRange().bottom).toBe(800 - 276 - GAPS);

    dock.setStrip(0);
    expect(dock.columns().under).toBeUndefined();
    expect(dock.tableRange().bottom).toBe(800);
  });

  describe('an edge where only tools stand', () => {
    it('draws a column as wide as its widest tool and a band as high as its highest', () => {
      const dock = setup();
      toolAt(dock, 'right', { width: 240, height: 120 }, 0);
      toolAt(dock, 'right', { width: 300, height: 200 }, 1);
      toolAt(dock, 'bottom', { width: 500, height: 60 }, 0);
      toolAt(dock, 'bottom', { width: 400, height: 72 }, 1);

      expect(dock.asked()).toEqual({ left: 0, right: 300, top: 0, bottom: 72 });
    });

    it('draws a column no wider than a tool reflowed to it needs, however wide the tool is of itself, till its edge is dragged', () => {
      const dock = setup();
      toolAt(dock, 'left', { width: 1040, height: 46 });
      expect(dock.columns().left).toBe(DOCK_TOOL_COLUMN_MOST_PX);

      dock.setToolEdge('left', 420);

      expect(dock.columns().left).toBe(420);
    });

    it('draws a column as wide as its edge is dragged to, narrower than its widest tool too, and a band as high as its highest tool whatever is asked of it', () => {
      const dock = setup();
      toolAt(dock, 'right', { width: 300, height: 120 });
      toolAt(dock, 'bottom', { width: 500, height: 72 });

      dock.setToolEdge('right', 220);
      dock.setToolEdge('bottom', 40);

      expect(dock.asked()).toEqual({ left: 0, right: 220, top: 0, bottom: 72 });

      dock.setToolEdge('bottom', 120);

      expect(dock.asked().bottom).toBe(72);
    });

    it('gives a column of tools alone an edge to drag, and a band of tools alone none until a panel stands in it', () => {
      const dock = setup();
      toolAt(dock, 'right', { width: 300, height: 120 });
      toolAt(dock, 'top', { width: 500, height: 46 });

      expect(dock.resizable('right')).toBe(true);
      expect(dock.resizable('top')).toBe(false);
      expect(dock.resizable('left')).toBe(false);

      frameOf(dock).dockAt('top', 200);

      expect(dock.resizable('top')).toBe(true);
    });

    it('draws a column as wide as kept for its panel once a panel stands beside the tools', () => {
      const dock = setup();
      toolAt(dock, 'left', { width: 240, height: 120 }, 1);
      dock.setToolEdge('left', 200);

      frameOf(dock).dockAt('left', 360);

      expect(dock.asked().left).toBe(360);
    });
  });

  it('fits the columns to the window as it is resized', () => {
    const dock = setup();
    frameOf(dock).dockAt('left', 400);
    frameOf(dock).dockAt('right', 600);
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(1000);

    expect(dock.tableRange().width).toBe(DOCK_TABLE_LEAST_PX);
    window.dispatchEvent(new Event('resize'));
    TestBed.tick();
    const columns = dock.columns();
    expect(columns.left + columns.right).toBe(1000 - DOCK_TABLE_LEAST_PX - 2 * GAPS);
    expect(dock.screen()).toEqual({ width: 1000, height: 800 });
    expect(written().left).toBe(`${columns.left + GAPS}px`);
  });

  it('has what is worked out from the range follow the window as it is resized, with nothing docked', () => {
    const dock = setup();
    const width = computed(() => dock.tableRange().width);
    expect(width()).toBe(1280);

    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(820);
    window.dispatchEvent(new Event('resize'));

    expect(width()).toBe(820);
  });

  it('draws no column on a compact screen, and draws the column again on a wider one', () => {
    const dock = setup();
    frameOf(dock).dockAt('left', 300);
    compact.set(true);
    TestBed.tick();

    expect(dock.allowed()).toBe(false);
    expect(dock.roomy()).toBe(false);
    expect(dock.tableRange().left).toBe(0);
    expect(written().left).toBe('');

    compact.set(false);
    TestBed.tick();
    expect(dock.tableRange().left).toBe(300 + GAPS);
    expect(written().left).toBe(`${300 + GAPS}px`);
  });

  it('draws no column on the screen laid over a stream', () => {
    const dock = setup();
    overlay.set(true);
    frameOf(dock).dockAt('left', 300);

    expect(dock.allowed()).toBe(false);
    expect(dock.roomy()).toBe(false);
    expect(dock.docked()).toBe(false);
    expect(dock.tableRange().width).toBe(1280);
  });

  it('draws no column where this browser turned docking off, and draws it again once turned on', () => {
    const dock = setup();
    frameOf(dock).dockAt('left', 300);
    chosen.set(false);
    TestBed.tick();

    expect(dock.allowed()).toBe(false);
    expect(dock.roomy()).toBe(true);
    expect(dock.docked()).toBe(false);
    expect(dock.tableRange().width).toBe(1280);

    chosen.set(true);
    TestBed.tick();
    expect(dock.allowed()).toBe(true);
    expect(dock.tableRange().left).toBe(300 + GAPS);
  });

  it('draws no column on a window narrower than docking is offered on', () => {
    const dock = setup(DOCK_SCREEN_LEAST_PX - 1);
    frameOf(dock).dockAt('left', 200);

    expect(dock.docked()).toBe(false);
  });

  it('gives a window a panel was taken out into the whole of itself, beside the columns of the app’s own', () => {
    const dock = setup();
    dockStandIns({ left: 300 });
    const elsewhere = { innerWidth: 520, innerHeight: 680 } as Window;

    expect(dock.tableRangeIn(window).left).toBe(300 + GAPS);
    expect(dock.tableRangeIn(elsewhere)).toEqual({ left: 0, top: 0, right: 520, bottom: 680, width: 520, height: 680 });
  });

  it('takes the same narrowest screen as the one laid out for a phone', () => {
    expect(COMPACT_VIEWPORT_QUERY).toContain(`(max-width: ${DOCK_SCREEN_LEAST_PX - 1}px)`);
  });

  describe('fetching the docking code', () => {
    it('fetches it once, however often it is asked for, and holds it from then on', async () => {
      const driver = {} as PanelDockDriver;
      const loader = vi.fn(() => Promise.resolve(driver));
      const dock = setup(1280, 800, loader);

      expect(dock.driver()).toBeNull();
      const [first, second] = await Promise.all([dock.load(), dock.load()]);
      await dock.load();

      expect(first).toBe(driver);
      expect(second).toBe(driver);
      expect(dock.driver()).toBe(driver);
      expect(loader).toHaveBeenCalledOnce();
    });

    it('answers with none where it cannot be fetched, and tries again when asked again', async () => {
      const driver = {} as PanelDockDriver;
      const loader = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce(driver);
      const dock = setup(1280, 800, loader);

      expect(await dock.load()).toBeNull();
      expect(dock.driver()).toBeNull();
      expect(await dock.load()).toBe(driver);
      expect(loader).toHaveBeenCalledTimes(2);
    });

    it('answers with none where the app hands in no way to fetch it', async () => {
      const dock = setup();

      expect(await dock.load()).toBeNull();
    });

    it('hands it on once it has been fetched to what asked for it before, and at once from then on', async () => {
      const driver = {} as PanelDockDriver;
      const dock = setup(1280, 800, () => Promise.resolve(driver));
      const handed: (PanelDockDriver | null)[] = [];

      dock.withDriver((held) => handed.push(held));
      expect(handed).toEqual([]);
      await dock.load();
      expect(handed).toEqual([driver]);

      dock.withDriver((held) => handed.push(held));
      expect(handed).toEqual([driver, driver]);
    });
  });
});
