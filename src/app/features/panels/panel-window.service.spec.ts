import { ChangeDetectionStrategy, Component, ComponentRef, signal, ViewContainerRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { PanelFrame, PanelOption, PanelPose, PanelService } from '@axe/application/ui/panel.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { AttachedDocuments } from '@axe/domain/ui/attached-documents';
import type { PanelDocking } from '@axe/domain/ui/panel-dock';
import { PanelWindowRequest, PanelWindowService } from '@axe/features/panels/panel-window.service';

@Component({
  selector: 'stand-in-panel',
  template: '<p>panel</p>',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class StandInPanelComponent {}

describe('PanelWindowService', () => {
  const drawn = vi.fn();
  const restored = vi.fn();
  /** A stand-in for the archiver, which would otherwise take files dropped on the test's own page. */
  const archiver = { addDropTarget: vi.fn(), removeDropTarget: vi.fn() };
  const archiverProvider = { provide: FileArchiver, useValue: archiver };

  function request(key = 'room:chatWindow'): PanelWindowRequest {
    return { key, open: drawn, restore: restored };
  }

  function setup(open: Window['open']): PanelWindowService {
    vi.spyOn(window, 'open').mockImplementation(open);
    TestBed.configureTestingModule({ providers: [archiverProvider] });
    return TestBed.inject(PanelWindowService);
  }

  beforeEach(() => {
    drawn.mockClear();
    restored.mockClear();
    archiver.addDropTarget.mockClear();
    archiver.removeDropTarget.mockClear();
    AttachedDocuments.reset(document);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    TestBed.resetTestingModule();
    AttachedDocuments.reset(document);
  });

  /** A window the browser handed back, with a document of its own and nothing else in it. */
  function fakeWindow(): Window {
    const paper = document.implementation.createHTMLDocument('panel');
    const opened = {
      document: paper,
      closed: false,
      focus: vi.fn(),
      addEventListener: vi.fn(),
      close: vi.fn(() => {
        opened.closed = true;
      }),
    };
    return opened as unknown as Window;
  }

  describe('where a panel may be let out', () => {
    function on(screen: { isCompact: boolean; isTouch: boolean; hasFinePointer: boolean }): PanelWindowService {
      TestBed.configureTestingModule({
        providers: [
          archiverProvider,
          {
            provide: ViewportService,
            useValue: {
              isCompact: signal(screen.isCompact),
              isTouch: signal(screen.isTouch),
              hasFinePointer: signal(screen.hasFinePointer),
              touchOnly: signal(screen.isTouch && !screen.hasFinePointer),
            },
          },
        ],
      });
      return TestBed.inject(PanelWindowService);
    }

    it('lets a panel out on a wide screen with a mouse', () => {
      expect(on({ isCompact: false, isTouch: false, hasFinePointer: true }).isSupported).toBe(true);
    });

    it('keeps it in on a phone, where a window is only another tab', () => {
      expect(on({ isCompact: true, isTouch: true, hasFinePointer: false }).isSupported).toBe(false);
    });

    it('keeps it in on a tablet too', () => {
      expect(on({ isCompact: false, isTouch: true, hasFinePointer: false }).isSupported).toBe(false);
    });

    it('lets a panel out on a PC whose touch screen counts as its main pointer, as it has a mouse too', () => {
      expect(on({ isCompact: false, isTouch: true, hasFinePointer: true }).isSupported).toBe(true);
    });

    it('lets a panel out of a PC window made narrow, where the app is laid out as on a phone', () => {
      expect(on({ isCompact: true, isTouch: false, hasFinePointer: true }).isSupported).toBe(true);
    });
  });

  describe('a window that has really opened', () => {
    let opened: Window;

    function open(draw: (host: ViewContainerRef) => void): PanelWindowService {
      opened = fakeWindow();
      const windows = setup(() => opened);
      expect(windows.popOut({ key: 'palette:c1', open: draw, restore: restored })).toBe(true);
      return windows;
    }

    it('offers a layer of the window to whatever the panel opens over it', () => {
      let host: ViewContainerRef | null = null;
      open((layer) => (host = layer));

      vi.spyOn(opened.document, 'hasFocus').mockReturnValue(true);

      expect(host).not.toBeNull();
      expect(TestBed.inject(OverlayLayers).current()).not.toBeNull();
      expect(TestBed.inject(OverlayLayers).layerFor(opened.document)).toBe(TestBed.inject(OverlayLayers).current());
    });

    it("keeps what is opened over the panel out of the window's own frame", () => {
      let host: ViewContainerRef | null = null;
      open((layer) => (host = layer));

      const own = host!.createComponent(StandInPanelComponent).location.nativeElement as HTMLElement;
      const over = TestBed.inject(OverlayLayers).layerFor(opened.document)!.createComponent(StandInPanelComponent)
        .location.nativeElement as HTMLElement;

      expect(own.closest('[data-panel-window-frame]')).not.toBeNull();
      expect(over.closest('[data-panel-window-frame]')).toBeNull();
      expect(over.ownerDocument).toBe(opened.document);
    });

    it('makes the panel’s own nodes with the window’s document', () => {
      let host: ViewContainerRef | null = null;
      open((layer) => (host = layer));
      // Asked of the document rather than read off the node: a node handed over on the way in
      // reads as the window's either way, and being handed over is the very thing that leaves
      // a select's list dead on a browser that builds it when the element is made.
      const made = vi.spyOn(opened.document, 'createElement');

      host!.createComponent(StandInPanelComponent);

      expect(made).toHaveBeenCalledWith('stand-in-panel');
      expect(made).toHaveBeenCalledWith('p');
    });

    it("leaves the window's body nothing to be scrolled by, as the app's own has none", () => {
      open((layer) => layer.createComponent(StandInPanelComponent));

      const sheets = [...opened.document.head.querySelectorAll('style')].map((sheet) => sheet.textContent ?? '');
      const last = sheets[sheets.length - 1];

      expect(last).toMatch(/html, body \{[^}]*overflow: hidden/);
      expect(last).toMatch(/\bbody \{[^}]*overflow: clip/);
      expect(last.lastIndexOf('overflow: clip')).toBeGreaterThan(last.lastIndexOf('overflow: hidden'));
    });

    it('carries a sheet the app adds after the window opened over to the window, and takes it away again', async () => {
      open((layer) => layer.createComponent(StandInPanelComponent));
      const sheet = document.createElement('style');
      sheet.textContent = '.late-sheet { position: fixed; }';

      document.head.appendChild(sheet);
      await vi.waitFor(() => expect(opened.document.head.textContent).toContain('.late-sheet'));

      sheet.remove();
      await vi.waitFor(() => expect(opened.document.head.textContent).not.toContain('.late-sheet'));
    });

    it('closes a window whose panel closed itself, without opening the panel again', () => {
      vi.useFakeTimers();
      let panel: ComponentRef<StandInPanelComponent> | null = null;
      const windows = open((layer) => (panel = layer.createComponent(StandInPanelComponent)));

      vi.advanceTimersByTime(500);
      panel!.destroy();
      vi.advanceTimersByTime(500);

      expect(opened.close).toHaveBeenCalled();
      expect(restored).not.toHaveBeenCalled();
      expect(windows.isDetached('palette:c1')).toBe(false);
    });

    it('puts the panel back when the reader shuts the window on it', () => {
      vi.useFakeTimers();
      const windows = open((layer) => layer.createComponent(StandInPanelComponent));

      vi.advanceTimersByTime(500);
      (opened as { closed: boolean }).closed = true;
      vi.advanceTimersByTime(500);

      expect(restored).toHaveBeenCalled();
      expect(windows.isDetached('palette:c1')).toBe(false);
    });

    it("lets go of the window's document even once the window has given it up", () => {
      vi.useFakeTimers();
      open((layer) => layer.createComponent(StandInPanelComponent));
      expect(AttachedDocuments.all()).toHaveLength(2);

      (opened as { closed: boolean }).closed = true;
      (opened as unknown as { document: Document | null }).document = null;
      vi.advanceTimersByTime(500);

      expect(AttachedDocuments.all()).toEqual([document]);
      expect(TestBed.inject(OverlayLayers).current()).toBeNull();
    });

    it('takes files dropped on the window, with no point on the table, until the reader brings the panel back', () => {
      const windows = open((layer) => layer.createComponent(StandInPanelComponent));
      const paper = opened.document;

      expect(archiver.addDropTarget.mock.calls).toEqual([[paper, { onTablePage: false }]]);
      expect(archiver.removeDropTarget).not.toHaveBeenCalled();

      windows.bringBack('palette:c1');

      expect(archiver.removeDropTarget.mock.calls).toEqual([[paper]]);
    });

    it("stops taking the window's drops once it is shut from outside, though it has given up its document", () => {
      vi.useFakeTimers();
      open((layer) => layer.createComponent(StandInPanelComponent));
      const paper = opened.document;

      (opened as { closed: boolean }).closed = true;
      (opened as unknown as { document: Document | null }).document = null;
      vi.advanceTimersByTime(500);

      expect(archiver.removeDropTarget.mock.calls).toEqual([[paper]]);
    });

    it('stops taking the drops of every window when the page goes away', () => {
      const windows = open((layer) => layer.createComponent(StandInPanelComponent));
      const paper = opened.document;

      windows.closeAll();

      expect(archiver.removeDropTarget.mock.calls).toEqual([[paper]]);
    });

    it('adds the window once, however often its panel is asked out again while it is out', () => {
      const windows = open((layer) => layer.createComponent(StandInPanelComponent));

      expect(windows.popOut({ key: 'palette:c1', open: drawn, restore: restored })).toBe(true);

      expect(archiver.addDropTarget).toHaveBeenCalledOnce();
      expect(opened.focus).toHaveBeenCalled();
    });
  });

  describe('a group of panels taken out together', () => {
    /** A stand-in for a frame: it holds panels and hands them over as a whole, docked and standing as it is told. */
    function frameHolding(
      held: string[],
      docking: PanelDocking | null = null,
      pose: PanelPose = {
        box: docking?.before ?? { left: 320, top: 180, width: 900, height: 700 },
        folded: false,
        rotation: 0,
      }
    ) {
      const taken: string[] = [];
      const frame = {
        docking: () => docking,
        pose: () => pose,
        standAt: vi.fn(),
        frameKey: 'panel-1',
        openTab: (() => ({})) as never,
        setInitialRotation: () => undefined,
        claimSelf: () => undefined,
        closeTab: () => undefined,
        takeIn: (handoff: { panel: { name: string } }) => {
          taken.push(handoff.panel.name);
          held.push(handoff.panel.name);
        },
        handOverAll: () =>
          held.splice(0).map((name) => ({ panel: { name, windowed: { set: () => undefined } } })) as never,
        panelCount: () => held.length,
        dismissFrame: vi.fn(),
        taken,
      };
      return frame as typeof frame & PanelFrame;
    }

    function panelsMaking(frame: ReturnType<typeof frameHolding>) {
      return { openFrame: vi.fn(() => frame) } as unknown as never;
    }

    it('moves every panel it holds into one frame in the window', () => {
      const opened = fakeWindow();
      const windows = setup(() => opened);
      const here = frameHolding(['chat', 'sheet']);
      const abroad = frameHolding([]);

      expect(windows.popOutGroup(here, panelsMaking(abroad))).toBe(true);

      expect(abroad.taken).toEqual(['chat', 'sheet']);
      expect(here.dismissFrame).toHaveBeenCalled();
      expect(windows.isDetached('group:panel-1')).toBe(true);
    });

    it('opens the window the size the frame is standing at, and brings it home that size', () => {
      const opened = fakeWindow();
      const open = vi.fn<Window['open']>(() => opened);
      const windows = setup(open);
      const abroad = frameHolding([]);
      const panels = { openFrame: vi.fn(() => abroad) } as unknown as never;

      windows.popOutGroup(frameHolding(['chat']), panels);

      expect(String(open.mock.calls[0][2])).toContain('width=900');
      expect(String(open.mock.calls[0][2])).toContain('height=700');
    });

    it('brings them home before the window is taken down', () => {
      vi.useFakeTimers();
      const opened = fakeWindow();
      const windows = setup(() => opened);
      const abroad = frameHolding([]);
      const home = frameHolding([]);
      let made = 0;
      const panels = {
        openFrame: vi.fn(() => {
          made += 1;
          return made === 1 ? abroad : home;
        }),
      } as unknown as never;
      windows.popOutGroup(frameHolding(['chat', 'sheet']), panels);

      (opened as { closed: boolean }).closed = true;
      vi.advanceTimersByTime(500);

      expect(home.taken).toEqual(['chat', 'sheet']);
      expect(abroad.dismissFrame).toHaveBeenCalled();
      expect(restored).not.toHaveBeenCalled();
    });

    it('stands them again where the group was, not in the corner of the screen', () => {
      vi.useFakeTimers();
      const opened = fakeWindow();
      const windows = setup(() => opened);
      const abroad = frameHolding([]);
      const home = frameHolding([]);
      let made = 0;
      const openFrame = vi.fn<(option?: PanelOption) => PanelFrame>(() => {
        made += 1;
        return made === 1 ? abroad : home;
      });
      windows.popOutGroup(frameHolding(['chat']), { openFrame } as unknown as never);

      (opened as { closed: boolean }).closed = true;
      vi.advanceTimersByTime(500);

      expect(openFrame.mock.calls[1][0]).toEqual({ left: 320, top: 180, width: 900, height: 700, rotationDegrees: 0 });
    });

    it('takes a group docked at a side out at the size it floated at, and stands it floating where it stood before', () => {
      vi.useFakeTimers();
      const opened = fakeWindow();
      const open = vi.fn<Window['open']>(() => opened);
      const windows = setup(open);
      const abroad = frameHolding([]);
      const home = frameHolding([]);
      let made = 0;
      const openFrame = vi.fn<(option?: PanelOption) => PanelFrame>(() => {
        made += 1;
        return made === 1 ? abroad : home;
      });
      const before = { left: 140, top: 90, width: 420, height: 380 };
      const docked = frameHolding(['chat'], { spot: { side: 'left', order: 0 }, before });

      windows.popOutGroup(docked, { openFrame } as unknown as never);
      (opened as { closed: boolean }).closed = true;
      vi.advanceTimersByTime(500);

      expect(String(open.mock.calls[0][2])).toContain('width=420,height=380');
      expect(openFrame.mock.calls[1][0]).toEqual({ ...before, rotationDegrees: 0 });
    });

    it('stands them home as their frame stood: at the box it floated at, turned as it was, and folded once drawn where it was', () => {
      vi.useFakeTimers();
      const opened = fakeWindow();
      const windows = setup(() => opened);
      const abroad = frameHolding([]);
      const home = frameHolding([]);
      let made = 0;
      const openFrame = vi.fn<(option?: PanelOption) => PanelFrame>(() => {
        made += 1;
        return made === 1 ? abroad : home;
      });
      const box = { left: 140, top: 90, width: 420, height: 380 };
      const turned = frameHolding(['chat', 'sheet'], null, { box, folded: true, rotation: 90 });

      windows.popOutGroup(turned, { openFrame } as unknown as never);
      (opened as { closed: boolean }).closed = true;
      vi.advanceTimersByTime(500);
      TestBed.tick();

      expect(openFrame.mock.calls[1][0]).toEqual({ ...box, rotationDegrees: 90 });
      expect(home.taken).toEqual(['chat', 'sheet']);
      expect(home.standAt).toHaveBeenCalledExactlyOnceWith(box, true);
    });
  });

  describe('panels put into a window already out', () => {
    type StandIn = PanelService & { readonly title: string };

    /** A stand-in for a panel: its name, whether it is in a window of its own, and whether it may share a frame. */
    function panelNamed(title: string, isTabbable = true): StandIn {
      return { title, windowed: signal(false), isTabbable } as unknown as StandIn;
    }

    /**
     * A stand-in for a frame holding panels as tabs, the first in front, handing them over one by one or
     * all at once, and standing as it is told.
     */
    function frameOf(
      panels: StandIn[],
      docking: PanelDocking | null = null,
      pose: PanelPose = {
        box: docking?.before ?? { left: 40, top: 60, width: 300, height: 200 },
        folded: false,
        rotation: 0,
      }
    ) {
      const held: PanelService[] = [...panels];
      const frame = {
        frameKey: `frame-${panels.map((panel) => panel.title).join('-')}`,
        docking: () => docking,
        pose: () => pose,
        standAt: vi.fn(),
        frameDocument: () => document,
        heldPanels: () => [...held],
        panelCount: () => held.length,
        frontPanel: () => held[0] ?? null,
        takeIn: ({ panel }: { panel: PanelService }) => held.push(panel),
        handOver: (panel: PanelService) => {
          const at = held.indexOf(panel);
          if (at < 0) return null;
          held.splice(at, 1);
          return { panel };
        },
        handOverAll: () => held.splice(0).map((panel) => ({ panel })),
        dismissFrame: vi.fn(),
        held,
      };
      return frame as typeof frame & PanelFrame;
    }

    /** A panel on the table standing in a frame, as the button on its bar is handed it. */
    function standingIn(panel: StandIn, frame: PanelFrame): StandIn {
      Object.assign(panel, { standingFrame: frame });
      return panel;
    }

    let opened: Window;
    let windows: PanelWindowService;
    let home: ReturnType<typeof frameOf>;
    let own: StandIn;
    let backHome: { box: PanelOption | undefined; frame: ReturnType<typeof frameOf> }[];

    afterEach(() => windows?.closeAll());

    /** Opens a window for one panel, whose frame is found in the window's own layer once it has arrived. */
    function openAlone(key = 'room:chatWindow'): void {
      opened = fakeWindow();
      windows = setup(() => opened);
      own = panelNamed('Chat');
      home = frameOf([own]);
      let windowLayer: ViewContainerRef | null = null;
      windows.popOut({ key, open: (layer) => (windowLayer = layer), restore: restored });
      const panels = TestBed.inject(PanelService);
      vi.spyOn(panels, 'framesIn').mockImplementation((layer) => (layer === windowLayer ? [home] : []));
      backHome = [];
      vi.spyOn(panels, 'openFrame').mockImplementation((box) => {
        const frame = frameOf([]);
        backHome.push({ box, frame });
        return frame;
      });
    }

    function shut(): void {
      (opened as { closed: boolean }).closed = true;
      vi.advanceTimersByTime(500);
    }

    it('puts the panels of a frame on the table into the window as tabs after its own, and brings the window forward', () => {
      openAlone();
      const sheet = panelNamed('Sheet');
      const palette = panelNamed('Palette');
      const here = frameOf([sheet, palette]);

      expect(windows.join(here, 'room:chatWindow')).toBe(true);

      expect(home.held).toEqual([own, sheet, palette]);
      expect(sheet.windowed()).toBe(true);
      expect(palette.windowed()).toBe(true);
      expect(here.dismissFrame).toHaveBeenCalled();
      expect(opened.focus).toHaveBeenCalled();
    });

    it("sends them home together where their frame stood once the window is shut, and the window's own as it would have come alone", () => {
      vi.useFakeTimers();
      openAlone();
      const sheet = panelNamed('Sheet');
      windows.join(frameOf([sheet]), 'room:chatWindow');

      shut();

      expect(backHome).toHaveLength(1);
      expect(backHome[0].box).toEqual({ left: 40, top: 60, width: 300, height: 200, rotationDegrees: 0 });
      expect(backHome[0].frame.held).toEqual([sheet]);
      expect(sheet.windowed()).toBe(false);
      expect(restored).toHaveBeenCalledOnce();
    });

    it('sends each lot home to where its own frame stood', () => {
      vi.useFakeTimers();
      openAlone();
      const sheet = panelNamed('Sheet');
      const palette = panelNamed('Palette');
      windows.join(frameOf([sheet]), 'room:chatWindow');
      windows.join(frameOf([palette]), 'room:chatWindow');

      shut();

      expect(backHome.map(({ frame }) => frame.held)).toEqual([[sheet], [palette]]);
    });

    it('brings home only what still stands in the window: neither a panel put in and closed there, nor its own once closed', () => {
      vi.useFakeTimers();
      openAlone();
      const sheet = panelNamed('Sheet');
      const palette = panelNamed('Palette');
      windows.join(frameOf([sheet]), 'room:chatWindow');
      windows.join(frameOf([palette]), 'room:chatWindow');
      home.handOver(own);
      home.handOver(sheet);

      shut();

      expect(backHome.map(({ frame }) => frame.held)).toEqual([[palette]]);
      expect(restored).not.toHaveBeenCalled();
    });

    it('takes a frame docked at a side out of its column, and sends it home floating at the box it floated at', () => {
      vi.useFakeTimers();
      openAlone();
      const before = { left: 140, top: 90, width: 420, height: 380 };
      const docked = frameOf([panelNamed('Sheet')], { spot: { side: 'right', order: 0 }, before });

      windows.join(docked, 'room:chatWindow');
      shut();

      expect(docked.dismissFrame).toHaveBeenCalled();
      expect(backHome[0].box).toEqual({ ...before, rotationDegrees: 0 });
    });

    it('sends them home as their frame stood: turned as it was, and folded once drawn where it was', () => {
      vi.useFakeTimers();
      openAlone();
      const box = { left: 140, top: 90, width: 420, height: 380 };
      const sheet = panelNamed('Sheet');

      windows.join(frameOf([sheet], null, { box, folded: true, rotation: 270 }), 'room:chatWindow');
      shut();
      TestBed.tick();

      expect(backHome[0].box).toEqual({ ...box, rotationDegrees: 270 });
      expect(backHome[0].frame.held).toEqual([sheet]);
      expect(backHome[0].frame.standAt).toHaveBeenCalledExactlyOnceWith(box, true);
    });

    it("opens the window's own panel again turned as the frame it left was turned", () => {
      vi.useFakeTimers();
      opened = fakeWindow();
      windows = setup(() => opened);
      const panels = TestBed.inject(PanelService);
      let turnedTo: number | null = null;
      vi.spyOn(panels, 'runWithInitialRotation').mockImplementation((degrees, action) => {
        turnedTo = degrees;
        return action();
      });
      const pose: PanelPose = { box: { left: 0, top: 0, width: 300, height: 200 }, folded: false, rotation: 180 };
      windows.popOut({ key: 'room:chatWindow', open: () => undefined, restore: restored, pose });

      shut();

      expect(restored).toHaveBeenCalledOnce();
      expect(turnedTo).toBe(180);
    });

    it('sends a group taken out together home as one, and what was put in after it apart', () => {
      vi.useFakeTimers();
      opened = fakeWindow();
      windows = setup(() => opened);
      const chat = panelNamed('Chat');
      const settings = panelNamed('Settings');
      const abroad = frameOf([]);
      const groupHome = frameOf([]);
      const made: PanelOption[] = [];
      const openFrame = vi.fn((box?: PanelOption) => {
        if (box) made.push(box);
        return made.length === 0 ? abroad : groupHome;
      });
      vi.spyOn(TestBed.inject(PanelService), 'framesIn').mockReturnValue([abroad]);
      const putBack = vi.spyOn(TestBed.inject(PanelService), 'openFrame').mockImplementation(() => frameOf([]));
      windows.popOutGroup(frameOf([chat, settings]), { openFrame } as unknown as PanelService);
      const sheet = panelNamed('Sheet');

      windows.join(frameOf([sheet]), 'group:frame-Chat-Settings');
      (opened as { closed: boolean }).closed = true;
      vi.advanceTimersByTime(500);

      expect(putBack).toHaveBeenCalledExactlyOnceWith({
        left: 40,
        top: 60,
        width: 300,
        height: 200,
        rotationDegrees: 0,
      });
      expect(groupHome.held).toEqual([chat, settings]);
    });

    it("leaves a frame where it stands while no window is out, or before the window's panel has arrived", () => {
      openAlone();
      const here = frameOf([panelNamed('Sheet')]);

      expect(windows.join(here, 'room:jukebox')).toBe(false);
      vi.mocked(TestBed.inject(PanelService).framesIn).mockReturnValue([]);
      expect(windows.join(here, 'room:chatWindow')).toBe(false);

      expect(here.dismissFrame).not.toHaveBeenCalled();
      expect(here.held).toHaveLength(1);
    });

    it('names each window out by the panel it is showing', () => {
      openAlone();

      expect(windows.joinable()).toEqual([{ key: 'room:chatWindow', title: 'Chat' }]);
    });

    describe('the button on the bar of a panel on the table', () => {
      it('is drawn only while a window is out, for a panel on the table whose frame holds only panels that may share one', () => {
        windows = setup(() => fakeWindow());
        const control = windows.joinControl();
        const sheet = standingIn(panelNamed('Sheet'), frameOf([]));
        expect(control.shown?.(sheet)).toBe(false);

        windows.popOut({ key: 'room:chatWindow', open: drawn, restore: restored });
        expect(control.shown?.(sheet)).toBe(true);

        sheet.windowed.set(true);
        expect(control.shown?.(sheet)).toBe(false);

        const seeThrough = panelNamed('Notes', false);
        const grouped = standingIn(panelNamed('Palette'), frameOf([seeThrough]));
        expect(control.shown?.(grouped)).toBe(false);
      });

      it('puts the frame into the one window out at once', () => {
        openAlone();
        const sheet = panelNamed('Sheet');
        const here = frameOf([sheet]);

        windows.joinControl().press(standingIn(sheet, here));

        expect(home.held).toEqual([own, sheet]);
      });

      it('asks which window where several are out, and puts the frame into the one picked', () => {
        const first = fakeWindow();
        const second = fakeWindow();
        const handed = [first, second];
        windows = setup(() => handed.shift() ?? null);
        const layers: ViewContainerRef[] = [];
        windows.popOut({ key: 'room:chatWindow', open: (layer) => layers.push(layer), restore: restored });
        windows.popOut({ key: 'room:jukebox', open: (layer) => layers.push(layer), restore: restored });
        const chatHome = frameOf([panelNamed('Chat')]);
        const jukeboxHome = frameOf([panelNamed('Jukebox')]);
        vi.spyOn(TestBed.inject(PanelService), 'framesIn').mockImplementation((layer) =>
          layer === layers[0] ? [chatHome] : layer === layers[1] ? [jukeboxHome] : []
        );
        const menu = vi.spyOn(TestBed.inject(ContextMenuService), 'open').mockImplementation(() => undefined);
        const sheet = panelNamed('Sheet');

        windows.joinControl().press(standingIn(sheet, frameOf([sheet])));

        const [, actions] = menu.mock.calls[0];
        expect(actions.map((action) => action.name)).toEqual(['Chat', 'Jukebox']);
        actions[1].action?.();
        expect(jukeboxHome.held.at(-1)).toBe(sheet);
        expect(chatHome.held).toHaveLength(1);
      });
    });
  });

  it('says a browser that can open a window can take a panel', () => {
    const windows = setup(() => null);

    expect(windows.isSupported).toBe(true);
  });

  it('reports a window the browser refused rather than pretending', () => {
    const windows = setup(() => null);

    expect(windows.popOut(request())).toBe(false);
    expect(windows.isDetached('room:chatWindow')).toBe(false);
    expect(windows.detached()).toEqual([]);
    expect(drawn).not.toHaveBeenCalled();
  });

  it('holds nothing to bring back before anything has left', () => {
    const windows = setup(() => null);

    expect(() => windows.bringBack('room:chatWindow')).not.toThrow();
    expect(restored).not.toHaveBeenCalled();
  });

  it('closes nothing, quietly, when the page goes away with no windows out', () => {
    const windows = setup(() => null);

    expect(() => windows.closeAll()).not.toThrow();
    expect(windows.detached()).toEqual([]);
  });
});
