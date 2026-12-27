import { ChatFontService } from '@axe/application/chat/chat-font.service';
import { SpeechBubbleService } from '@axe/application/chat/speech-bubble.service';
import { DiceThrowService } from '@axe/application/dice/dice-throw.service';
import { AudioAnalysisService } from '@axe/application/media/audio-analysis.service';
import { CutInService } from '@axe/application/media/cut-in.service';
import { GravityService } from '@axe/application/tabletop/gravity.service';
import type { StartedWithScreen } from '@axe/composition/started-with-screen';
import { AwayNoticeEventHandlerService } from '@axe/features/away-notice/away-notice-event-handler.service';
import { BattleChatEventHandlerService } from '@axe/features/battle-cut-in/battle-chat-event-handler.service';
import { BattleCutInEventHandlerService } from '@axe/features/battle-cut-in/battle-cut-in-event-handler.service';
import { PictureEffectChatEventHandlerService } from '@axe/features/character/picture-effect-chat/picture-effect-chat-event-handler.service';
import { ResetUndoEventHandlerService } from '@axe/features/character/reset-undo/reset-undo-event-handler.service';
import { ChatSettingsEventHandlerService } from '@axe/features/chat/chat-settings-event-handler.service';
import { ChatSoundEventHandlerService } from '@axe/features/chat/chat-sound-event-handler.service';
import { ChatTabReadersEventHandlerService } from '@axe/features/chat/chat-tab-readers-event-handler.service';
import { StampPackDropEventHandlerService } from '@axe/features/chat/stamp-pack-panel/stamp-pack-drop-event-handler.service';
import { ChohanEventHandlerService } from '@axe/features/chohan/chohan-event-handler.service';
import { DiceChatEventHandlerService } from '@axe/features/dice/dice-chat-event-handler.service';
import { DiceThrowEventHandlerService } from '@axe/features/dice/dice-throw-event-handler.service';
import { SealedDiceEventHandlerService } from '@axe/features/dice/sealed-dice-event-handler.service';
import { DocumentsEventHandlerService } from '@axe/features/documents/documents-event-handler.service';
import { FeatureGuideEventHandlerService } from '@axe/features/feature-guide/feature-guide-event-handler.service';
import { FilesLoadingEventHandlerService } from '@axe/features/file/files-loading/files-loading-event-handler.service';
import { TabletopShortcutEventHandlerService } from '@axe/features/keyboard/tabletop-shortcut-event-handler.service';
import { ExpelEventHandlerService } from '@axe/features/lobby/expel-event-handler.service';
import { NetworkEventHandlerService } from '@axe/features/lobby/network-event-handler.service';
import { MapImportEventHandlerService } from '@axe/features/map-import/map-import-event-handler.service';
import { ModelDropEventHandlerService } from '@axe/features/media/model-library/model-drop-event-handler.service';
import { TurnSoundEventHandlerService } from '@axe/features/media/turn-sound/turn-sound-event-handler.service';
import { SurfaceSpotlightEventHandlerService } from '@axe/features/menu/surface-spotlight-event-handler.service';
import { ToolbarSceneEventHandlerService } from '@axe/features/menu/toolbar-scene-event-handler.service';
import { ReplayEventHandlerService } from '@axe/features/replay/replay-event-handler.service';
import { RoomArchiveEventHandlerService } from '@axe/features/room-archive/room-archive-event-handler.service';
import { ScenarioPackEventHandlerService } from '@axe/features/scenario-pack/scenario-pack-event-handler.service';
import { SceneAskEventHandlerService } from '@axe/features/scene/scene-ask-event-handler.service';
import { ShelfEventHandlerService } from '@axe/features/shelf/shelf-event-handler.service';
import { SicboEventHandlerService } from '@axe/features/sicbo/sicbo-event-handler.service';
import { StatusAilmentEffectEventHandlerService } from '@axe/features/status-ailment/status-ailment-effect-event-handler.service';
import { SwitchTimerEventHandlerService } from '@axe/features/tabletop/board-switch/switch-timer-event-handler.service';
import { CastPlaceEventHandlerService } from '@axe/features/tabletop/cast-place/cast-place-event-handler.service';
import { ModelMotionEventHandlerService } from '@axe/features/tabletop/model-motion/model-motion-event-handler.service';
import { PlaceSheetEventHandlerService } from '@axe/features/tabletop/place-dock/place-sheet-event-handler.service';
import { TargetReleaseEventHandlerService } from '@axe/features/tabletop/target-release/target-release-event-handler.service';
import { TopDownLookEventHandlerService } from '@axe/features/tabletop/top-down-look/top-down-look-event-handler.service';
import { TurnFocusEventHandlerService } from '@axe/features/tabletop/turn-focus/turn-focus-event-handler.service';
import { ViewGatherEventHandlerService } from '@axe/features/tabletop/view-gather/view-gather-event-handler.service';
import { VisualNovelEventHandlerService } from '@axe/features/visual-novel/visual-novel-event-handler.service';
import { VoteEventHandlerService } from '@axe/features/vote/vote-event-handler.service';

/** The part of what starts with the screen that is fetched with the first file; the rest is in `beside-main.ts`. */
export const STARTED_IN_MAIN = {
  featureGuide: FeatureGuideEventHandlerService,
  surfaceSpotlight: SurfaceSpotlightEventHandlerService,
  toolbarScene: ToolbarSceneEventHandlerService,
  placeSheet: PlaceSheetEventHandlerService,
  tabletopShortcut: TabletopShortcutEventHandlerService,
  diceChat: DiceChatEventHandlerService,
  diceThrow: DiceThrowEventHandlerService,
  sealedDice: SealedDiceEventHandlerService,
  diceThrowService: DiceThrowService,
  chatSettings: ChatSettingsEventHandlerService,
  chatSound: ChatSoundEventHandlerService,
  chatTabReaders: ChatTabReadersEventHandlerService,
  awayNotice: AwayNoticeEventHandlerService,
  turnSound: TurnSoundEventHandlerService,
  turnFocus: TurnFocusEventHandlerService,
  viewGather: ViewGatherEventHandlerService,
  targetRelease: TargetReleaseEventHandlerService,
  castPlace: CastPlaceEventHandlerService,
  switchTimer: SwitchTimerEventHandlerService,
  topDownLook: TopDownLookEventHandlerService,
  pictureEffectChat: PictureEffectChatEventHandlerService,
  statusAilmentEffect: StatusAilmentEffectEventHandlerService,
  resetUndo: ResetUndoEventHandlerService,
  battleCutIn: BattleCutInEventHandlerService,
  battleChat: BattleChatEventHandlerService,
  vote: VoteEventHandlerService,
  chohan: ChohanEventHandlerService,
  sicbo: SicboEventHandlerService,
  visualNovel: VisualNovelEventHandlerService,
  network: NetworkEventHandlerService,
  expel: ExpelEventHandlerService,
  roomArchive: RoomArchiveEventHandlerService,
  replay: ReplayEventHandlerService,
  modelDrop: ModelDropEventHandlerService,
  modelMotion: ModelMotionEventHandlerService,
  filesLoading: FilesLoadingEventHandlerService,
  stampPackDrop: StampPackDropEventHandlerService,
  scenarioPack: ScenarioPackEventHandlerService,
  mapImport: MapImportEventHandlerService,
  documents: DocumentsEventHandlerService,
  shelf: ShelfEventHandlerService,
  sceneAsk: SceneAskEventHandlerService,
  cutInService: CutInService,
  audioAnalysisService: AudioAnalysisService,
  speechBubbleService: SpeechBubbleService,
  chatFontService: ChatFontService,
  gravityService: GravityService,
} satisfies StartedWithScreen;
