import { NgComponentOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  Injector,
  signal,
  Type,
  viewChild,
  ViewContainerRef,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { FightCallService } from '@axe/application/adventure/fight-call.service';
import { AwayDigestStateService } from '@axe/application/away/away-digest-state.service';
import { HandRailService } from '@axe/application/card/hand-rail.service';
import { PortraitStageService } from '@axe/application/chat/portrait-stage.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { HandheldSeatService } from '@axe/application/handheld/handheld-seat.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { MinigameTableShowService } from '@axe/application/minigame/minigame-table-show.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ProgressClockService } from '@axe/application/progress-clock/progress-clock.service';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import { SafetyService } from '@axe/application/safety/safety.service';
import { ScenarioAskService } from '@axe/application/scenario-share/scenario-ask.service';
import { StagePlanService } from '@axe/application/stage-plan/stage-plan.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { GroundBrushService } from '@axe/application/tabletop/ground-brush.service';
import { MoveInterruptService } from '@axe/application/tabletop/move-interrupt.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ThirdPersonService } from '@axe/application/tabletop/third-person.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ButtonGuideService } from '@axe/application/ui/button-guide.service';
import { DenseLayoutService } from '@axe/application/ui/dense-layout.service';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { MenuStateService } from '@axe/application/ui/menu-state.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { OverlayLayers } from '@axe/application/ui/overlay-layers';
import { OverlayModeService } from '@axe/application/ui/overlay-mode.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { PanelDragService } from '@axe/application/ui/panel-drag.service';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { RenderLiteService } from '@axe/application/ui/render-lite.service';
import { StartupLoadingService } from '@axe/application/ui/startup-loading.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { VisualNovelModeService } from '@axe/application/ui/visual-novel-mode.service';
import { WelcomeService } from '@axe/application/ui/welcome.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { YokiAskService } from '@axe/application/yoki/yoki-ask.service';
import { inStartOrder, STARTED_WITH_SCREEN } from '@axe/composition/started-with-screen';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { ObjectStore } from '@axe/core/sync/object-store';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { parseInviteLink } from '@axe/domain/peer/invite-link';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { Vote } from '@axe/domain/vote/vote';
import { AwayDigestCardComponent } from '@axe/features/away-digest/away-digest-card.component';
import { BattleCutInOverlayComponent } from '@axe/features/battle-cut-in/battle-cut-in-overlay/battle-cut-in-overlay.component';
import { BattleCutInStateService } from '@axe/features/battle-cut-in/battle-cut-in-state.service';
import { HandDragService } from '@axe/features/card/hand-rail/hand-drag.service';
import { HandDragGhostComponent } from '@axe/features/card/hand-rail/hand-drag-ghost.component';
import { HandRailComponent } from '@axe/features/card/hand-rail/hand-rail.component';
import { ChatPortraitStageComponent } from '@axe/features/chat/chat-portrait-stage/chat-portrait-stage.component';
import { ChatTickerComponent } from '@axe/features/chat/chat-ticker/chat-ticker.component';
import { ChohanTableShowComponent } from '@axe/features/chohan/chohan-table-show/chohan-table-show.component';
import { AskBandComponent } from '@axe/features/dungeon-run/ask-band/ask-band.component';
import { ExploreBandComponent } from '@axe/features/dungeon-run/explore-band/explore-band.component';
import { FightCallComponent } from '@axe/features/dungeon-run/fight-call/fight-call.component';
import { FightPaceBandComponent } from '@axe/features/dungeon-run/fight-pace-band/fight-pace-band.component';
import { RollShowComponent } from '@axe/features/dungeon-run/roll-show/roll-show.component';
import { RunResultComponent } from '@axe/features/dungeon-run/run-result/run-result.component';
import { TurnHandBandComponent } from '@axe/features/dungeon-run/turn-hand-band/turn-hand-band.component';
import { FeatureSearchComponent } from '@axe/features/feature-guide/feature-search/feature-search.component';
import { FirstPersonViewComponent } from '@axe/features/first-person/first-person-view/first-person-view.component';
import { ThirdPersonHudComponent } from '@axe/features/first-person/third-person-hud/third-person-hud.component';
import { GmToolbarComponent } from '@axe/features/gm-tools/gm-toolbar/gm-toolbar.component';
import { GpuNoticeComponent } from '@axe/features/gpu-notice/gpu-notice.component';
import { HandheldShellComponent } from '@axe/features/handheld/handheld-shell/handheld-shell.component';
import { HotbarBarComponent } from '@axe/features/hotbar/hotbar-bar/hotbar-bar.component';
import { ShortcutSheetComponent } from '@axe/features/keyboard/shortcut-sheet.component';
import { InviteJoinComponent } from '@axe/features/lobby/invite-join/invite-join.component';
import { NetworkIndicatorComponent } from '@axe/features/lobby/network-indicator/network-indicator.component';
import { BeatLightComponent } from '@axe/features/media/beat-light/beat-light.component';
import { MiniJukeboxComponent } from '@axe/features/media/mini-jukebox/mini-jukebox.component';
import { FabDrawerComponent } from '@axe/features/menu/fab-drawer/fab-drawer.component';
import { MobileShellComponent } from '@axe/features/mobile/mobile-shell/mobile-shell.component';
import { RoomPanelService, startPanels } from '@axe/features/panels/room-panel.service';
import { PlToolbarComponent } from '@axe/features/pl-tools/pl-toolbar/pl-toolbar.component';
import { ReplayBoardBannerComponent } from '@axe/features/replay/replay-board-banner/replay-board-banner.component';
import { ReplayIndicatorComponent } from '@axe/features/replay/replay-indicator/replay-indicator.component';
import { ReplayStagingBannerComponent } from '@axe/features/replay/replay-staging-banner/replay-staging-banner.component';
import { RoomRestoreBannerComponent } from '@axe/features/room-archive/room-restore-banner/room-restore-banner.component';
import { RoomRestoreOfferService } from '@axe/features/room-archive/room-restore-banner/room-restore-offer.service';
import { SafetyButtonComponent } from '@axe/features/safety/safety-button/safety-button.component';
import { SafetyCardComponent } from '@axe/features/safety/safety-card/safety-card.component';
import { ScenarioDoorComponent } from '@axe/features/scenario-share/scenario-door/scenario-door.component';
import { SicboTableShowComponent } from '@axe/features/sicbo/sicbo-table-show/sicbo-table-show.component';
import { StageBandComponent } from '@axe/features/stage-plan/stage-band/stage-band.component';
import { StreamingOverlayComponent } from '@axe/features/streaming-overlay/streaming-overlay.component';
import { SwitchNoticeComponent } from '@axe/features/tabletop/board-switch/switch-notice.component';
import { GameTableComponent } from '@axe/features/tabletop/game-table/game-table.component';
import { GroundBrushBandComponent } from '@axe/features/tabletop/ground-brush-band/ground-brush-band.component';
import { InterruptPromptComponent } from '@axe/features/tabletop/interrupt-prompt/interrupt-prompt.component';
import { MovePlanBandComponent } from '@axe/features/tabletop/move-plan-band/move-plan-band.component';
import { PlaceBandComponent } from '@axe/features/tabletop/place-dock/place-band.component';
import { PlaceDockComponent } from '@axe/features/tabletop/place-dock/place-dock.component';
import { RulerBandComponent } from '@axe/features/tabletop/ruler/ruler-band.component';
import { TargetBandComponent } from '@axe/features/tabletop/target-band/target-band.component';
import { VisualNovelOverlayComponent } from '@axe/features/visual-novel/visual-novel-overlay/visual-novel-overlay.component';
import { VoteWidgetComponent } from '@axe/features/vote/vote-widget/vote-widget.component';
import { CompassComponent } from '@axe/features/widgets/compass/compass.component';
import { ConnectionQualityComponent } from '@axe/features/widgets/connection-quality/connection-quality.component';
import { DigitalClockComponent } from '@axe/features/widgets/digital-clock/digital-clock.component';
import { GameClockWidgetComponent } from '@axe/features/widgets/game-clock/game-clock-widget.component';
import { ProgressClockWidgetComponent } from '@axe/features/widgets/progress-clock/progress-clock-widget.component';
import { RenderStatsComponent } from '@axe/features/widgets/render-stats/render-stats.component';
import { SeatViewWidgetComponent } from '@axe/features/widgets/seat-view/seat-view-widget.component';
import { StoreyViewWidgetComponent } from '@axe/features/widgets/storey-view/storey-view-widget.component';
import { TurnBarComponent } from '@axe/features/widgets/turn-bar/turn-bar.component';
import { YokiDoorComponent } from '@axe/features/yoki/yoki-door/yoki-door.component';
import { PanelDockLayerComponent } from '@axe/ui/components/panel-dock-layer/panel-dock-layer.component';
import { PieceDragGhostComponent } from '@axe/ui/components/piece-drag-ghost/piece-drag-ghost.component';
import { UiPlaceSpotlightComponent } from '@axe/ui/components/place-spotlight/place-spotlight.component';
import { SnackbarComponent } from '@axe/ui/components/snackbar/snackbar.component';
import { ReloadNoticeDirective } from '@axe/ui/directives/reload-notice.directive';
import { version as APP_VERSION } from '@pkg';
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'root',
  templateUrl: './app.component.html',
  imports: [
    BeatLightComponent,
    GameTableComponent,
    FirstPersonViewComponent,
    ThirdPersonHudComponent,
    NetworkIndicatorComponent,
    MiniJukeboxComponent,
    GmToolbarComponent,
    PlToolbarComponent,
    HandRailComponent,
    HandDragGhostComponent,
    PieceDragGhostComponent,
    ConnectionQualityComponent,
    RenderStatsComponent,
    DigitalClockComponent,
    GameClockWidgetComponent,
    ProgressClockWidgetComponent,
    SafetyButtonComponent,
    SafetyCardComponent,
    StageBandComponent,
    CompassComponent,
    SeatViewWidgetComponent,
    StoreyViewWidgetComponent,
    TurnBarComponent,
    VoteWidgetComponent,
    HotbarBarComponent,
    MobileShellComponent,
    ShortcutSheetComponent,
    RoomRestoreBannerComponent,
    GpuNoticeComponent,
    AwayDigestCardComponent,
    ReplayStagingBannerComponent,
    ReplayIndicatorComponent,
    ReplayBoardBannerComponent,
    InviteJoinComponent,
    ScenarioDoorComponent,
    YokiDoorComponent,
    HandheldShellComponent,
    StreamingOverlayComponent,
    SwitchNoticeComponent,
    GroundBrushBandComponent,
    MovePlanBandComponent,
    RulerBandComponent,
    TargetBandComponent,
    InterruptPromptComponent,
    SnackbarComponent,
    ChatTickerComponent,
    ChatPortraitStageComponent,
    FabDrawerComponent,
    FeatureSearchComponent,
    UiPlaceSpotlightComponent,
    PanelDockLayerComponent,
    PlaceDockComponent,
    PlaceBandComponent,
    VisualNovelOverlayComponent,
    BattleCutInOverlayComponent,
    ChohanTableShowComponent,
    FightCallComponent,
    AskBandComponent,
    FightPaceBandComponent,
    ExploreBandComponent,
    RollShowComponent,
    RunResultComponent,
    TurnHandBandComponent,
    SicboTableShowComponent,
    ReloadNoticeDirective,
    NgComponentOutlet,
  ],
})
export class AppComponent {
  // Built with the shell, whether or not anything shows them: each dresses the page in this
  // seat's setting as it starts, before the first screen is drawn.
  private readonly theme = inject(ThemeService);
  private readonly dense = inject(DenseLayoutService);
  private readonly motion = inject(MotionService);
  private readonly renderLite = inject(RenderLiteService);
  private readonly language = inject(LanguageService);
  protected readonly visualNovel = inject(VisualNovelModeService);
  protected readonly battleCutIn = inject(BattleCutInStateService);
  protected readonly tableShow = inject(MinigameTableShowService);
  protected readonly fightCall = inject(FightCallService);
  protected readonly adventure = inject(AdventureRunService);
  /** Whose hand rail is open, which the rail is fetched for only once it first is. */
  protected readonly handRail = inject(HandRailService);
  /** The card carried out of a hand, whose ghost is fetched the first time one is carried. */
  protected readonly handDrag = inject(HandDragService);
  /** The portraits of the chats docked at an edge, whose stage at the foot of the table is fetched the first time one stands. */
  protected readonly portraitStage = inject(PortraitStageService);
  /** The brush that shapes the ground, whose band is fetched the first time it is taken up. */
  protected readonly groundBrush = inject(GroundBrushService);
  protected readonly ruler = inject(RulerService);
  /** The names written beside every button, whose cheat sheet is fetched the first time they come out. */
  protected readonly buttonGuide = inject(ButtonGuideService);
  /** The working out of a move, whose band is fetched the first time a move is worked out. */
  protected readonly movePlanner = inject(MovePlannerService);
  private readonly pieceTarget = inject(PieceTargetService);
  private readonly effectTargeting = inject(EffectTargetingService);
  /**
   * Whether the band of aims has anything to say: a piece on the table is aimed at, or an effect is
   * held ready. Its code is fetched the first time it has.
   */
  protected readonly targetBandWanted = computed(
    () => this.effectTargeting.isPicking() || this.pieceTarget.onTable().length > 0
  );
  private readonly interrupts = inject(MoveInterruptService);
  /**
   * Whether a move waits on the room to step into it, as this peer's own or as one it may answer or
   * rule on; the band that asks is fetched the first time one does.
   */
  protected readonly interruptAsked = computed(
    () => this.interrupts.waiting() !== null || this.interrupts.offer() !== null
  );
  /** The playing of replays, whose banner for the board is fetched the first time one is played on it. */
  protected readonly replay = inject(ReplayStateService);
  /** The offer to restore the table kept in this browser, whose banner is fetched only where there is one. */
  protected readonly restoreOffer = inject(RoomRestoreOfferService);
  protected readonly awayDigest = inject(AwayDigestStateService);
  /** Whether the page was opened from an invitation, which the join is fetched for only then. */
  protected readonly invited = parseInviteLink(location.hash) !== null;
  /** Whether the page was asked to start on a scenario, whose door is fetched only then. */
  protected readonly scenarioAsk = inject(ScenarioAskService);
  /** Whether the page was opened by Yoki, whose door is fetched only then. */
  protected readonly yokiAsk = inject(YokiAskService);
  /** Whether this page is held in hand beside a table shown elsewhere, and shows a screen of its own in the place of all this. */
  protected readonly handheld = inject(HandheldSeatService);
  protected readonly widgets = inject(WidgetVisibilityService);
  protected readonly progressClocks = inject(ProgressClockService);
  /** The signal any player may give, which has to be heard from the start and whose button and word are fetched once used. */
  protected readonly safety = inject(SafetyService);
  /** The plan a session is run by, whose band is fetched the first time a step of one begins. */
  protected readonly stages = inject(StagePlanService);
  private readonly rolePermission = inject(RolePermissionService);
  /**
   * Whether this seat draws the game master's bar, which only the game master does while it is not
   * hidden; its code is fetched the first time it is wanted.
   */
  protected readonly gmToolbarWanted = computed(() => this.rolePermission.isGameMaster() && this.widgets.gmToolbar());
  /** The putting of a thing on the table from the dock, whose band is fetched the first time a thing is taken up. */
  protected readonly placing = inject(PlacingService);
  /**
   * Whether this seat draws the dock of things to place: a seat that may make anything on the table
   * (`RolePermissionService.canMakeAnything`), as a range where the room keeps players from making
   * other things, while it has not hidden it; its code is fetched the first time it is wanted.
   */
  protected readonly placeDockWanted = computed(() => {
    this.objectChange.trackMyCursor();
    return this.rolePermission.canMakeAnything() && this.widgets.placeDock();
  });
  /** The same for a player's bar. */
  protected readonly plToolbarWanted = computed(() => {
    this.objectChange.trackMyCursor();
    return PeerCursor.myRole === PeerRole.Player && this.widgets.plToolbar();
  });
  protected readonly turnOrder = inject(TurnOrderService);
  protected readonly viewport = inject(ViewportService);
  protected readonly mobile = inject(MobileLayoutService);
  protected readonly overlayMode = inject(OverlayModeService);
  /** The search for a feature, fetched the first time its key brings it out. */
  protected readonly featureGuide = inject(FeatureGuideService);
  /** The light on a place, fetched the first time somebody is shown where something is. */
  protected readonly spotlight = inject(PlaceSpotlightService);
  private readonly dock = inject(PanelDockService);
  private readonly panelDrag = inject(PanelDragService);
  /**
   * Whether what docking panels draws besides them is wanted: a panel is carried by its bar, which
   * may be docked, or a column of docked panels stands. Its code is fetched the first time it is.
   */
  protected readonly dockLayerWanted = computed(
    () => this.panelDrag.carrying() !== null || this.panelDrag.dockAim() !== null || this.dock.docked()
  );
  protected readonly firstPerson = inject(FirstPersonService);
  protected readonly storeys = inject(StoreyViewService);
  protected readonly thirdPerson = inject(ThirdPersonService);

  protected readonly isTableSplit = computed(() => this.mobile.isActive() && !this.visualNovel.active());
  private readonly roomPanels = inject(RoomPanelService);
  private readonly welcome = inject(WelcomeService);
  private readonly menuState = inject(MenuStateService);
  private readonly fileArchiver = inject(FileArchiver);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly overlays = inject(OverlayLayers);

  private readonly modalLayerViewContainerRef = viewChild.required('modalLayer', { read: ViewContainerRef });

  protected readonly tabletop = inject(TabletopService);
  /** The ticker is drawn for the screens that asked for it, and not fetched for the rest. */
  protected readonly tickerWanted = computed(() => this.tabletop.display().multiAngleTickerEnabled);

  /** The vote widget is fetched once somebody has called a vote, and not for a table that never does. */
  protected readonly voteCalled = computed(() => {
    this.objectChange.versionOf('Vote')();
    return (this.objectStore.get<Vote>('Vote')?.initTimeStamp ?? 0) > 0;
  });

  /**
   * The voice call's badge at the top right, beside the recording's: none in a build without the
   * call, and none until its code is fetched in one with it. Code fetched after the screen is gone
   * starts nothing and tells of nothing.
   */
  protected readonly voiceBadge = signal<Type<unknown> | null>(null);

  constructor() {
    inject(Title).setTitle(`Udonarium Axe ${APP_VERSION}`);

    if (new URLSearchParams(window.location.search).get('stats') === '1') this.widgets.renderStats.set(true);

    for (const started of inStartOrder(inject(STARTED_WITH_SCREEN))) inject(started);

    this.fileArchiver.onCodeUnavailable = inject(LOAD_FAILURE_NOTICE);

    const injector = inject(Injector);
    if (AXE_EXPERIMENTAL_VOICE) {
      const notice = inject(LOAD_FAILURE_NOTICE);
      const destroyRef = inject(DestroyRef);
      import('@axe/features/voice/voice-entry').then(
        ({ startVoiceCall }) => {
          if (!destroyRef.destroyed) this.voiceBadge.set(startVoiceCall(injector));
        },
        () => {
          if (!destroyRef.destroyed) notice();
        }
      );
    }

    const startupLoading = inject(StartupLoadingService);
    effect(() => {
      if (!startupLoading.finished()) return;
      trackLazyLoad(import('@axe/application/ui/cut-words.service'))
        .then(({ CutWordsService }) => injector.get(CutWordsService))
        .catch(() => undefined);
    });
    afterNextRender(() => {
      startupLoading.begin();
      this.overlays.main = this.modalLayerViewContainerRef();
      // A phone held in hand has one screen of its own, and nothing opens over it.
      if (this.handheld.isActive()) return;
      const welcoming = !this.overlayMode.active() && this.featureGuide.takeFirstShowing();
      const compact = this.viewport.isCompact();
      if (welcoming) this.welcome.begin();
      const view = { width: window.innerWidth, height: window.innerHeight };
      const sheetOut = this.menuState.open() && !this.menuState.narrow();
      this.roomPanels.openInTurn(startPanels(view, compact, welcoming, sheetOut));
    });
  }
}
