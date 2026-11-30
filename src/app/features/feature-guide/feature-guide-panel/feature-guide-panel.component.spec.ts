import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { FEATURE_CATALOG, featureEntriesIn } from '@axe/domain/ui/feature-catalog';
import { FeatureGuidePanelComponent } from '@axe/features/feature-guide/feature-guide-panel/feature-guide-panel.component';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';

describe('FeatureGuidePanelComponent', () => {
  let fixture: ComponentFixture<FeatureGuidePanelComponent>;

  async function openAs(role: PeerRole): Promise<void> {
    await TestBed.configureTestingModule({
      imports: [FeatureGuidePanelComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
    PeerCursor.createMyCursor().role = role;
    fixture = TestBed.createComponent(FeatureGuidePanelComponent);
    fixture.detectChanges();
  }

  function listed(): string[] {
    const cards: NodeListOf<HTMLElement> = fixture.nativeElement.querySelectorAll('[data-feature]');
    return [...cards].map((card) => card.dataset['feature'] ?? '');
  }

  function cardOf(id: string): HTMLElement {
    return fixture.nativeElement.querySelector(`[data-feature="${id}"]`);
  }

  function search(text: string): void {
    const box: HTMLInputElement = fixture.nativeElement.querySelector('[data-testid="feature-guide-search"]');
    box.value = text;
    box.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  function press(testId: string): void {
    fixture.nativeElement.querySelector(`[data-testid="${testId}"]`).click();
    fixture.detectChanges();
  }

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEYS.featureGuideSeen);
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    PeerCursor.myCursor = null!;
    vi.restoreAllMocks();
  });

  it('lists every entry of the catalog, each under its section', async () => {
    await openAs(PeerRole.Player);

    expect(listed()).toEqual(FEATURE_CATALOG.map((entry) => entry.id));
    expect(fixture.nativeElement.querySelector('[data-testid="feature-guide-count"]').textContent).toContain(
      String(FEATURE_CATALOG.length)
    );
  });

  it('lists to a guest what a guest may not use, marked as somebody else’s and with nothing to press', async () => {
    await openAs(PeerRole.Guest);
    const card = cardOf('mapEditor');

    expect(card.dataset['offered']).toBe('false');
    expect(card.querySelector('[data-testid="feature-guide-audience"]')?.textContent).toContain('GMだけ');
    expect(card.querySelector('[data-testid^="feature-guide-run-"]')).toBeNull();
  });

  it('narrows the list to what a search finds, and says so when it finds nothing', async () => {
    await openAs(PeerRole.Player);

    search('プレイリスト');
    expect(listed()).toEqual(['jukebox']);

    search('どこにもない言葉');
    expect(listed()).toEqual([]);
    expect(fixture.nativeElement.querySelector('[data-testid="feature-guide-empty"]')).toBeTruthy();
  });

  it('narrows the list to one section, and back to all of them', async () => {
    await openAs(PeerRole.Player);

    press('feature-guide-section-chat');
    expect(listed()).toEqual(featureEntriesIn('chat').map((entry) => entry.id));

    press('feature-guide-section-all');
    expect(listed()).toHaveLength(FEATURE_CATALOG.length);
  });

  it('cannot narrow to a section the search left nothing in', async () => {
    await openAs(PeerRole.Player);

    search('プレイリスト');

    const chip: HTMLButtonElement = fixture.nativeElement.querySelector('[data-testid="feature-guide-section-chat"]');
    expect(chip.disabled).toBe(true);
  });

  it('writes the way to a thing no menu opens, and where this screen keeps one a menu does', async () => {
    await openAs(PeerRole.GameMaster);

    expect(cardOf('notes').querySelector('[data-testid="feature-guide-way"]')?.textContent).toContain('共有メモを作成');
    expect(cardOf('mapEditor').querySelector('[data-testid="feature-guide-place"]')?.textContent).toContain(
      'テーブル関連'
    );
    expect(cardOf('roomSnapshot').querySelector('[data-testid="feature-guide-unplaced"]')).toBeTruthy();
  });

  it('lights the place this screen keeps an entry, when the way to it is pressed', async () => {
    await openAs(PeerRole.GameMaster);
    const spotlight = TestBed.inject(PlaceSpotlightService);

    (cardOf('mapEditor').querySelector('[data-testid="feature-guide-place"]') as HTMLElement).click();

    expect(spotlight.shown()).toEqual({ surface: 'fab', item: 'mapEditor', group: 'table' });
    spotlight.clear();
  });

  it('opens what an entry offers, as its menu would', async () => {
    await openAs(PeerRole.GameMaster);
    const run = vi.spyOn(TestBed.inject(MenuCommandService), 'run').mockReturnValue('done');

    press('feature-guide-run-mapEditor');

    expect(run.mock.calls.map(([command]) => command.key)).toEqual(['mapEditor']);
  });

  it('offers no button to open itself, which from inside it would only open it again elsewhere', async () => {
    await openAs(PeerRole.Player);

    expect(cardOf('featureGuide').querySelector('[data-testid^="feature-guide-run-"]')).toBeNull();
    expect(cardOf('featureGuide').querySelector('[data-testid="feature-guide-way"]')?.textContent).toContain('Ctrl+K');
  });

  it('links an entry to its page of the manual, opened apart from the room', async () => {
    await openAs(PeerRole.Player);
    const link = cardOf('range').querySelector<HTMLAnchorElement>('[data-testid="feature-guide-manual"]')!;

    expect(link.getAttribute('href')).toBe('https://xelltis.github.io/udonarium_axe/manual/range');
    expect(link.target).toBe('_blank');
    expect(
      cardOf('startRoom').querySelector<HTMLAnchorElement>('[data-testid="feature-guide-manual"]')!.getAttribute('href')
    ).toBe('https://xelltis.github.io/udonarium_axe/manual/save-load#start-room');
  });

  it('turns to an entry it is asked for, past whatever search, section or panel was hiding it', async () => {
    await openAs(PeerRole.Player);
    search('プレイリスト');
    press('feature-guide-section-media');
    const forward = vi.spyOn(TestBed.inject(PanelService), 'bringForward').mockImplementation(() => undefined);

    TestBed.inject(FeatureGuideService).show('range');
    fixture.detectChanges();

    expect(forward).toHaveBeenCalledOnce();
    expect(listed()).toHaveLength(FEATURE_CATALOG.length);
    expect(cardOf('range').hasAttribute('data-turned-to')).toBe(true);
    expect(cardOf('notes').hasAttribute('data-turned-to')).toBe(false);
    expect(TestBed.inject(FeatureGuideService).asked()).toBeNull();
  });

  it('heads the whole list with the first steps of the seat, and leaves them out of a search or a section', async () => {
    await openAs(PeerRole.GameMaster);
    const steps = () => fixture.nativeElement.querySelector('first-steps');
    expect(steps()).not.toBeNull();

    search('ジュークボックス');
    expect(steps()).toBeNull();

    search('');
    press('feature-guide-section-chat');
    expect(steps()).toBeNull();

    press('feature-guide-section-all');
    expect(steps()).not.toBeNull();
  });

  it('narrows to a section it is asked for, with whatever was typed into its search cleared', async () => {
    await openAs(PeerRole.GameMaster);
    const guide = TestBed.inject(FeatureGuideService);
    search('zzz');
    expect(listed()).toEqual([]);

    guide.showSection('chat');
    fixture.detectChanges();

    expect(listed()).toEqual(featureEntriesIn('chat').map((entry) => entry.id));
    expect(guide.section()).toBeNull();
  });

  it('lists everything still for a section it has never heard of', async () => {
    await openAs(PeerRole.GameMaster);

    TestBed.inject(FeatureGuideService).showSection('intermission');
    fixture.detectChanges();

    expect(listed()).toHaveLength(FEATURE_CATALOG.length);
  });

  it('writes down that this browser has had the guide up', async () => {
    await openAs(PeerRole.Player);

    expect(localStorage.getItem(STORAGE_KEYS.featureGuideSeen)).toBe('seen');
    expect(TestBed.inject(FeatureGuideService).takeFirstShowing()).toBe(false);
  });
});
