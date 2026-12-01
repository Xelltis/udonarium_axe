import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { PanelBox, PanelFrame, PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { MAX_PANEL_LAYOUTS, readPanelLayouts } from '@axe/domain/ui/panel-layout';
import { PanelLayoutService } from '@axe/features/panels/panel-layout.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

/** A panel standing in for the real one: the name it is opened by, the frame it stands in, and whether it was closed. */
class FakePanel {
  frame: FakeFrame | null = null;
  closed = false;
  inWindow = false;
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
  paper: Document = document;
  constructor(public box: PanelBox = { left: 0, top: 0, width: 300, height: 200 }) {}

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
    this.box = box;
    this.folded = folded;
    this.order = stood += 1;
  };
  dismissFrame = () => {
    this.dismissed = true;
  };
  raise = () => {
    this.order = stood += 1;
    this.raised += 1;
  };
}

/** Counts the frames stood, so the order they were brought to the front in can be read back. */
let stood = 0;

describe('PanelLayoutService', () => {
  let standing: FakePanel[];
  let made: FakeFrame[];
  let asked: { name: string; extra: PanelOption }[];
  let compact: ReturnType<typeof signal<boolean>>;
  /** The panels that stand one at a time and stand already, wherever that is. */
  let standingAlone: string[];

  function service(): PanelLayoutService {
    return TestBed.inject(PanelLayoutService);
  }

  /** Has a panel opened for an arrangement arrive in a frame of its own, as one fetched does. */
  function arrive(request: { name: string; extra: PanelOption }): FakePanel {
    const panel = open_(request);
    TestBed.tick();
    return panel;
  }

  /** Has a panel opened for an arrangement come to stand, not yet drawn, so not yet taken into its place. */
  function open_(request: { name: string; extra: PanelOption }): FakePanel {
    const panel = new FakePanel(request.name);
    const { left = 0, top = 0, width = 0, height = 0 } = request.extra;
    new FakeFrame({ left, top, width, height }).hold(panel);
    standing.push(panel);
    request.extra.whenOpened?.(panel as unknown as PanelService);
    return panel;
  }

  function open(name: string, frame = new FakeFrame()): FakePanel {
    const panel = new FakePanel(name);
    frame.hold(panel);
    standing.push(panel);
    return panel;
  }

  beforeEach(() => {
    stood = 0;
    standing = [];
    made = [];
    asked = [];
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
        open: (name: string, extra: PanelOption) => asked.push({ name, extra }),
        isOpen: (name: string) => standingAlone.includes(name),
      },
    });
    TestBed.overrideProvider(ViewportService, { useValue: { isCompact: compact } });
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

    it('keeps the panels standing now over an arrangement, under the name it has', () => {
      open('chatWindow');
      const kept = service().keep('A')!;
      open('inventory');

      service().keepOver(kept.id);

      const [again] = service().layouts();
      expect([again.id, again.name]).toEqual([kept.id, 'A']);
      expect(again.frames.map((frame) => frame.panels)).toEqual([['chatWindow'], ['inventory']]);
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
    it('moves the panels standing to where they were kept without opening them again, and closes the rest', () => {
      const chatFrame = new FakeFrame({ left: 100, top: 100, width: 400, height: 300 });
      const chat = open('chatWindow', chatFrame);
      const kept = service().keep('A')!;
      chatFrame.box = { left: 700, top: 400, width: 250, height: 250 };
      chatFrame.folded = true;
      const extra = open('jukebox');
      const sheet = open('');

      service().apply(kept.id);

      expect(chat.frame).toBe(chatFrame);
      expect(chatFrame.box).toEqual({ left: 100, top: 100, width: 400, height: 300 });
      expect(chatFrame.folded).toBe(false);
      expect(extra.closed).toBe(true);
      expect(sheet.closed).toBe(false);
      expect(asked).toEqual([]);
    });

    it('opens the panels missing where they were kept, folding the frame once the panel has arrived', () => {
      const frame = new FakeFrame({ left: 100, top: 100, width: 400, height: 300 });
      frame.folded = true;
      const chat = open('chatWindow', frame);
      const kept = service().keep('A')!;
      chat.close();

      service().apply(kept.id);

      expect(asked.map((request) => request.name)).toEqual(['chatWindow']);
      expect(asked[0].extra).toMatchObject({ left: 100, top: 100, width: 400, height: 300 });
      const arrived = arrive(asked[0]);
      expect(arrived.frame?.folded).toBe(true);
    });

    it('gathers the panels kept as one group into one frame, in the order kept, with the tab kept in front in front', () => {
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
      const arrived = arrive(asked[0]);

      const home = chat.frame!;
      expect([jukebox.frame === home, arrived.frame === home]).toEqual([true, true]);
      expect(home.tabs).toEqual([chat, arrived, jukebox]);
      expect(home.front).toBe(arrived);
      expect(home.box).toEqual({ left: 50, top: 50, width: 500, height: 400 });
      expect([group, lone].filter((frame) => frame.dismissed)).toEqual([home === group ? lone : group]);
    });

    it('gathers a group in the frame that already holds the most of it', () => {
      const group = new FakeFrame();
      const chat = open('chatWindow', group);
      const inventory = open('inventory', group);
      const jukebox = open('jukebox', group);
      const kept = service().keep('A')!;
      const lone = new FakeFrame();
      group.drop(chat);
      lone.hold(chat);

      service().apply(kept.id);

      expect([chat.frame, inventory.frame, jukebox.frame]).toEqual([group, group, group]);
      expect(lone.dismissed).toBe(true);
    });

    it('stands a group none of whose panels stands in the frame the first of them arrives in', () => {
      const group = new FakeFrame({ left: 50, top: 50, width: 500, height: 400 });
      const chat = open('chatWindow', group);
      const inventory = open('inventory', group);
      const kept = service().keep('A')!;
      chat.close();
      inventory.close();

      service().apply(kept.id);
      const second = arrive(asked[1]);
      const first = arrive(asked[0]);

      expect(second.frame).toBe(first.frame);
      expect(second.frame?.tabs).toEqual([first, second]);
      expect(second.frame?.front).toBe(second);
    });

    it('splits panels grouped since into the frames they were kept in', () => {
      const chatFrame = new FakeFrame({ left: 10, top: 10, width: 300, height: 200 });
      const invFrame = new FakeFrame({ left: 600, top: 10, width: 300, height: 200 });
      const chat = open('chatWindow', chatFrame);
      const inventory = open('inventory', invFrame);
      const kept = service().keep('A')!;
      invFrame.drop(inventory);
      chatFrame.hold(inventory);

      service().apply(kept.id);

      expect(chat.frame).toBe(chatFrame);
      expect(inventory.frame).toBe(made[0]);
      expect(made[0].box).toEqual({ left: 600, top: 10, width: 300, height: 200 });
      expect(chatFrame.box).toEqual({ left: 10, top: 10, width: 300, height: 200 });
    });

    it('leaves the other frames where the reader has put them when a panel arrives, keeping only their order', () => {
      const backFrame = new FakeFrame({ left: 10, top: 10, width: 300, height: 200 });
      backFrame.order = 1;
      const middleFrame = new FakeFrame({ left: 400, top: 10, width: 300, height: 200 });
      middleFrame.order = 2;
      const frontFrame = new FakeFrame({ left: 800, top: 10, width: 300, height: 200 });
      frontFrame.order = 3;
      open('peerMenu', backFrame);
      const chat = open('chatWindow', middleFrame);
      const inventory = open('inventory', frontFrame);
      open('jukebox', frontFrame);
      frontFrame.front = inventory;
      const kept = service().keep('A')!;
      chat.close();

      service().apply(kept.id);
      // Moved, turned to another tab and folded while the chat is still on its way.
      const moved = { left: 55, top: 66, width: 310, height: 210 };
      backFrame.box = moved;
      frontFrame.box = { left: 700, top: 300, width: 300, height: 200 };
      frontFrame.front = frontFrame.tabs[1];
      frontFrame.folded = true;
      const arrived = arrive(asked[0]);

      expect(backFrame.box).toEqual(moved);
      expect(frontFrame.box).toEqual({ left: 700, top: 300, width: 300, height: 200 });
      expect([frontFrame.front, frontFrame.folded]).toEqual([frontFrame.tabs[1], true]);
      expect(arrived.frame?.box).toEqual({ left: 400, top: 10, width: 300, height: 200 });
      expect(frontFrame.order).toBeGreaterThan(arrived.frame!.order);
      expect(arrived.frame!.order).toBeGreaterThan(backFrame.order);
      expect([backFrame.raised, frontFrame.raised]).toEqual([0, 1]);
    });

    it('opens no panel that stands one at a time and stands already where an arrangement does not reach', () => {
      const jukebox = open('jukebox');
      open('chatWindow');
      const kept = service().keep('A')!;
      // Sent to a window of its own since: it stands, but is none of the panels on the table.
      jukebox.inWindow = true;
      standingAlone.push('jukebox');
      for (const panel of standing) if (panel.reopenName === 'chatWindow') panel.close();

      service().apply(kept.id);

      expect(jukebox.closed).toBe(false);
      expect(asked.map((request) => request.name)).toEqual(['chatWindow']);
    });

    it('brings the frames to the front in the order they were kept, the one kept in front last', () => {
      const back = new FakeFrame();
      back.order = 1;
      const front = new FakeFrame();
      front.order = 5;
      open('inventory', front);
      open('chatWindow', back);
      const kept = service().keep('A')!;
      stood = 100;

      service().apply(kept.id);

      expect(front.order).toBeGreaterThan(back.order);
      expect(back.order).toBeGreaterThan(100);
    });

    it('moves a frame kept in a larger window back inside this one', () => {
      const frame = new FakeFrame({ left: 1400, top: 700, width: 600, height: 400 });
      open('chatWindow', frame);
      const kept = service().keep('A')!;
      vi.stubGlobal('innerWidth', 800);
      vi.stubGlobal('innerHeight', 500);

      service().apply(kept.id);

      expect(frame.box).toEqual({ left: 200, top: 100, width: 600, height: 400 });
    });

    it('opens no panel this seat’s role may not open', () => {
      open('objectList').frame!.order = 1;
      open('chatWindow').frame!.order = 2;
      const kept = service().keep('A')!;
      for (const panel of standing) panel.close();
      PeerCursor.myCursor.role = PeerRole.Player;

      service().apply(kept.id);

      expect(asked.map((request) => request.name)).toEqual(['chatWindow']);
    });

    it('leaves the tab the reader is looking at in front where it was none of the arrangement’s when kept', () => {
      const shared = new FakeFrame();
      const chat = open('chatWindow', shared);
      const sheet = open('', shared);
      shared.front = sheet;
      const kept = service().keep('A')!;

      service().apply(kept.id);
      expect(shared.front).toBe(sheet);

      shared.front = chat;
      service().apply(kept.id);
      expect(shared.front).toBe(chat);
    });

    describe('brought back again while a panel opened for it is on its way', () => {
      it('gives the panel its place when it stands one at a time, asking for it once', () => {
        const jukebox = open('jukebox');
        const kept = service().keep('A')!;
        jukebox.close();

        service().apply(kept.id);
        // On its way, it counts as standing, as a panel that stands one at a time does.
        standingAlone.push('jukebox');
        service().apply(kept.id);
        const arrived = arrive(asked[0]);

        expect(asked).toHaveLength(1);
        expect(arrived.closed).toBe(false);
        expect(arrived.frame?.box).toMatchObject({ width: 300, height: 200 });
      });

      it('keeps one of two asked for where it may stand several at a time, closing the other', () => {
        const chat = open('chatWindow');
        const kept = service().keep('A')!;
        chat.close();

        service().apply(kept.id);
        service().apply(kept.id);
        const first = arrive(asked[0]);
        const second = arrive(asked[1]);

        expect(asked).toHaveLength(2);
        expect([first.closed, second.closed]).toEqual([false, true]);
      });

      it('keeps the panel where it has come to stand but is not drawn yet, asking for no other', () => {
        const chat = open('chatWindow');
        const kept = service().keep('A')!;
        chat.close();

        service().apply(kept.id);
        const undrawn = open_(asked[0]);
        service().apply(kept.id);
        TestBed.tick();

        expect(asked).toHaveLength(1);
        expect(undrawn.closed).toBe(false);
      });
    });

    it('closes a panel that arrives for an arrangement another has been brought back over', () => {
      const chat = open('chatWindow');
      const first = service().keep('A')!;
      chat.close();
      const second = service().keep('空')!;

      service().apply(first.id);
      service().apply(second.id);
      const late = arrive(asked[0]);

      expect(late.closed).toBe(true);
    });

    it('tells whoever asked each time the frames have been stood, at once and as each panel arrives', () => {
      const chat = open('chatWindow');
      open('inventory');
      const kept = service().keep('A')!;
      chat.close();
      const settled = vi.fn();

      service().apply(kept.id, settled);
      expect(settled).toHaveBeenCalledTimes(1);

      arrive(asked[0]);
      expect(settled).toHaveBeenCalledTimes(2);
    });

    it('brings nothing back on a narrow screen, nor for an arrangement it does not keep', () => {
      const chat = open('chatWindow');
      const kept = service().keep('A')!;
      const extra = open('jukebox');

      compact.set(true);
      service().apply(kept.id);
      compact.set(false);
      service().apply('no such arrangement');

      expect([chat.closed, extra.closed]).toEqual([false, false]);
    });
  });
});
