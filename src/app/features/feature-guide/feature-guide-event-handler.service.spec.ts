import { TestBed } from '@angular/core/testing';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { FeatureGuideEventHandlerService } from '@axe/features/feature-guide/feature-guide-event-handler.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('FeatureGuideEventHandlerService', () => {
  let guide: FeatureGuideService;
  const planted: HTMLElement[] = [];

  function press(key: string, init: KeyboardEventInit = {}, target: EventTarget = document.body): KeyboardEvent {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...init });
    target.dispatchEvent(event);
    return event;
  }

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [...TEST_PROVIDERS] });
    TestBed.inject(FeatureGuideEventHandlerService);
    guide = TestBed.inject(FeatureGuideService);
  });

  afterEach(() => {
    for (const element of planted.splice(0)) element.remove();
    TestBed.resetTestingModule();
  });

  it('brings the search out and puts it away with ctrl and K, keeping the key from the browser', () => {
    const event = press('k', { ctrlKey: true });
    expect(guide.searching()).toBe(true);
    expect(event.defaultPrevented).toBe(true);

    press('k', { ctrlKey: true });
    expect(guide.searching()).toBe(false);
  });

  it('answers command and K as well, as an Apple keyboard types it', () => {
    press('k', { metaKey: true });

    expect(guide.searching()).toBe(true);
  });

  it('answers from inside a text box, where the search is asked for in the middle of typing', () => {
    const box = document.createElement('textarea');
    document.body.appendChild(box);
    planted.push(box);

    press('k', { ctrlKey: true }, box);

    expect(guide.searching()).toBe(true);
  });

  it('puts the search away with escape, and leaves escape alone while there is no search out', () => {
    expect(press('Escape').defaultPrevented).toBe(false);

    guide.openSearch();
    expect(press('Escape').defaultPrevented).toBe(true);
    expect(guide.searching()).toBe(false);
  });

  it('stays in while a dialog is up, which it would come out behind', () => {
    vi.spyOn(TestBed.inject(ModalService), 'isShow', 'get').mockReturnValue(true);

    const event = press('k', { ctrlKey: true });

    expect(guide.searching()).toBe(false);
    expect(event.defaultPrevented).toBe(false);
    vi.restoreAllMocks();
  });

  it('leaves a plain K to whatever is being typed', () => {
    expect(press('k').defaultPrevented).toBe(false);
    expect(guide.searching()).toBe(false);
  });

  it('stops listening once it is gone', () => {
    TestBed.resetTestingModule();

    press('k', { ctrlKey: true });

    expect(guide.searching()).toBe(false);
  });
});
