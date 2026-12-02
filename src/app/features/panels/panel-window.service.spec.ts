import { ChangeDetectionStrategy, Component, ComponentRef, signal, ViewContainerRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { PanelFrame, PanelOption } from '@axe/application/ui/panel.service';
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
    /** A stand-in for a frame: it holds panels and hands them over as a whole, docked as it is told. */
    function frameHolding(held: string[], docking: PanelDocking | null = null) {
      const taken: string[] = [];
      const frame = {
        docking: () => docking,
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
        frameSize: () => ({ width: 900, height: 700 }),
        framePlace: () => ({ left: 320, top: 180 }),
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

      expect(openFrame.mock.calls[1][0]).toEqual({ left: 320, top: 180, width: 900, height: 700 });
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
      expect(openFrame.mock.calls[1][0]).toEqual(before);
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
