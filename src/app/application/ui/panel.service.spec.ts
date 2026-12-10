import { Component, ComponentRef, computed, signal, ViewContainerRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { PanelFrame, PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';
import { Logger } from '@axe/core/logging/logger';
import { GameObject } from '@axe/core/sync/game-object';

class DummyBodyComponent {}

/** A service made where it can inject what it needs, as the app makes them. */
function newPanelService(): PanelService {
  return TestBed.runInInjectionContext(() => new PanelService());
}

function layers(): OverlayLayers {
  return TestBed.inject(OverlayLayers);
}

@Component({ selector: 'dummy-panel-body', template: '' })
class DummyPanelBodyComponent {}

/**
 * What takes down the panels and frames the stand-ins below put up, run after each test. They are
 * never destroyed by Angular, and one left up stays among the standing panels every PanelService
 * reads, with a stand-in for a frame, for the files the worker runs after this one.
 */
const takeDowns: (() => void)[] = [];

function setupOpenMocks(initialChildState?: Partial<PanelService>) {
  const service = newPanelService();
  const childPanelService = newPanelService();
  Object.assign(childPanelService, initialChildState);

  const bodyInstance = new DummyBodyComponent();
  const setInput = vi.fn();
  const setInitialRotation = vi.fn();
  const destroy = vi.fn();
  const bodyGone: (() => void)[] = [];
  const frameGone: (() => void)[] = [];
  const runDestroyCallback = () => bodyGone.splice(0).forEach((gone) => gone());
  const takeFrameDown = () => frameGone.splice(0).forEach((gone) => gone());
  takeDowns.push(() => {
    runDestroyCallback();
    takeFrameDown();
  });
  let self: { destroy: () => void } | null = null;

  const panelComponentRef = {
    instance: {
      setInitialRotation,
      claimSelf: (frame: { destroy: () => void }) => {
        self = frame;
      },
      closeTab: () => self?.destroy(),
      openTab: () =>
        ({
          instance: bodyInstance,
          onDestroy: (callback: () => void) => bodyGone.push(callback),
        }) as unknown as ComponentRef<DummyBodyComponent>,
    },
    injector: {
      get: () => childPanelService,
    },
    setInput,
    destroy,
    onDestroy: (callback: () => void) => frameGone.push(callback),
  } as unknown as ComponentRef<{ openTab: () => ComponentRef<DummyBodyComponent> }>;

  const parentViewContainerRef = {
    injector: { get: () => DummyBodyComponent },
    length: 0,
    createComponent: () => panelComponentRef,
  } as unknown as ViewContainerRef;

  return {
    service,
    childPanelService,
    panelComponentRef,
    parentViewContainerRef,
    setInput,
    setInitialRotation,
    destroy,
    bodyInstance,
    runDestroyCallback,
    takeFrameDown,
  };
}

describe('PanelService', () => {
  afterEach(() => takeDowns.splice(0).forEach((takeDown) => takeDown()));

  it('takes what kind of panel it is from the selector of what it opens', () => {
    const { service, childPanelService, parentViewContainerRef } = setupOpenMocks();

    service.open(DummyPanelBodyComponent, undefined, parentViewContainerRef);

    expect(childPanelService.panelKind()).toBe('dummy-panel-body');
  });

  it('leaves the kind empty for what carries no selector of its own', () => {
    const { service, childPanelService, parentViewContainerRef } = setupOpenMocks();

    service.open(DummyBodyComponent, undefined, parentViewContainerRef);

    expect(childPanelService.panelKind()).toBe('');
  });

  it('starts hidden', () => {
    const { service } = setupOpenMocks();
    expect(service.isShow).toBe(false);
  });

  it('applies zero, false and empty string from the options', () => {
    const { service, childPanelService, parentViewContainerRef, setInput, bodyInstance } = setupOpenMocks({
      title: 'old-title',
      top: 999,
      left: 999,
      width: 999,
      height: 999,
      minWidth: 999,
      minHeight: 999,
      isCutIn: true,
      cutInIdentifier: 'old-id',
    });

    const option: PanelOption = {
      title: '',
      top: 0,
      left: 0,
      width: 0,
      height: 0,
      minWidth: 0,
      minHeight: 0,
      isCutIn: false,
      cutInIdentifier: '',
    };

    const opened = service.open(DummyBodyComponent, option, parentViewContainerRef);

    expect(opened).toBe(bodyInstance);
    expect(childPanelService.title).toBe('');
    expect(childPanelService.top).toBe(0);
    expect(childPanelService.left).toBe(0);
    expect(childPanelService.width).toBe(0);
    expect(childPanelService.height).toBe(0);
    expect(childPanelService.minWidth).toBe(0);
    expect(childPanelService.minHeight).toBe(0);
    expect(childPanelService.isCutIn).toBe(false);
    expect(childPanelService.cutInIdentifier).toBe('');

    expect(setInput).toHaveBeenCalledTimes(7);
    expect(setInput).toHaveBeenCalledWith('title', '');
    expect(setInput).toHaveBeenCalledWith('top', 0);
    expect(setInput).toHaveBeenCalledWith('left', 0);
    expect(setInput).toHaveBeenCalledWith('width', 0);
    expect(setInput).toHaveBeenCalledWith('height', 0);
    expect(setInput).toHaveBeenCalledWith('minWidth', 0);
    expect(setInput).toHaveBeenCalledWith('minHeight', 0);
  });

  it('keeps frameless on the service rather than on the panel inputs', () => {
    const { service, childPanelService, parentViewContainerRef, setInput } = setupOpenMocks();

    service.open(DummyBodyComponent, { width: 320, height: 240, frameless: true }, parentViewContainerRef);

    expect(childPanelService.frameless).toBe(true);
    expect(setInput).not.toHaveBeenCalledWith('frameless', true);
  });

  it('lets the panel know it was opened into a window of its own', () => {
    const { service, childPanelService, parentViewContainerRef } = setupOpenMocks();

    service.open(DummyBodyComponent, { windowed: true }, parentViewContainerRef);

    expect(childPanelService.windowed()).toBe(true);
  });

  it('leaves a panel opened onto the table saying it is not in one', () => {
    const { service, childPanelService, parentViewContainerRef } = setupOpenMocks();

    service.open(DummyBodyComponent, { windowed: false }, parentViewContainerRef);

    expect(childPanelService.windowed()).toBe(false);
  });

  it('applies an explicit initial panel rotation', () => {
    const { service, parentViewContainerRef, setInitialRotation } = setupOpenMocks();

    service.open(DummyBodyComponent, { rotationDegrees: 180 }, parentViewContainerRef);

    expect(setInitialRotation).toHaveBeenCalledWith(180);
  });

  it('inherits the direction while a context-menu action opens a panel', () => {
    const { service, parentViewContainerRef, setInitialRotation } = setupOpenMocks();

    service.runWithInitialRotation(90, () => service.open(DummyBodyComponent, undefined, parentViewContainerRef));

    expect(setInitialRotation).toHaveBeenCalledWith(90);
  });

  it('keeps the inherited direction until a lazy panel has loaded', async () => {
    const { service, parentViewContainerRef, setInitialRotation } = setupOpenMocks();

    service.runWithInitialRotation(270, () =>
      service.openLazy(() => Promise.resolve(DummyBodyComponent), undefined, undefined, parentViewContainerRef)
    );
    await vi.waitFor(() => expect(setInitialRotation).toHaveBeenCalledWith(270));
  });

  it('falls back to the default container when none is given', () => {
    const { service, childPanelService, setInput, bodyInstance, parentViewContainerRef } = setupOpenMocks();

    layers().main = parentViewContainerRef;

    const opened = service.open(DummyBodyComponent, { width: 320, height: 240 });

    expect(opened).toBe(bodyInstance);
    expect(childPanelService.width).toBe(320);
    expect(childPanelService.height).toBe(240);
    expect(setInput).toHaveBeenCalledWith('width', 320);
    expect(setInput).toHaveBeenCalledWith('height', 240);
  });

  describe('a panel opened from a panel in a window of its own', () => {
    const table = { createComponent: () => expect.unreachable('opened on the table') } as unknown as ViewContainerRef;

    function standingIn(service: PanelService, paper: Document): void {
      service.attachTo({ frameDocument: () => paper } as unknown as PanelFrame);
    }

    it('opens in that window, and knows it is in one', () => {
      const { service, childPanelService, parentViewContainerRef } = setupOpenMocks();
      const paper = document.implementation.createHTMLDocument('window');
      layers().attach(paper, parentViewContainerRef);
      layers().main = table;
      standingIn(service, paper);

      service.open(DummyBodyComponent, { title: 'chat settings' });

      expect(childPanelService.windowed()).toBe(true);
    });

    it('opens in that window once a lazy panel has loaded', async () => {
      const { service, childPanelService, parentViewContainerRef } = setupOpenMocks();
      const paper = document.implementation.createHTMLDocument('window');
      layers().attach(paper, parentViewContainerRef);
      layers().main = table;
      standingIn(service, paper);

      service.openLazy(() => Promise.resolve(DummyBodyComponent));

      await vi.waitFor(() => expect(childPanelService.windowed()).toBe(true));
    });

    it('opens on the table from a panel standing on the table', () => {
      const { service, childPanelService, parentViewContainerRef } = setupOpenMocks();
      layers().attach(document.implementation.createHTMLDocument('window'), table);
      layers().main = parentViewContainerRef;
      standingIn(service, document);

      service.open(DummyBodyComponent);

      expect(childPanelService.windowed()).toBe(false);
    });
  });

  it('asks its frame to have it seen, and asks nothing of a panel that stands in no frame', () => {
    const service = newPanelService();
    const bringForward = vi.fn();

    service.bringForward();
    service.attachTo({ bringForward } as unknown as PanelFrame);
    service.bringForward();

    expect(bringForward).toHaveBeenCalledExactlyOnceWith(service);
  });

  it('reads whether it is folded and shrunk to its content from the frame it stands in, as that frame changes and as it moves to another', () => {
    const service = newPanelService();
    const folded = signal(false);
    const shrunk = signal(true);
    expect([service.isMinimized(), service.isShrunk()]).toEqual([false, false]);

    service.attachTo({ isFolded: folded, isShrunk: shrunk } as unknown as PanelFrame);
    expect([service.isMinimized(), service.isShrunk()]).toEqual([false, true]);
    folded.set(true);
    shrunk.set(false);
    expect([service.isMinimized(), service.isShrunk()]).toEqual([true, false]);

    service.attachTo({ isFolded: () => false, isShrunk: () => true } as unknown as PanelFrame);
    expect([service.isMinimized(), service.isShrunk()]).toEqual([false, true]);
  });

  describe('the panels standing', () => {
    it('counts a panel among them from when it opens until its content goes, by the name it is opened again by', () => {
      const { service, childPanelService, parentViewContainerRef, runDestroyCallback } = setupOpenMocks();
      expect(service.standingPanels()).not.toContain(childPanelService);

      service.open(DummyBodyComponent, { reopenAs: 'chatWindow' }, parentViewContainerRef);

      expect(service.standingPanels()).toContain(childPanelService);
      expect(childPanelService.reopenName).toBe('chatWindow');

      runDestroyCallback();

      expect(service.standingPanels()).not.toContain(childPanelService);
    });

    it('gives a panel opened without one no name to be opened again by', () => {
      const { service, childPanelService, parentViewContainerRef, runDestroyCallback } = setupOpenMocks();

      service.open(DummyBodyComponent, { title: 'sheet' }, parentViewContainerRef);

      expect(childPanelService.reopenName).toBe('');
      runDestroyCallback();
    });

    it('can be followed as panels come and go', () => {
      const { service, childPanelService, parentViewContainerRef, runDestroyCallback } = setupOpenMocks();
      const count = computed(() => service.standingPanels().filter((panel) => panel === childPanelService).length);
      expect(count()).toBe(0);

      service.open(DummyBodyComponent, undefined, parentViewContainerRef);
      expect(count()).toBe(1);

      runDestroyCallback();
      expect(count()).toBe(0);
    });

    it('is followed as a panel moves from a frame to another', () => {
      const { service, childPanelService, parentViewContainerRef, runDestroyCallback } = setupOpenMocks();
      service.open(DummyBodyComponent, undefined, parentViewContainerRef);
      const elsewhere = { frameKey: 'elsewhere' } as unknown as PanelFrame;
      const frames = computed(() => service.standingPanels().map((panel) => panel.standingFrame));

      expect(frames()).not.toContain(elsewhere);
      childPanelService.attachTo(elsewhere);
      expect(frames()).toContain(elsewhere);
      runDestroyCallback();
    });
  });

  describe('the frames standing in a layer', () => {
    it('finds the frame a panel was opened in, in the layer it was put up in, until the frame goes', () => {
      const { service, panelComponentRef, parentViewContainerRef, takeFrameDown } = setupOpenMocks();

      service.open(DummyBodyComponent, undefined, parentViewContainerRef);

      expect(service.framesIn(parentViewContainerRef)).toEqual([panelComponentRef.instance]);
      takeFrameDown();
      expect(service.framesIn(parentViewContainerRef)).toEqual([]);
    });

    it('finds a frame put up with nothing in it, and none in a layer it was not put up in', () => {
      const { service, panelComponentRef, parentViewContainerRef, takeFrameDown } = setupOpenMocks();
      const elsewhere = { length: 0 } as unknown as ViewContainerRef;

      service.openFrame(undefined, parentViewContainerRef);

      expect(service.framesIn(parentViewContainerRef)).toEqual([panelComponentRef.instance]);
      expect(service.framesIn(elsewhere)).toEqual([]);
      takeFrameDown();
    });
  });

  describe('a panel that seeks room', () => {
    const ASKED: PanelOption = { left: 100, top: 64, width: 400, height: 300, seeksRoom: true };

    it('opens on the table at the place the screen has for it nearest where it asked to', () => {
      const { service, setInput, parentViewContainerRef, runDestroyCallback } = setupOpenMocks();
      layers().main = parentViewContainerRef;
      const openingPlace = vi
        .spyOn(TestBed.inject(ScreenPlacesService), 'openingPlace')
        .mockReturnValue({ left: 600, top: 90 });

      service.open(DummyBodyComponent, ASKED);
      runDestroyCallback();

      expect(openingPlace).toHaveBeenCalledWith({ width: 400, height: 300 }, { left: 100, top: 64 });
      expect(setInput).toHaveBeenCalledWith('left', 600);
      expect(setInput).toHaveBeenCalledWith('top', 90);
    });

    it('opens where it asked to into a layer given it, turned sideways, and given no size', () => {
      const { service, setInput, parentViewContainerRef, runDestroyCallback } = setupOpenMocks();
      layers().main = parentViewContainerRef;
      const openingPlace = vi.spyOn(TestBed.inject(ScreenPlacesService), 'openingPlace');

      service.open(DummyBodyComponent, ASKED, parentViewContainerRef);
      service.open(DummyBodyComponent, { ...ASKED, rotationDegrees: 90 });
      service.open(DummyBodyComponent, { ...ASKED, height: undefined });
      runDestroyCallback();

      expect(openingPlace).not.toHaveBeenCalled();
      expect(setInput).toHaveBeenCalledWith('left', 100);
    });
  });

  it('has where a panel opened by its name stands noted as it closes, and nothing of one opened by none', () => {
    const named = setupOpenMocks();
    const noteClosing = vi.spyOn(TestBed.inject(ScreenPlacesService), 'noteClosing').mockImplementation(() => {});
    named.service.open(DummyBodyComponent, { reopenAs: 'inventory' }, named.parentViewContainerRef);
    const unnamed = setupOpenMocks();
    unnamed.service.open(DummyBodyComponent, undefined, unnamed.parentViewContainerRef);

    named.childPanelService.close();
    unnamed.childPanelService.close();
    named.runDestroyCallback();
    unnamed.runDestroyCallback();

    expect(noteClosing.mock.calls).toEqual([[named.childPanelService]]);
  });

  it('destroys the panel through the child service that made it', () => {
    const { service, childPanelService, parentViewContainerRef, destroy } = setupOpenMocks();

    service.open(DummyBodyComponent, undefined, parentViewContainerRef);
    childPanelService.close();

    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('clears the child service reference from the destroy hook', () => {
    const { service, childPanelService, parentViewContainerRef, runDestroyCallback } = setupOpenMocks();

    service.open(DummyBodyComponent, undefined, parentViewContainerRef);
    expect(childPanelService.isShow).toBe(true);

    runDestroyCallback();
    expect(childPanelService.isShow).toBe(false);
  });

  it('lets a name go when the panel that took it is taken away', () => {
    const { service, parentViewContainerRef, runDestroyCallback } = setupOpenMocks();

    service.open(DummyBodyComponent, { single: 'named-panel' }, parentViewContainerRef);
    expect(service.hasSingle('named-panel')).toBe(true);

    runDestroyCallback();

    expect(service.hasSingle('named-panel')).toBe(false);
  });

  it('is found by another name once it takes one, and lets that one go when it is taken away', () => {
    const { service, childPanelService, parentViewContainerRef, runDestroyCallback } = setupOpenMocks();
    service.open(DummyBodyComponent, { single: 'shows:main' }, parentViewContainerRef);

    childPanelService.holdAsSingle('shows:sub');

    expect(service.hasSingle('shows:main')).toBe(false);
    expect(service.hasSingle('shows:sub')).toBe(true);
    runDestroyCallback();
    expect(service.hasSingle('shows:sub')).toBe(false);
  });

  it('closes the panel holding a name another takes', () => {
    const first = setupOpenMocks();
    first.service.open(DummyBodyComponent, { single: 'shows:sub' }, first.parentViewContainerRef);
    const close = vi.spyOn(first.childPanelService, 'close');
    const other = newPanelService();

    other.holdAsSingle('shows:sub');

    expect(close).toHaveBeenCalled();
    expect(other.hasSingle('shows:sub')).toBe(true);
  });

  it('opens a panel on the raised layer of the panel it is opened from, where it names none', () => {
    const { service, childPanelService, parentViewContainerRef } = setupOpenMocks();
    service.layer = 260;

    service.open(DummyBodyComponent, undefined, parentViewContainerRef);
    expect(childPanelService.layer).toBe(260);
  });

  it('closes safely and repeatedly even with no panel', () => {
    const { service, childPanelService, parentViewContainerRef, destroy } = setupOpenMocks();

    expect(() => service.close()).not.toThrow();
    service.open(DummyBodyComponent, undefined, parentViewContainerRef);
    childPanelService.close();
    expect(() => childPanelService.close()).not.toThrow();
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  describe('clampPanelOptionToViewport', () => {
    let originalInnerWidth: number;
    let originalInnerHeight: number;

    beforeEach(() => {
      originalInnerWidth = window.innerWidth;
      originalInnerHeight = window.innerHeight;
      Object.defineProperty(window, 'innerWidth', { value: 1280, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: 720, configurable: true });
    });

    afterEach(() => {
      Object.defineProperty(window, 'innerWidth', { value: originalInnerWidth, configurable: true });
      Object.defineProperty(window, 'innerHeight', { value: originalInnerHeight, configurable: true });
    });

    it('leaves a position inside the viewport alone', () => {
      const fallback = newPanelService();
      const adjusted = PanelService.clampPanelOptionToViewport(
        { left: 100, top: 50, width: 400, height: 300 },
        fallback
      );
      expect(adjusted.left).toBe(100);
      expect(adjusted.top).toBe(50);
    });

    it('clamps a panel above the viewport to the top edge', () => {
      const fallback = newPanelService();
      const adjusted = PanelService.clampPanelOptionToViewport(
        { left: 200, top: -100, width: 400, height: 300 },
        fallback
      );
      expect(adjusted.top).toBe(0);
    });

    it('clamps a panel below the viewport to the bottom edge', () => {
      const fallback = newPanelService();
      const adjusted = PanelService.clampPanelOptionToViewport(
        { left: 200, top: 600, width: 400, height: 300 },
        fallback
      );
      // viewportH=720, height=300, maxTop = 420
      expect(adjusted.top).toBe(420);
    });

    it('clamps a panel past the right edge back inside', () => {
      const fallback = newPanelService();
      const adjusted = PanelService.clampPanelOptionToViewport(
        { left: 1100, top: 100, width: 400, height: 300 },
        fallback
      );
      // viewportW=1280, width=400, maxLeft = 880
      expect(adjusted.left).toBe(880);
    });

    it('pins a panel larger than the viewport to the top left', () => {
      const fallback = newPanelService();
      const adjusted = PanelService.clampPanelOptionToViewport(
        { left: 100, top: 100, width: 2000, height: 1500 },
        fallback
      );
      expect(adjusted.left).toBe(0);
      expect(adjusted.top).toBe(0);
    });

    it('does nothing without a position', () => {
      const fallback = newPanelService();
      const adjusted = PanelService.clampPanelOptionToViewport({ width: 400, height: 300 }, fallback);
      expect(adjusted.left).toBeUndefined();
      expect(adjusted.top).toBeUndefined();
    });

    it('clamps a sideways panel by its rotated outer bounds', () => {
      const fallback = newPanelService();
      const adjusted = PanelService.clampPanelOptionToViewport(
        { left: -100, top: 250, width: 400, height: 200, rotationDegrees: 90 },
        fallback
      );

      expect(adjusted.left).toBe(-100);
      expect(adjusted.top).toBe(250);
    });

    it('moves a sideways panel only when its rotated bounds leave the viewport', () => {
      const fallback = newPanelService();
      const adjusted = PanelService.clampPanelOptionToViewport(
        { left: -250, top: 650, width: 400, height: 200, rotationDegrees: 270 },
        fallback
      );

      expect(adjusted.left).toBe(-100);
      expect(adjusted.top).toBe(420);
    });
  });

  describe('a panel still on its way', () => {
    it('never opens when it was told to close before it arrived', async () => {
      const service = newPanelService();
      const opened = vi.spyOn(service, 'open').mockReturnValue({} as never);
      let arrive: () => void = () => undefined;
      const waiting = new Promise<typeof DummyPanelBodyComponent>((resolve) => {
        arrive = () => resolve(DummyPanelBodyComponent);
      });

      service.openLazy(() => waiting, { single: 'a-panel' });
      expect(service.closeSingle('a-panel')).toBe(true);
      arrive();
      await waiting;
      await Promise.resolve();

      expect(opened).not.toHaveBeenCalled();
    });

    it('opens as asked when nobody took the name back', async () => {
      const service = newPanelService();
      const opened = vi.spyOn(service, 'open').mockReturnValue({} as never);

      service.openLazy(() => Promise.resolve(DummyPanelBodyComponent), { single: 'another-panel' });
      await Promise.resolve();
      await Promise.resolve();

      expect(opened).toHaveBeenCalled();
    });

    it('lets the name go when it never arrives, so the next ask can open', async () => {
      const service = newPanelService();
      const opened = vi.spyOn(service, 'open').mockReturnValue({} as never);
      vi.spyOn(Logger, 'error').mockImplementation(() => undefined);

      service.openLazy(() => Promise.reject(new Error('no chunk')), { single: 'third-panel' });
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();

      expect(service.closeSingle('third-panel')).toBe(false);

      service.openLazy(() => Promise.resolve(DummyPanelBodyComponent), { single: 'third-panel' });
      await Promise.resolve();
      await Promise.resolve();

      expect(opened).toHaveBeenCalled();
    });

    it('opens the latest ask for a name asked for again meanwhile, and only that', async () => {
      const service = newPanelService();
      const opened = vi.spyOn(service, 'open').mockReturnValue({} as never);
      const setUp: string[] = [];
      let arrive: () => void = () => undefined;
      const waiting = new Promise<typeof DummyPanelBodyComponent>((resolve) => {
        arrive = () => resolve(DummyPanelBodyComponent);
      });

      service.openLazy(
        () => waiting,
        { single: 'slot-editor' },
        () => setUp.push('slot A')
      );
      service.openLazy(
        () => waiting,
        { single: 'slot-editor' },
        () => setUp.push('slot B')
      );
      arrive();
      await vi.waitFor(() => expect(opened).toHaveBeenCalledTimes(1));
      await Promise.resolve();

      expect(setUp).toEqual(['slot B']);
      expect(service.hasSingle('slot-editor')).toBe(false);
    });

    it('opens nothing about a thing gone from the room by the time it arrives', async () => {
      const service = newPanelService();
      const opened = vi.spyOn(service, 'open').mockReturnValue({} as never);

      service.openLazy(() => Promise.resolve(DummyPanelBodyComponent), { about: new GameObject() });
      await Promise.resolve();
      await Promise.resolve();

      expect(opened).not.toHaveBeenCalled();
    });

    it('lets the name go of a panel about what is gone once it arrives, so the next ask can open', async () => {
      const service = newPanelService();
      const opened = vi.spyOn(service, 'open').mockReturnValue({} as never);

      service.openLazy(() => Promise.resolve(DummyPanelBodyComponent), {
        single: 'gone-piece',
        about: new GameObject(),
      });
      await Promise.resolve();
      await Promise.resolve();

      expect(opened).not.toHaveBeenCalled();
      expect(service.hasSingle('gone-piece')).toBe(false);

      service.openLazy(() => Promise.resolve(DummyPanelBodyComponent), { single: 'gone-piece' });
      await Promise.resolve();
      await Promise.resolve();

      expect(opened).toHaveBeenCalledTimes(1);
    });
  });

  describe('a panel whose code cannot be fetched', () => {
    function told(): () => void {
      const notice = vi.fn();
      TestBed.configureTestingModule({ providers: [{ provide: LOAD_FAILURE_NOTICE, useValue: notice }] });
      return notice;
    }

    it('tells the reader a reload is needed', async () => {
      const notice = told();
      const service = newPanelService();
      vi.spyOn(service, 'open').mockReturnValue({} as never);
      vi.spyOn(Logger, 'error').mockImplementation(() => undefined);

      service.openLazy(() => Promise.reject(new TypeError('Failed to fetch dynamically imported module')));
      await vi.waitFor(() => expect(notice).toHaveBeenCalledTimes(1));
    });

    it('says nothing of a reload for a panel that arrived but could not open', async () => {
      const notice = told();
      const service = newPanelService();
      vi.spyOn(service, 'open').mockImplementation(() => {
        throw new Error('broken panel');
      });
      const logged = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);

      service.openLazy(() => Promise.resolve(DummyPanelBodyComponent));
      await vi.waitFor(() => expect(logged).toHaveBeenCalled());

      expect(notice).not.toHaveBeenCalled();
    });
  });

  describe('following a panel that is standing', () => {
    it('lets a button hear the name being spoken for and let go of', async () => {
      const service = newPanelService();
      vi.spyOn(service, 'open').mockReturnValue({} as never);
      const isOpen = computed(() => service.hasSingle('followed-panel'));
      expect(isOpen()).toBe(false);

      service.openLazy(() => new Promise<typeof DummyPanelBodyComponent>(() => undefined), {
        single: 'followed-panel',
      });
      expect(isOpen()).toBe(true);

      service.closeSingle('followed-panel');

      expect(isOpen()).toBe(false);
    });
  });

  describe('scrollable panel', () => {
    const elementOf = (name: string) => ({ name }) as unknown as HTMLDivElement;

    it('takes the default panel body when nobody claimed it', () => {
      const service = newPanelService();
      const body = elementOf('body');
      service.setDefaultScrollablePanel(body);
      expect(service.scrollablePanel).toBe(body);
    });

    it('keeps a claimed element even when the panel body arrives later', () => {
      const service = newPanelService();
      const log = elementOf('log');
      service.claimScrollablePanel(log);
      service.setDefaultScrollablePanel(elementOf('body'));
      expect(service.scrollablePanel).toBe(log);
    });

    it('lets a claim replace the panel body', () => {
      const service = newPanelService();
      const log = elementOf('log');
      service.setDefaultScrollablePanel(elementOf('body'));
      service.claimScrollablePanel(log);
      expect(service.scrollablePanel).toBe(log);
    });
  });

  it('stands as wide as its content while the content that asked says so, until that content goes', () => {
    const service = newPanelService();
    const across = signal(false);
    expect(service.shrunkToContentWidth()).toBe(false);

    const takeBack = service.shrinkToContentWidthWhen(across);
    expect(service.shrunkToContentWidth()).toBe(false);
    across.set(true);
    expect(service.shrunkToContentWidth()).toBe(true);

    takeBack();
    expect(service.shrunkToContentWidth()).toBe(false);
  });

  it('keeps the ask of content that came later when earlier content goes', () => {
    const service = newPanelService();
    const takeBackFirst = service.shrinkToContentWidthWhen(signal(false));
    service.shrinkToContentWidthWhen(signal(true));

    takeBackFirst();

    expect(service.shrunkToContentWidth()).toBe(true);
  });
});
