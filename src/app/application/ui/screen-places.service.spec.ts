import { TestBed } from '@angular/core/testing';
import type { PanelBox, PanelFrame, PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { ScreenPlacesService } from '@axe/application/ui/screen-places.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { PANEL_FRAME_ATTRIBUTE, SCREEN_EDGE_ATTRIBUTE } from '@axe/infrastructure/ui/screen-boxes';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('ScreenPlacesService', () => {
  const added: HTMLElement[] = [];

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEYS.panelPlaces);
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
  });

  afterEach(() => {
    for (const made of added.splice(0)) made.remove();
    localStorage.removeItem(STORAGE_KEYS.panelPlaces);
    vi.restoreAllMocks();
  });

  function mark(attribute: string, rect: DOMRect): HTMLElement {
    const made = document.createElement('div');
    made.setAttribute(attribute, '');
    vi.spyOn(made, 'getBoundingClientRect').mockReturnValue(rect);
    document.body.appendChild(made);
    added.push(made);
    return made;
  }

  describe('where a panel opens', () => {
    beforeEach(() => {
      vi.spyOn(TestBed.inject(PanelDockService), 'tableRange').mockReturnValue({
        left: 0,
        top: 0,
        right: 1280,
        bottom: 800,
        width: 1280,
        height: 800,
      });
    });

    it('is where it would rather open, where that is clear', () => {
      expect(
        TestBed.inject(ScreenPlacesService).openingPlace({ width: 400, height: 300 }, { left: 600, top: 64 })
      ).toEqual({ left: 600, top: 64 });
    });

    it('keeps clear of the panels standing and the tools over the table, a gap from each', () => {
      mark(PANEL_FRAME_ATTRIBUTE, new DOMRect(80, 40, 525, 700));
      mark(SCREEN_EDGE_ATTRIBUTE, new DOMRect(600, 0, 680, 60));

      expect(
        TestBed.inject(ScreenPlacesService).openingPlace({ width: 400, height: 300 }, { left: 105, top: 64 })
      ).toEqual({ left: 624, top: 80 });
    });

    it('opens over a panel rather than under a tool over the table, where no place is clear', () => {
      mark(SCREEN_EDGE_ATTRIBUTE, new DOMRect(0, 0, 360, 800));
      mark(PANEL_FRAME_ATTRIBUTE, new DOMRect(400, 0, 880, 800));

      expect(
        TestBed.inject(ScreenPlacesService).openingPlace({ width: 400, height: 300 }, { left: 105, top: 64 })
      ).toEqual({ left: 368, top: 64 });
    });

    it('is the middle of the table for a band keeping its height, and beside a panel standing in its way', () => {
      const acrossAt = (top: number) =>
        TestBed.inject(ScreenPlacesService).clearAcross({ width: 400, height: 100 }, top);
      expect(acrossAt(600)).toBe(440);

      mark(PANEL_FRAME_ATTRIBUTE, new DOMRect(700, 560, 500, 200));
      expect(acrossAt(600)).toBe(288);
      expect(acrossAt(400)).toBe(440);
      mark(SCREEN_EDGE_ATTRIBUTE, new DOMRect(0, 650, 250, 60));
      expect(acrossAt(600)).toBe(288);
    });

    it('tells a band how wide it may be and still be found a clear place', () => {
      const places = TestBed.inject(ScreenPlacesService);
      expect(places.roomAcross(100, 600)).toBe(1280);

      mark(PANEL_FRAME_ATTRIBUTE, new DOMRect(0, 560, 500, 200));
      mark(SCREEN_EDGE_ATTRIBUTE, new DOMRect(1100, 400, 180, 400));
      const room = places.roomAcross(100, 600);
      expect(room).toBeGreaterThan(550);
      const left = places.clearAcross({ width: room, height: 100 }, 600);
      expect([left >= 508, left + room <= 1092]).toEqual([true, true]);
      expect(places.roomAcross(100, 100)).toBe(1280);
    });

    it('is the middle for a tool as well, beside another tool and over the panels', () => {
      const tool = mark(SCREEN_EDGE_ATTRIBUTE, new DOMRect(0, 60, 400, 100));
      Object.defineProperties(tool, { offsetWidth: { value: 400 }, offsetHeight: { value: 100 } });
      const across = () => TestBed.inject(ScreenPlacesService).clearAcrossTools(tool, 60);
      mark(PANEL_FRAME_ATTRIBUTE, new DOMRect(500, 60, 300, 300));
      expect(across()).toBe(440);
      mark(SCREEN_EDGE_ATTRIBUTE, new DOMRect(800, 100, 400, 80));
      expect(across()).toBe(384);
    });
  });

  describe('where a panel opened by its name was left', () => {
    const MOVED: PanelBox = { left: 320, top: 140, width: 600, height: 480 };

    function frameAt(box: PanelBox, names: readonly string[], how: { docked?: boolean; away?: boolean } = {}) {
      const panels = names.map((reopenName) => ({ reopenName }) as PanelService);
      const frame = {
        restingBox: () => box,
        heldPanels: () => panels,
        docking: () => (how.docked ? {} : null),
        frameDocument: () => (how.away ? ({} as Document) : document),
      } as unknown as PanelFrame;
      for (const panel of panels) (panel as unknown as { standingFrame: PanelFrame }).standingFrame = frame;
      return { frame, panels };
    }

    it('is remembered for each panel of a frame the reader moved or resized, and kept in this browser', () => {
      const { frame } = frameAt(MOVED, ['inventory', 'jukebox', '']);

      TestBed.inject(ScreenPlacesService).noteSettled(frame);

      expect(TestBed.inject(ScreenPlacesService).recall('inventory')).toEqual(MOVED);
      expect(TestBed.inject(ScreenPlacesService).recall('jukebox')).toEqual(MOVED);
      expect(JSON.parse(localStorage.getItem(STORAGE_KEYS.panelPlaces)!)).toEqual({ inventory: MOVED, jukebox: MOVED });
    });

    it('is read back by the next page', () => {
      localStorage.setItem(STORAGE_KEYS.panelPlaces, JSON.stringify({ inventory: MOVED }));

      expect(TestBed.inject(ScreenPlacesService).recall('inventory')).toEqual(MOVED);
      expect(TestBed.inject(ScreenPlacesService).recall('jukebox')).toBeNull();
    });

    it('is not taken from a frame docked at a side, out in a window of its own, or filling a phone’s screen', () => {
      const places = TestBed.inject(ScreenPlacesService);

      places.noteSettled(frameAt(MOVED, ['inventory'], { docked: true }).frame);
      places.noteSettled(frameAt(MOVED, ['inventory'], { away: true }).frame);
      vi.spyOn(TestBed.inject(ViewportService), 'isCompact').mockReturnValue(true);
      places.noteSettled(frameAt(MOVED, ['inventory']).frame);

      expect(places.recall('inventory')).toBeNull();
    });

    it('is where it stood as it closed, for one never left', () => {
      const places = TestBed.inject(ScreenPlacesService);

      places.noteClosing(frameAt(MOVED, ['inventory']).panels[0]);

      expect(places.recall('inventory')).toEqual(MOVED);
    });

    it('stays as it was left for one closed untouched, which the window may have pulled in, and follows one moved since', () => {
      localStorage.setItem(STORAGE_KEYS.panelPlaces, JSON.stringify({ inventory: MOVED }));
      const places = TestBed.inject(ScreenPlacesService);
      const pulledIn = { ...MOVED, left: 0, top: 0 };

      places.noteClosing(frameAt(pulledIn, ['inventory']).panels[0]);
      expect(places.recall('inventory')).toEqual(MOVED);

      const moved = frameAt(pulledIn, ['inventory']);
      places.noteSettled(moved.frame);
      places.noteClosing(moved.panels[0]);
      expect(places.recall('inventory')).toEqual(pulledIn);
    });
  });
});
