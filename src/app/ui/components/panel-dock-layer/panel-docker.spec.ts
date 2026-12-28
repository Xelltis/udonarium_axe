import { type ElementRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import type { PanelBox, PanelSize } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import type { DockHost } from '@axe/application/ui/panel-dock-driver';
import { ViewportService } from '@axe/application/ui/viewport.service';
import {
  DOCK_BAND_LEAST_PX,
  DOCK_COLUMN_LEAST_PX,
  DOCK_EDGE_PX,
  DOCK_FOLDED_BAND_PX,
  DOCK_FOLDED_PX,
  DOCK_ISLAND_GAP_PX,
  DOCK_SLOT_LEAST_PX,
  DOCK_STOWED_PX,
  DOCK_TABLE_LEAST_HEIGHT_PX,
  DOCK_TOOL_HEAD_PX,
  DOCK_TOOL_ROW_LEAST_PX,
  DOCK_TOP_EDGE_PX,
  dockMarkBox,
  dockSideAt,
  fitDockColumns,
  type PanelDocking,
  pulledOffCorner,
} from '@axe/domain/ui/panel-dock';
import { dockCutPath, PanelDocker, STOWED_ATTRIBUTE } from '@axe/ui/components/panel-dock-layer/panel-docker';

const SCREEN = { width: 1280, height: 800 };

/** How far the island of each edge stands in from the edge of the screen. */
const GAP = DOCK_ISLAND_GAP_PX;

/** How high the island of a column is, alone at its side, from the top of the screen to its foot. */
const ISLAND_HEIGHT = SCREEN.height - 2 * GAP;

/** How wide the island of a band is, alone on the screen, from one side of it to the other. */
const ISLAND_WIDTH = SCREEN.width - 2 * GAP;

/** Where a frame is drawn in a column this wide at the left, from and to these heights down its island. */
function inLeft(width: number, from: number, to: number): PanelBox {
  return { left: GAP, top: GAP + from, width, height: to - from };
}

/** A frame as the docking code works it, keeping what was done to it. */
class FakeHost implements DockHost {
  readonly docking = signal<PanelDocking | null>(null);
  readonly isFullScreen = signal(false);
  readonly isMinimized = signal(false);
  readonly rotationDegrees = signal(0);
  left = 0;
  top = 0;
  /** The box last written onto it, as it is drawn. */
  drawn: PanelBox | null = null;
  /** How large it is laid out once drawn, where that is not the box written onto it, as a frame shrunk to its content is. */
  laidOutAt: PanelSize | null = null;
  floated: PanelBox[] = [];
  /** The room it asks of the tools that say what they show on their heads, in px. */
  roomAsked = 0;
  raised = 0;
  regrabbed: { left: number; top: number } | null = null;
  docks = true;
  /** The element it is drawn as. */
  readonly element = document.createElement('div');
  private docked = false;

  constructor(private readonly docker: () => PanelDocker) {}

  draggablePanel(): ElementRef<HTMLElement> {
    return { nativeElement: this.element };
  }
  mayDock(): boolean {
    return this.docks && !this.isFullScreen();
  }
  isFolded(): boolean {
    return this.isMinimized();
  }
  roomWanted(): number {
    return this.roomAsked;
  }
  toggleMinimize(): void {
    if (!this.isMinimized() && this.docking() && !this.docker().mayFold(this)) return;
    this.isMinimized.update((folded) => !folded);
  }
  applyPanelBox(_panel: HTMLElement, left: number, top: number, width: number, height: number): void {
    this.drawn = { left, top, width, height };
    this.left = left;
    this.top = top;
  }
  floatAt(box: PanelBox): void {
    this.floated.push(box);
    this.applyPanelBox(this.draggablePanel().nativeElement, box.left, box.top, box.width, box.height);
  }
  restingBox(): PanelBox {
    return this.drawn ?? { left: this.left, top: this.top, width: 0, height: 0 };
  }
  drawnSize(): PanelSize {
    return this.laidOutAt ?? { width: this.drawn?.width ?? 0, height: this.drawn?.height ?? 0 };
  }
  /** Stands on the layer of docked panels while docked, and is brought in front once it comes off. */
  restack(): void {
    const docked = this.docking() !== null;
    if (docked === this.docked) return;
    this.docked = docked;
    if (!docked) this.raised += 1;
  }
  regrab(left: number, top: number): void {
    this.regrabbed = { left, top };
    if (this.drawn) this.drawn = { ...this.drawn, left, top };
    this.left = left;
    this.top = top;
  }
  /** Whether it stands on the layer of docked panels. */
  onDockedLayer(): boolean {
    return this.docked;
  }
}

/** A tool as the docking code works it, laid out at a size of its own, which a column does not change. */
class FakeTool extends FakeHost {
  constructor(
    docker: () => PanelDocker,
    private readonly size: PanelSize
  ) {
    super(docker);
  }

  toolName(): string {
    return 'tool';
  }
  toolTitle(): string {
    return 'Tool';
  }
  toolHeight(): number {
    return this.size.height;
  }
  toolWidth(): number {
    return this.size.width;
  }
  isHeadFolded(): boolean {
    return false;
  }
  foldToHead(_folded: boolean): void {}
}

/**
 * A tool drawn with a head, which the docking code may fold away for room (see `DockTool.foldForRoom`):
 * as high as its head while it is folded, by a hand or for room.
 */
class FoldingTool extends FakeTool {
  readonly folded = signal(false);
  readonly foldedForRoom = signal(false);
  /** The height it was last measured at before it was drawn as it is, till it is measured again; null once it is. */
  readonly measuredBefore = signal<number | null>(null);
  private before = 0;

  constructor(
    docker: () => PanelDocker,
    private readonly height: number,
    private readonly brief = false
  ) {
    super(docker, { width: 200, height });
  }

  /** Whether its head says what it shows, as a clock's says the time (see `DockTool.saysInBrief`). */
  saysInBrief(): boolean {
    return this.brief;
  }

  override toolHeight(): number {
    return this.measuredBefore() ?? (this.folded() ? DOCK_TOOL_HEAD_PX : this.height);
  }
  isLaidOutAsDrawn(): boolean {
    return this.measuredBefore() === null;
  }
  override isHeadFolded(): boolean {
    return this.folded() && !this.foldedForRoom();
  }
  override foldToHead(folded: boolean): void {
    this.foldedForRoom.set(false);
    this.folded.set(folded);
  }
  mayFoldForRoom(): boolean {
    return this.docking() !== null && !this.folded();
  }
  foldForRoom(): void {
    if (!this.mayFoldForRoom()) return;
    this.before = this.height;
    this.foldedForRoom.set(true);
    this.folded.set(true);
  }
  isFoldedForRoom(): boolean {
    return this.folded() && this.foldedForRoom();
  }
  lengthBeforeRoom(): number {
    return this.before;
  }
}

describe('PanelDocker', () => {
  const compact = signal(false);
  const overlay = signal(false);
  let dock: PanelDockService;
  let docker: PanelDocker;

  beforeEach(() => {
    vi.spyOn(window, 'innerWidth', 'get').mockReturnValue(SCREEN.width);
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(SCREEN.height);
    TestBed.configureTestingModule({
      providers: [
        { provide: ViewportService, useValue: { isCompact: compact } },
        { provide: OverlayModeService, useValue: { active: overlay } },
      ],
    });
    dock = TestBed.inject(PanelDockService);
    docker = TestBed.inject(PanelDocker);
  });

  afterEach(() => {
    compact.set(false);
    overlay.set(false);
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
  });

  function host(): FakeHost {
    const made = new FakeHost(() => docker);
    dock.register(made);
    return made;
  }

  /** A frame docked at a side, at the place given or under what is docked there, having floated at this box. */
  function docked(
    side: 'left' | 'right' | 'top' | 'bottom',
    place?: number,
    before: PanelBox = { left: 400, top: 100, width: 360, height: 420 }
  ) {
    const made = host();
    expect(docker.dock(made, place === undefined ? side : { side, place }, before)).toBe(true);
    return made;
  }

  /** Lets every frame follow where it is docked, as the effect each frame keeps does. */
  function follow(...hosts: FakeHost[]): void {
    for (const each of hosts) docker.follow(each);
  }

  describe('docking', () => {
    it('docks a panel down the whole height of a new column, as wide as it floated, behind the panels that float', () => {
      const alone = docked('left');

      expect(dock.columns()).toEqual({ left: 360, right: 0, top: 0, bottom: 0 });
      expect(alone.drawn).toEqual(inLeft(360, 0, ISLAND_HEIGHT));
      expect(alone.docking()?.before).toEqual({ left: 400, top: 100, width: 360, height: 420 });
      expect(alone.onDockedLayer()).toBe(true);
    });

    it('makes a new column no wider than half the screen, and no narrower than a column is drawn', () => {
      docked('left', undefined, { left: 0, top: 0, width: 900, height: 300 });
      docked('right', undefined, { left: 0, top: 0, width: 120, height: 300 });

      expect(dock.columns()).toEqual({ left: 640, right: DOCK_COLUMN_LEAST_PX, top: 0, bottom: 0 });
    });

    it('docks a second panel at the half it is let go of in, and shares the column evenly', () => {
      const first = docked('left');
      dock.setColumnWidth('left', 420);
      const over = docked('left', 0, { left: 0, top: 0, width: 200, height: 300 });
      follow(first);

      expect(over.drawn).toEqual(inLeft(420, 0, ISLAND_HEIGHT / 2));
      expect(first.drawn).toEqual(inLeft(420, ISLAND_HEIGHT / 2, ISLAND_HEIGHT));
      expect(docker.placeOf(over)).toBe(0);
      expect(docker.placeOf(first)).toBe(1);
    });

    it('docks a panel under the one there where only the side is given', () => {
      const first = docked('right');
      const second = docked('right');

      expect([docker.placeOf(first), docker.placeOf(second)]).toEqual([0, 1]);
    });

    it('docks as many panels into a column as each keeps its least height in, sharing it evenly, and none that may not be docked just now', () => {
      const four = [docked('left'), docked('left'), docked('left'), docked('left')];
      follow(...four);
      expect(four.map((one) => one.drawn)).toEqual(
        [0, 1, 2, 3].map((place) => inLeft(360, (place * ISLAND_HEIGHT) / 4, ((place + 1) * ISLAND_HEIGHT) / 4))
      );

      docked('left');
      docked('left');
      const seventh = host();
      const shut = host();
      shut.docks = false;

      expect(docker.dock(seventh, 'left', { left: 0, top: 0, width: 300, height: 300 })).toBe(false);
      expect(docker.dock(shut, 'right', { left: 0, top: 0, width: 300, height: 300 })).toBe(false);
      expect(seventh.docking()).toBeNull();
      expect(dock.columns().right).toBe(0);
    });

    it('docks a panel between the two it is let go of between, the others keeping their order', () => {
      const first = docked('right');
      const last = docked('right');
      const between = docked('right', 1);

      expect([first, between, last].map((one) => docker.placeOf(one))).toEqual([0, 1, 2]);
    });

    it('moves a panel docked already to the place it is docked at again', () => {
      const upper = docked('left', 0);
      const lower = docked('left', 1);

      docker.dock(lower, { side: 'left', place: 0 }, lower.docking()!.before);

      expect([docker.placeOf(lower), docker.placeOf(upper)]).toEqual([0, 1]);
    });

    it('docks a panel folded where asked only beside one that is not', () => {
      const unfolded = docked('left');
      const folded = host();
      docker.dock(folded, { side: 'left', place: 0 }, { left: 0, top: 0, width: 300, height: 300 }, true);
      const refused = host();
      docker.dock(refused, 'right', { left: 0, top: 0, width: 300, height: 300 }, true);

      expect(folded.isMinimized()).toBe(true);
      expect(unfolded.isMinimized()).toBe(false);
      expect(refused.isMinimized()).toBe(false);
    });
  });

  describe('a column put away', () => {
    it('stands its panels out of sight where they stood, gives the table the rest, and shows them there again once it is brought out', () => {
      const upper = docked('left');
      const lower = docked('left');
      docked('right');
      follow(upper, lower);
      const stood = [upper.drawn, lower.drawn];

      dock.stow('left');
      follow(upper, lower);

      expect(dock.columns().left).toBe(DOCK_STOWED_PX);
      expect([upper.drawn, lower.drawn]).toEqual(stood);
      expect([upper, lower].map((one) => one.element.hasAttribute(STOWED_ATTRIBUTE))).toEqual([true, true]);
      expect(docker.splits().map((split) => split.side)).toEqual([]);

      dock.unstow('left');
      follow(upper, lower);

      expect([upper.drawn, lower.drawn]).toEqual(stood);
      expect([upper, lower].map((one) => one.element.hasAttribute(STOWED_ATTRIBUTE))).toEqual([false, false]);
      expect(docker.splits().map((split) => split.side)).toEqual(['left']);
    });

    it('lets go of the focus a panel put away held', () => {
      const chat = docked('left');
      const input = document.createElement('input');
      chat.element.append(input);
      document.body.append(chat.element);
      input.focus();
      expect(document.activeElement).toBe(input);

      dock.stow('left');
      follow(chat);

      expect(document.activeElement).not.toBe(input);
      chat.element.remove();
    });

    it('brings a column put away out again as a panel is docked there', () => {
      const first = docked('left');
      dock.stow('left');

      const second = docked('left');
      follow(first, second);

      expect(dock.isStowed('left')).toBe(false);
      expect(dock.columns().left).toBe(360);
      expect([first, second].map((one) => one.element.hasAttribute(STOWED_ATTRIBUTE))).toEqual([false, false]);
    });

    it('shows a frame taken off a column put away', () => {
      const chat = docked('left');
      dock.stow('left');
      follow(chat);

      docker.undock(chat, { left: 400, top: 100, width: 360, height: 420 });

      expect(chat.element.hasAttribute(STOWED_ATTRIBUTE)).toBe(false);
    });

    it('shows a frame put away that fills the screen', () => {
      const chat = docked('left');
      dock.stow('left');
      chat.isFullScreen.set(true);
      follow(chat);

      expect(chat.element.hasAttribute(STOWED_ATTRIBUTE)).toBe(false);
    });
  });

  describe('where a panel let go of lands', () => {
    it('lands in an empty column whole, beside the panels there at the place nearest the pointer, and nowhere away from an edge', () => {
      expect(docker.landingAt(DOCK_EDGE_PX, 700)).toEqual({ side: 'left', place: 0, join: false });
      docked('left');
      docked('left');

      const quarter = GAP + ISLAND_HEIGHT / 4;

      expect(docker.landingAt(4, quarter - 1)).toEqual({ side: 'left', place: 0, join: false });
      expect(docker.landingAt(4, quarter)).toEqual({ side: 'left', place: 1, join: false });
      expect(docker.landingAt(4, GAP + (ISLAND_HEIGHT * 3) / 4)).toEqual({ side: 'left', place: 2, join: false });
      expect(docker.landingAt(640, 400)).toBeNull();
    });

    it('marks every edge a panel may be docked at, and lands at the edge of the mark the pointer is over, the top as well', () => {
      expect(docker.markedSides()).toEqual(['left', 'right', 'top', 'bottom']);
      const top = dockMarkBox('top', SCREEN);
      const left = dockMarkBox('left', SCREEN);

      expect(docker.landingAt(top.left + top.width / 2, top.top + top.height - 1)).toEqual({
        side: 'top',
        place: 0,
        join: false,
      });
      expect(docker.landingAt(left.left + left.width - 1, left.top + 1)).toEqual({
        side: 'left',
        place: 0,
        join: false,
      });
      expect(dockSideAt(top.left + top.width / 2, SCREEN.width, top.top + top.height - 1, SCREEN.height)).toBeNull();
    });

    it('marks no edge where a panel would only go into one there as a tab, and none on a compact screen', () => {
      const six = Array.from({ length: 6 }, () => docked('left'));
      follow(...six);
      const left = dockMarkBox('left', SCREEN);

      expect(docker.markedSides()).toEqual(['right', 'top', 'bottom']);
      expect(docker.landingAt(left.left + left.width - 1, left.top + 1)).toBeNull();

      compact.set(true);
      expect(docker.markedSides()).toEqual([]);
    });

    it('lands beside a full column in the panel drawn under the pointer, as the line between them is drawn', () => {
      const six = Array.from({ length: 6 }, () => docked('left'));
      docker.dragSplitTo('left', 0, 4, GAP + 140);
      follow(...six);

      expect(six[0].drawn?.height).toBe(140);
      expect(docker.landingAt(4, GAP + 138)).toEqual({ side: 'left', place: 0, join: true });
      expect(docker.landingAt(4, GAP + 150)).toEqual({ side: 'left', place: 1, join: true });
      expect(docker.frameAt({ side: 'left', place: 1 })).toBe(six[1]);
      expect(docker.frameAt({ side: 'right', place: 0 })).toBeNull();
    });

    it('lands nowhere on a compact screen, nor on the screen laid over a stream', () => {
      compact.set(true);
      expect(docker.landingAt(4, 400)).toBeNull();
      compact.set(false);
      overlay.set(true);
      expect(docker.landingAt(4, 400)).toBeNull();
      expect(docker.previewAt({ side: 'left', place: 0, join: false }, { width: 300, height: 300 })).toBeNull();
    });

    it('shows where a panel would be docked as docking it there leaves it, the columns fitted afresh', () => {
      docked('right', undefined, { left: 0, top: 0, width: 500, height: 300 });

      const preview = docker.previewAt({ side: 'left', place: 0, join: false }, { width: 900, height: 300 });
      const left = docked('left', undefined, { left: 0, top: 0, width: 900, height: 300 });

      expect(preview).toEqual(left.drawn);
      expect(preview).toEqual(
        inLeft(fitDockColumns({ left: 640, right: 500, top: 0, bottom: 0 }, 1280).left, 0, ISLAND_HEIGHT)
      );
    });

    it('shows one more panel the share it would take as the panels there are shared evenly again, and a panel going into one docked that one', () => {
      const first = docked('left');
      docked('left');
      docker.dragSplitTo('left', 0, 4, GAP + 600);

      const third = docker.previewAt({ side: 'left', place: 1, join: false }, { width: 200, height: 300 });
      const between = docked('left', 1);

      expect(third).toEqual(between.drawn);
      expect(third).toEqual(inLeft(360, Math.round(ISLAND_HEIGHT / 3), Math.round((ISLAND_HEIGHT * 2) / 3)));
      follow(first);
      expect(docker.previewAt({ side: 'left', place: 0, join: true }, { width: 200, height: 300 })).toEqual(
        first.drawn
      );
    });
  });

  describe('a column shared by many', () => {
    it('draws a line between each two unfolded panels, and shares out only the two beside the one dragged, neither lower than its least', () => {
      const [upper, middle, lower] = [docked('left'), docked('left'), docked('left')];
      follow(upper, middle, lower);
      const third = Math.round(ISLAND_HEIGHT / 3);
      const twoThirds = Math.round((ISLAND_HEIGHT * 2) / 3);
      expect(docker.splits()).toEqual([
        { side: 'left', after: 0, down: false, left: GAP, top: GAP + third, width: 360, height: 0 },
        { side: 'left', after: 1, down: false, left: GAP, top: GAP + twoThirds, width: 360, height: 0 },
      ]);

      docker.dragSplitTo('left', 0, 4, GAP + 400);
      follow(upper, middle, lower);
      expect([upper, middle, lower].map((one) => one.drawn?.height)).toEqual([
        400,
        twoThirds - 400,
        ISLAND_HEIGHT - twoThirds,
      ]);

      docker.dragSplitTo('left', 0, 4, 790);
      follow(upper, middle, lower);
      expect([upper, middle, lower].map((one) => one.drawn?.height)).toEqual([
        twoThirds - DOCK_SLOT_LEAST_PX,
        DOCK_SLOT_LEAST_PX,
        ISLAND_HEIGHT - twoThirds,
      ]);
    });

    it('keeps each side its own shares', () => {
      docked('left');
      docked('left');
      docked('right');
      docked('right');

      docker.dragSplitTo('right', 0, 1276, GAP + ISLAND_HEIGHT / 4);

      expect(docker.sharesAt('left')).toEqual([0.5, 0.5]);
      expect(docker.sharesAt('right')).toEqual([0.25, 0.75]);
    });

    it('keeps the shares as the screen is made lower, until a panel is at its least', () => {
      const upper = docked('left');
      docked('left');
      docker.dragSplitTo('left', 0, 4, GAP + ISLAND_HEIGHT / 4);

      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(400);
      window.dispatchEvent(new Event('resize'));
      follow(upper);
      expect(upper.drawn?.height).toBe(DOCK_SLOT_LEAST_PX);

      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(1600);
      window.dispatchEvent(new Event('resize'));
      follow(upper);
      expect(upper.drawn?.height).toBe((1600 - 2 * GAP) / 4);
    });

    it('leaves the whole column to the one left as the other goes, however it goes', () => {
      const upper = docked('left');
      const lower = docked('left');
      const gone = docked('right');
      const stays = docked('right');

      docker.undock(upper, upper.docking()!.before);
      gone.docking.set(null);
      follow(lower, stays, gone);

      expect(lower.drawn).toEqual(inLeft(360, 0, ISLAND_HEIGHT));
      expect(stays.drawn?.height).toBe(ISLAND_HEIGHT);
      expect(gone.floated).toEqual([{ left: 400, top: 100, width: 360, height: 420 }]);
      expect(upper.onDockedLayer()).toBe(false);
      expect(upper.raised).toBe(1);
    });

    it('unfolds the panel left folded in a column once none beside it is unfolded, however the others went', () => {
      const folded = docked('left');
      const open = docked('left');
      folded.toggleMinimize();
      expect(folded.isMinimized()).toBe(true);

      docker.undock(open, open.docking()!.before);
      TestBed.tick();

      expect(folded.isMinimized()).toBe(false);
    });

    it('lets a panel be folded only beside one that is not, and gives the others the rest of the column', () => {
      const alone = docked('left');
      expect(docker.mayFold(alone)).toBe(false);
      const lower = docked('left');

      alone.toggleMinimize();
      follow(alone, lower);

      expect(alone.drawn).toEqual(inLeft(360, 0, DOCK_FOLDED_PX));
      expect(lower.drawn).toEqual(inLeft(360, DOCK_FOLDED_PX, ISLAND_HEIGHT));
      expect(docker.mayFold(lower)).toBe(false);
      expect(docker.splits()).toEqual([]);
    });

    it('lets a panel alone beside a tool in its column be folded, leaving the rest of the column empty, and keeps it folded', () => {
      const tool = new FakeTool(() => docker, { width: 200, height: 120 });
      dock.register(tool);
      expect(docker.dock(tool, 'left', { left: 400, top: 100, width: 200, height: 120 })).toBe(true);
      const panel = docked('left');
      expect(docker.mayFold(panel)).toBe(true);

      panel.toggleMinimize();
      follow(tool, panel);
      TestBed.tick();

      expect(panel.isMinimized()).toBe(true);
      expect(panel.drawn).toEqual(inLeft(360, 120, 120 + DOCK_FOLDED_PX));
    });
  });

  describe('making room for a panel', () => {
    /** Tools of these heights docked down the left, one under another. */
    function toolsAtLeft(...heights: number[]): FoldingTool[] {
      return heights.map((height) => {
        const tool = new FoldingTool(() => docker, height);
        dock.register(tool);
        expect(docker.dock(tool, 'left', { left: 400, top: 100, width: 200, height })).toBe(true);
        return tool;
      });
    }

    const folds = (tools: FoldingTool[]) => tools.map((tool) => tool.foldedForRoom());

    it('folds the tools in its column from the last back, no more than the panel needs, and unfolds them once it goes', () => {
      const tools = toolsAtLeft(150, 150, 150);
      const panel = docked('left');
      TestBed.tick();

      expect(folds(tools)).toEqual([false, false, true]);

      docker.undock(panel, { left: 400, top: 100, width: 360, height: 420 });
      TestBed.tick();

      expect(folds(tools)).toEqual([false, false, false]);
      expect(tools.map((tool) => tool.folded())).toEqual([false, false, false]);
    });

    describe('with tools that say what they show on their heads', () => {
      /** A tool of its kind docked under what stands down the left. */
      function briefAtLeft(height: number): FoldingTool {
        const tool = new FoldingTool(() => docker, height, true);
        dock.register(tool);
        expect(docker.dock(tool, 'left', { left: 400, top: 100, width: 200, height })).toBe(true);
        return tool;
      }

      function panelWanting(room: number): FakeHost {
        const panel = host();
        panel.roomAsked = room;
        expect(docker.dock(panel, 'left', { left: 400, top: 100, width: 360, height: 420 })).toBe(true);
        TestBed.tick();
        return panel;
      }

      it('folds them for what a panel wants past the half it has, and none of the others', () => {
        const brief = briefAtLeft(120);
        const [plain] = toolsAtLeft(120);

        panelWanting(700);

        expect(folds([brief, plain])).toEqual([true, false]);
      });

      it('leaves them as they are while the panel has all it wants beside them', () => {
        const brief = briefAtLeft(120);

        panelWanting(500);

        expect(brief.foldedForRoom()).toBe(false);
      });

      it('folds one docked beside the panel after it, but no other tool docked so, and leaves one a hand unfolds', () => {
        panelWanting(700);
        const [plain] = toolsAtLeft(120);
        const brief = briefAtLeft(120);
        TestBed.tick();
        expect(folds([plain, brief])).toEqual([false, true]);

        brief.foldToHead(false);
        TestBed.tick();

        expect(brief.folded()).toBe(false);
      });
    });

    it('lets a panel in beside tools that leave it too little till they are folded away', () => {
      const tools = toolsAtLeft(360, 380);
      const panel = host();

      expect(docker.dock(panel, 'left', { left: 400, top: 100, width: 360, height: 420 })).toBe(true);
      TestBed.tick();

      expect(folds(tools)).toEqual([false, true]);
      expect(docker.previewAt({ side: 'left', place: 3, join: false }, { width: 360, height: 420 })).not.toBeNull();
    });

    it('lets no panel in where folding every tool away still leaves it too little', () => {
      toolsAtLeft(380, 380);
      for (let panel = 0; panel < 6; panel++) docked('left');
      TestBed.tick();

      expect(docker.dock(host(), 'left', { left: 400, top: 100, width: 360, height: 420 })).toBe(false);
    });

    it('leaves a tool a hand unfolds open till a panel comes or goes, and a tool a hand folded folded', () => {
      const [first, last] = toolsAtLeft(300, 300);
      first.foldToHead(true);
      docked('left');
      TestBed.tick();
      expect(folds([first, last])).toEqual([false, false]);

      const [, , other] = toolsAtLeft(380, 380, 380);
      docked('left');
      TestBed.tick();
      expect(other.foldedForRoom()).toBe(true);

      other.foldToHead(false);
      TestBed.tick();

      expect(other.folded()).toBe(false);
      expect(first.isHeadFolded()).toBe(true);
    });

    it('unfolds a tool folded for room only as far as the panels left keep their room', () => {
      const tools = toolsAtLeft(300, 300);
      const first = docked('left');
      const second = docked('left');
      TestBed.tick();
      expect(folds(tools)).toEqual([false, true]);

      docker.undock(first, { left: 400, top: 100, width: 360, height: 420 });
      TestBed.tick();
      expect(folds(tools)).toEqual([false, true]);

      docker.undock(second, { left: 400, top: 100, width: 360, height: 420 });
      TestBed.tick();
      expect(folds(tools)).toEqual([false, false]);
    });

    it('folds nothing for a panel that comes folded, and folds for it once it is unfolded', () => {
      const tools = toolsAtLeft(360, 380);
      const panel = host();
      expect(docker.dock(panel, 'left', { left: 400, top: 100, width: 360, height: 420 }, true)).toBe(true);
      TestBed.tick();
      expect(panel.isMinimized()).toBe(true);
      expect(folds(tools)).toEqual([false, false]);

      panel.toggleMinimize();
      TestBed.tick();

      expect(folds(tools)).toEqual([false, true]);
    });

    it('folds the tools for a panel only once they are laid out as they are drawn, by the heights they are laid out at then', () => {
      const tools = toolsAtLeft(150, 150, 150);
      tools[1].measuredBefore.set(480);
      docked('left');
      TestBed.tick();
      expect(folds(tools)).toEqual([false, false, false]);

      tools[1].measuredBefore.set(null);
      TestBed.tick();

      expect(folds(tools)).toEqual([false, false, true]);
    });

    it('unfolds the tools a panel leaves room for only once they are laid out as they are drawn', () => {
      const tools = toolsAtLeft(150, 150, 150);
      const panel = docked('left');
      TestBed.tick();
      expect(folds(tools)).toEqual([false, false, true]);

      tools[0].measuredBefore.set(150);
      docker.undock(panel, { left: 400, top: 100, width: 360, height: 420 });
      TestBed.tick();
      expect(folds(tools)).toEqual([false, false, true]);

      tools[0].measuredBefore.set(null);
      TestBed.tick();

      expect(folds(tools)).toEqual([false, false, false]);
    });

    it('folds the tools again as their edge grows shorter, and unfolds those it folded as it grows longer', () => {
      const tools = toolsAtLeft(150, 150);
      docked('left');
      TestBed.tick();
      expect(folds(tools)).toEqual([false, false]);

      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(500);
      window.dispatchEvent(new Event('resize'));
      TestBed.tick();
      expect(folds(tools)).toEqual([false, true]);

      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(SCREEN.height);
      window.dispatchEvent(new Event('resize'));
      TestBed.tick();
      expect(folds(tools)).toEqual([false, false]);
    });
  });

  describe('coming off', () => {
    it('stands a panel that came off its column by itself where it floated before, once', () => {
      const frame = docked('left');
      follow(frame);

      frame.docking.set(null);
      follow(frame);
      follow(frame);

      expect(frame.floated).toEqual([{ left: 400, top: 100, width: 360, height: 420 }]);
    });

    it('pulls a panel off once its bar is drawn far enough, at the size it floated at, carried on under the pointer', () => {
      const frame = docked('left');

      docker.pullOff(frame, { x: GAP + 180, y: GAP + 10 }, { x: GAP + 182, y: GAP + 12 });
      expect(frame.docking()).not.toBeNull();

      docker.pullOff(frame, { x: GAP + 180, y: GAP + 10 }, { x: 600, y: 300 });
      expect(frame.docking()).toBeNull();
      expect(frame.drawn).toEqual({ left: 600 - 180, top: 290, width: 360, height: 420 });
      expect(frame.regrabbed).toEqual({ left: 420, top: 290 });
    });

    it('pulls a panel that floated turned off with its bar under the pointer as it is turned again', () => {
      const frame = docked('left');
      frame.rotationDegrees.set(90);

      docker.pullOff(frame, { x: GAP + 180, y: GAP + 10 }, { x: 600, y: 300 });

      expect(frame.drawn).toEqual({ left: 600 - 200 - 180, top: 300 - 210, width: 360, height: 420 });
    });

    it('puts the point of its bar it was pulled by under the pointer again once it is drawn at another size, wherever the pointer has carried it', () => {
      const frame = docked('left');
      frame.rotationDegrees.set(90);
      const grip = { x: 270, y: 10 };
      const pointer = { x: 600, y: 300 };
      docker.pullOff(frame, grip, pointer);
      const floated = frame.drawn!;
      frame.laidOutAt = { width: 128, height: 200 };
      frame.regrab(floated.left + 30, floated.top + 40);

      TestBed.tick();

      const docked360 = inLeft(360, 0, ISLAND_HEIGHT);
      const kept = pulledOffCorner(grip, pointer, docked360, frame.laidOutAt, 90);
      const assumed = pulledOffCorner(grip, pointer, docked360, floated, 90);
      expect(frame.regrabbed).toEqual({
        left: floated.left + 30 + kept.left - assumed.left,
        top: floated.top + 40 + kept.top - assumed.top,
      });
    });

    it('leaves a panel pulled off where it is drawn once it is drawn at the size it floated at, or docked again', () => {
      const asFloated = docked('left');
      docker.pullOff(asFloated, { x: 270, y: 10 }, { x: 600, y: 300 });
      const again = docked('right');
      docker.pullOff(again, { x: 1100, y: 10 }, { x: 600, y: 300 });
      again.laidOutAt = { width: 128, height: 200 };
      docker.dock(again, 'right', again.docking()?.before ?? { left: 0, top: 0, width: 360, height: 420 });
      const regrabbed = [asFloated.regrabbed, again.regrabbed];

      TestBed.tick();

      expect([asFloated.regrabbed, again.regrabbed]).toEqual(regrabbed);
    });

    it('draws a panel filling the screen nowhere in its column, and back in its place once it comes out', () => {
      const upper = docked('left');
      docked('left');
      upper.drawn = null;

      upper.isFullScreen.set(true);
      docker.draw(upper);
      expect(upper.drawn).toBeNull();

      upper.isFullScreen.set(false);
      docker.draw(upper);
      expect(upper.drawn).toEqual(inLeft(360, 0, ISLAND_HEIGHT / 2));
    });
  });

  describe('a column brought back from an arrangement', () => {
    it('draws the column as wide and shared as asked', () => {
      const upper = docked('left');
      docked('left');

      docker.setColumn('left', 480, [0.75, 0.25]);
      follow(upper);

      expect(dock.columns().left).toBe(480);
      expect(upper.drawn).toEqual(inLeft(480, 0, ISLAND_HEIGHT * 0.75));
    });
  });

  describe('a band at the top or the bottom', () => {
    it('docks a panel between the columns, as high as it floated, and leaves the table the rest', () => {
      docked('left');
      const top = docked('top', undefined, { left: 500, top: 300, width: 600, height: 220 });

      expect(dock.columns()).toEqual({ left: 360, right: 0, top: 220, bottom: 0 });
      expect(top.drawn).toEqual({ left: 360 + 2 * GAP, top: GAP, width: SCREEN.width - 360 - 3 * GAP, height: 220 });
      expect(dock.tableRange()).toEqual(
        expect.objectContaining({ left: 360 + 2 * GAP, top: 220 + 2 * GAP, bottom: SCREEN.height })
      );
    });

    it('docks a panel at the bottom against the bottom of the screen', () => {
      const bottom = docked('bottom', undefined, { left: 0, top: 0, width: 400, height: 200 });

      expect(bottom.drawn).toEqual({ left: GAP, top: SCREEN.height - GAP - 200, width: ISLAND_WIDTH, height: 200 });
    });

    it('lands a panel let go of right against the top, one more beside those there, and one into the panel under the pointer as a tab once the band is full', () => {
      expect(docker.landingAt(640, DOCK_TOP_EDGE_PX)).toEqual({ side: 'top', place: 0, join: false });
      expect(docker.landingAt(100, DOCK_TOP_EDGE_PX + 10)).toBeNull();
      const top = docked('top');

      expect(docker.landingAt(100, 0)).toEqual({ side: 'top', place: 0, join: false });
      expect(docker.landingAt(1000, 0)).toEqual({ side: 'top', place: 1, join: false });

      const full = [top, ...Array.from({ length: 5 }, () => docked('top'))];
      follow(...full);
      const bounds = [0, 1, 2, 3, 4, 5, 6].map((place) => Math.round((place * ISLAND_WIDTH) / 6));
      expect(full.map((one) => one.drawn?.width)).toEqual(bounds.slice(1).map((bound, place) => bound - bounds[place]));
      expect(docker.landingAt(100, 0)).toEqual({ side: 'top', place: 0, join: true });
      expect(docker.frameAt({ side: 'top', place: 0 })).toBe(top);
      expect(docker.dock(host(), 'top', { left: 0, top: 0, width: 300, height: 300 })).toBe(false);
    });

    it('stands the panels of a band side by side, as high as the band, with a line down between each two', () => {
      const box = { left: 0, top: 0, width: 300, height: 260 };
      const [first, second] = [docked('top', undefined, box), docked('top', undefined, box)];
      follow(first, second);

      const half = ISLAND_WIDTH / 2;
      expect(first.drawn).toEqual({ left: GAP, top: GAP, width: half, height: 260 });
      expect(second.drawn).toEqual({ left: GAP + half, top: GAP, width: half, height: 260 });
      expect(docker.splits()).toEqual([
        { side: 'top', after: 0, down: true, left: GAP + half, top: GAP, width: 0, height: 260 },
      ]);

      docker.dragSplitTo('top', 0, GAP + ISLAND_WIDTH / 4, 4);
      follow(first, second);
      expect([first.drawn?.width, second.drawn?.width]).toEqual([ISLAND_WIDTH / 4, (ISLAND_WIDTH * 3) / 4]);
    });

    it('opens no band where it and the table would not both fit', () => {
      docked('bottom', undefined, { left: 0, top: 0, width: 400, height: 400 });
      dock.setColumnWidth('bottom', SCREEN.height - DOCK_TABLE_LEAST_HEIGHT_PX - DOCK_BAND_LEAST_PX + 1);

      expect(docker.landingAt(640, 0)).toBeNull();
    });

    it('shows a band as high as the panel carried would open it', () => {
      const preview = docker.previewAt({ side: 'top', place: 0, join: false }, { width: 300, height: 260 });

      expect(preview).toEqual({ left: GAP, top: GAP, width: ISLAND_WIDTH, height: 260 });
    });

    it('may be folded alone to its head, a card at the right end of a band as high as the card, leaving the table the rest, and unfolded again', () => {
      const top = docked('top', undefined, { left: 0, top: 0, width: 300, height: 260 });
      expect(docker.mayFold(top)).toBe(true);

      top.toggleMinimize();
      follow(top);
      expect(dock.columns().top).toBe(DOCK_TOOL_ROW_LEAST_PX);
      expect(top.drawn).toEqual({
        left: GAP + ISLAND_WIDTH - DOCK_FOLDED_BAND_PX,
        top: GAP,
        width: DOCK_FOLDED_BAND_PX,
        height: DOCK_TOOL_ROW_LEAST_PX,
      });
      expect(dock.tableRange().top).toBe(DOCK_TOOL_ROW_LEAST_PX + 2 * GAP);

      top.toggleMinimize();
      follow(top);
      expect(dock.columns().top).toBe(260);
    });

    it('grows or shrinks by its edge beside the table, leaving the table its least height', () => {
      docked('top', undefined, { left: 0, top: 0, width: 300, height: 200 });

      docker.dragEdgeTo('top', 640, GAP + 300);
      expect(dock.columns().top).toBe(300);
      docker.dragEdgeTo('top', 640, 790);
      expect(dock.columns().top).toBe(SCREEN.height - DOCK_TABLE_LEAST_HEIGHT_PX - 2 * GAP);
    });

    it('draws no line beside a band of one panel', () => {
      docked('top');

      expect(docker.splits()).toEqual([]);
    });

    /** A tool laid out this wide and this high, docked in the band at a side after what stands there. */
    function toolIn(side: 'top' | 'bottom', width: number, height: number): FakeTool {
      const made = new FakeTool(() => docker, { width, height });
      dock.register(made);
      expect(docker.dock(made, side, { left: 0, top: 0, width, height })).toBe(true);
      return made;
    }

    it('stands its tools in a row of their own at the edge of the screen, its panels under them, the band raised by the row', () => {
      const tool = toolIn('top', 300, 44);
      expect(dock.columns().top).toBe(44);

      const panel = docked('top', undefined, { left: 0, top: 0, width: 300, height: 260 });
      follow(tool, panel);

      expect(dock.columns().top).toBe(260 + 44);
      expect(tool.drawn).toEqual({ left: GAP, top: GAP, width: 300, height: 44 });
      expect(panel.drawn).toEqual({ left: GAP, top: GAP + 44, width: ISLAND_WIDTH, height: 260 });
    });

    it('stands the row of tools of the band at the foot under its panels, by the edge of the screen', () => {
      const panel = docked('bottom', undefined, { left: 0, top: 0, width: 300, height: 200 });
      const tool = toolIn('bottom', 400, 48);
      follow(tool, panel);

      const top = SCREEN.height - GAP - (200 + 48);
      expect(panel.drawn).toEqual({ left: GAP, top, width: ISLAND_WIDTH, height: 200 });
      expect(tool.drawn).toEqual({ left: GAP, top: top + 200, width: 400, height: 48 });
    });

    it('folds no tool away for a panel, and lets one in beside tools as long as the band', () => {
      const tool = new FoldingTool(() => docker, 44);
      dock.register(tool);
      expect(docker.dock(tool, 'top', { left: 0, top: 0, width: 200, height: 44 })).toBe(true);
      const long = toolIn('top', ISLAND_WIDTH, 44);
      const panel = host();

      expect(docker.dock(panel, 'top', { left: 0, top: 0, width: 300, height: 260 })).toBe(true);
      TestBed.tick();
      follow(tool, long, panel);

      expect(tool.foldedForRoom()).toBe(false);
      expect(panel.drawn).toEqual({ left: GAP, top: GAP + 44, width: ISLAND_WIDTH, height: 260 });
      expect(docker.scrolls().top).toEqual({ by: 0, most: 200 });
    });

    it('puts a panel folded beside another unfolded at the right end of the row of tools as a card', () => {
      const box = { left: 0, top: 0, width: 300, height: 260 };
      const [first, second] = [docked('top', undefined, box), docked('top', undefined, box)];
      second.toggleMinimize();
      follow(first, second);

      expect(dock.columns().top).toBe(260 + DOCK_TOOL_ROW_LEAST_PX);
      expect(second.drawn).toEqual({
        left: GAP + ISLAND_WIDTH - DOCK_FOLDED_BAND_PX,
        top: GAP,
        width: DOCK_FOLDED_BAND_PX,
        height: DOCK_TOOL_ROW_LEAST_PX,
      });
      expect(first.drawn).toEqual({ left: GAP, top: GAP + DOCK_TOOL_ROW_LEAST_PX, width: ISLAND_WIDTH, height: 260 });
    });

    it('scrolls the row of tools alone short of the cards, cutting only the tools, and brings a tool into sight', () => {
      const box = { left: 0, top: 0, width: 300, height: 260 };
      const tools = [toolIn('top', 800, 44), toolIn('top', 800, 44)];
      const [open, folded] = [docked('top', undefined, box), docked('top', undefined, box)];
      folded.toggleMinimize();
      follow(...tools, open, folded);
      const lane = ISLAND_WIDTH - DOCK_FOLDED_BAND_PX;

      expect(docker.scrolls().top.most).toBe(1600 - lane);
      expect(docker.lanes().top).toEqual({ left: GAP, top: GAP, width: lane, height: 44 });

      docker.reveal(tools[1]);
      follow(...tools, open, folded);

      expect(docker.scrolls().top.by).toBe(1600 - lane);
      expect(tools[1].drawn?.left).toBe(GAP + lane - 800);
      expect(tools[0].element.style.getPropertyValue('clip-path')).not.toBe('');
      expect(folded.drawn?.left).toBe(GAP + lane);
      expect(open.drawn?.left).toBe(GAP);
      expect(open.element.style.getPropertyValue('clip-path')).toBe('');
      expect(folded.element.style.getPropertyValue('clip-path')).toBe('');
    });

    it('keeps the row of tools as the edge of a band holding them is dragged, the panels taking the rest', () => {
      toolIn('top', 300, 44);
      const panel = docked('top', undefined, { left: 0, top: 0, width: 300, height: 260 });

      docker.dragEdgeTo('top', 640, GAP + 350);
      follow(panel);

      expect(dock.columns().top).toBe(350);
      expect(panel.drawn?.height).toBe(350 - 44);
    });

    it('shows a panel carried to a band of tools under the row of tools, the band opened as high as the panel was with the row', () => {
      toolIn('top', 300, 44);

      const preview = docker.previewAt({ side: 'top', place: 1, join: false }, { width: 300, height: 260 });

      expect(preview).toEqual({ left: GAP, top: GAP + 44, width: ISLAND_WIDTH, height: 260 });
    });

    it('lands a tool among the tools of a band, and a panel among its panels', () => {
      const tool = toolIn('top', 300, 44);
      const panel = docked('top', undefined, { left: 0, top: 0, width: 300, height: 260 });
      follow(tool, panel);

      expect(docker.landingAt(100, 0, { width: 200, height: 44 })).toEqual({ side: 'top', place: 0, join: false });
      expect(docker.landingAt(1000, 0, { width: 200, height: 44 })).toEqual({ side: 'top', place: 1, join: false });
      expect(docker.landingAt(100, 0)).toEqual({ side: 'top', place: 1, join: false });
      expect(docker.landingAt(1000, 0)).toEqual({ side: 'top', place: 2, join: false });
    });
  });
  describe('scrolling an edge that runs on past its island', () => {
    /** Tools docked down the left, one under another, each as high as given and 200px wide. */
    function toolsDown(...heights: number[]): FakeTool[] {
      return heights.map((height) => {
        const made = new FakeTool(() => docker, { width: 200, height });
        dock.register(made);
        expect(docker.dock(made, 'left', { left: 400, top: 100, width: 200, height })).toBe(true);
        return made;
      });
    }

    function clipOf(made: FakeHost): string {
      return made.element.style.getPropertyValue('clip-path');
    }

    it('scrolls none where what is docked fits its island, and cuts nothing from it', () => {
      const tools = toolsDown(300, 300);
      follow(...tools);

      docker.scrollEdgeTo('left', 50);

      expect(docker.scrolls().left).toEqual({ by: 0, most: 0 });
      expect(tools.map(clipOf)).toEqual(['', '']);
    });

    it('lays what runs on past the island out past it, cut to the island, to be scrolled into sight as far as it runs on', () => {
      const tools = toolsDown(300, 300, 300);
      follow(...tools);
      const most = 900 - ISLAND_HEIGHT;

      expect(docker.scrolls().left).toEqual({ by: 0, most });
      expect(tools[2].drawn).toEqual(inLeft(200, 600, 900));
      expect(tools.map(clipOf)).toEqual(['', '', dockCutPath('left', { before: 0, after: most })]);

      docker.scrollEdgeBy('left', 50);
      follow(...tools);

      expect(docker.scrolls().left.by).toBe(50);
      expect(tools[0].drawn).toEqual(inLeft(200, -50, 250));
      expect(tools.map(clipOf)).toEqual([
        dockCutPath('left', { before: 50, after: 0 }),
        '',
        dockCutPath('left', { before: 0, after: most - 50 }),
      ]);

      docker.scrollEdgeBy('left', 1000);
      expect(docker.scrolls().left.by).toBe(most);

      docker.scrollEdgeBy('left', -1000);
      expect(docker.scrolls().left.by).toBe(0);
    });

    it('scrolls a frame that is cut into sight, back to its start or on to its end, no further than its start', () => {
      const tools = toolsDown(300, 300, 300);
      follow(...tools);
      const most = 900 - ISLAND_HEIGHT;

      docker.reveal(tools[2]);
      expect(docker.scrolls().left.by).toBe(most);

      docker.reveal(tools[1]);
      expect(docker.scrolls().left.by).toBe(most);

      docker.reveal(tools[0]);
      expect(docker.scrolls().left.by).toBe(0);
    });

    it('scrolls a frame taller than the island no further than to its start', () => {
      const tools = toolsDown(100, 1000);
      follow(...tools);

      docker.reveal(tools[1]);

      expect(docker.scrolls().left).toEqual({ by: 100, most: 1100 - ISLAND_HEIGHT });
    });

    it('scrolls back as far as what is left runs on once a frame there goes', () => {
      const tools = toolsDown(300, 300, 300);
      docker.scrollEdgeBy('left', 100);

      docker.undock(tools[2], { left: 400, top: 100, width: 200, height: 300 });
      follow(...tools.slice(0, 2));

      expect(docker.scrolls().left).toEqual({ by: 0, most: 0 });
      expect(clipOf(tools[2])).toBe('');
      expect(tools[0].drawn).toEqual(inLeft(200, 0, 300));
    });
  });
});

describe('dockCutPath', () => {
  it('cuts a frame in a column to the island along it, leaving all past its side facing the table', () => {
    expect(dockCutPath('left', { before: 50, after: 20 })).toBe(
      'polygon(0 50px, 100% 50px, 100% -100vmax, calc(100% + 100vmax) -100vmax, ' +
        'calc(100% + 100vmax) calc(100% + 100vmax), 100% calc(100% + 100vmax), 100% calc(100% - 20px), 0 calc(100% - 20px))'
    );
    expect(dockCutPath('right', { before: 0, after: 30 })).toBe(
      'polygon(100% 0px, 0 0px, 0 -100vmax, -100vmax -100vmax, -100vmax calc(100% + 100vmax), ' +
        '0 calc(100% + 100vmax), 0 calc(100% - 30px), 100% calc(100% - 30px))'
    );
  });

  it('cuts a frame in a band across, leaving all above a band at the bottom', () => {
    expect(dockCutPath('bottom', { before: 40, after: 0 })).toBe(
      'polygon(40px 100%, 40px 0, -100vmax 0, -100vmax -100vmax, calc(100% + 100vmax) -100vmax, ' +
        'calc(100% + 100vmax) 0, calc(100% - 0px) 0, calc(100% - 0px) 100%)'
    );
  });
});
