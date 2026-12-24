import { TestBed } from '@angular/core/testing';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { ToolbarFoldService } from '@axe/application/ui/toolbar-fold.service';
import { ToolbarSceneService } from '@axe/application/ui/toolbar-scene.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { SurfaceSpotlightEventHandlerService } from '@axe/features/menu/surface-spotlight-event-handler.service';

describe('SurfaceSpotlightEventHandlerService', () => {
  let spotlight: PlaceSpotlightService;
  let widgets: WidgetVisibilityService;
  let folds: ToolbarFoldService;

  beforeEach(() => {
    localStorage.clear();
    spotlight = TestBed.inject(PlaceSpotlightService);
    widgets = TestBed.inject(WidgetVisibilityService);
    folds = TestBed.inject(ToolbarFoldService);
    TestBed.inject(SurfaceSpotlightEventHandlerService);
  });

  afterEach(() => {
    spotlight.clear();
    localStorage.clear();
  });

  it('puts a hidden toolbar back out and unfolds it when one of its entries is shown', () => {
    widgets.toggleGmToolbar();
    folds.toggle('gm');
    expect(widgets.gmToolbar()).toBe(false);

    spotlight.show({ surface: 'gmToolbar', item: 'darkness', group: null });
    TestBed.tick();

    expect(widgets.gmToolbar()).toBe(true);
    expect(folds.isFolded('gm')).toBe(false);
  });

  it('leaves a toolbar that is out and open as it is', () => {
    spotlight.show({ surface: 'plToolbar', item: 'ruler', group: null });
    TestBed.tick();

    expect(widgets.plToolbar()).toBe(true);
    expect(folds.isFolded('pl')).toBe(false);
  });

  it('puts the dock of things to place back out and unfolds it when one of its tiles is shown', () => {
    widgets.togglePlaceDock();
    folds.toggle('dock');

    spotlight.show({ surface: 'dock', item: 'note', group: null });
    TestBed.tick();

    expect(widgets.placeDock()).toBe(true);
    expect(folds.isFolded('dock')).toBe(false);
  });

  it('leaves the toolbars alone for a place on the menu', () => {
    widgets.togglePlToolbar();
    folds.toggle('gm');

    spotlight.show({ surface: 'fab', item: 'jukebox', group: 'media' });
    TestBed.tick();

    expect(widgets.plToolbar()).toBe(false);
    expect(folds.isFolded('gm')).toBe(true);
  });

  it('turns a toolbar on a scene of play back to the whole of itself, where the entry is', () => {
    const scenes = TestBed.inject(ToolbarSceneService);
    scenes.choose('battle');

    spotlight.show({ surface: 'gmToolbar', item: 'darkness', group: null });
    TestBed.tick();

    expect(scenes.scene()).toBe('all');
  });

  it('keeps the scene of a toolbar with its tabs put away for when they come back', () => {
    const scenes = TestBed.inject(ToolbarSceneService);
    scenes.choose('stage');
    scenes.setTabs(false);

    spotlight.show({ surface: 'plToolbar', item: 'ruler', group: null });
    TestBed.tick();
    scenes.setTabs(true);

    expect(scenes.scene()).toBe('stage');
  });
});
