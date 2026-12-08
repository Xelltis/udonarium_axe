import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { type DockMemory, readDockMemory } from '@axe/domain/ui/dock-memory';
import type { DockColumns, DockPlace, DockSide, PanelDocking } from '@axe/domain/ui/panel-dock';
import { PanelDockMemoryEventHandlerService } from '@axe/features/panels/panel-dock-memory-event-handler.service';
import { PanelLayoutService } from '@axe/features/panels/panel-layout.service';

const BOX = { left: 40, top: 40, width: 300, height: 200 };
const CHAT = { side: 'right', slot: 0, columnWidth: 600, shares: [0.2, 0.3, 0.5] } as const;

function dockedAt(at: DockPlace): PanelDocking {
  return { spot: { side: at.side, order: at.place }, before: BOX };
}

/** A frame standing in for the real one, docked as it is asked to be. */
class FakeFrame {
  readonly docking = signal<PanelDocking | null>(null);
  held: FakePanel[] = [];
  heldPanels = () => this.held;
  frameDocument = () => document;
  dockAt = vi.fn((at: DockPlace) => {
    this.docking.set(dockedAt(at));
    return true;
  });
}

/** A room panel standing in for the real one, in a frame of its own. */
class FakePanel {
  readonly frame = new FakeFrame();
  inWindow = false;
  constructor(readonly reopenName: string) {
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
  constructor(readonly name: string) {}
  toolName = () => this.name;
  mayDock = () => true;
  restingBox = () => BOX;
}

describe('PanelDockMemoryEventHandlerService', () => {
  const standing = signal<FakePanel[]>([]);
  const tools = signal<FakeTool[]>([]);
  const asked = signal<DockColumns>({ left: 0, right: 0, top: 0, bottom: 0 });
  const applying = signal<string | null>(null);
  const allowed = signal(true);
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
      tool.docking.set(dockedAt(at));
      return true;
    }),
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
    standing.set([]);
    tools.set([]);
    asked.set({ left: 0, right: 0, top: 0, bottom: 0 });
    applying.set(null);
    allowed.set(true);
    stowed.set([]);
    holding.set([]);
    stow.mockClear();
    fetched.set(driver);
    driver.setColumn.mockClear();
    driver.dock.mockClear();
    TestBed.configureTestingModule({});
    TestBed.overrideProvider(PanelService, { useValue: { standingPanels: () => standing() } });
    TestBed.overrideProvider(PanelDockService, {
      useValue: { driver: fetched, load, asked, tools, allowed, isStowed, stow, holdsPanel },
    });
    TestBed.overrideProvider(PanelLayoutService, { useValue: { applying } });
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.dockMemory);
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

    const back = new FakePanel('chatWindow');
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

  it('docks a panel come again at a place past the second, where an edge holds many', () => {
    remembering({ panels: { chatWindow: { ...CHAT, slot: 4 } }, tools: {} });
    const chat = new FakePanel('chatWindow');
    start();

    stand(chat);

    expect(chat.frame.dockAt).toHaveBeenCalledWith({ side: 'right', place: 4 });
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
});
