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
import { HandRailService } from '@axe/application/card/hand-rail.service';
import { ChatFontService } from '@axe/application/chat/chat-font.service';
import { PortraitStageService } from '@axe/application/chat/portrait-stage.service';
import { SpeechBubbleService } from '@axe/application/chat/speech-bubble.service';
import { DiceThrowService } from '@axe/application/dice/dice-throw.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { AudioAnalysisService } from '@axe/application/media/audio-analysis.service';
import { CutInService } from '@axe/application/media/cut-in.service';
import { MinigameTableShowService } from '@axe/application/minigame/minigame-table-show.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ProgressClockService } from '@axe/application/progress-clock/progress-clock.service';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { GravityService } from '@axe/application/tabletop/gravity.service';
import { GroundBrushService } from '@axe/application/tabletop/ground-brush.service';
import { LegacyScratchMaskMigrationService } from '@axe/application/tabletop/legacy-scratch-mask-migration.service';
import { MoveInterruptService } from '@axe/application/tabletop/move-interrupt.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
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
import { SkinService } from '@axe/application/ui/skin.service';
import { StartupLoadingService } from '@axe/application/ui/startup-loading.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { VisualNovelModeService } from '@axe/application/ui/visual-novel-mode.service';
import { WelcomeService } from '@axe/application/ui/welcome.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import { ObjectStore } from '@axe/core/sync/object-store';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { parseInviteLink } from '@axe/domain/peer/invite-link';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import type { Vote } from '@axe/domain/vote/vote';
import { AlarmEventHandlerService } from '@axe/features/alarm/alarm-event-handler.service';
import { AwayNoticeEventHandlerService } from '@axe/features/away-notice/away-notice-event-handler.service';
import { BattleChatEventHandlerService } from '@axe/features/battle-cut-in/battle-chat-event-handler.service';
import { BattleCutInEventHandlerService } from '@axe/features/battle-cut-in/battle-cut-in-event-handler.service';
import { BattleCutInOverlayComponent } from '@axe/features/battle-cut-in/battle-cut-in-overlay/battle-cut-in-overlay.component';
import { BattleCutInStateService } from '@axe/features/battle-cut-in/battle-cut-in-state.service';
import { DefeatMoveEventHandlerService } from '@axe/features/battle-cut-in/defeat-move-event-handler.service';
import { ButtonGuideEventHandlerService } from '@axe/features/button-guide/button-guide-event-handler.service';
import { CardEventHandlerService } from '@axe/features/card/card-event-handler.service';
import { HandDragService } from '@axe/features/card/hand-rail/hand-drag.service';
import { HandDragGhostComponent } from '@axe/features/card/hand-rail/hand-drag-ghost.component';
import { HandRailComponent } from '@axe/features/card/hand-rail/hand-rail.component';
import { CcfoliaRoomImportEventHandlerService } from '@axe/features/ccfolia-room-import/ccfolia-room-import-event-handler.service';
import { PictureEffectChatEventHandlerService } from '@axe/features/character/picture-effect-chat/picture-effect-chat-event-handler.service';
import { ResetUndoEventHandlerService } from '@axe/features/character/reset-undo/reset-undo-event-handler.service';
import { ChatPortraitStageComponent } from '@axe/features/chat/chat-portrait-stage/chat-portrait-stage.component';
import { ChatSettingsEventHandlerService } from '@axe/features/chat/chat-settings-event-handler.service';
import { ChatSoundEventHandlerService } from '@axe/features/chat/chat-sound-event-handler.service';
import { ChatTabReadersEventHandlerService } from '@axe/features/chat/chat-tab-readers-event-handler.service';
import { ChatTickerComponent } from '@axe/features/chat/chat-ticker/chat-ticker.component';
import { StampPackDropEventHandlerService } from '@axe/features/chat/stamp-pack-panel/stamp-pack-drop-event-handler.service';
import { ChohanEventHandlerService } from '@axe/features/chohan/chohan-event-handler.service';
import { ChohanTableShowComponent } from '@axe/features/chohan/chohan-table-show/chohan-table-show.component';
import { DiceChatEventHandlerService } from '@axe/features/dice/dice-chat-event-handler.service';
import { DiceThrowEventHandlerService } from '@axe/features/dice/dice-throw-event-handler.service';
import { SealedDiceEventHandlerService } from '@axe/features/dice/sealed-dice-event-handler.service';
import { DocumentsEventHandlerService } from '@axe/features/documents/documents-event-handler.service';
import { AskBandComponent } from '@axe/features/dungeon-run/ask-band/ask-band.component';
import { DungeonRunEventHandlerService } from '@axe/features/dungeon-run/dungeon-run-event-handler.service';
import { ExploreBandComponent } from '@axe/features/dungeon-run/explore-band/explore-band.component';
import { FightCallComponent } from '@axe/features/dungeon-run/fight-call/fight-call.component';
import { FightPaceBandComponent } from '@axe/features/dungeon-run/fight-pace-band/fight-pace-band.component';
import { RollShowComponent } from '@axe/features/dungeon-run/roll-show/roll-show.component';
import { RunResultComponent } from '@axe/features/dungeon-run/run-result/run-result.component';
import { TurnHandBandComponent } from '@axe/features/dungeon-run/turn-hand-band/turn-hand-band.component';
import { EffectChatEventHandlerService } from '@axe/features/effect/effect-chat-event-handler.service';
import { FeatureGuideEventHandlerService } from '@axe/features/feature-guide/feature-guide-event-handler.service';
import { FeatureSearchComponent } from '@axe/features/feature-guide/feature-search/feature-search.component';
import { AssetRemovalEventHandlerService } from '@axe/features/file/asset-removal-event-handler.service';
import { FilesLoadingEventHandlerService } from '@axe/features/file/files-loading/files-loading-event-handler.service';
import { FilesTooLargeEventHandlerService } from '@axe/features/file/files-too-large/files-too-large-event-handler.service';
import { FirstPersonViewComponent } from '@axe/features/first-person/first-person-view/first-person-view.component';
import { ThirdPersonHudComponent } from '@axe/features/first-person/third-person-hud/third-person-hud.component';
import { GmToolbarComponent } from '@axe/features/gm-tools/gm-toolbar/gm-toolbar.component';
import { GpuNoticeComponent } from '@axe/features/gpu-notice/gpu-notice.component';
import { HotbarBarComponent } from '@axe/features/hotbar/hotbar-bar/hotbar-bar.component';
import { ShortcutSheetComponent } from '@axe/features/keyboard/shortcut-sheet.component';
import { TabletopShortcutEventHandlerService } from '@axe/features/keyboard/tabletop-shortcut-event-handler.service';
import { ExpelEventHandlerService } from '@axe/features/lobby/expel-event-handler.service';
import { InviteJoinComponent } from '@axe/features/lobby/invite-join/invite-join.component';
import { NetworkEventHandlerService } from '@axe/features/lobby/network-event-handler.service';
import { NetworkIndicatorComponent } from '@axe/features/lobby/network-indicator/network-indicator.component';
import { PeerHeartbeatEventHandlerService } from '@axe/features/lobby/peer-heartbeat-event-handler.service';
import { MapImportEventHandlerService } from '@axe/features/map-import/map-import-event-handler.service';
import { BeatLightComponent } from '@axe/features/media/beat-light/beat-light.component';
import { CutInEventHandlerService } from '@axe/features/media/cut-in-event-handler.service';
import { MiniJukeboxComponent } from '@axe/features/media/mini-jukebox/mini-jukebox.component';
import { MixEventHandlerService } from '@axe/features/media/mix-event-handler.service';
import { ModelDropEventHandlerService } from '@axe/features/media/model-library/model-drop-event-handler.service';
import { TurnSoundEventHandlerService } from '@axe/features/media/turn-sound/turn-sound-event-handler.service';
import { FabDrawerComponent } from '@axe/features/menu/fab-drawer/fab-drawer.component';
import { SurfaceSpotlightEventHandlerService } from '@axe/features/menu/surface-spotlight-event-handler.service';
import { ToolbarSceneEventHandlerService } from '@axe/features/menu/toolbar-scene-event-handler.service';
import { MobileShellComponent } from '@axe/features/mobile/mobile-shell/mobile-shell.component';
import { PanelDockMemoryEventHandlerService } from '@axe/features/panels/panel-dock-memory-event-handler.service';
import { RoomPanelService, startPanels } from '@axe/features/panels/room-panel.service';
import { PlToolbarComponent } from '@axe/features/pl-tools/pl-toolbar/pl-toolbar.component';
import { ReplayBoardBannerComponent } from '@axe/features/replay/replay-board-banner/replay-board-banner.component';
import { ReplayEventHandlerService } from '@axe/features/replay/replay-event-handler.service';
import { ReplayIndicatorComponent } from '@axe/features/replay/replay-indicator/replay-indicator.component';
import { ReplayStagingBannerComponent } from '@axe/features/replay/replay-staging-banner/replay-staging-banner.component';
import { RoomArchiveEventHandlerService } from '@axe/features/room-archive/room-archive-event-handler.service';
import { RoomRestoreBannerComponent } from '@axe/features/room-archive/room-restore-banner/room-restore-banner.component';
import { RoomRestoreOfferService } from '@axe/features/room-archive/room-restore-banner/room-restore-offer.service';
import { ScenarioPackEventHandlerService } from '@axe/features/scenario-pack/scenario-pack-event-handler.service';
import { SceneAskEventHandlerService } from '@axe/features/scene/scene-ask-event-handler.service';
import { ShelfEventHandlerService } from '@axe/features/shelf/shelf-event-handler.service';
import { SicboEventHandlerService } from '@axe/features/sicbo/sicbo-event-handler.service';
import { SicboTableShowComponent } from '@axe/features/sicbo/sicbo-table-show/sicbo-table-show.component';
import { StatusAilmentEffectEventHandlerService } from '@axe/features/status-ailment/status-ailment-effect-event-handler.service';
import { StreamingOverlayComponent } from '@axe/features/streaming-overlay/streaming-overlay.component';
import { SwitchApproachEventHandlerService } from '@axe/features/tabletop/board-switch/switch-approach-event-handler.service';
import { SwitchHeardEventHandlerService } from '@axe/features/tabletop/board-switch/switch-heard-event-handler.service';
import { SwitchNoticeComponent } from '@axe/features/tabletop/board-switch/switch-notice.component';
import { SwitchTimerEventHandlerService } from '@axe/features/tabletop/board-switch/switch-timer-event-handler.service';
import { CastPlaceEventHandlerService } from '@axe/features/tabletop/cast-place/cast-place-event-handler.service';
import { FogMemoryEventHandlerService } from '@axe/features/tabletop/fog-of-war/fog-memory-event-handler.service';
import { GameTableComponent } from '@axe/features/tabletop/game-table/game-table.component';
import { GroundBrushBandComponent } from '@axe/features/tabletop/ground-brush-band/ground-brush-band.component';
import { ImageDropEventHandlerService } from '@axe/features/tabletop/image-drop/image-drop-event-handler.service';
import { InterruptPromptComponent } from '@axe/features/tabletop/interrupt-prompt/interrupt-prompt.component';
import { ModelMotionEventHandlerService } from '@axe/features/tabletop/model-motion/model-motion-event-handler.service';
import { MovePlanBandComponent } from '@axe/features/tabletop/move-plan-band/move-plan-band.component';
import { PlaceBandComponent } from '@axe/features/tabletop/place-dock/place-band.component';
import { PlaceDockComponent } from '@axe/features/tabletop/place-dock/place-dock.component';
import { PlaceSheetEventHandlerService } from '@axe/features/tabletop/place-dock/place-sheet-event-handler.service';
import { RulerBandComponent } from '@axe/features/tabletop/ruler/ruler-band.component';
import { MovePlanEventHandlerService } from '@axe/features/tabletop/table-move-range-overlay/move-plan-event-handler.service';
import { TargetBandComponent } from '@axe/features/tabletop/target-band/target-band.component';
import { TargetReleaseEventHandlerService } from '@axe/features/tabletop/target-release/target-release-event-handler.service';
import { TopDownLookEventHandlerService } from '@axe/features/tabletop/top-down-look/top-down-look-event-handler.service';
import { TurnFocusEventHandlerService } from '@axe/features/tabletop/turn-focus/turn-focus-event-handler.service';
import { ViewGatherEventHandlerService } from '@axe/features/tabletop/view-gather/view-gather-event-handler.service';
import { VisualNovelEventHandlerService } from '@axe/features/visual-novel/visual-novel-event-handler.service';
import { VisualNovelOverlayComponent } from '@axe/features/visual-novel/visual-novel-overlay/visual-novel-overlay.component';
import { VoteEventHandlerService } from '@axe/features/vote/vote-event-handler.service';
import { VoteWidgetComponent } from '@axe/features/vote/vote-widget/vote-widget.component';
import { CompassComponent } from '@axe/features/widgets/compass/compass.component';
import { ConnectionQualityComponent } from '@axe/features/widgets/connection-quality/connection-quality.component';
import { DigitalClockComponent } from '@axe/features/widgets/digital-clock/digital-clock.component';
import { GameClockWidgetComponent } from '@axe/features/widgets/game-clock/game-clock-widget.component';
import { ProgressClockWidgetComponent } from '@axe/features/widgets/progress-clock/progress-clock-widget.component';
import { RenderStatsComponent } from '@axe/features/widgets/render-stats/render-stats.component';
import { TurnBarComponent } from '@axe/features/widgets/turn-bar/turn-bar.component';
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
    CompassComponent,
    TurnBarComponent,
    VoteWidgetComponent,
    HotbarBarComponent,
    MobileShellComponent,
    ShortcutSheetComponent,
    RoomRestoreBannerComponent,
    GpuNoticeComponent,
    ReplayStagingBannerComponent,
    ReplayIndicatorComponent,
    ReplayBoardBannerComponent,
    InviteJoinComponent,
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
  /** Whether the page was opened from an invitation, which the join is fetched for only then. */
  protected readonly invited = parseInviteLink(location.hash) !== null;
  protected readonly widgets = inject(WidgetVisibilityService);
  protected readonly progressClocks = inject(ProgressClockService);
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

    // Start every feature's event handler and the application layer's orchestration services.
    // Each one subscribes from its own constructor under @Injectable({ providedIn: 'root' }),
    // so there is nothing to hold onto here — the injection is the point.
    inject(AlarmEventHandlerService);
    inject(ButtonGuideEventHandlerService);
    inject(FeatureGuideEventHandlerService);
    inject(SurfaceSpotlightEventHandlerService);
    inject(ToolbarSceneEventHandlerService);
    inject(PanelDockMemoryEventHandlerService);
    inject(PlaceSheetEventHandlerService);
    inject(TabletopShortcutEventHandlerService);
    inject(DiceChatEventHandlerService);
    inject(DiceThrowEventHandlerService);
    inject(SealedDiceEventHandlerService);
    inject(DiceThrowService);
    inject(ChatSettingsEventHandlerService);
    inject(ChatSoundEventHandlerService);
    inject(ChatTabReadersEventHandlerService);
    inject(AwayNoticeEventHandlerService);
    inject(TurnSoundEventHandlerService);
    inject(TurnFocusEventHandlerService);
    inject(ViewGatherEventHandlerService);
    inject(TargetReleaseEventHandlerService);
    inject(SwitchApproachEventHandlerService);
    inject(SwitchHeardEventHandlerService);
    inject(CastPlaceEventHandlerService);
    inject(DungeonRunEventHandlerService);
    inject(SwitchTimerEventHandlerService);
    inject(TopDownLookEventHandlerService);
    inject(EffectChatEventHandlerService);
    inject(PictureEffectChatEventHandlerService);
    inject(StatusAilmentEffectEventHandlerService);
    inject(ResetUndoEventHandlerService);
    inject(BattleCutInEventHandlerService);
    inject(BattleChatEventHandlerService);
    inject(DefeatMoveEventHandlerService);
    inject(VoteEventHandlerService);
    inject(ChohanEventHandlerService);
    inject(SicboEventHandlerService);
    inject(CardEventHandlerService);
    inject(VisualNovelEventHandlerService);
    inject(CutInEventHandlerService);
    inject(MixEventHandlerService);
    inject(NetworkEventHandlerService);
    inject(ExpelEventHandlerService);
    inject(PeerHeartbeatEventHandlerService);
    inject(RoomArchiveEventHandlerService);
    inject(ReplayEventHandlerService);
    inject(ImageDropEventHandlerService);
    inject(ModelDropEventHandlerService);
    inject(ModelMotionEventHandlerService);
    inject(FilesTooLargeEventHandlerService);
    inject(FilesLoadingEventHandlerService);
    inject(AssetRemovalEventHandlerService);
    inject(MovePlanEventHandlerService);
    inject(CcfoliaRoomImportEventHandlerService);
    inject(StampPackDropEventHandlerService);
    inject(ScenarioPackEventHandlerService);
    inject(MapImportEventHandlerService);
    inject(DocumentsEventHandlerService);
    inject(ShelfEventHandlerService);
    inject(FogMemoryEventHandlerService);
    inject(SceneAskEventHandlerService);
    inject(CutInService);
    inject(AudioAnalysisService);
    inject(SpeechBubbleService);
    inject(ChatFontService);
    inject(GravityService);
    inject(LegacyScratchMaskMigrationService);
    inject(SkinService);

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
      const welcoming = !this.overlayMode.active() && this.featureGuide.takeFirstShowing();
      const compact = this.viewport.isCompact();
      if (welcoming) this.welcome.begin();
      const view = { width: window.innerWidth, height: window.innerHeight };
      const sheetOut = this.menuState.open() && !this.menuState.narrow();
      this.roomPanels.openInTurn(startPanels(view, compact, welcoming, sheetOut));
    });
  }
}
