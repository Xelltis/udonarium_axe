import { TestBed } from '@angular/core/testing';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { ToolbarFoldService } from '@axe/application/ui/toolbar-fold.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { ToolbarSpotlightEventHandlerService } from '@axe/features/menu/toolbar-spotlight-event-handler.service';

describe('ToolbarSpotlightEventHandlerService', () => {
  let spotlight: PlaceSpotlightService;
  let widgets: WidgetVisibilityService;
  let folds: ToolbarFoldService;

  beforeEach(() => {
    localStorage.clear();
    spotlight = TestBed.inject(PlaceSpotlightService);
    widgets = TestBed.inject(WidgetVisibilityService);
    folds = TestBed.inject(ToolbarFoldService);
    TestBed.inject(ToolbarSpotlightEventHandlerService);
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

  it('leaves the toolbars alone for a place on the menu', () => {
    widgets.togglePlToolbar();
    folds.toggle('gm');

    spotlight.show({ surface: 'fab', item: 'jukebox', group: 'media' });
    TestBed.tick();

    expect(widgets.plToolbar()).toBe(false);
    expect(folds.isFolded('gm')).toBe(true);
  });
});
