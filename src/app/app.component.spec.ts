import { signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { AppComponent } from '@axe/app.component';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import { MoveInterruptService } from '@axe/application/tabletop/move-interrupt.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { ButtonGuideService } from '@axe/application/ui/button-guide.service';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { MenuStateService } from '@axe/application/ui/menu-state.service';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { WelcomeService } from '@axe/application/ui/welcome.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { VoiceSlotsService } from '@axe/application/voice/voice-slots.service';
import { BESIDE_MAIN_PROVIDERS } from '@axe/composition/beside-main';
import { STARTED_IN_MAIN } from '@axe/composition/started-in-main';
import { STARTED_WITH_SCREEN } from '@axe/composition/started-with-screen';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { RoomPanelService, startPanels, welcomePlace } from '@axe/features/panels/room-panel.service';
import { refuseLocalStorage } from '@axe/testing/refused-storage';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { version } from '@pkg';

/** What the screen is started with beside what every spec is given. */
const STARTING_PROVIDERS = [
  { provide: STARTED_WITH_SCREEN, useValue: STARTED_IN_MAIN, multi: true },
  ...BESIDE_MAIN_PROVIDERS,
];

describe('AppComponent', () => {
  // Booting the screen brings the room's own objects into being — the chat tabs, the config,
  // the table selecter — which the next spec file in this worker would otherwise inherit.
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.removeItem(STORAGE_KEYS.featureGuideSeen);
    localStorage.removeItem(STORAGE_KEYS.menuState);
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
   * and fails it once this file's environment is torn down. The first table stands bare of the sample
   * pieces, which nothing here reads.
   *
   * The components are not asked to be compiled first: they are compiled already, and TestBed would
   * fetch every part the screen may ever put off to later before it handed the module over.
   */
  async function boot(prepare?: () => void) {
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [...TEST_PROVIDERS, ...STARTING_PROVIDERS],
    });
    vi.spyOn(TestBed.inject(TabletopActionService), 'makeDefaultTabletopObjects').mockImplementation(() => undefined);
    prepare?.();
    const openInTurn = vi.spyOn(TestBed.inject(RoomPanelService), 'openInTurn').mockImplementation(() => undefined);
    const fixture = TestBed.createComponent(AppComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    await vi.waitFor(() => expect(fixture.nativeElement.querySelector('voice-badge')).toBeTruthy());
    return { fixture, openInTurn };
  }

  it('draws the menu drawer on a wide screen', async () => {
    const { fixture } = await boot();

    await vi.waitFor(() =>
      expect(fixture.nativeElement.querySelector('fab-drawer [data-testid="fab-toggle"]')).toBeTruthy()
    );
  });

  it('opens the connection panel and the chat window below it at start on a wide screen, in a browser that has been welcomed', async () => {
    localStorage.setItem(STORAGE_KEYS.featureGuideSeen, 'seen');

    const { openInTurn } = await boot();

    expect(openInTurn.mock.calls.map(([panels]) => panels.map(([name]) => name))).toEqual([['peerMenu', 'chatWindow']]);
    expect(TestBed.inject(WelcomeService).welcoming()).toBe(false);
  });

  it('welcomes a browser that has never had it up by the connection panel in the middle of the screen, over the chat window beside the menu it opens with', async () => {
    const { openInTurn } = await boot();
    const view = { width: window.innerWidth, height: window.innerHeight };

    expect(openInTurn.mock.calls).toEqual([
      [
        [
          ['chatWindow', startPanels(view, false, true, true)[0][1]],
          ['peerMenu', welcomePlace(view)],
        ],
      ],
    ]);
    expect(TestBed.inject(MenuStateService).open()).toBe(true);
    expect(TestBed.inject(WelcomeService).welcoming()).toBe(true);
  });

  it('does not welcome a browser that keeps nothing, which would be welcomed at every start', async () => {
    refuseLocalStorage();

    const { openInTurn } = await boot();

    expect(openInTurn.mock.calls.map(([panels]) => panels.map(([name]) => name))).toEqual([['peerMenu', 'chatWindow']]);
    expect(TestBed.inject(WelcomeService).welcoming()).toBe(false);
  });

  it('fetches the hotbar the first time this seat shows it, and not for a seat that keeps it away', async () => {
    const { fixture } = await boot();
    expect(fixture.nativeElement.querySelector('hotbar')).toBeNull();

    TestBed.inject(WidgetVisibilityService).hotbar.set(true);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('hotbar')).toBeTruthy();
  });

  /** Stands a signal of the test's own in for one a service reads out, before the screen reading it is made. */
  function standIn<T>(service: object, name: string, value: T): WritableSignal<T> {
    const held = signal(value);
    Object.defineProperty(service, name, { value: held, configurable: true });
    return held;
  }

  it('fetches the cheat sheet the first time the names of the buttons come out', async () => {
    const { fixture } = await boot();
    expect(fixture.nativeElement.querySelector('shortcut-sheet')).toBeNull();

    TestBed.inject(ButtonGuideService).show();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('shortcut-sheet [data-testid="shortcut-sheet"]')).toBeTruthy();
  });

  it('fetches the band a move is worked out on the first time a move is', async () => {
    let planning!: WritableSignal<boolean>;
    const { fixture } = await boot(() => (planning = standIn(TestBed.inject(MovePlannerService), 'isPlanning', false)));
    expect(fixture.nativeElement.querySelector('move-plan-band')).toBeNull();

    planning.set(true);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="move-plan-hint"]')).toBeTruthy();
  });

  it('fetches the band of aims the first time an effect is held ready', async () => {
    let picking!: WritableSignal<boolean>;
    const { fixture } = await boot(
      () => (picking = standIn(TestBed.inject(EffectTargetingService), 'isPicking', false))
    );
    expect(fixture.nativeElement.querySelector('target-band')).toBeNull();

    picking.set(true);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('target-band')?.childElementCount).toBeGreaterThan(0);
  });

  it('fetches the band that asks the room to step into a move the first time a move waits on it', async () => {
    let waiting!: WritableSignal<object | null>;
    const { fixture } = await boot(() => (waiting = standIn(TestBed.inject(MoveInterruptService), 'waiting', null)));
    expect(fixture.nativeElement.querySelector('interrupt-prompt')).toBeNull();

    waiting.set({});
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="interrupt-waiting"]')).toBeTruthy();
  });

  it('has the band of what the hand does up with a fight on, and as well while the party goes about with none', async () => {
    let [exploring, fighting] = [signal(false), signal(false)];
    const { fixture } = await boot(() => {
      const adventure = TestBed.inject(AdventureRunService);
      [exploring, fighting] = [standIn(adventure, 'isExploring', false), standIn(adventure, 'isFighting', false)];
    });
    const up = (name: string) => fixture.nativeElement.querySelector(name) !== null;
    expect([up('turn-hand-band'), up('fight-pace-band')]).toEqual([false, false]);
    exploring.set(true);
    await fixture.whenStable();
    expect([up('turn-hand-band'), up('fight-pace-band')]).toEqual([true, false]);
    [exploring, fighting].forEach((one, at) => one.set(at === 1));
    await fixture.whenStable();
    expect([up('turn-hand-band'), up('fight-pace-band')]).toEqual([true, true]);
  });

  it('fetches the banner of a replay played on the board the first time one is', async () => {
    let boardMode!: WritableSignal<boolean>;
    const { fixture } = await boot(() => (boardMode = TestBed.inject(ReplayStateService).playbackSignals().boardMode));
    expect(fixture.nativeElement.querySelector('replay-board-banner')).toBeNull();

    boardMode.set(true);
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('replay-board-banner')?.childElementCount).toBeGreaterThan(0);
  });

  it('stands the voice call’s badge and the recording’s in one row at the top right', async () => {
    const { fixture } = await boot(() => TestBed.inject(WidgetVisibilityService).recording.set(true));
    await vi.waitFor(() => expect(fixture.nativeElement.querySelector('replay-indicator')).toBeTruthy());
    const row = fixture.nativeElement.querySelector('[data-testid="top-right-badges"]') as HTMLElement;

    expect([...row.children].map((child) => child.tagName.toLowerCase())).toEqual(['voice-badge', 'replay-indicator']);
    expect(row.classList).toContain('table-top-2');
    expect(row.classList).toContain('table-right-2');
  });

  it('starts no call, and tells of no failed fetch, when the screen is gone before the call’s code comes', async () => {
    const notice = vi.fn();
    TestBed.configureTestingModule({
      imports: [AppComponent],
      providers: [...TEST_PROVIDERS, ...STARTING_PROVIDERS, { provide: LOAD_FAILURE_NOTICE, useValue: notice }],
    });
    vi.spyOn(TestBed.inject(TabletopActionService), 'makeDefaultTabletopObjects').mockImplementation(() => undefined);
    vi.spyOn(TestBed.inject(RoomPanelService), 'openInTurn').mockImplementation(() => undefined);
    const fixture = TestBed.createComponent(AppComponent);

    fixture.destroy();
    await import('@axe/features/voice/voice-entry');
    await new Promise((resolve) => setTimeout(resolve));

    expect(TestBed.inject(VoiceSlotsService).seatMark()).toBeNull();
    expect(notice).not.toHaveBeenCalled();
  });

  it('brings the search for a feature out over the screen once it is asked for', async () => {
    const { fixture } = await boot();

    TestBed.inject(FeatureGuideService).openSearch();
    await fixture.whenStable();

    expect(fixture.nativeElement.querySelector('[data-testid="feature-search"]')).toBeTruthy();
  });
});
