import { ComponentFixture, TestBed } from '@angular/core/testing';
import { TopDownLookService } from '@axe/application/tabletop/top-down-look.service';
import { TabletopDisplayPreferenceService } from '@axe/application/ui/tabletop-display-preference.service';
import { TopDownLookPreferenceService } from '@axe/application/ui/top-down-look-preference.service';
import { ViewModePreferenceService } from '@axe/application/ui/view-mode-preference.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Config } from '@axe/domain/peer/config';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import {
  DEFAULT_TABLETOP_DISPLAY_SETTINGS,
  TABLETOP_MODE_SETTINGS,
  TabletopDisplayKey,
} from '@axe/domain/tabletop/tabletop-display';
import {
  adviseTopDownLook,
  PLAIN_TOP_DOWN_LOOK,
  TOP_DOWN_ADVICE_ATTRIBUTE,
  TOP_DOWN_ADVICE_TREATMENTS,
  topDownAdviceOf,
} from '@axe/domain/tabletop/top-down-look';
import { TabletopDisplaySettingComponent } from '@axe/features/tabletop/tabletop-display-setting/tabletop-display-setting.component';
import { expectPanelDragRecovery, PanelDragTestHostComponent } from '@axe/testing/panel-drag-recovery';
import { TEST_PROVIDERS } from '@axe/testing/test-providers';
import { waitFor } from '@axe/testing/wait-for';

/** What the panel calls each of the settings a flat table has. */
const CONTROLS: Record<TabletopDisplayKey, string> = {
  orthographicProjection: 'orthographicProjection',
  cellMm: 'cellMm',
  tabletopMenuStyle: 'tabletopMenuStyle',
  radialMenuRotationSpeed: 'radialMenuRotationSpeed',
  hoverDetailPlacement: 'hoverDetailPlacement',
  multiAngleEnabled: 'multiAngleEnabled',
  multiAngleResourceBuffEnabled: 'multiAngleResourceBuffEnabled',
  multiAngleMotionMode: 'multiAngleMotionMode',
  multiAngleRevolutionSeconds: 'multiAngleRevolutionSeconds',
  multiAnglePauseSeconds: 'multiAnglePauseSeconds',
  multiAnglePieceRevolutionSeconds: 'multiAnglePieceRevolutionSeconds',
  multiAngleFontScale: 'multiAngleFontScale',
  multiAngleTickerEnabled: 'tickerEnabled',
  multiAngleTickerPixelsPerSecond: 'tickerPixelsPerSecond',
  cutInMultiDirectionMode: 'cutInMultiDirectionMode',
  panelRotationEnabled: 'panelRotationEnabled',
};

describe('TabletopDisplaySettingComponent', () => {
  let fixture: ComponentFixture<TabletopDisplaySettingComponent>;
  let component: TabletopDisplaySettingComponent;
  let table: GameTable;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [TabletopDisplaySettingComponent, PanelDragTestHostComponent],
      providers: [...TEST_PROVIDERS],
    }).compileComponents();
  });

  beforeEach(() => {
    PeerCursor.createMyCursor();
    PeerCursor.myCursor.role = PeerRole.GameMaster;
    table = new GameTable();
    table.width = 10;
    table.height = 10;
    table.gridSize = 50;
    table.initialize();
    fixture = TestBed.createComponent(TabletopDisplaySettingComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    TestBed.inject(TabletopDisplayPreferenceService).forget();
    TestBed.inject(ViewModePreferenceService).choose('auto');
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
    Config.forget();
  });

  it('should be created', () => {
    expect(component).toBeTruthy();
  });

  it('lets the panel take the pointer again once the drag ends', async () => {
    await expectPanelDragRecovery(TabletopDisplaySettingComponent);
  });

  it('gathers the three ways a table is looked at into one panel', () => {
    fixture.detectChanges();
    const panel: HTMLElement = fixture.nativeElement;

    expect(panel.querySelector('[data-testid="view-mode-flat"]')).not.toBeNull();
    expect(panel.querySelector('[data-testid="table-recommends-flat"]')).not.toBeNull();
    expect(panel.querySelector('[data-testid="orthographic-projection"]')).not.toBeNull();
  });

  it('takes the seat to the isometric view, and says that it is what the seat is looking by', () => {
    fixture.detectChanges();
    const panel: HTMLElement = fixture.nativeElement;

    panel.querySelector<HTMLButtonElement>('[data-testid="view-mode-isometric"]')!.click();
    fixture.detectChanges();

    expect(TestBed.inject(ViewModePreferenceService).mode()).toBe('isometric');
    expect(panel.textContent).toContain('いまは アイソメ（斜め上から・遠近なし）で見ています');
  });

  it('tells the view this seat is on apart from the others, by a tick and by its ground', () => {
    fixture.detectChanges();
    const panel: HTMLElement = fixture.nativeElement;
    const buttons = () => [...panel.querySelectorAll<HTMLButtonElement>('[data-testid^="view-mode-"]')];

    panel.querySelector<HTMLButtonElement>('[data-testid="view-mode-isometric"]')!.click();
    fixture.detectChanges();

    const ticked = buttons().filter((button) => button.querySelector('i')?.textContent?.trim() === 'check');
    const lit = buttons().filter((button) => button.classList.contains('bg-ui-accent-bg'));
    expect(ticked.map((button) => button.dataset['testid'])).toEqual(['view-mode-isometric']);
    expect(lit).toEqual(ticked);
    expect(lit[0].classList.contains('border-ui-border-panel')).toBe(false);
  });

  it('carries every setting a table seen from above has, so none is left in another menu', () => {
    expect(Object.keys(CONTROLS).sort()).toEqual(Object.keys(DEFAULT_TABLETOP_DISPLAY_SETTINGS).sort());

    // A fresh table holds the defaults, so every control here has to read one back.
    const held = component as unknown as Record<string, unknown>;
    for (const [key, name] of Object.entries(CONTROLS)) {
      expect(held[name]).toEqual(DEFAULT_TABLETOP_DISPLAY_SETTINGS[key as TabletopDisplayKey]);
    }
  });

  it('sets which way a cut-in faces, which is this screen to answer for', () => {
    component.cutInMultiDirectionMode = 'four-directions';

    expect(TestBed.inject(TabletopDisplayPreferenceService).own()).toEqual({
      cutInMultiDirectionMode: 'four-directions',
    });
  });

  it("reads what a square comes to from the room's answer before the table's", () => {
    table.cellDistance = 1;
    Config.instance.cellDistance = 5;

    expect(component.cellSummary().distance).toBe(5);
  });

  it('hands the mark a piece faces by to the room', () => {
    component.facingMark = 'arrow';

    expect(component.facingMark).toBe('arrow');
  });

  it('leaves them alone for a player, who may set the rules but not what everyone sees', () => {
    PeerCursor.myCursor.role = PeerRole.Player;

    component.facingMark = 'arrow';
    component.tableRecommendsFlat = true;

    expect(component.facingMark).not.toBe('arrow');
    expect(table.mode2d).toBe(false);
  });

  it('leaves them alone where the reader may not speak for the room', () => {
    PeerCursor.myCursor.role = PeerRole.Guest;

    component.facingMark = 'arrow';
    component.tableRecommendsFlat = true;

    expect(component.facingMark).not.toBe('arrow');
    expect(table.mode2d).toBe(false);
  });

  it('asks for none of it on a screen that was only turned flat', () => {
    expect(component.tabletopRecommended).toBe(false);

    component.chooseViewMode('flat');

    expect(component.tabletopRecommended).toBe(false);
  });

  it('puts in what a screen sat around wants, and lays the screen flat with it', () => {
    component.tabletopRecommended = true;

    expect(component.tabletopRecommended).toBe(true);
    expect(component.seatViewMode()).toBe('flat');
    expect(TestBed.inject(TabletopDisplayPreferenceService).own()).toEqual(TABLETOP_MODE_SETTINGS);
  });

  it('answers no once one of the things it put in is taken away', () => {
    component.tabletopRecommended = true;

    component.tabletopMenuStyle = 'standard';

    expect(component.tabletopRecommended).toBe(false);
  });

  /**
   * Writing the defaults would pin them on this screen; the table would then never be heard
   * on those settings again, though nothing but a passing tick had been asked for.
   */
  it('lets go of what it put in, so a table that answers for one of them is heard again', () => {
    table.multiAngleEnabled = true;

    component.tabletopRecommended = true;
    component.tabletopRecommended = false;

    expect(TestBed.inject(TabletopDisplayPreferenceService).own()).toEqual({});
    expect(component.multiAngleEnabled).toBe(true);
  });

  it('puts the defaults back when it is turned off, and leaves the view looking down', () => {
    component.tabletopRecommended = true;

    component.tabletopRecommended = false;

    expect(component.tabletopRecommended).toBe(false);
    expect(component.orthographicProjection).toBe(false);
    expect(component.tabletopMenuStyle).toBe('standard');
    expect(component.seatViewMode()).toBe('flat');
  });

  it('leaves a reader following a 2D table asking for none of it until they say so', () => {
    table.mode2d = true;
    component.chooseViewMode('auto');

    expect(component.tabletopRecommended).toBe(false);
  });

  it('asks for nothing a flat screen does not want', () => {
    const wanted = Object.keys(TABLETOP_MODE_SETTINGS) as TabletopDisplayKey[];

    for (const key of wanted) expect(CONTROLS[key]).toBeDefined();
  });

  it('takes the view this seat is looking from, and leaves the table alone', () => {
    component.chooseViewMode('flat');

    expect(component.seatViewMode()).toBe('flat');
    expect(table.mode2d).toBe(false);
  });

  it('follows the table while the seat has asked for nothing of its own', () => {
    expect(component.seatViewMode()).toBe('auto');

    component.tableRecommendsFlat = true;

    expect(component.tableRecommendsFlat).toBe(true);
    expect(table.mode2d).toBe(true);
  });

  it('leaves the table its recommendation where the reader may not speak for it', () => {
    PeerCursor.myCursor.role = PeerRole.Guest;

    component.tableRecommendsFlat = true;

    expect(table.mode2d).toBe(false);
  });

  it('writes what it is told to this screen alone', () => {
    component.orthographicProjection = true;
    component.multiAngleEnabled = true;
    component.cellMm = 30;

    expect(TestBed.inject(TabletopDisplayPreferenceService).own()).toEqual({
      orthographicProjection: true,
      multiAngleEnabled: true,
      cellMm: 30,
    });
    expect(table.orthographicProjection).toBe(false);
  });

  it('reads the table for whatever this screen has never been told', () => {
    table.multiAngleEnabled = true;

    expect(component.multiAngleEnabled).toBe(true);

    component.multiAngleEnabled = false;

    expect(component.multiAngleEnabled).toBe(false);
    expect(table.multiAngleEnabled).toBe(true);
  });

  it('gives the whole screen back to the table when it is told to forget', () => {
    component.orthographicProjection = true;

    component.forgetOwnDisplay();

    expect(TestBed.inject(TabletopDisplayPreferenceService).own()).toEqual({});
  });

  it('holds a square to a width a screen can be asked for', () => {
    component.cellMm = 5000;

    expect(component.cellMm).toBeLessThanOrEqual(200);
  });

  it('sets a piece turning by quarters to a pace a quarter turn can be read at', () => {
    component.multiAngleMotionMode = 'quarter-turn';

    expect(component.multiAnglePieceRevolutionSeconds).toBe(5);
  });

  describe('how a table seen from straight above is shown', () => {
    const box = (key: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(`[data-testid="top-down-${key}"]`)!;
    const section = () => (fixture.nativeElement as HTMLElement).querySelector('[data-testid="top-down-look"]')!;

    it('takes each of the three on this screen apart from the others, for a seat that may change nothing shared', () => {
      PeerCursor.myCursor.role = PeerRole.Guest;
      fixture.detectChanges();

      box('labelsBelow').click();
      fixture.detectChanges();

      expect(TestBed.inject(TopDownLookPreferenceService).own()).toEqual({
        northUp: false,
        bare: false,
        labelsBelow: true,
      });
      expect([box('northUp').checked, box('bare').checked, box('labelsBelow').checked]).toEqual([false, false, true]);
    });

    it('frames the three in dashes, as easy to read as ever, while the table is not looked at straight down', () => {
      TestBed.inject(ViewModePreferenceService).choose('perspective');
      fixture.detectChanges();
      expect(section().classList).toContain('border-dashed!');
      expect(section().className).not.toContain('opacity');

      TestBed.inject(ViewModePreferenceService).choose('flat');
      fixture.detectChanges();
      expect(section().classList).not.toContain('border-dashed!');
    });

    it('puts the three back, with the way of taking the table’s advice, when this screen is told to forget', () => {
      const preference = TestBed.inject(TopDownLookPreferenceService);
      preference.setOwn({ northUp: true, bare: true, labelsBelow: true });
      preference.setTreatment('never');

      component.forgetOwnDisplay();

      expect(preference.own()).toEqual(PLAIN_TOP_DOWN_LOOK);
      expect(preference.treatment()).toBe('ask');
    });

    it('is not put in by asking for what a screen sat around wants', () => {
      component.tabletopRecommended = true;

      expect(TestBed.inject(TopDownLookPreferenceService).own()).toEqual(PLAIN_TOP_DOWN_LOOK);
    });
  });

  describe('the look the table in view advises', () => {
    const find = <T extends HTMLElement>(testId: string) =>
      (fixture.nativeElement as HTMLElement).querySelector<T>(`[data-testid="${testId}"]`);
    const ALL = { northUp: true, bare: true, labelsBelow: true };

    async function advised(): Promise<void> {
      adviseTopDownLook(table, ALL);
      await waitFor(() => TestBed.inject(TopDownLookService).advice() !== null, {
        description: 'the advice to reach the seat',
      });
      fixture.detectChanges();
    }

    it('is written by the master on the table in view, and taken back as the box is let go of', async () => {
      fixture.detectChanges();

      find<HTMLInputElement>('top-down-advice')!.click();
      expect(topDownAdviceOf(table)).toEqual(PLAIN_TOP_DOWN_LOOK);
      await waitFor(() => TestBed.inject(TopDownLookService).advice() !== null, {
        description: 'the advice to reach the seat',
      });
      fixture.detectChanges();

      find<HTMLInputElement>('top-down-advice-northUp')!.click();
      expect(topDownAdviceOf(table)).toEqual({ northUp: true, bare: false, labelsBelow: false });

      find<HTMLInputElement>('top-down-advice')!.click();
      expect(TOP_DOWN_ADVICE_ATTRIBUTE in table.toAttributes()).toBe(false);
    });

    it('is shown to a player, out of reach', async () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      await advised();

      expect(find<HTMLInputElement>('top-down-advice')!.disabled).toBe(true);
      expect(find<HTMLInputElement>('top-down-advice-bare')!.disabled).toBe(true);
      expect(find<HTMLInputElement>('top-down-advice-bare')!.checked).toBe(true);
    });

    it('is named, and followed on this table or let go of from here', async () => {
      PeerCursor.myCursor.role = PeerRole.Player;
      TestBed.inject(ViewModePreferenceService).choose('flat');
      await advised();
      const service = TestBed.inject(TopDownLookService);

      expect(find('top-down-advice-here')!.textContent).toContain('北を上に固定、台座と影を隠す、名前とバーを下に');
      expect(service.followsAdvice()).toBe(false);

      find<HTMLButtonElement>('top-down-follow')!.click();
      fixture.detectChanges();
      expect(service.followsAdvice()).toBe(true);
      expect(service.look()).toEqual(ALL);

      find<HTMLButtonElement>('top-down-decline')!.click();
      fixture.detectChanges();
      expect(service.followsAdvice()).toBe(false);
      expect(find('top-down-follow')).not.toBeNull();
    });

    it('offers nothing to follow to a seat that never follows', async () => {
      TestBed.inject(TopDownLookPreferenceService).setTreatment('never');
      await advised();

      expect(find('top-down-follow')).toBeNull();
      expect(find('top-down-decline')).toBeNull();
    });

    it('takes the way this seat takes advice, remembered in this browser', () => {
      fixture.detectChanges();
      const select = find<HTMLSelectElement>('top-down-advice-treatment')!;

      select.selectedIndex = TOP_DOWN_ADVICE_TREATMENTS.indexOf('always');
      select.dispatchEvent(new Event('change'));

      expect(TestBed.inject(TopDownLookPreferenceService).treatment()).toBe('always');
    });
  });
});
