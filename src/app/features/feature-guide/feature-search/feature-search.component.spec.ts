import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FEATURE_CATALOG } from '@axe/domain/ui/feature-catalog';
import { FeatureGuideViewService } from '@axe/features/feature-guide/feature-guide-view.service';
import { FeatureSearchComponent } from '@axe/features/feature-guide/feature-search/feature-search.component';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import type { MockInstance } from 'vitest';

describe('FeatureSearchComponent', () => {
  let fixture: ComponentFixture<FeatureSearchComponent>;
  let guide: FeatureGuideService;
  let run: MockInstance<MenuCommandService['run']>;
  let openGuide: MockInstance<FeatureGuideViewService['openGuide']>;

  function box(): HTMLInputElement {
    return fixture.nativeElement.querySelector('[data-testid="feature-search-box"]');
  }

  function bringOut(): void {
    guide.openSearch();
    fixture.detectChanges();
  }

  function type(text: string): void {
    box().value = text;
    box().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function key(name: string, init: KeyboardEventInit = {}): void {
    box().dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true, ...init }));
    fixture.detectChanges();
  }

  function listed(): string[] {
    const options: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('[role="option"]');
    return [...options].map((option) => option.dataset['feature'] ?? '');
  }

  function chosen(): string | undefined {
    const element: HTMLElement = fixture.nativeElement;
    return element.querySelector<HTMLElement>('[role="option"][aria-selected="true"]')?.dataset['feature'];
  }

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FeatureSearchComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    PeerCursor.createMyCursor().role = PeerRole.GameMaster;
    guide = TestBed.inject(FeatureGuideService);
    run = vi.spyOn(TestBed.inject(MenuCommandService), 'run').mockReturnValue('done');
    openGuide = vi.spyOn(TestBed.inject(FeatureGuideViewService), 'openGuide').mockImplementation(() => undefined);
    fixture = TestBed.createComponent(FeatureSearchComponent);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.nativeElement.remove();
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  it('draws nothing until it is brought out', () => {
    expect(fixture.nativeElement.querySelector('[data-testid="feature-search"]')).toBeNull();
  });

  it('takes the keys as it comes out, and lists the whole catalog before anything is typed', () => {
    bringOut();

    expect(document.activeElement).toBe(box());
    expect(listed()).toEqual(FEATURE_CATALOG.map((entry) => entry.id));
  });

  it('gives the keys back to what had them once it is put away', () => {
    const before = document.createElement('button');
    document.body.appendChild(before);
    before.focus();

    bringOut();
    guide.closeSearch();
    fixture.detectChanges();

    expect(document.activeElement).toBe(before);
    before.remove();
  });

  it('narrows to what is typed, and says beside the first entry what enter will do', () => {
    bringOut();

    type('マップエディター');

    expect(listed()[0]).toBe('mapEditor');
    expect(chosen()).toBe('mapEditor');
    expect(fixture.nativeElement.querySelector('[data-testid="feature-search-enter"]').textContent).toContain(
      'マップエディター'
    );
  });

  it('opens what enter is on and puts itself away', () => {
    bringOut();
    type('マップエディター');

    key('Enter');

    expect(run.mock.calls.map(([command]) => command.key)).toEqual(['mapEditor']);
    expect(guide.searching()).toBe(false);
  });

  it('moves down and up the list with the arrows, round from the last to the first', () => {
    bringOut();
    type('ダイス');
    const found = listed();

    key('ArrowDown');
    expect(chosen()).toBe(found[1]);

    key('ArrowUp');
    key('ArrowUp');
    expect(chosen()).toBe(found[found.length - 1]);
  });

  it('turns the guide to an entry that has nothing to press, where the way to it is written', () => {
    bringOut();
    type('共有メモ');

    expect(fixture.nativeElement.querySelector('[data-testid="feature-search-enter"]').textContent).toContain(
      '機能ガイドで見る'
    );
    key('Enter');

    expect(run).not.toHaveBeenCalled();
    expect(openGuide).toHaveBeenCalledWith('notes');
    expect(guide.searching()).toBe(false);
  });

  it('turns the guide to any entry with ctrl and enter, and from the button beside it', () => {
    bringOut();
    type('マップエディター');

    key('Enter', { ctrlKey: true });
    expect(run).not.toHaveBeenCalled();
    expect(openGuide).toHaveBeenCalledWith('mapEditor');

    bringOut();
    type('インベントリ');
    fixture.nativeElement.querySelector('[data-testid="feature-search-guide"]').click();
    expect(openGuide).toHaveBeenLastCalledWith('inventory');
  });

  it('puts itself away and lights the place this screen keeps an entry, from the button beside it', () => {
    const spotlight = TestBed.inject(PlaceSpotlightService);
    bringOut();
    type('マップエディター');

    fixture.nativeElement.querySelector('[data-testid="feature-search-place"]').click();

    expect(guide.searching()).toBe(false);
    expect(spotlight.shown()?.item).toBe('mapEditor');
    expect(run).not.toHaveBeenCalled();
    spotlight.clear();
  });

  it('stays out after a switch is pressed, to be pressed again through its choices', () => {
    bringOut();
    type('テーマとスキン');

    key('Enter');

    expect(run.mock.calls.map(([command]) => command.key)).toEqual(['theme']);
    expect(guide.searching()).toBe(true);
  });

  it('opens an entry pressed with the pointer', () => {
    bringOut();
    type('インベントリ');

    fixture.nativeElement.querySelector('[role="option"]').click();

    expect(run.mock.calls.map(([command]) => command.key)).toEqual(['inventory']);
  });

  it('leaves enter alone while a word is still being composed', () => {
    bringOut();
    type('マップエディター');

    key('Enter', { isComposing: true });

    expect(run).not.toHaveBeenCalled();
    expect(guide.searching()).toBe(true);
  });

  it('says so when nothing answers what was typed, and does nothing on enter', () => {
    bringOut();
    type('どこにもない言葉');

    key('Enter');

    expect(fixture.nativeElement.querySelector('[data-testid="feature-search-empty"]')).toBeTruthy();
    expect(run).not.toHaveBeenCalled();
    expect(openGuide).not.toHaveBeenCalled();
  });

  it('is put away by a press outside its box, and not by one inside it', () => {
    bringOut();
    const backdrop: HTMLElement = fixture.nativeElement.querySelector('[data-testid="feature-search"]');

    box().dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(guide.searching()).toBe(true);

    backdrop.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    expect(guide.searching()).toBe(false);
  });

  it('starts from an empty box each time it comes out', () => {
    bringOut();
    type('ダイス');
    guide.closeSearch();
    fixture.detectChanges();

    bringOut();

    expect(box().value).toBe('');
    expect(listed()).toHaveLength(FEATURE_CATALOG.length);
  });
});
