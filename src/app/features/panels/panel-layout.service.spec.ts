import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PanelBox, PanelFrame, PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import type { PanelDockDriver } from '@axe/application/ui/panel-dock-driver';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import {
  DOCK_BAND_LEAST_PX,
  DOCK_COLUMN_LEAST_PX,
  type DockColumns,
  type DockPlace,
  type DockShares,
  type DockSide,
  type PanelDocking,
} from '@axe/domain/ui/panel-dock';
import { MAX_PANEL_LAYOUTS, PanelLayout, readPanelLayouts } from '@axe/domain/ui/panel-layout';
import { PanelLayoutService } from '@axe/features/panels/panel-layout.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { refuseLocalStorage } from '@axe/testing/refused-storage';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** A panel standing in for the real one: the name it is opened by, the frame it stands in, and whether it was closed. */
class FakePanel {
  frame: FakeFrame | null = null;
  closed = false;
  inWindow = false;
  isTabbable = true;
  constructor(readonly reopenName: string) {}

  get standingFrame(): FakeFrame | null {
    return this.frame;
  }
  windowed(): boolean {
    return this.inWindow;
  }
  close(): void {
    this.closed = true;
    this.frame?.drop(this);
  }
}

/** A frame standing in for the real one, keeping its tabs, its box and what was asked of it. */
class FakeFrame {
  tabs: FakePanel[] = [];
  front: FakePanel | null = null;
  folded = false;
  order = 0;
  dismissed = false;
  raised = 0;
  atRest = true;
  /** The render it was put up in, and the one it was first stood in. */
  readonly putUpIn = renders;
  stoodIn: number | null = null;
  paper: Document = document;
  constructor(public box: PanelBox = { left: 0, top: 0, width: 300, height: 200 }) {
    framesMade.push(this);
  }

  hold(...panels: FakePanel[]): this {
    for (const panel of panels) {
      this.tabs.push(panel);
      panel.frame = this;
      this.front = panel;
    }
    return this;
  }
  drop(panel: FakePanel): void {
    this.tabs = this.tabs.filter((held) => held !== panel);
    panel.frame = null;
    if (this.front === panel) this.front = this.tabs[0] ?? null;
  }

  heldPanels = () => this.tabs;
  frontPanel = () => this.front;
  panelCount = () => this.tabs.length;
  frameDocument = () => this.paper;
  restingBox = () => this.box;
  isFolded = () => this.folded;
  isAtRest = () => this.atRest;
  stackOrder = () => this.order;
  handOver = (panel: FakePanel) => {
    if (!this.tabs.includes(panel)) return null;
    this.drop(panel);
    return { panel };
  };
  takeIn = (handoff: { panel: FakePanel }) => {
    this.hold(handoff.panel);
  };
  arrangeTabs = (order: readonly FakePanel[], front: FakePanel | null) => {
    this.tabs = [
      ...order.filter((panel) => this.tabs.includes(panel)),
      ...this.tabs.filter((panel) => !order.includes(panel)),
    ];
    if (front && this.tabs.includes(front)) this.front = front;
  };
  standAt = (box: PanelBox, folded: boolean) => {
    if (!this.atRest) return;
    this.stoodIn ??= renders;
    this.docked = null;
    this.box = box;
    this.folded = folded;
    this.order = stood += 1;
  };
  /** Where it stands docked, and the box it floated at before; null while it floats. */
  docked: { side: DockSide; place: number; before: PanelBox } | null = null;
  /** Whether it may be docked. */
  docks = true;
  /** When it was last docked, counted over every frame. */
  dockedAs = 0;
  docking = (): PanelDocking | null =>
    this.docked ? { spot: { side: this.docked.side, order: this.docked.place }, before: this.docked.before } : null;
  dockAt = (at: DockSide | DockPlace, before: PanelBox = this.box, folded = false): boolean => {
    const side = typeof at === 'string' ? at : at.side;
    const beside = framesMade.filter((frame) => frame !== this && frame.docked?.side === side);
    if (!this.docks || beside.length >= SIDE_ROOM) return false;
    this.docked = typeof at === 'string' ? { side: at, place: 0, before } : { ...at, before };
    this.folded = folded;
    this.dockedAs = dockings += 1;
    return true;
  };
  undock = () => {
    if (!this.docked) return;
    this.box = this.docked.before;
    this.docked = null;
  };
  dismissFrame = () => {
    this.dismissed = true;
  };
  raise = () => {
    this.order = stood += 1;
    this.raised += 1;
  };
}

/** How many frames an edge has room for in this spec, beside which the docking code docks no more. */
const SIDE_ROOM = 3;

/** A tool docked as a frame is, known by its name (see `PanelDockService.tools`). */
class FakeTool {
  /** Where it stands docked, and the box it floated at before; null while it floats. */
  docked: { side: DockSide; place: number; before: PanelBox } | null = null;
  /** When it was last docked, counted with the frames. */
  dockedAs = 0;
  constructor(
    readonly name: string,
    readonly box: PanelBox = { left: 700, top: 40, width: 120, height: 40 }
  ) {}
  toolName = () => this.name;
  docking = (): PanelDocking | null =>
    this.docked ? { spot: { side: this.docked.side, order: this.docked.place }, before: this.docked.before } : null;
  restingBox = () => this.box;
  dockAt(at: DockPlace, before: PanelBox): boolean {
    this.docked = { ...at, before };
    this.dockedAs = dockings += 1;
    return true;
  }
  undock(): void {
    this.docked = null;
  }
}

/** Counts the frames stood, so the order they were brought to the front in can be read back. */
let stood = 0;
/** Counts the frames docked, so the order they were docked in can be read back. */
let dockings = 0;
/** Every frame put up, so that a column holds no more than two of them, as a column does. */
let framesMade: FakeFrame[] = [];
/** Counts the renders, so that a frame can tell whether it was drawn before it was stood. */
let renders = 0;

describe('PanelLayoutService', () => {
  let standing: FakePanel[];
  let made: FakeFrame[];
  /** The panels opened for an arrangement, in the order they were. */
  let opened: FakePanel[];
  /** The panels whose code was asked for, in the order they were, and those whose code cannot be had. */
  let fetched: string[];
  let unfetchable: string[];
  /** Holds the code back until it is let go, for what happens while it is on its way. */
  let codeArrives: Promise<void>;
  /** Whether the screen turns narrow the moment a panel is opened for an arrangement. */
  let narrowsOnOpening: boolean;
  /** Done the moment a panel is opened for an arrangement, before it is drawn. */
  let whileOpening: () => void;
  let compact: ReturnType<typeof signal<boolean>>;
  /** The panels that stand one at a time and stand already, wherever that is. */
  let standingAlone: string[];
  /** The columns an arrangement had drawn, in the order it did. */
  let columnsSet: { side: DockSide; width: number; shares: readonly number[] }[];
  /** Whether the docking code can be had, and how often it was asked for. */
  let driverAtHand: boolean;
  let loads: number;
  /** How wide the columns are asked to be, and how they are shared. */
  let asked: DockColumns;
  let shares: DockShares;
  /** The docking code at hand, which a panel docked has always. */
  let heldDriver: WritableSignal<PanelDockDriver | null>;
  /** The tools offered to be docked. */
  let tools: FakeTool[];
  /** The edges whose column or band is put away. */
  let stowed: DockSide[];

  function service(): PanelLayoutService {
    return TestBed.inject(PanelLayoutService);
  }

  /**
   * Lets what was asked for run to its end: the code fetched, what opened drawn, the frames stood.
   * It gives up after a while, as where the code is held back.
   */
  async function broughtBack(): Promise<void> {
    for (let turn = 0; turn < 40; turn++) {
      await Promise.resolve();
      TestBed.tick();
      renders += 1;
      if (turn > 2 && service().applying() === null) return;
    }
  }

  /** Lets what was asked for run as far as putting its frames up, with nothing drawn yet. */
  async function putUp(): Promise<void> {
    for (let turn = 0; turn < 10 && made.length < 1; turn++) await Promise.resolve();
  }

  function open(name: string, frame = new FakeFrame()): FakePanel {
    const panel = new FakePanel(name);
    frame.hold(panel);
    standing.push(panel);
    return panel;
  }

  beforeEach(() => {
    stood = 0;
    dockings = 0;
    framesMade = [];
    renders = 0;
    columnsSet = [];
    tools = [];
    stowed = [];
    driverAtHand = true;
    loads = 0;
    asked = { left: 360, right: 0, top: 0, bottom: 0 };
    shares = { left: [0.25, 0.75], right: [0.5, 0.5], top: [], bottom: [] };
    standing = [];
    made = [];
    opened = [];
    fetched = [];
    unfetchable = [];
    codeArrives = Promise.resolve();
    narrowsOnOpening = false;
    whileOpening = () => undefined;
    standingAlone = [];
    compact = signal(false);
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    vi.stubGlobal('innerWidth', 1600);
    vi.stubGlobal('innerHeight', 900);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.overrideProvider(PanelService, {
      useValue: {
        standingPanels: () => standing.filter((panel) => !panel.closed),
        openFrame: (box: PanelBox) => {
          const frame = new FakeFrame(box);
          made.push(frame);
          return frame as unknown as PanelFrame;
        },
      },
    });
    TestBed.overrideProvider(RoomPanelService, {
      useValue: {
        fetch: async (name: string) => {
          fetched.push(name);
          await codeArrives;
          return unfetchable.includes(name) ? null : (class {} as unknown);
        },
        openFetched: (name: string, _component: unknown, extra: PanelOption) => {
          const panel = new FakePanel(name);
          const { left = 0, top = 0, width = 0, height = 0 } = extra;
          new FakeFrame({ left, top, width, height }).hold(panel);
          standing.push(panel);
          opened.push(panel);
          if (narrowsOnOpening) compact.set(true);
          whileOpening();
        },
        isOpen: (name: string) => standingAlone.includes(name),
      },
    });
    TestBed.overrideProvider(ViewportService, { useValue: { isCompact: compact } });
    const driver = {
      placeOf: (frame: FakeFrame) => frame.docked?.place ?? 0,
      sharesAt: (side: DockSide) => shares[side],
      setColumn: (side: DockSide, width: number, kept: readonly number[]) =>
        columnsSet.push({ side, width, shares: kept }),
      dock: (tool: FakeTool, at: DockPlace, before: PanelBox) => tool.dockAt(at, before),
      undock: (tool: FakeTool) => tool.undock(),
    } as unknown as PanelDockDriver;
    heldDriver = signal<PanelDockDriver | null>(driver);
    TestBed.overrideProvider(PanelDockService, {
      useValue: {
        driver: heldDriver,
        asked: () => asked,
        panelThicknessAt: (side: DockSide) => asked[side],
        tools: () => tools,
        isStowed: (side: DockSide) => stowed.includes(side),
        stow: (side: DockSide) => stowed.push(side),
        load: async () => {
          loads += 1;
          if (driverAtHand) heldDriver.set(driver);
          return heldDriver();
        },
      },
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  describe('keeping the panels standing', () => {
    it('keeps each frame with its box, whether it is folded, its tabs and the one in front, from the back to the front', () => {
      const front = new FakeFrame({ left: 500, top: 60, width: 400, height: 300 });
      front.order = 9;
      const chat = open('chatWindow', front);
      open('inventory', front);
      front.front = chat;
      const back = new FakeFrame({ left: 20, top: 30, width: 320, height: 240 });
      back.order = 2;
      back.folded = true;
      open('peerMenu', back);

      const kept = service().keep('  戦闘用 ');

      expect(kept?.name).toBe('戦闘用');
      expect(kept?.frames).toEqual([
        { left: 20, top: 30, width: 320, height: 240, folded: true, panels: ['peerMenu'], front: 0 },
        { left: 500, top: 60, width: 400, height: 300, folded: false, panels: ['chatWindow', 'inventory'], front: 0 },
      ]);
    });

    it('leaves out a panel about one piece, one in a window of its own, and the panel the arrangements are kept from', () => {
      const shared = new FakeFrame();
      open('chatWindow', shared);
      const sheet = open('', shared);
      shared.front = sheet;
      open('panelLayouts');
      open('inventory').inWindow = true;
      const abroad = new FakeFrame();
      abroad.paper = document.implementation.createHTMLDocument('window');
      open('jukebox', abroad);

      const kept = service().keep('A');

      expect(kept?.frames.map((frame) => frame.panels)).toEqual([['chatWindow']]);
      expect(kept?.frames[0].front).toBe(-1);
      expect(service().standingCount()).toBe(1);
    });

    it('writes what it keeps down in this browser, and reads it back when it is made again', () => {
      open('chatWindow');
      service().keep('A');

      expect(readPanelLayouts(localStorage.getItem(STORAGE_KEYS.panelLayouts))).toHaveLength(1);

      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
      expect(
        TestBed.inject(PanelLayoutService)
          .layouts()
          .map((layout) => layout.name)
      ).toEqual(['A']);
    });

    it('keeps nothing under an empty name, nor past as many as a browser may keep', () => {
      expect(service().keep('   ')).toBeNull();
      for (let at = 0; at < MAX_PANEL_LAYOUTS; at++) expect(service().keep(`N${at}`)).not.toBeNull();

      expect(service().isFull()).toBe(true);
      expect(service().keep('one more')).toBeNull();
      expect(service().layouts()).toHaveLength(MAX_PANEL_LAYOUTS);
    });

    it('keeps what another tab of the browser kept since this one opened, changing what the browser holds now', () => {
      service().keep('A');
      const mine = service().layouts();
      // Another tab, opened before, writes its own list with one more arrangement.
      const theirs = { id: 'from-another-tab', name: 'B', frames: [] };
      localStorage.setItem(STORAGE_KEYS.panelLayouts, JSON.stringify([...mine, theirs]));

      const third = service().keep('C')!;
      expect(
        service()
          .layouts()
          .map((layout) => layout.name)
      ).toEqual(['A', 'B', 'C']);

      service().rename(third.id, 'D');
      service().keepOver(mine[0].id);
      service().forget(mine[0].id);
      expect(readPanelLayouts(localStorage.getItem(STORAGE_KEYS.panelLayouts)).map((layout) => layout.name)).toEqual([
        'B',
        'D',
      ]);
    });

    it('keeps no more than a browser may, counting what another tab kept', () => {
      const theirs = Array.from({ length: MAX_PANEL_LAYOUTS }, (_, at) => ({
        id: `id-${at}`,
        name: `N${at}`,
        frames: [],
      }));
      service();
      localStorage.setItem(STORAGE_KEYS.panelLayouts, JSON.stringify(theirs));

      expect(service().keep('one more')).toBeNull();
      expect(service().layouts()).toHaveLength(MAX_PANEL_LAYOUTS);
    });

    it('follows what another tab of the browser keeps and forgets', () => {
      service();
      const theirs = JSON.stringify([{ id: 'from-another-tab', name: 'B', frames: [] }]);

      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.panelLayouts, newValue: theirs }));
      expect(
        service()
          .layouts()
          .map((layout) => layout.name)
      ).toEqual(['B']);

      window.dispatchEvent(new StorageEvent('storage', { key: 'something-else', newValue: '[]' }));
      expect(service().layouts()).toHaveLength(1);

      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.panelLayouts, newValue: null }));
      expect(service().layouts()).toEqual([]);

      localStorage.setItem(STORAGE_KEYS.panelLayouts, theirs);
      window.dispatchEvent(new StorageEvent('storage', { key: null }));
      expect(
        service()
          .layouts()
          .map((layout) => layout.name)
      ).toEqual(['B']);
    });

    it('writes back what another version wrote and this one cannot read, whatever it changes', () => {
      const later = {
        id: 'later',
        name: 'B',
        frames: [
          { left: 1, top: 2, width: 300, height: 200, folded: false, panels: ['aPanelOfALaterVersion'], front: 0 },
        ],
      };
      localStorage.setItem(STORAGE_KEYS.panelLayouts, JSON.stringify([later]));
      open('chatWindow');

      const mine = service().keep('A')!;
      service().rename(mine.id, 'A2');
      service().keepOver(mine.id);
      service().forget(mine.id);

      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.panelLayouts)!)).toEqual([later]);
    });

    it('keeps what it kept while the browser refused the write, changing what the page holds from then on', () => {
      service().keep('A');
      const held = localStorage.getItem(STORAGE_KEYS.panelLayouts);
      // Out of room: what it holds can be read, and nothing more written.
      const full = {
        getItem: () => held,
        setItem: () => {
          throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
        },
        removeItem: () => undefined,
      } as unknown as Storage;
      const refusing = vi.spyOn(globalThis, 'localStorage', 'get').mockReturnValue(full);

      const second = service().keep('B')!;
      service().rename(service().layouts()[0].id, 'A2');
      expect(
        service()
          .layouts()
          .map((layout) => layout.name)
      ).toEqual(['A2', 'B']);

      // Another tab writes meanwhile: what this page alone holds is not given up for it.
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEYS.panelLayouts, newValue: held }));
      expect(
        service()
          .layouts()
          .map((layout) => layout.name)
      ).toEqual(['A2', 'B']);

      // Room again: what the page kept meanwhile is written, not lost to what the browser held.
      refusing.mockRestore();
      service().rename(second.id, 'B2');
      expect(readPanelLayouts(localStorage.getItem(STORAGE_KEYS.panelLayouts)).map((layout) => layout.name)).toEqual([
        'A2',
        'B2',
      ]);
    });

    it('keeps nothing, over nothing, on a screen where every panel fills the window', () => {
      open('chatWindow');
      const kept = service().keep('A')!;
      open('inventory');
      compact.set(true);

      expect(service().keep('B')).toBeNull();
      service().keepOver(kept.id);

      expect(
        service()
          .layouts()
          .map((layout) => layout.frames.length)
      ).toEqual([1]);
    });

    it('keeps the panels standing now over an arrangement, under the name it has', () => {
      open('chatWindow');
      const kept = service().keep('A')!;
      open('inventory');

      service().keepOver(kept.id);

      const [again] = service().layouts();
      expect([again.id, again.name]).toEqual([kept.id, 'A']);
      expect(again.frames.map((frame) => frame.panels)).toEqual([['chatWindow'], ['inventory']]);
    });

    it('holds no arrangement the browser no longer does, emptied since the page opened, and says a name was not given to one gone', () => {
      const first = service().keep('A')!;
      service().keep('B');
      // Emptied from the browser's own settings, which tells no page of it.
      localStorage.removeItem(STORAGE_KEYS.panelLayouts);

      expect(service().rename(first.id, 'A2')).toBe(false);
      expect(service().layouts()).toEqual([]);
      expect(readPanelLayouts(localStorage.getItem(STORAGE_KEYS.panelLayouts))).toEqual([]);
    });

    it('keeps what the page holds where the browser cannot be read at all', () => {
      const first = service().keep('A')!;
      refuseLocalStorage();

      expect(service().rename(first.id, 'A2')).toBe(true);
      expect(
        service()
          .layouts()
          .map((layout) => layout.name)
      ).toEqual(['A2']);
      vi.restoreAllMocks();
    });

    it('renames an arrangement, though not to nothing, and stops keeping one', () => {
      const kept = service().keep('A')!;

      expect(service().rename(kept.id, '  ')).toBe(false);
      expect(service().rename(kept.id, ' B ')).toBe(true);
      expect(service().layouts()[0].name).toBe('B');

      service().forget(kept.id);
      expect(service().layouts()).toEqual([]);
      expect(readPanelLayouts(localStorage.getItem(STORAGE_KEYS.panelLayouts))).toEqual([]);
    });
  });

  describe('bringing an arrangement back', () => {
    it('moves the panels standing to where they were kept without opening them again, and closes the rest', async () => {
      const chatFrame = new FakeFrame({ left: 100, top: 100, width: 400, height: 300 });
      const chat = open('chatWindow', chatFrame);
      const kept = service().keep('A')!;
      chatFrame.box = { left: 700, top: 400, width: 250, height: 250 };
      chatFrame.folded = true;
      const extra = open('jukebox');
      const sheet = open('');

      service().apply(kept.id);
      await broughtBack();

      expect(chat.frame).toBe(chatFrame);
      expect(chatFrame.box).toEqual({ left: 100, top: 100, width: 400, height: 300 });
      expect(chatFrame.folded).toBe(false);
      expect(extra.closed).toBe(true);
      expect(sheet.closed).toBe(false);
      expect(opened).toEqual([]);
    });

    it('opens the panels missing where they were kept, folded as kept', async () => {
      const frame = new FakeFrame({ left: 100, top: 100, width: 400, height: 300 });
      frame.folded = true;
      const chat = open('chatWindow', frame);
      const kept = service().keep('A')!;
      chat.close();

      service().apply(kept.id);
      await broughtBack();

      expect(opened.map((panel) => panel.reopenName)).toEqual(['chatWindow']);
      expect(opened[0].frame?.box).toEqual({ left: 100, top: 100, width: 400, height: 300 });
      expect(opened[0].frame?.folded).toBe(true);
    });

    it('moves nothing while the code of a missing panel is on its way, then does it all in one go', async () => {
      const chatFrame = new FakeFrame({ left: 100, top: 100, width: 400, height: 300 });
      open('chatWindow', chatFrame);
      const inventory = open('inventory');
      const kept = service().keep('A')!;
      inventory.close();
      const extra = open('jukebox');
      chatFrame.box = { left: 700, top: 400, width: 400, height: 300 };
      let letGo = () => undefined as void;
      codeArrives = new Promise<void>((resolve) => (letGo = resolve));

      service().apply(kept.id);
      await broughtBack();

      expect(service().applying()).toBe(kept.id);
      expect(chatFrame.box.left).toBe(700);
      expect([extra.closed, opened.length]).toEqual([false, 0]);

      letGo();
      await broughtBack();

      expect(service().applying()).toBeNull();
      expect(chatFrame.box.left).toBe(100);
      expect([extra.closed, opened.length]).toEqual([true, 1]);
    });

    it('gathers the panels kept as one group into one frame, in the order kept, with the tab kept in front in front', async () => {
      const group = new FakeFrame({ left: 50, top: 50, width: 500, height: 400 });
      const chat = open('chatWindow', group);
      const inventory = open('inventory', group);
      const jukebox = open('jukebox', group);
      group.front = inventory;
      const kept = service().keep('A')!;

      // Pulled apart since: the chat alone, the inventory closed, the jukebox still where it was.
      const lone = new FakeFrame({ left: 900, top: 500, width: 200, height: 200 });
      group.drop(chat);
      lone.hold(chat);
      inventory.close();

      service().apply(kept.id);
      await broughtBack();

      const [arrived] = opened;
      const home = chat.frame!;
      expect([jukebox.frame === home, arrived.frame === home]).toEqual([true, true]);
      expect(home.tabs).toEqual([chat, arrived, jukebox]);
      expect(home.front).toBe(arrived);
      expect(home.box).toEqual({ left: 50, top: 50, width: 500, height: 400 });
      expect([group, lone].filter((frame) => frame.dismissed)).toEqual([home === group ? lone : group]);
    });

    it('gathers a group in the frame that already holds the most of it', async () => {
      const group = new FakeFrame();
      const chat = open('chatWindow', group);
      const inventory = open('inventory', group);
      const jukebox = open('jukebox', group);
      const kept = service().keep('A')!;
      const lone = new FakeFrame();
      group.drop(chat);
      lone.hold(chat);

      service().apply(kept.id);
      await broughtBack();

      expect([chat.frame, inventory.frame, jukebox.frame]).toEqual([group, group, group]);
      expect(lone.dismissed).toBe(true);
    });

    it('stands a group none of whose panels stood in one frame, in the order kept', async () => {
      const group = new FakeFrame({ left: 50, top: 50, width: 500, height: 400 });
      const chat = open('chatWindow', group);
      const inventory = open('inventory', group);
      group.front = chat;
      const kept = service().keep('A')!;
      chat.close();
      inventory.close();

      service().apply(kept.id);
      await broughtBack();

      const [first, second] = opened;
      expect(second.frame).toBe(first.frame);
      expect(first.frame?.tabs).toEqual([first, second]);
      expect(first.frame?.front).toBe(first);
      expect(standing.filter((panel) => !panel.closed && panel.frame === null)).toEqual([]);
    });

    it('splits panels grouped since into the frames they were kept in', async () => {
      const chatFrame = new FakeFrame({ left: 10, top: 10, width: 300, height: 200 });
      const invFrame = new FakeFrame({ left: 600, top: 10, width: 300, height: 200 });
      const chat = open('chatWindow', chatFrame);
      const inventory = open('inventory', invFrame);
      const kept = service().keep('A')!;
      invFrame.drop(inventory);
      chatFrame.hold(inventory);

      service().apply(kept.id);
      await broughtBack();

      expect(chat.frame).toBe(chatFrame);
      expect(inventory.frame).toBe(made[0]);
      expect(made[0].box).toEqual({ left: 600, top: 10, width: 300, height: 200 });
      expect(chatFrame.box).toEqual({ left: 10, top: 10, width: 300, height: 200 });
    });

    it('stands a frame it has to put up only once that frame has been drawn', async () => {
      const chatFrame = new FakeFrame({ left: 10, top: 10, width: 300, height: 200 });
      const invFrame = new FakeFrame({ left: 600, top: 10, width: 300, height: 200 });
      invFrame.folded = true;
      open('chatWindow', chatFrame);
      const inventory = open('inventory', invFrame);
      const kept = service().keep('A')!;
      invFrame.drop(inventory);
      chatFrame.hold(inventory);

      service().apply(kept.id);
      await putUp();
      expect(made).toHaveLength(1);
      expect(made[0].stoodIn).toBeNull();
      await broughtBack();

      expect(made[0].stoodIn).toBeGreaterThan(made[0].putUpIn);
      expect([inventory.frame, made[0].folded, made[0].dismissed]).toEqual([made[0], true, false]);
    });

    it('takes down a frame put up for a panel that went before the frame was drawn', async () => {
      const chatFrame = new FakeFrame({ left: 10, top: 10, width: 300, height: 200 });
      open('chatWindow', chatFrame);
      const inventory = open('inventory', new FakeFrame({ left: 600, top: 10, width: 300, height: 200 }));
      const kept = service().keep('A')!;
      inventory.frame!.drop(inventory);
      chatFrame.hold(inventory);

      service().apply(kept.id);
      await putUp();
      inventory.close();
      await broughtBack();

      expect([made[0].dismissed, made[0].stoodIn]).toEqual([true, null]);
    });

    it('brings the frames to the front in the order they were kept, one opened for it among them', async () => {
      const back = new FakeFrame();
      back.order = 1;
      const middle = new FakeFrame();
      middle.order = 3;
      const front = new FakeFrame();
      front.order = 5;
      open('inventory', front);
      const chat = open('chatWindow', middle);
      open('peerMenu', back);
      const kept = service().keep('A')!;
      chat.close();
      stood = 100;

      service().apply(kept.id);
      await broughtBack();

      const reopened = opened[0].frame!;
      expect(front.order).toBeGreaterThan(reopened.order);
      expect(reopened.order).toBeGreaterThan(back.order);
      expect(back.order).toBeGreaterThan(100);
    });

    it('moves a frame kept in a larger window back inside this one', async () => {
      const frame = new FakeFrame({ left: 1400, top: 700, width: 600, height: 400 });
      open('chatWindow', frame);
      const kept = service().keep('A')!;
      vi.stubGlobal('innerWidth', 800);
      vi.stubGlobal('innerHeight', 500);

      service().apply(kept.id);
      await broughtBack();

      expect(frame.box).toEqual({ left: 200, top: 100, width: 600, height: 400 });
    });

    it('opens no panel this seat’s role may not open, nor fetches its code', async () => {
      open('objectList').frame!.order = 1;
      open('chatWindow').frame!.order = 2;
      const kept = service().keep('A')!;
      for (const panel of standing) panel.close();
      PeerCursor.myCursor.role = PeerRole.Player;

      service().apply(kept.id);
      await broughtBack();

      expect(fetched).toEqual(['chatWindow']);
      expect(opened.map((panel) => panel.reopenName)).toEqual(['chatWindow']);
    });

    it('opens no panel that stands one at a time and stands already where an arrangement does not reach', async () => {
      const jukebox = open('jukebox');
      open('chatWindow');
      const kept = service().keep('A')!;
      // Sent to a window of its own since: it stands, but is none of the panels on the table.
      jukebox.inWindow = true;
      standingAlone.push('jukebox');
      for (const panel of standing) if (panel.reopenName === 'chatWindow') panel.close();

      service().apply(kept.id);
      await broughtBack();

      expect(jukebox.closed).toBe(false);
      expect(opened.map((panel) => panel.reopenName)).toEqual(['chatWindow']);
    });

    it('opens no second panel on the table for one of its name standing in a window of its own, though several may stand', async () => {
      const chat = open('chatWindow');
      open('inventory');
      const kept = service().keep('A')!;
      // Sent to a window of its own since.
      chat.inWindow = true;

      service().apply(kept.id);
      await broughtBack();

      // Its code may be fetched, as what is opened is settled only at the last moment; it is not opened.
      expect(opened).toEqual([]);
      expect(chat.closed).toBe(false);
    });

    it('opens as many as it has places for beyond those standing in windows of their own', async () => {
      const first = open('chatWindow', new FakeFrame({ left: 10, top: 10, width: 300, height: 200 }));
      const second = open('chatWindow', new FakeFrame({ left: 600, top: 10, width: 300, height: 200 }));
      const kept = service().keep('A')!;
      first.inWindow = true;
      second.close();

      service().apply(kept.id);
      await broughtBack();

      expect(opened.map((panel) => panel.reopenName)).toEqual(['chatWindow']);
      expect(first.closed).toBe(false);
    });

    it('stands the rest where the code of one panel cannot be had', async () => {
      const chatFrame = new FakeFrame({ left: 100, top: 100, width: 400, height: 300 });
      open('chatWindow', chatFrame);
      const inventory = open('inventory');
      const kept = service().keep('A')!;
      inventory.close();
      chatFrame.box = { left: 700, top: 400, width: 400, height: 300 };
      unfetchable.push('inventory');

      service().apply(kept.id);
      await broughtBack();

      expect(opened).toEqual([]);
      expect(chatFrame.box.left).toBe(100);
      expect(service().applying()).toBeNull();
    });

    describe('a frame that is not at rest, as one filling the window or shrunk to its content', () => {
      it('is left exactly as it is, with its panels, and the others are stood around it', async () => {
        const chatFrame = new FakeFrame({ left: 100, top: 100, width: 400, height: 300 });
        const chat = open('chatWindow', chatFrame);
        const invFrame = new FakeFrame({ left: 600, top: 100, width: 300, height: 300 });
        open('inventory', invFrame);
        const kept = service().keep('A')!;
        const shown = { left: 0, top: 0, width: 1600, height: 900 };
        chatFrame.box = shown;
        chatFrame.atRest = false;
        invFrame.box = { left: 900, top: 500, width: 300, height: 300 };

        service().apply(kept.id);
        await broughtBack();

        expect(chatFrame.box).toEqual(shown);
        expect(chat.closed).toBe(false);
        expect(invFrame.box).toEqual({ left: 600, top: 100, width: 300, height: 300 });
      });

      it('is not closed where the arrangement has no place for its panel', async () => {
        open('chatWindow');
        const kept = service().keep('A')!;
        const jukebox = open('jukebox');
        jukebox.frame!.atRest = false;
        const other = open('inventory');

        service().apply(kept.id);
        await broughtBack();

        expect([jukebox.closed, other.closed]).toEqual([false, true]);
      });

      it('keeps the frame of the arrangement its panel belongs to untouched: nothing gathered into it, nothing opened for it', async () => {
        const group = new FakeFrame({ left: 50, top: 50, width: 500, height: 400 });
        const chat = open('chatWindow', group);
        const inventory = open('inventory', group);
        const jukebox = open('jukebox', group);
        const kept = service().keep('A')!;
        const lone = new FakeFrame({ left: 900, top: 500, width: 200, height: 200 });
        group.drop(inventory);
        lone.hold(inventory);
        jukebox.close();
        group.atRest = false;

        service().apply(kept.id);
        await broughtBack();

        expect(group.tabs).toEqual([chat]);
        expect(inventory.frame).toBe(lone);
        expect(lone.box).toEqual({ left: 900, top: 500, width: 200, height: 200 });
        // Its code may be fetched, as what is opened is settled only at the last moment; it is not opened.
        expect(opened).toEqual([]);
      });
    });

    it('leaves two panels of one name where they stand when brought back as kept, the older raised since', async () => {
      const olderFrame = new FakeFrame({ left: 100, top: 100, width: 400, height: 300 });
      const newerFrame = new FakeFrame({ left: 700, top: 100, width: 400, height: 300 });
      const older = open('chatWindow', olderFrame);
      const newer = open('chatWindow', newerFrame);
      // The one opened first is in front, so it is kept last.
      olderFrame.order = 9;
      newerFrame.order = 3;
      const kept = service().keep('A')!;

      service().apply(kept.id);
      await broughtBack();

      expect([older.frame, newer.frame]).toEqual([olderFrame, newerFrame]);
      expect(olderFrame.box.left).toBe(100);
      expect(newerFrame.box.left).toBe(700);
      expect(olderFrame.order).toBeGreaterThan(newerFrame.order);
    });

    it('gives the one place to the panel that can be moved where two of its name stand, leaving the other be', async () => {
      const first = open('chatWindow', new FakeFrame({ left: 10, top: 10, width: 300, height: 200 }));
      const kept = service().keep('A')!;
      // Opened first, and filling the window now; another stands at rest.
      first.frame!.atRest = false;
      const second = open('chatWindow', new FakeFrame({ left: 700, top: 400, width: 300, height: 200 }));

      service().apply(kept.id);
      await broughtBack();

      expect([first.closed, second.closed]).toEqual([false, false]);
      expect(second.frame?.box).toEqual({ left: 10, top: 10, width: 300, height: 200 });
    });

    it('gathers the panels that can be moved where a frame filling the window holds others of their names, closing none', async () => {
      const group = new FakeFrame({ left: 50, top: 50, width: 500, height: 400 });
      open('chatWindow', group);
      open('tableSetting', group);
      const kept = service().keep('A')!;
      // The group fills the window now, and one more of each stands at rest in a frame of its own.
      group.atRest = false;
      const chat = open('chatWindow', new FakeFrame({ left: 700, top: 100, width: 300, height: 200 }));
      const setting = open('tableSetting', new FakeFrame({ left: 700, top: 400, width: 300, height: 200 }));

      service().apply(kept.id);
      await broughtBack();

      expect(standing.filter((panel) => panel.closed)).toEqual([]);
      expect(chat.frame).toBe(setting.frame);
      expect(chat.frame?.tabs).toEqual([chat, setting]);
      expect(chat.frame?.box).toEqual({ left: 50, top: 50, width: 500, height: 400 });
      expect(group.tabs).toHaveLength(2);
    });

    it('leaves a group alone where one of its panels may share a frame with no other', async () => {
      const group = new FakeFrame({ left: 50, top: 50, width: 500, height: 400 });
      const chat = open('chatWindow', group);
      const inventory = open('inventory', group);
      const kept = service().keep('A')!;
      // Pulled apart since, and the inventory turned see-through, which no frame takes in as a tab.
      const lone = new FakeFrame({ left: 900, top: 500, width: 200, height: 200 });
      group.drop(inventory);
      lone.hold(inventory);
      inventory.isTabbable = false;

      service().apply(kept.id);
      await broughtBack();

      expect([chat.frame, inventory.frame]).toEqual([group, lone]);
      expect(lone.box).toEqual({ left: 900, top: 500, width: 200, height: 200 });
    });

    it('leaves a group alone where a frame it would be gathered into holds a panel that may share a frame with no other', async () => {
      const group = new FakeFrame({ left: 50, top: 50, width: 500, height: 400 });
      const chat = open('chatWindow', group);
      const peers = open('peerMenu', group);
      const kept = service().keep('A')!;
      // Since: the peers pulled out, and a sheet grouped with the chat and turned see-through.
      const lone = new FakeFrame({ left: 900, top: 500, width: 200, height: 200 });
      group.drop(peers);
      lone.hold(peers);
      const sheet = open('', group);
      sheet.isTabbable = false;

      service().apply(kept.id);
      await broughtBack();

      expect(group.tabs).toEqual([chat, sheet]);
      expect(peers.frame).toBe(lone);
      expect(lone.box).toEqual({ left: 900, top: 500, width: 200, height: 200 });
    });

    it('opens the missing panel of a group that is left alone only for a panel it then closes', async () => {
      const group = new FakeFrame({ left: 50, top: 50, width: 500, height: 400 });
      const chat = open('chatWindow', group);
      const inventory = open('inventory', group);
      const kept = service().keep('A')!;
      inventory.close();
      // A panel the arrangement has no place for, turned see-through, shares the chat's frame since.
      const jukebox = open('jukebox', group);
      jukebox.isTabbable = false;

      service().apply(kept.id);
      await broughtBack();

      expect(jukebox.closed).toBe(true);
      expect(opened.map((panel) => panel.reopenName)).toEqual(['inventory']);
      expect(opened[0].frame).toBe(chat.frame);
    });

    it('takes down the frames it put up where bringing the arrangement back fails part-way', async () => {
      const chatFrame = new FakeFrame({ left: 10, top: 10, width: 300, height: 200 });
      open('chatWindow', chatFrame);
      const inventory = open('inventory', new FakeFrame({ left: 600, top: 10, width: 300, height: 200 }));
      const kept = service().keep('A')!;
      inventory.frame!.drop(inventory);
      chatFrame.hold(inventory);
      chatFrame.handOver = () => {
        throw new Error('the frame went while it was drawn');
      };
      const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);

      service().apply(kept.id);
      await broughtBack();

      expect(made.map((frame) => frame.dismissed)).toEqual([true]);
      expect(service().applying()).toBeNull();
      logged.mockRestore();
    });

    it('stands a panel that may share a frame with no other where it is kept alone', async () => {
      const frame = new FakeFrame({ left: 50, top: 50, width: 500, height: 400 });
      const inventory = open('inventory', frame);
      const kept = service().keep('A')!;
      frame.box = { left: 900, top: 500, width: 500, height: 400 };
      inventory.isTabbable = false;

      service().apply(kept.id);
      await broughtBack();

      expect(frame.box).toEqual({ left: 50, top: 50, width: 500, height: 400 });
    });

    describe('the tab in front', () => {
      it('stays the one the reader looks at where it was none of the arrangement’s when kept, others gathered in or not', async () => {
        const shared = new FakeFrame();
        const chat = open('chatWindow', shared);
        const inventory = open('inventory', shared);
        const sheet = open('', shared);
        shared.front = sheet;
        const kept = service().keep('A')!;

        service().apply(kept.id);
        await broughtBack();
        expect(shared.front).toBe(sheet);

        // The inventory stands elsewhere now, and is gathered back in.
        shared.drop(inventory);
        new FakeFrame().hold(inventory);
        shared.front = sheet;
        service().apply(kept.id);
        await broughtBack();
        expect([inventory.frame, shared.front]).toEqual([shared, sheet]);

        shared.front = chat;
        service().apply(kept.id);
        await broughtBack();
        expect(shared.front).toBe(chat);
      });

      it('stays the one shown where the panel kept in front cannot be opened', async () => {
        const group = new FakeFrame();
        const chat = open('chatWindow', group);
        const inventory = open('inventory', group);
        group.front = inventory;
        const kept = service().keep('A')!;
        inventory.close();
        unfetchable.push('inventory');

        service().apply(kept.id);
        await broughtBack();

        expect(group.front).toBe(chat);
      });
    });

    describe('asked for again before it has been brought back', () => {
      it('brings the arrangement asked for last back alone, opening each panel once', async () => {
        const chat = open('chatWindow');
        const first = service().keep('A')!;
        chat.close();
        const inventory = open('inventory');
        const second = service().keep('B')!;
        inventory.close();
        const doneFirst = vi.fn();
        const doneSecond = vi.fn();

        service().apply(first.id, doneFirst);
        service().apply(first.id, doneFirst);
        service().apply(second.id, doneSecond);
        expect(service().applying()).toBe(second.id);
        await broughtBack();

        expect(opened.map((panel) => panel.reopenName)).toEqual(['inventory']);
        expect([doneFirst.mock.calls.length, doneSecond.mock.calls.length]).toEqual([0, 1]);
        expect(service().applying()).toBeNull();
      });

      it('stands neither, and tells nobody of, an arrangement another is asked for over while what it opened is drawn', async () => {
        const chatFrame = new FakeFrame({ left: 100, top: 100, width: 400, height: 300 });
        const chat = open('chatWindow', chatFrame);
        const inventory = open('inventory');
        const first = service().keep('A')!;
        inventory.close();
        chat.close();
        const jukebox = open('jukebox', new FakeFrame({ left: 20, top: 20, width: 300, height: 200 }));
        const second = service().keep('B')!;
        jukebox.frame!.box = { left: 900, top: 600, width: 300, height: 200 };
        const doneFirst = vi.fn();
        const doneSecond = vi.fn();
        whileOpening = () => {
          whileOpening = () => undefined;
          service().apply(second.id, doneSecond);
        };

        service().apply(first.id, doneFirst);
        await broughtBack();

        expect([doneFirst.mock.calls.length, doneSecond.mock.calls.length]).toEqual([0, 1]);
        expect(jukebox.closed).toBe(true);
        expect(standing.filter((panel) => !panel.closed).map((panel) => panel.reopenName)).toEqual(['jukebox']);
        expect(opened[opened.length - 1].frame?.box).toEqual({ left: 20, top: 20, width: 300, height: 200 });
      });

      it('opens a panel that stands one at a time once, however often its arrangement is asked for', async () => {
        const jukebox = open('jukebox');
        const kept = service().keep('A')!;
        jukebox.close();

        service().apply(kept.id);
        service().apply(kept.id);
        await broughtBack();
        service().apply(kept.id);
        await broughtBack();

        expect(opened).toHaveLength(1);
        expect(opened[0].closed).toBe(false);
      });
    });

    it('tells whoever asked once, when the arrangement stands', async () => {
      const chat = open('chatWindow');
      open('inventory');
      const kept = service().keep('A')!;
      chat.close();
      const done = vi.fn();

      service().apply(kept.id, done);
      expect(done).not.toHaveBeenCalled();
      await broughtBack();

      expect(done).toHaveBeenCalledTimes(1);
      expect(opened[0].frame).not.toBeNull();
    });

    it('stands nothing, and tells nobody it did, where the screen has turned narrow while what it opened was drawn', async () => {
      const chatFrame = new FakeFrame({ left: 100, top: 100, width: 400, height: 300 });
      open('chatWindow', chatFrame);
      const inventory = open('inventory');
      const kept = service().keep('A')!;
      inventory.close();
      chatFrame.box = { left: 700, top: 400, width: 400, height: 300 };
      const done = vi.fn();
      narrowsOnOpening = true;

      service().apply(kept.id, done);
      await broughtBack();

      expect(opened).toHaveLength(1);
      expect(chatFrame.box.left).toBe(700);
      expect(done).not.toHaveBeenCalled();
      expect(service().applying()).toBeNull();
    });

    it('brings nothing back on a narrow screen, nor for an arrangement it does not keep', async () => {
      const chat = open('chatWindow');
      const kept = service().keep('A')!;
      const extra = open('jukebox');

      compact.set(true);
      service().apply(kept.id);
      compact.set(false);
      service().apply('no such arrangement');
      await broughtBack();

      expect([chat.closed, extra.closed]).toEqual([false, false]);
      expect(service().applying()).toBeNull();
    });
  });

  describe('panels docked at a side', () => {
    const before = { left: 400, top: 120, width: 360, height: 420 };

    /** A frame docked at a place of a column, standing in the box its column gives it. */
    function dockedFrame(side: DockSide, place: number, box: PanelBox): FakeFrame {
      const frame = new FakeFrame(box);
      frame.docked = { side, place, before };
      return frame;
    }

    it('keeps where each docked frame stands, the box it floated at before and how its column is drawn, and nothing of docking for one that floats', () => {
      open('chatWindow', dockedFrame('left', 1, { left: 0, top: 400, width: 360, height: 400 }));
      open('inventory', new FakeFrame({ left: 500, top: 60, width: 300, height: 200 }));

      const kept = service().keep('A')!;

      expect(kept.frames).toEqual([
        {
          left: 0,
          top: 400,
          width: 360,
          height: 400,
          folded: false,
          panels: ['chatWindow'],
          front: 0,
          dock: { side: 'left', slot: 1, before, columnWidth: 360, shares: [0.25, 0.75], upperShare: 0.25 },
        },
        { left: 500, top: 60, width: 300, height: 200, folded: false, panels: ['inventory'], front: 0 },
      ]);
      expect('dock' in kept.frames[1]).toBe(false);
    });

    it('writes an arrangement with nothing docked exactly as it was written before panels could be docked', () => {
      open('chatWindow', new FakeFrame({ left: 20, top: 30, width: 320, height: 240 }));

      const kept = service().keep('A')!;

      expect(localStorage.getItem(STORAGE_KEYS.panelLayouts)).toBe(
        `[{"id":"${kept.id}","name":"A","frames":[{"left":20,"top":30,"width":320,"height":240,"folded":false,"panels":["chatWindow"],"front":0}]}]`
      );
    });

    it('docks the frames kept docked at their sides and places, the unfolded first, and draws each column as kept', async () => {
      const chat = open('chatWindow', dockedFrame('left', 0, { left: 0, top: 0, width: 360, height: 400 }));
      const inventory = open('inventory', dockedFrame('left', 1, { left: 0, top: 400, width: 360, height: 400 }));
      inventory.frame!.folded = true;
      const kept = service().keep('A')!;
      chat.frame!.undock();
      inventory.frame!.undock();
      inventory.frame!.folded = false;

      service().apply(kept.id);
      await broughtBack();

      expect(chat.frame!.docked).toEqual({ side: 'left', place: 0, before });
      expect(inventory.frame!.docked).toEqual({ side: 'left', place: 1, before });
      expect(inventory.frame!.folded).toBe(true);
      expect(chat.frame!.dockedAs).toBeLessThan(inventory.frame!.dockedAs);
      expect(columnsSet).toEqual([{ side: 'left', width: 360, shares: [0.25, 0.75] }]);
    });

    it('keeps a column put away as put away, and puts it away again as the arrangement is brought back', async () => {
      const chat = open('chatWindow', dockedFrame('left', 0, { left: 0, top: 0, width: 360, height: 400 }));
      const inventory = open('inventory', dockedFrame('right', 0, { left: 1240, top: 0, width: 360, height: 900 }));
      stowed = ['left'];
      const kept = service().keep('A')!;
      expect(kept.frames.map((frame) => frame.dock?.stowed)).toEqual([true, undefined]);
      expect('stowed' in kept.frames[1].dock!).toBe(false);
      chat.frame!.undock();
      inventory.frame!.undock();
      stowed = [];

      service().apply(kept.id);
      await broughtBack();

      expect(stowed).toEqual(['left']);
    });

    it('docks again a column of three kept docked, each at its place, and shares the column as kept', async () => {
      shares = { ...shares, left: [0.2, 0.3, 0.5] };
      const panels = (['chatWindow', 'inventory', 'jukebox'] as const).map((name, place) =>
        open(name, dockedFrame('left', place, { left: 0, top: place * 300, width: 360, height: 300 }))
      );
      const kept = service().keep('A')!;
      expect(kept.frames.map((frame) => frame.dock?.shares)).toEqual([
        [0.2, 0.3, 0.5],
        [0.2, 0.3, 0.5],
        [0.2, 0.3, 0.5],
      ]);
      for (const panel of panels) panel.frame!.undock();

      service().apply(kept.id);
      await broughtBack();

      expect(panels.map((panel) => panel.frame!.docked?.place)).toEqual([0, 1, 2]);
      expect(columnsSet).toEqual([{ side: 'left', width: 360, shares: [0.2, 0.3, 0.5] }]);
    });

    it('takes every frame it docks off the column it stands in first, so a full column is no reason a frame cannot be docked there', async () => {
      const upper = open('chatWindow', dockedFrame('left', 0, { left: 0, top: 0, width: 360, height: 300 }));
      const middle = open('peerMenu', dockedFrame('left', 1, { left: 0, top: 300, width: 360, height: 300 }));
      const lower = open('inventory', dockedFrame('left', 2, { left: 0, top: 600, width: 360, height: 300 }));
      const layout: PanelLayout = {
        id: 'moved',
        name: 'moved',
        frames: [
          {
            ...{ left: 0, top: 0, width: 360, height: 900, folded: false, panels: ['jukebox'], front: 0 },
            dock: { side: 'left', slot: 0, before, columnWidth: 360, shares: [0.5, 0.5], upperShare: 0.5 },
          },
          {
            ...{ left: 1240, top: 0, width: 360, height: 450, folded: false, panels: ['chatWindow'], front: 0 },
            dock: { side: 'right', slot: 0, before, columnWidth: 360, shares: [0.5, 0.5], upperShare: 0.5 },
          },
          {
            ...{ left: 1240, top: 300, width: 360, height: 300, folded: false, panels: ['peerMenu'], front: 0 },
            dock: { side: 'right', slot: 1, before, columnWidth: 360, shares: [0.5, 0.5], upperShare: 0.5 },
          },
          {
            ...{ left: 1240, top: 600, width: 360, height: 300, folded: false, panels: ['inventory'], front: 0 },
            dock: { side: 'right', slot: 2, before, columnWidth: 360, shares: [0.5, 0.5], upperShare: 0.5 },
          },
        ],
      };

      service().takeOffered(layout);
      await broughtBack();

      expect(opened[0].frame?.docked?.side).toBe('left');
      expect(upper.frame?.docked).toEqual({ side: 'right', place: 0, before });
      expect(middle.frame?.docked).toEqual({ side: 'right', place: 1, before });
      expect(lower.frame?.docked).toEqual({ side: 'right', place: 2, before });
    });

    describe('tools docked beside the frames', () => {
      /** A tool docked at a place of a column, standing as it is. */
      function dockedTool(name: string, side: DockSide, place: number): FakeTool {
        const tool = new FakeTool(name);
        tool.docked = { side, place, before: tool.box };
        tools.push(tool);
        return tool;
      }

      it('keeps the tools docked by their names, sides and places, and nothing of one that floats', () => {
        dockedTool('plToolbar', 'top', 0);
        dockedTool('clock', 'left', 1);
        tools.push(new FakeTool('compass'));
        open('chatWindow', new FakeFrame({ left: 20, top: 30, width: 320, height: 240 }));

        expect(service().keep('A')!.tools).toEqual([
          { name: 'plToolbar', side: 'top', slot: 0 },
          { name: 'clock', side: 'left', slot: 1 },
        ]);
      });

      it('keeps the tools docked now over an arrangement, and nothing of them once none is docked', () => {
        const toolbar = dockedTool('plToolbar', 'top', 0);
        const kept = service().keep('A')!;
        toolbar.undock();
        dockedTool('clock', 'right', 0);
        service().keepOver(kept.id);

        expect(readPanelLayouts(localStorage.getItem(STORAGE_KEYS.panelLayouts))[0].tools).toEqual([
          { name: 'clock', side: 'right', slot: 0 },
        ]);

        tools[1].undock();
        service().keepOver(kept.id);

        expect(readPanelLayouts(localStorage.getItem(STORAGE_KEYS.panelLayouts))[0]).not.toHaveProperty('tools');
      });

      it('docks the tools kept at their places among the frames, and leaves every other tool as it stands', async () => {
        const toolbar = dockedTool('plToolbar', 'left', 0);
        const chat = open('chatWindow', dockedFrame('left', 1, { left: 0, top: 44, width: 360, height: 856 }));
        const kept = service().keep('A')!;
        toolbar.docked = { side: 'right', place: 0, before: toolbar.box };
        chat.frame!.undock();
        const compass = dockedTool('compass', 'bottom', 0);

        service().apply(kept.id);
        await broughtBack();

        expect(toolbar.docked).toEqual({ side: 'left', place: 0, before: toolbar.box });
        expect(chat.frame!.docked).toEqual({ side: 'left', place: 1, before });
        expect(toolbar.dockedAs).toBeLessThan(chat.frame!.dockedAs);
        expect(compass.docked).toEqual({ side: 'bottom', place: 0, before: compass.box });
      });

      it('passes over a tool kept that is not standing now, and fetches the docking code for the tools alone', async () => {
        heldDriver.set(null);
        const layout: PanelLayout = {
          id: 'tools',
          name: 'tools',
          frames: [],
          tools: [
            { name: 'handRail', side: 'bottom', slot: 0 },
            { name: 'clock', side: 'right', slot: 0 },
          ],
        };
        const clock = new FakeTool('clock');
        tools.push(clock);

        service().takeOffered(layout);
        await broughtBack();

        expect(loads).toBe(1);
        expect(clock.docked).toEqual({ side: 'right', place: 0, before: clock.box });
      });

      it('leaves the tools as they stand for an arrangement kept with none docked', async () => {
        const clock = dockedTool('clock', 'left', 0);
        open('chatWindow', new FakeFrame({ left: 400, top: 30, width: 320, height: 240 }));
        tools.splice(0);
        const kept = service().keep('A')!;
        tools.push(clock);

        service().apply(kept.id);
        await broughtBack();

        expect(clock.docked).toEqual({ side: 'left', place: 0, before: clock.box });
      });
    });

    it('takes a frame kept floating off the column it stands docked in', async () => {
      const frame = new FakeFrame({ left: 100, top: 100, width: 400, height: 300 });
      open('chatWindow', frame);
      const kept = service().keep('A')!;
      frame.docked = { side: 'right', place: 0, before };

      service().apply(kept.id);
      await broughtBack();

      expect(frame.docked).toBeNull();
      expect(frame.box).toEqual({ left: 100, top: 100, width: 400, height: 300 });
    });

    it('brings an arrangement kept before panels could be docked back with every frame floating, those docked now coming off', async () => {
      const frame = dockedFrame('left', 0, { left: 0, top: 0, width: 360, height: 900 });
      open('chatWindow', frame);
      const layout: PanelLayout = {
        id: 'old',
        name: 'old',
        frames: [{ left: 60, top: 60, width: 300, height: 300, folded: false, panels: ['chatWindow'], front: 0 }],
      };

      service().takeOffered(layout);
      await broughtBack();

      expect(frame.docked).toBeNull();
      expect(frame.box).toEqual({ left: 60, top: 60, width: 300, height: 300 });
      expect(loads).toBe(0);
    });

    it('stands a frame kept docked at the box it floated at before where it cannot be docked, or the docking code cannot be had', async () => {
      const refusing = dockedFrame('left', 0, { left: 0, top: 0, width: 360, height: 900 });
      open('chatWindow', refusing);
      const kept = service().keep('A')!;
      refusing.undock();
      refusing.box = { left: 700, top: 500, width: 100, height: 100 };
      refusing.docks = false;

      service().apply(kept.id);
      await broughtBack();
      expect(refusing.docked).toBeNull();
      expect(refusing.box).toEqual(before);

      refusing.docks = true;
      refusing.box = { left: 700, top: 500, width: 100, height: 100 };
      driverAtHand = false;
      heldDriver.set(null);
      service().apply(kept.id);
      await broughtBack();
      expect(refusing.docked).toBeNull();
      expect(refusing.box).toEqual(before);
      expect(columnsSet).toEqual([]);
    });

    it('draws a column brought back no narrower than a column is drawn', async () => {
      const layout: PanelLayout = {
        id: 'narrow',
        name: 'narrow',
        frames: [
          {
            ...{ left: 0, top: 0, width: 40, height: 900, folded: false, panels: ['chatWindow'], front: 0 },
            dock: { side: 'right', slot: 0, before, columnWidth: 40, shares: [], upperShare: 0.5 },
          },
        ],
      };

      service().takeOffered(layout);
      await broughtBack();

      expect(opened[0].frame?.docked?.side).toBe('right');
      expect(columnsSet).toEqual([{ side: 'right', width: DOCK_COLUMN_LEAST_PX, shares: [] }]);
    });

    it('draws a band brought back no lower than a band is drawn', async () => {
      const layout: PanelLayout = {
        id: 'low',
        name: 'low',
        frames: [
          {
            ...{ left: 0, top: 860, width: 1600, height: 40, folded: false, panels: ['chatWindow'], front: 0 },
            dock: { side: 'bottom', slot: 0, before, columnWidth: 40, shares: [], upperShare: 0.5 },
          },
        ],
      };

      service().takeOffered(layout);
      await broughtBack();

      expect(opened[0].frame?.docked?.side).toBe('bottom');
      expect(columnsSet).toEqual([{ side: 'bottom', width: DOCK_BAND_LEAST_PX, shares: [] }]);
    });

    it('docks an arrangement taken from the chat as it was docked there, and puts the docking back with the rest', async () => {
      asked = { left: 0, right: 360, top: 0, bottom: 0 };
      const mine = open('jukebox', dockedFrame('right', 0, { left: 1240, top: 0, width: 360, height: 900 }));
      const offer: PanelLayout = {
        id: 'offer',
        name: 'offer',
        frames: [
          {
            ...{ left: 0, top: 0, width: 300, height: 900, folded: false, panels: ['chatWindow'], front: 0 },
            dock: { side: 'left', slot: 0, before, columnWidth: 300, shares: [], upperShare: 0.5 },
          },
        ],
      };

      service().takeOffered(offer);
      await broughtBack();
      expect(opened[0].frame?.docked).toEqual({ side: 'left', place: 0, before });
      expect(mine.closed).toBe(true);

      service().putBack();
      await broughtBack();

      const jukebox = standing.find((panel) => panel.reopenName === 'jukebox' && !panel.closed)!;
      expect(jukebox.frame?.docked).toEqual({ side: 'right', place: 0, before });
      expect(columnsSet.at(-1)).toEqual({ side: 'right', width: 360, shares: [0.5, 0.5] });
    });
  });

  describe('an arrangement taken from the chat', () => {
    const offered: PanelLayout = {
      id: 'offered',
      name: '戦闘用',
      frames: [
        { left: 40, top: 40, width: 300, height: 200, folded: false, panels: ['jukebox'], front: 0 },
        { left: 900, top: 100, width: 300, height: 200, folded: false, panels: ['objectList'], front: 0 },
      ],
    };

    it('is brought back as a kept one is, though this browser keeps none, and keeps nothing of it', async () => {
      const chat = open('chatWindow');

      expect(service().takeOffered(offered)).toBe(true);
      await broughtBack();

      expect(chat.closed).toBe(true);
      expect(opened.map((panel) => panel.reopenName)).toEqual(['jukebox', 'objectList']);
      expect(service().layouts()).toEqual([]);
    });

    it('opens no panel this seat’s role may not open', async () => {
      PeerCursor.myCursor.role = PeerRole.Player;

      service().takeOffered(offered);
      await broughtBack();

      expect(opened.map((panel) => panel.reopenName)).toEqual(['jukebox']);
      expect(fetched).not.toContain('objectList');
    });

    it('puts back the panels that stood before it was taken, once', async () => {
      const chatFrame = new FakeFrame({ left: 100, top: 100, width: 400, height: 300 });
      const chat = open('chatWindow', chatFrame);
      service().takeOffered(offered);
      await broughtBack();
      expect(service().canPutBack()).toBe(true);

      expect(service().putBack()).toBe(true);
      await broughtBack();

      const reopened = standing.find((panel) => panel.reopenName === 'chatWindow' && !panel.closed)!;
      expect(chat.closed).toBe(true);
      expect(reopened.frame?.box).toEqual({ left: 100, top: 100, width: 400, height: 300 });
      expect(opened.filter((panel) => !panel.closed).map((panel) => panel.reopenName)).toEqual(['chatWindow']);
      expect(service().canPutBack()).toBe(false);
      expect(service().putBack()).toBe(false);
    });

    it('puts back what the reader made, not what an arrangement taken earlier put up', async () => {
      open('chatWindow');
      service().takeOffered(offered);
      await broughtBack();
      service().takeOffered({ ...offered, id: 'second', frames: [offered.frames[0]] });
      await broughtBack();

      service().putBack();
      await broughtBack();

      expect(standing.filter((panel) => !panel.closed).map((panel) => panel.reopenName)).toEqual(['chatWindow']);
    });

    it('is not taken on a narrow screen, and keeps nothing to put back', async () => {
      open('chatWindow');
      compact.set(true);

      expect(service().takeOffered(offered)).toBe(false);
      await broughtBack();

      expect(opened).toEqual([]);
      expect(service().canPutBack()).toBe(false);
    });
  });
});
