import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DockingChoiceService } from '@axe/application/ui/docking-choice.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { type DockMemory, readDockMemory } from '@axe/domain/ui/dock-memory';
import type { DockColumns, DockPlace, DockSide, PanelDocking } from '@axe/domain/ui/panel-dock';
import { PanelDockMemoryEventHandlerService } from '@axe/features/panels/panel-dock-memory-event-handler.service';
import { PanelLayoutStateService } from '@axe/features/panels/panel-layout-state.service';

const BOX = { left: 40, top: 40, width: 300, height: 200 };
const CHAT = { side: 'right', slot: 0, columnWidth: 600, shares: [0.2, 0.3, 0.5] } as const;

function dockedAt(at: DockPlace): PanelDocking {
  return { spot: { side: at.side, order: at.place }, before: BOX };
}

/** A frame or a tool the fakes dock. */
interface Dockable {
  readonly docking: WritableSignal<PanelDocking | null>;
}

/** Those docked at each side by the fakes, top first, as the docking code keeps them. */
const stacked = new Map<DockSide, Dockable[]>();

/** Docks one before what stands at a place along an edge, as the docking code does, the rest moving down. */
function dockInto(one: Dockable, at: DockPlace): void {
  const stack = stacked.get(at.side) ?? [];
  stack.splice(Math.min(at.place, stack.length), 0, one);
  stacked.set(at.side, stack);
  stack.forEach((each, order) => each.docking.set(dockedAt({ side: at.side, place: order })));
}

/** A frame standing in for the real one, docked as it is asked to be. */
class FakeFrame {
  readonly docking = signal<PanelDocking | null>(null);
  held: FakePanel[] = [];
  heldPanels = () => this.held;
  frameDocument = () => document;
  dockAt = vi.fn((at: DockPlace) => {
    dockInto(this, at);
    return true;
  });
  undock = vi.fn(() => this.docking.set(null));
}

/**
 * A room panel standing in for the real one, in a frame of its own: one the room opens with, which
 * goes back to where its kind was docked, unless it is opened anew (`returnsToDock` false).
 */
class FakePanel {
  readonly frame = new FakeFrame();
  inWindow = false;
  constructor(
    readonly reopenName: string,
    readonly returnsToDock = true
  ) {
    this.frame.held = [this];
  }
  get standingFrame(): FakeFrame {
    return this.frame;
  }
  windowed(): boolean {
    return this.inWindow;
  }
}

/** A tool standing in for the real one, known by its name. */
class FakeTool {
  readonly docking = signal<PanelDocking | null>(null);
  readonly folded = signal(false);
  constructor(readonly name: string) {}
  readonly foldedForRoom = signal(false);
  isHeadFolded = () => this.folded();
  foldToHead = (folded: boolean) => {
    this.foldedForRoom.set(false);
    this.folded.set(folded);
  };
  foldForRoom = () => this.foldedForRoom.set(true);
  toolName = () => this.name;
  toolHeight = () => 40;
  isLaidOutAsDrawn = () => true;
  toolWidth = () => 200;
  mayDock = () => true;
  restingBox = () => BOX;
}

describe('PanelDockMemoryEventHandlerService', () => {
  const standing = signal<FakePanel[]>([]);
  const tools = signal<FakeTool[]>([]);
  const asked = signal<DockColumns>({ left: 0, right: 0, top: 0, bottom: 0 });
  const toolRows = signal<DockColumns>({ left: 0, right: 0, top: 0, bottom: 0 });
  const panelThicknessAt = (side: DockSide) => asked()[side] - toolRows()[side];
  const applying = signal<string | null>(null);
  const allowed = signal(true);
  const chosen = signal(true);
  const stowed = signal<readonly DockSide[]>([]);
  const holding = signal<readonly DockSide[]>([]);
  const holdsPanel = (side: DockSide) => holding().includes(side);
  const isStowed = (side: DockSide) => stowed().includes(side);
  const stow = vi.fn((side: DockSide) => stowed.update((sides) => [...sides, side]));
  const driver = {
    placeOf: (frame: { docking(): PanelDocking | null }) => frame.docking()?.spot.order ?? 0,
    sharesAt: () => CHAT.shares,
    setColumn: vi.fn(),
    dock: vi.fn((tool: FakeTool, at: DockPlace) => {
      dockInto(tool, at);
      return true;
    }),
    frameAt: (at: DockPlace) => stacked.get(at.side)?.[at.place] ?? null,
    undock: vi.fn((one: Dockable) => one.docking.set(null)),
  };
  const fetched = signal<typeof driver | null>(driver);
  let fetch: () => void;
  const load = vi.fn(
    () =>
      new Promise<typeof driver>((resolve) => {
        fetch = () => {
          fetched.set(driver);
          resolve(driver);
        };
      })
  );

  beforeEach(() => {
    stacked.clear();
    standing.set([]);
    tools.set([]);
    asked.set({ left: 0, right: 0, top: 0, bottom: 0 });
    toolRows.set({ left: 0, right: 0, top: 0, bottom: 0 });
    applying.set(null);
    allowed.set(true);
    chosen.set(true);
    stowed.set([]);
    holding.set([]);
    stow.mockClear();
    fetched.set(driver);
    driver.setColumn.mockClear();
    driver.dock.mockClear();
    driver.undock.mockClear();
    TestBed.configureTestingModule({});
    TestBed.overrideProvider(PanelService, { useValue: { standingPanels: () => standing() } });
    TestBed.overrideProvider(PanelDockService, {
      useValue: { driver: fetched, load, asked, panelThicknessAt, tools, allowed, isStowed, stow, holdsPanel },
    });
    TestBed.overrideProvider(PanelLayoutStateService, { useValue: { applying } });
    TestBed.overrideProvider(DockingChoiceService, { useValue: { chosen } });
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.dockMemory);
    localStorage.removeItem(STORAGE_KEYS.widgetLayout);
    TestBed.resetTestingModule();
  });

  function remembering(memory: DockMemory): void {
    localStorage.setItem(STORAGE_KEYS.dockMemory, JSON.stringify(memory));
  }

  function remembered(): DockMemory {
    return readDockMemory(localStorage.getItem(STORAGE_KEYS.dockMemory));
  }

  function start(): void {
    TestBed.inject(PanelDockMemoryEventHandlerService);
    TestBed.tick();
  }

  function stand(...panels: FakePanel[]): void {
    standing.set(panels);
    TestBed.tick();
  }

  it('remembers where a docked panel stands, with how wide its column is and the share of it', () => {
    const chat = new FakePanel('chatWindow');
    chat.frame.docking.set(dockedAt({ side: 'right', place: 0 }));
    asked.set({ left: 0, right: CHAT.columnWidth, top: 0, bottom: 0 });
    start();

    stand(chat);

    expect(remembered().panels).toEqual({ chatWindow: CHAT });
  });

  it('forgets a panel taken off its edge, and keeps one closed while docked', () => {
    const chat = new FakePanel('chatWindow');
    const peers = new FakePanel('peerMenu');
    chat.frame.docking.set(dockedAt({ side: 'right', place: 0 }));
    peers.frame.docking.set(dockedAt({ side: 'left', place: 0 }));
    asked.set({ left: 300, right: CHAT.columnWidth, top: 0, bottom: 0 });
    start();
    stand(chat, peers);

    chat.frame.docking.set(null);
    stand(chat);

    expect(Object.keys(remembered().panels)).toEqual(['peerMenu']);
  });

  it('docks a panel come again where it is remembered, its column drawn as wide as it was', () => {
    remembering({ panels: { chatWindow: CHAT }, tools: {} });
    const chat = new FakePanel('chatWindow');
    start();

    stand(chat);

    expect(chat.frame.dockAt).toHaveBeenCalledWith({ side: 'right', place: 0 });
    expect(driver.setColumn).toHaveBeenCalledWith('right', CHAT.columnWidth, CHAT.shares);
  });

  it('leaves a panel opened anew afloat on the table, where its kind is remembered docked', () => {
    remembering({ panels: { chatWindow: CHAT }, tools: {} });
    const opened = new FakePanel('chatWindow', false);
    start();

    stand(opened);

    expect(opened.frame.dockAt).not.toHaveBeenCalled();
    expect(driver.setColumn).not.toHaveBeenCalled();
  });

  it('keeps the edge of a kind remembered while one of it opened anew floats beside one docked there', () => {
    remembering({ panels: { chatWindow: CHAT }, tools: {} });
    const docked = new FakePanel('chatWindow');
    asked.set({ left: 0, right: CHAT.columnWidth, top: 0, bottom: 0 });
    start();
    stand(docked);
    expect(docked.frame.dockAt).toHaveBeenCalledWith({ side: 'right', place: 0 });

    const opened = new FakePanel('chatWindow', false);
    stand(opened, docked);

    expect(opened.frame.dockAt).not.toHaveBeenCalled();
    expect(remembered().panels.chatWindow?.side).toBe('right');
  });

  it('docks a panel the room opens with again once only, not as it comes again once docking may be again', () => {
    remembering({ panels: { chatWindow: CHAT }, tools: {} });
    const chat = new FakePanel('chatWindow');
    asked.set({ left: 0, right: CHAT.columnWidth, top: 0, bottom: 0 });
    start();
    stand(chat);
    expect(chat.frame.dockAt).toHaveBeenCalledTimes(1);

    const other = new FakePanel('chatWindow', false);
    stacked.clear();
    chat.frame.docking.set(null);
    other.frame.docking.set(dockedAt({ side: 'right', place: 0 }));
    stand(chat, other);
    allowed.set(false);
    TestBed.tick();
    allowed.set(true);
    TestBed.tick();

    expect(chat.frame.dockAt).toHaveBeenCalledTimes(1);
  });

  it('remembers a panel whose column is put away as put away, and as not once it is brought out', () => {
    const chat = new FakePanel('chatWindow');
    chat.frame.docking.set(dockedAt({ side: 'right', place: 0 }));
    asked.set({ left: 0, right: CHAT.columnWidth, top: 0, bottom: 0 });
    start();
    stand(chat);

    stowed.set(['right']);
    TestBed.tick();
    expect(remembered().panels).toEqual({ chatWindow: { ...CHAT, stowed: true } });

    stowed.set([]);
    TestBed.tick();
    expect(remembered().panels).toEqual({ chatWindow: CHAT });
  });

  it('puts the column away again as a panel remembered in it put away comes again', () => {
    remembering({ panels: { chatWindow: { ...CHAT, stowed: true }, peerMenu: { ...CHAT, side: 'left' } }, tools: {} });
    start();

    stand(new FakePanel('chatWindow'), new FakePanel('peerMenu'));

    expect(stow.mock.calls).toEqual([['right']]);
  });

  it('leaves the column as wide as it is where the side holds a panel already, and shares it as remembered', () => {
    remembering({ panels: { chatWindow: CHAT }, tools: {} });
    asked.set({ left: 0, right: 420, top: 0, bottom: 0 });
    holding.set(['right']);
    start();

    stand(new FakePanel('chatWindow'));

    expect(driver.setColumn).toHaveBeenCalledWith('right', 420, CHAT.shares);
  });

  it('remembers a band as high as its panels are kept, without the row of tools it holds besides', () => {
    const chest = new FakePanel('inventory');
    chest.frame.docking.set(dockedAt({ side: 'top', place: 0 }));
    asked.set({ left: 0, right: 0, top: 346, bottom: 0 });
    toolRows.set({ left: 0, right: 0, top: 46, bottom: 0 });
    start();

    stand(chest);

    expect(remembered().panels['inventory']?.columnWidth).toBe(300);
  });

  it('leaves a band as high as its panels are kept where it holds a panel already, not as high as its row of tools makes it', () => {
    remembering({ panels: { jukebox: { side: 'top', slot: 1, columnWidth: 300, shares: [0.5, 0.5] } }, tools: {} });
    asked.set({ left: 0, right: 0, top: 346, bottom: 0 });
    toolRows.set({ left: 0, right: 0, top: 46, bottom: 0 });
    holding.set(['top']);
    start();

    stand(new FakePanel('jukebox'));

    expect(driver.setColumn).toHaveBeenCalledWith('top', 300, [0.5, 0.5]);
  });

  it('draws the column as wide as it was remembered where only tools stand at the side, whose width is their own', () => {
    remembering({ panels: { chatWindow: CHAT }, tools: {} });
    asked.set({ left: 0, right: 64, top: 0, bottom: 0 });
    start();

    stand(new FakePanel('chatWindow'));

    expect(driver.setColumn).toHaveBeenCalledWith('right', CHAT.columnWidth, CHAT.shares);
  });

  it('shares the edge as remembered again as each panel remembered there comes, one after another', async () => {
    const shares = [0.3, 0.7];
    remembering({
      panels: {
        chatWindow: { side: 'right', slot: 0, columnWidth: 600, shares },
        peerMenu: { side: 'right', slot: 1, columnWidth: 600, shares },
      },
      tools: {},
    });
    start();
    stand(new FakePanel('chatWindow'));
    asked.set({ left: 0, right: 600, top: 0, bottom: 0 });

    stand(new FakePanel('peerMenu'));

    expect(driver.setColumn.mock.calls).toEqual([
      ['right', 600, shares],
      ['right', 600, shares],
    ]);
  });

  it('keeps a panel come before the docking code is at hand remembered, and docks it once the code comes', async () => {
    remembering({ panels: { chatWindow: CHAT }, tools: {} });
    fetched.set(null);
    const chat = new FakePanel('chatWindow');
    start();
    stand(chat);

    stand(chat, new FakePanel('peerMenu'));
    expect(remembered().panels).toEqual({ chatWindow: CHAT });

    fetch();
    await Promise.resolve();
    expect(chat.frame.dockAt).toHaveBeenCalledWith({ side: 'right', place: 0 });
  });

  it('docks nothing again while an arrangement of the windows is brought back', () => {
    remembering({ panels: { chatWindow: CHAT }, tools: {} });
    const chat = new FakePanel('chatWindow');
    start();
    applying.set('kept-arrangement');

    stand(chat);

    expect(chat.frame.dockAt).not.toHaveBeenCalled();
  });

  it('forgets a panel taken out to a window of its own, which comes back afloat', () => {
    const chat = new FakePanel('chatWindow');
    chat.frame.docking.set(dockedAt({ side: 'right', place: 0 }));
    asked.set({ left: 0, right: CHAT.columnWidth, top: 0, bottom: 0 });
    start();
    stand(chat);

    chat.inWindow = true;
    stand(chat);
    expect(remembered().panels).toEqual({});

    const back = new FakePanel('chatWindow', false);
    stand(back);
    expect(back.frame.dockAt).not.toHaveBeenCalled();
  });

  it('leaves the memory alone while nothing may be docked, and docks what it remembers once docking may be again', () => {
    remembering({ panels: { chatWindow: CHAT }, tools: {} });
    allowed.set(false);
    const chat = new FakePanel('chatWindow');
    start();

    stand(chat);
    expect(chat.frame.dockAt).not.toHaveBeenCalled();
    expect(remembered().panels).toEqual({ chatWindow: CHAT });

    allowed.set(true);
    TestBed.tick();
    expect(chat.frame.dockAt).toHaveBeenCalledWith({ side: 'right', place: 0 });
  });

  describe('as this browser turns docking off and on again', () => {
    function turn(on: boolean): void {
      chosen.set(on);
      allowed.set(on);
      TestBed.tick();
    }

    it('takes every panel and tool docked off its edge, back where it floated, and leaves their edges remembered', () => {
      const chat = new FakePanel('chatWindow');
      const clock = new FakeTool('gameClock');
      chat.frame.docking.set(dockedAt({ side: 'right', place: 1 }));
      clock.docking.set(dockedAt({ side: 'right', place: 0 }));
      tools.set([clock]);
      asked.set({ left: 0, right: CHAT.columnWidth, top: 0, bottom: 0 });
      start();
      stand(chat);
      const before = remembered();

      turn(false);

      expect(chat.frame.undock).toHaveBeenCalled();
      expect(chat.frame.docking()).toBeNull();
      expect(driver.undock).toHaveBeenCalledWith(clock, BOX);
      expect(clock.docking()).toBeNull();
      expect(remembered()).toEqual(before);
    });

    it('docks a panel taken off so at its edge again once docking is turned on, though it came back once before', () => {
      remembering({ panels: { chatWindow: CHAT }, tools: {} });
      const chat = new FakePanel('chatWindow');
      asked.set({ left: 0, right: CHAT.columnWidth, top: 0, bottom: 0 });
      start();
      stand(chat);
      expect(chat.frame.dockAt).toHaveBeenCalledTimes(1);

      turn(false);
      stacked.clear();
      turn(true);

      expect(chat.frame.dockAt).toHaveBeenCalledTimes(2);
      expect(chat.frame.dockAt).toHaveBeenLastCalledWith({ side: 'right', place: 0 });
    });

    it('leaves a panel afloat that floated as docking was turned off, and one opened while it was off', () => {
      remembering({ panels: { chatWindow: CHAT }, tools: {} });
      const afloat = new FakePanel('inventory', false);
      start();
      stand(afloat);

      turn(false);
      const opened = new FakePanel('chatWindow', false);
      stand(afloat, opened);
      turn(true);

      expect(afloat.frame.dockAt).not.toHaveBeenCalled();
      expect(opened.frame.dockAt).not.toHaveBeenCalled();
    });
  });

  it('docks a panel come again at a place past the second, where an edge holds many', () => {
    const right = (slot: number) => ({ side: 'right', slot }) as const;
    remembering({
      panels: { chatWindow: { ...CHAT, slot: 4 } },
      tools: { t0: right(0), t1: right(1), t2: right(2), t3: right(3), t5: right(5) },
    });
    const chat = new FakePanel('chatWindow');
    start();
    tools.set(['t0', 't1', 't2', 't3', 't5'].map((name) => new FakeTool(name)));
    TestBed.tick();

    stand(chat);

    expect(chat.frame.dockAt).toHaveBeenCalledWith({ side: 'right', place: 4 });
  });

  it('docks each come again among those standing at its side as it was remembered among them, in whatever order they come', () => {
    const right = (slot: number) => ({ side: 'right', slot }) as const;
    const memory: DockMemory = {
      panels: { chatWindow: CHAT, peerMenu: { ...CHAT, slot: 3 } },
      tools: { above: right(1), below: right(2) },
    };
    remembering(memory);
    asked.set({ left: 0, right: CHAT.columnWidth, top: 0, bottom: 0 });
    const [chat, peers] = [new FakePanel('chatWindow'), new FakePanel('peerMenu')];
    const [above, below] = [new FakeTool('above'), new FakeTool('below')];
    start();

    stand(peers);
    tools.set([below]);
    TestBed.tick();
    stand(peers, chat);
    tools.set([below, above]);
    TestBed.tick();

    expect([0, 1, 2, 3].map((place) => driver.frameAt({ side: 'right', place }))).toEqual([
      chat.frame,
      above,
      below,
      peers.frame,
    ]);
    expect(remembered()).toEqual(memory);
  });

  it('docks a tool come again where it is remembered, and keeps it while it is hidden', () => {
    remembering({ panels: {}, tools: { gmToolbar: { side: 'top', slot: 0 } } });
    const bar = new FakeTool('gmToolbar');
    start();

    tools.set([bar]);
    TestBed.tick();
    tools.set([]);
    TestBed.tick();

    expect(driver.dock).toHaveBeenCalledWith(bar, { side: 'top', place: 0 }, BOX);
    expect(remembered().tools).toEqual({ gmToolbar: { side: 'top', slot: 0 } });
  });

  it('folds a tool come again to its head where it was remembered folded, and leaves one that was not unfolded', () => {
    remembering({
      panels: {},
      tools: { compass: { side: 'right', slot: 0, folded: true }, clock: { side: 'right', slot: 1 } },
    });
    const compass = new FakeTool('compass');
    const clock = new FakeTool('clock');
    start();

    tools.set([compass, clock]);
    TestBed.tick();

    expect(compass.folded()).toBe(true);
    expect(clock.folded()).toBe(false);
  });

  it('remembers a docked tool folded to its head, and unfolded once it is unfolded', () => {
    const compass = new FakeTool('compass');
    dockInto(compass, { side: 'right', place: 0 });
    start();
    tools.set([compass]);
    TestBed.tick();

    compass.foldToHead(true);
    TestBed.tick();

    expect(remembered().tools.compass).toEqual({ side: 'right', slot: 0, folded: true });

    compass.foldToHead(false);
    TestBed.tick();

    expect(remembered().tools.compass).toEqual({ side: 'right', slot: 0 });
  });

  describe('a tool this browser remembers at no edge', () => {
    function come(...names: string[]): FakeTool[] {
      const made = names.map((name) => new FakeTool(name));
      tools.update((now) => [...now, ...made]);
      TestBed.tick();
      return made;
    }

    it('floats as it comes in a browser that has docked nothing, the menu, the toolbars and the clocks alike', async () => {
      start();

      come('fab', 'plToolbar', 'gmToolbar', 'gameClock', 'miniPlayer', 'placeDock', 'hotbar', 'handRail');
      await Promise.resolve();
      TestBed.tick();

      expect(driver.dock).not.toHaveBeenCalled();
      expect(remembered().tools).toEqual({});
    });

    it('floats still once docking may be again on a screen nothing could be docked on', () => {
      allowed.set(false);
      start();
      come('compass');

      allowed.set(true);
      TestBed.tick();

      expect(driver.dock).not.toHaveBeenCalled();
    });

    it('comes back open where it is remembered beside a panel, its room left to the docking code', async () => {
      holding.set(['right']);
      remembering({ panels: {}, tools: { compass: { side: 'right', slot: 0 } } });
      start();

      const [compass] = come('compass');
      await Promise.resolve();
      TestBed.tick();

      expect(driver.dock).toHaveBeenCalledWith(compass, { side: 'right', place: 0 }, BOX);
      expect(compass.foldedForRoom()).toBe(false);
      expect(compass.folded()).toBe(false);
    });
  });
});
