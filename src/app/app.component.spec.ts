import { TestBed } from '@angular/core/testing';
import { AppComponent } from '@axe/app.component';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { refuseLocalStorage } from '@axe/testing/refused-storage';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { version } from '@pkg';

describe('AppComponent', () => {
  // Booting the screen brings the room's own objects into being — the chat tabs, the config,
  // the table selecter — which the next spec file in this worker would otherwise inherit.
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(STORAGE_KEYS.featureGuideSeen);
    localStorage.removeItem(STORAGE_KEYS.widgets);
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
  });

  it('should be defined', () => {
    expect(AppComponent).toBeTruthy();
  });

  it('resolves the version string from package.json through the @pkg alias', () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+(-.+)?$/);
  });

  /**
   * Boots the screen with the panels it opens at start caught before their code is fetched: a fetch
   * left running past the end of the file is still loading as the next file in the worker begins,
   * and fails it once this file's environment is torn down.
   */
  async function boot() {
    await TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    const openInTurn = vi.spyOn(TestBed.inject(RoomPanelService), 'openInTurn').mockImplementation(() => undefined);
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    return { fixture, openInTurn };
  }

  it('draws the menu drawer on a wide screen', async () => {
    const { fixture } = await boot();

    expect(fixture.nativeElement.querySelector('fab-drawer [data-testid="fab-toggle"]')).toBeTruthy();
  });

  it('opens the connection panel at start, and the chat window over it on a wide screen', async () => {
    localStorage.setItem(STORAGE_KEYS.featureGuideSeen, 'seen');

    const { openInTurn } = await boot();

    expect(openInTurn.mock.calls.map(([panels]) => panels.map(([name]) => name))).toEqual([['peerMenu', 'chatWindow']]);
  });

  it('opens the guide to the features over both, in a browser that has never had it up', async () => {
    const { openInTurn } = await boot();

    expect(openInTurn.mock.calls.map(([panels]) => panels.map(([name]) => name))).toEqual([
      ['peerMenu', 'chatWindow', 'featureGuide'],
    ]);
  });

  it('does not open the guide unasked in a browser that keeps nothing, which would see it at every start', async () => {
    refuseLocalStorage();

    const { openInTurn } = await boot();

    expect(openInTurn.mock.calls.map(([panels]) => panels.map(([name]) => name))).toEqual([['peerMenu', 'chatWindow']]);
  });

  it('fetches the hotbar the first time this seat shows it, and not for a seat that keeps it away', async () => {
    const { fixture } = await boot();
    expect(fixture.nativeElement.querySelector('hotbar')).toBeNull();

    TestBed.inject(WidgetVisibilityService).hotbar.set(true);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('hotbar')).toBeTruthy();
  });

  it('brings the search for a feature out over the screen once it is asked for', async () => {
    const { fixture } = await boot();

    TestBed.inject(FeatureGuideService).openSearch();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="feature-search"]')).toBeTruthy();
  });
});
