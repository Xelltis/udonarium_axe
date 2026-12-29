import { Provider } from '@angular/core';
import { PushNoticeService } from '@axe/application/push/push-notice.service';
import { LegacyScratchMaskMigrationService } from '@axe/application/tabletop/legacy-scratch-mask-migration.service';
import {
  BOTTOM_SHEET_FRAME_COMPONENT,
  CARD_STACK_LIST_COMPONENT,
  MODAL_FRAME_COMPONENT,
  PANEL_FRAME_COMPONENT,
} from '@axe/application/ui/overlay-components';
import { SkinService } from '@axe/application/ui/skin.service';
import { STARTED_WITH_SCREEN, type StartedWithScreen } from '@axe/composition/started-with-screen';
import { AlarmEventHandlerService } from '@axe/features/alarm/alarm-event-handler.service';
import { AwayDigestEventHandlerService } from '@axe/features/away-digest/away-digest-event-handler.service';
import { DefeatMoveEventHandlerService } from '@axe/features/battle-cut-in/defeat-move-event-handler.service';
import { ButtonGuideEventHandlerService } from '@axe/features/button-guide/button-guide-event-handler.service';
import { CampaignEventHandlerService } from '@axe/features/campaign/campaign-event-handler.service';
import { CardEventHandlerService } from '@axe/features/card/card-event-handler.service';
import { CardStackListImageComponent } from '@axe/features/card/card-stack-list-img/card-stack-list-img.component';
import { CcfoliaRoomImportEventHandlerService } from '@axe/features/ccfolia-room-import/ccfolia-room-import-event-handler.service';
import { DungeonRunEventHandlerService } from '@axe/features/dungeon-run/dungeon-run-event-handler.service';
import { EffectChatEventHandlerService } from '@axe/features/effect/effect-chat-event-handler.service';
import { AssetRemovalEventHandlerService } from '@axe/features/file/asset-removal-event-handler.service';
import { FilesTooLargeEventHandlerService } from '@axe/features/file/files-too-large/files-too-large-event-handler.service';
import { HandheldEventHandlerService } from '@axe/features/handheld/handheld-event-handler.service';
import { HandoutEventHandlerService } from '@axe/features/handout/handout-event-handler.service';
import { PeerHeartbeatEventHandlerService } from '@axe/features/lobby/peer-heartbeat-event-handler.service';
import { CutInEventHandlerService } from '@axe/features/media/cut-in-event-handler.service';
import { MixEventHandlerService } from '@axe/features/media/mix-event-handler.service';
import { PanelDockMemoryEventHandlerService } from '@axe/features/panels/panel-dock-memory-event-handler.service';
import { SafetyLinesEventHandlerService } from '@axe/features/safety/safety-lines-event-handler.service';
import { SwitchApproachEventHandlerService } from '@axe/features/tabletop/board-switch/switch-approach-event-handler.service';
import { SwitchHeardEventHandlerService } from '@axe/features/tabletop/board-switch/switch-heard-event-handler.service';
import { FogMemoryEventHandlerService } from '@axe/features/tabletop/fog-of-war/fog-memory-event-handler.service';
import { ImageDropEventHandlerService } from '@axe/features/tabletop/image-drop/image-drop-event-handler.service';
import { MovePlanEventHandlerService } from '@axe/features/tabletop/table-move-range-overlay/move-plan-event-handler.service';
import { BottomSheetComponent } from '@axe/ui/components/bottom-sheet/bottom-sheet.component';
import { ModalComponent } from '@axe/ui/components/modal/modal.component';
import { UIPanelComponent } from '@axe/ui/components/ui-panel/ui-panel.component';

/**
 * The part of what starts with the screen that is fetched with this file. What needs little that other
 * screens fetched later need as well belongs here: the build puts whatever two files share in a file of
 * its own, and each is one more to wait for. The rest is in `started-in-main.ts`.
 */
export const STARTED_BESIDE_MAIN = {
  alarm: AlarmEventHandlerService,
  awayDigest: AwayDigestEventHandlerService,
  pushNotice: PushNoticeService,
  buttonGuide: ButtonGuideEventHandlerService,
  panelDockMemory: PanelDockMemoryEventHandlerService,
  switchApproach: SwitchApproachEventHandlerService,
  switchHeard: SwitchHeardEventHandlerService,
  dungeonRun: DungeonRunEventHandlerService,
  effectChat: EffectChatEventHandlerService,
  defeatMove: DefeatMoveEventHandlerService,
  card: CardEventHandlerService,
  campaign: CampaignEventHandlerService,
  cutIn: CutInEventHandlerService,
  mix: MixEventHandlerService,
  peerHeartbeat: PeerHeartbeatEventHandlerService,
  imageDrop: ImageDropEventHandlerService,
  filesTooLarge: FilesTooLargeEventHandlerService,
  assetRemoval: AssetRemovalEventHandlerService,
  movePlan: MovePlanEventHandlerService,
  ccfoliaRoomImport: CcfoliaRoomImportEventHandlerService,
  fogMemory: FogMemoryEventHandlerService,
  handout: HandoutEventHandlerService,
  safetyLines: SafetyLinesEventHandlerService,
  handheld: HandheldEventHandlerService,
  legacyScratchMaskMigrationService: LegacyScratchMaskMigrationService,
  skinService: SkinService,
} satisfies StartedWithScreen;

/**
 * What the app is started with that is fetched in a file of its own beside the first: some of what
 * listens for what happens, and the frames panels, dialogues and sheets are shown in. The first table is
 * drawn without any of it, but nothing may happen before it is there, so the app starts once both files
 * have come, and the loading screen stands meanwhile (see `main.ts`).
 */
export const BESIDE_MAIN_PROVIDERS: Provider[] = [
  { provide: STARTED_WITH_SCREEN, useValue: STARTED_BESIDE_MAIN, multi: true },
  { provide: PANEL_FRAME_COMPONENT, useValue: UIPanelComponent },
  { provide: CARD_STACK_LIST_COMPONENT, useValue: CardStackListImageComponent },
  { provide: MODAL_FRAME_COMPONENT, useValue: ModalComponent },
  { provide: BOTTOM_SHEET_FRAME_COMPONENT, useValue: BottomSheetComponent },
];
