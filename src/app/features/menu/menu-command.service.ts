import { computed, inject, Injectable } from '@angular/core';
import { HandRailService } from '@axe/application/card/hand-rail.service';
import { RoomFilesService } from '@axe/application/file/room-files.service';
import { StartRoomService } from '@axe/application/file/start-room.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { MinigameViewService } from '@axe/application/minigame/minigame-view.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ProgressClockService } from '@axe/application/progress-clock/progress-clock.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { GroundBrushService } from '@axe/application/tabletop/ground-brush.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { SeatViewService } from '@axe/application/tabletop/seat-view.service';
import { Table3dQualityService } from '@axe/application/tabletop/table-3d-quality.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { BuffViewPreferenceService } from '@axe/application/ui/buff-view-preference.service';
import { ButtonGuideService } from '@axe/application/ui/button-guide.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { DenseLayoutService } from '@axe/application/ui/dense-layout.service';
import { DockingChoiceService } from '@axe/application/ui/docking-choice.service';
import { InstallAppService } from '@axe/application/ui/install-app.service';
import { MenuRecentService } from '@axe/application/ui/menu-recent.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { MotionService, MotionSetting } from '@axe/application/ui/motion.service';
import { NpcBarService } from '@axe/application/ui/npc-bar.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { RenderLiteService, RenderLiteSetting } from '@axe/application/ui/render-lite.service';
import { Theme, ThemeService } from '@axe/application/ui/theme.service';
import { ToolbarSceneService } from '@axe/application/ui/toolbar-scene.service';
import { TurnFocusPreferenceService, TurnFocusSetting } from '@axe/application/ui/turn-focus-preference.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { VisualNovelModeService } from '@axe/application/ui/visual-novel-mode.service';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { type WordSize, WordSizeService } from '@axe/application/ui/word-size.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { BUFF_ICON_SCALE_LABEL_KEYS } from '@axe/domain/character/buff-icon-scale';
import { BUFF_VIEW_LABEL_KEYS, type BuffViewMode } from '@axe/domain/character/buff-view-mode';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { findOrphanedOwnership } from '@axe/domain/tabletop/ownership';
import {
  isMenuCommandOffered,
  MenuActName,
  MenuCommand,
  menuCommandOf,
  MenuCustomName,
  MenuCycleName,
  MenuMark,
  menuMarkOf,
  MenuSeat,
  MenuToggleName,
  SMALL_SCREEN_ABSENT,
} from '@axe/domain/ui/menu-command';
import { isMenuGroup, MenuLayout, MenuNode } from '@axe/domain/ui/menu-layout';
import { roomPanelNamed } from '@axe/domain/ui/room-panel';
import { seatViewIcon } from '@axe/domain/ui/seat-view-icon';
import { type PanelPressWay, RoomPanelService } from '@axe/features/panels/room-panel.service';
import type { Table3dQualitySetting } from '@axe/infrastructure/table-3d/table-3d-quality';

const THEME_ICONS: Readonly<Record<Theme, string>> = {
  auto: 'brightness_auto',
  dark: 'dark_mode',
  light: 'light_mode',
};
const MOTION_ICONS: Readonly<Record<MotionSetting, string>> = {
  auto: 'motion_photos_auto',
  on: 'motion_photos_on',
  off: 'motion_photos_off',
};
const TURN_FOCUS_ICONS: Readonly<Record<TurnFocusSetting, string>> = {
  all: 'center_focus_strong',
  own: 'person_pin_circle',
  none: 'location_disabled',
};
const WORD_SIZE_ICONS: Readonly<Record<WordSize, string>> = {
  small: 'text_decrease',
  standard: 'format_size',
  large: 'text_increase',
  extraLarge: 'text_increase',
};
const RENDER_LITE_ICONS: Readonly<Record<RenderLiteSetting, string>> = {
  auto: 'blur_circular',
  on: 'blur_off',
  off: 'blur_on',
};
const TABLE_QUALITY_ICONS: Readonly<Record<Table3dQualitySetting, string>> = {
  auto: 'hdr_auto',
  high: 'high_quality',
  standard: 'hd',
  light: 'sd',
};
const BUFF_VIEW_ICONS: Readonly<Record<BuffViewMode, string>> = {
  icon: 'bubble_chart',
  detail: 'format_list_bulleted',
  count: 'tag',
};

/** How a press turned out. Anything but `done` means nothing happened. */
export type MenuRunResult = 'done' | 'notOffered' | 'unavailable' | 'noHost' | 'drawsItself';

/** One entry of a menu as it is to be drawn just now. */
export interface MenuEntryView {
  id: string;
  command: MenuCommand;
  testId: string;
  icon: string;
  /** The translation key of its name, which a switch changes as it is switched. */
  labelKey: string;
  /** What somebody called it, which is written instead of the key when it is there. */
  label: string | null;
  /** Written in front of the name with a colon, where the name alone would not say what it is. */
  prefixKey: string | null;
  /** Written in place of the mark, for the language. */
  text: string | null;
  lit: boolean | null;
  /** How the button shows what pressing it leaves standing, the same on every menu (see `MenuMark`). */
  mark: MenuMark;
  /** Whether what the mark stands for stands now: the panel it opens, the switch on, the tool in hand. */
  markOn: boolean;
  /** Whether it is drawn faintly, which a switch over the table is while it stands off. */
  dim: boolean;
  disabled: boolean;
  /** What it draws instead of a button, where it draws its own thing. */
  custom: MenuCustomName | null;
  /** Whether something waits behind it for this reader, which a dot in its corner marks (see `noticeOf`). */
  notice: boolean;
}

/** One small menu of a menu, with whatever of it this seat is offered. */
export interface MenuGroupView {
  id: string;
  /** What the tests reach its button by. */
  testId: string;
  /** What the tests reach the menu it opens by. */
  menuTestId: string;
  icon: string;
  labelKey: string;
  /** What somebody called it, which is written instead of the key when it is there. */
  label: string | null;
  entries: readonly MenuEntryView[];
  /** Whether anything in it waits for this reader, so that the dot shows on the closed menu too. */
  notice: boolean;
}

export type MenuNodeView = MenuEntryView | MenuGroupView;

/** Whether the node drawn is a small menu rather than a single press. */
export function isMenuGroupView(node: MenuNodeView): node is MenuGroupView {
  return Array.isArray((node as MenuGroupView).entries);
}

/** Which way a command steps through what was done on the table, or null for any other command. */
function historyStepOf({ action }: MenuCommand): 'undo' | 'redo' | null {
  return action.kind === 'act' && (action.act === 'undo' || action.act === 'redo') ? action.act : null;
}

@Injectable({ providedIn: 'root' })
export class MenuCommandService {
  private readonly roomPanels = inject(RoomPanelService);
  private readonly minigameView = inject(MinigameViewService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly tabletop = inject(TabletopService);
  private readonly turnOrder = inject(TurnOrderService);
  private readonly history = inject(TableHistoryService);
  private readonly confirm = inject(ConfirmService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly t = inject(TRANSLATE_FN);

  private readonly visualNovel = inject(VisualNovelModeService);
  private readonly handRail = inject(HandRailService);
  private readonly npcBar = inject(NpcBarService);
  private readonly overlay = inject(PieceOverlayPreferenceService);
  private readonly toolbarScenes = inject(ToolbarSceneService);
  private readonly recent = inject(MenuRecentService);
  private readonly widgets = inject(WidgetVisibilityService);
  private readonly progressClocks = inject(ProgressClockService);
  private readonly buttonGuide = inject(ButtonGuideService);
  private readonly firstPerson = inject(FirstPersonService);
  private readonly startRoom = inject(StartRoomService);
  private readonly installApp = inject(InstallAppService);
  private readonly modals = inject(ModalService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly pointer = inject(PointerDeviceService);

  private readonly theme = inject(ThemeService);
  private readonly motion = inject(MotionService);
  private readonly turnFocus = inject(TurnFocusPreferenceService);
  private readonly renderLite = inject(RenderLiteService);
  private readonly wordSize = inject(WordSizeService);
  private readonly tableQuality = inject(Table3dQualityService);
  private readonly language = inject(LanguageService);
  private readonly buffView = inject(BuffViewPreferenceService);
  private readonly mobile = inject(MobileLayoutService);
  private readonly viewport = inject(ViewportService);
  private readonly groundBrush = inject(GroundBrushService);
  private readonly ruler = inject(RulerService);
  private readonly seatView = inject(SeatViewService);
  private readonly dense = inject(DenseLayoutService);
  private readonly docking = inject(DockingChoiceService);

  private readonly roomFiles = inject(RoomFilesService);
  private filePicker: (() => void) | null = null;

  /**
   * The screen hands over its file picker, an element of the page, while it draws one, and is handed
   * back the way to take it away again. Taking one away leaves in place a picker handed over since:
   * the desktop screen and the small-screen one each have their own, and as one gives way to the
   * other, the one leaving may take its picker back after the one arriving has handed its own over.
   */
  registerFilePicker(open: () => void): () => void {
    this.filePicker = open;
    return () => {
      if (this.filePicker === open) this.filePicker = null;
    };
  }

  /**
   * An arrangement as it is to be drawn just now.
   *
   * An entry naming a command this version has never heard of is left out, and so is one this seat
   * is not offered or that would mean nothing here; a small menu left with nothing in it goes with
   * them, since an empty menu is only a button that opens onto nothing.
   */
  viewOf(layout: MenuLayout): MenuNodeView[] {
    const views: MenuNodeView[] = [];
    for (const node of layout.nodes) {
      if (isMenuGroup(node)) {
        const entries = node.items
          .map((item) => this.entryView(item))
          .filter((entry): entry is MenuEntryView => entry !== null);
        if (entries.length < 1) continue;
        views.push({
          id: node.id,
          testId: node.testId ?? `fab-entry-${node.id}`,
          menuTestId: node.menuTestId ?? `fab-submenu-${node.id}`,
          icon: node.icon,
          labelKey: node.labelKey ?? '',
          label: node.label ?? null,
          entries,
          notice: entries.some((entry) => entry.notice),
        });
        continue;
      }
      const entry = this.entryView(node);
      if (entry) views.push(entry);
    }
    return views;
  }

  /**
   * The entries of an arrangement, whatever level each one sits at.
   *
   * A bar of buttons has nowhere to open a small menu on, so one that turns up in its arrangement
   * — carried in from a file, or made before a version said it could not — gives up what it holds
   * to the bar rather than taking it out of reach along with itself.
   */
  entriesOf(layout: MenuLayout): MenuEntryView[] {
    return this.viewOf(layout).flatMap((node) => (isMenuGroupView(node) ? node.entries : [node]));
  }

  private entryView(node: MenuNode): MenuEntryView | null {
    if (isMenuGroup(node)) return null;
    const command = menuCommandOf(node.command);
    if (!command) return null;
    if (!this.offers(command) || !this.isAvailable(command)) return null;
    return {
      id: node.id,
      command,
      testId: command.testId ?? `fab-entry-${command.key}`,
      icon: node.icon ?? this.iconOf(command),
      labelKey: this.labelKeyOf(command),
      label: node.label ?? null,
      prefixKey: node.label ? null : this.prefixKeyOf(command),
      text: this.textOf(command),
      lit: this.litOf(command),
      mark: menuMarkOf(command),
      markOn: this.markOnOf(command),
      dim: command.dims === true && this.litOf(command) === false,
      disabled: this.disabledOf(command),
      custom: command.action.kind === 'custom' ? command.action.custom : null,
      notice: this.noticeOf(command),
    };
  }

  /** What is written in front of a name that would not say what it is on its own. */
  private prefixKeyOf(command: MenuCommand): string | null {
    const action = command.action;
    if (action.kind === 'cycle' && action.cycle === 'buffView') return 'feature.plTools.buffView';
    if (action.kind === 'cycle' && action.cycle === 'buffIconSize') return 'feature.plTools.buffIconSize';
    if (action.kind === 'act' && (action.act === 'turnNext' || action.act === 'turnPrev'))
      return 'feature.turnOrder.title';
    return null;
  }

  /** This seat's role, which settles what the menus offer it. */
  readonly role = computed<PeerRole>(() => {
    this.objectChange.trackMyCursor();
    return PeerCursor.myRole;
  });

  /** This seat as the menus read it, which settles what they offer it along with what the room lets it do. */
  readonly seat = computed<MenuSeat>(() => this.rolePermission.menuSeat());

  /** Whether this seat is offered the command at all. */
  offers(command: MenuCommand): boolean {
    return isMenuCommandOffered(command, this.seat());
  }

  /**
   * Whether the command is worth drawing now.
   *
   * The switch to the small-screen layout answers no on a screen wide enough for the desktop one,
   * or on a screen already using it. The guide to the buttons answers no on the small-screen layout,
   * which has neither the drawer nor the toolbars it writes on. A chat tool is pressed on a line said
   * in chat and does nothing on a menu, so one carried into a menu's arrangement is not drawn there.
   */
  isAvailable(command: MenuCommand): boolean {
    if (command.action.kind === 'chatTool') return false;
    if (command.action.kind === 'act' && command.action.act === 'useMobileLayout') {
      return this.viewport.isCompact() && this.mobile.prefersDesktop();
    }
    if (command.action.kind === 'act' && command.action.act === 'buttonGuide') return !this.mobile.isActive();
    if (command.action.kind === 'act' && command.action.act === 'installApp') return this.installApp.way() !== null;
    if (SMALL_SCREEN_ABSENT.has(command.key)) return !this.mobile.isActive();
    return true;
  }

  /** The mark the command wears now, which for a setting is the choice it stands at. */
  iconOf(command: MenuCommand): string {
    const action = command.action;
    if (action.kind === 'panel' && action.panel === 'tabletopDisplay') return seatViewIcon(this.seatView.seen());
    if (action.kind === 'cycle') {
      switch (action.cycle) {
        case 'theme':
          return THEME_ICONS[this.theme.theme()];
        case 'wordSize':
          return WORD_SIZE_ICONS[this.wordSize.setting()];
        case 'motion':
          return MOTION_ICONS[this.motion.setting()];
        case 'turnFocus':
          return TURN_FOCUS_ICONS[this.turnFocus.setting()];
        case 'renderLite':
          return RENDER_LITE_ICONS[this.renderLite.setting()];
        case 'tableQuality':
          return TABLE_QUALITY_ICONS[this.tableQuality.setting()];
        case 'buffView':
          return BUFF_VIEW_ICONS[this.buffView.mode()];
        case 'buffIconSize':
        case 'language':
          return command.icon;
      }
    }
    if (action.kind === 'toggle') {
      switch (action.toggle) {
        case 'darkness':
          return this.darknessEnabled() ? 'bedtime' : 'bedtime_off';
        case 'groundBrush':
          return 'landscape';
        case 'fog':
          return this.fogEnabled() ? 'foggy' : 'filter_drama';
        case 'nameLabels':
          return this.overlay.names() ? 'label' : 'label_off';
        case 'buffs':
          return this.overlay.buffs() ? 'auto_fix_high' : 'auto_fix_off';
        case 'speechBubbles':
          return this.overlay.speech() ? 'chat_bubble' : 'speaker_notes_off';
        case 'switchMarks':
          return this.overlay.switchMarks() ? 'touch_app' : 'do_not_touch';
        case 'faintConcealed':
          return this.overlay.faintConcealed() ? 'visibility' : 'visibility_off';
        case 'denseLayout':
          return this.dense.chosen() ? 'density_small' : 'density_medium';
        case 'docking':
          return this.docking.chosen() ? 'view_sidebar' : 'web_asset_off';
        default:
          return command.icon;
      }
    }
    return command.icon;
  }

  /** What the command is called now, which for a switch says which way it stands. */
  labelKeyOf(command: MenuCommand): string {
    const action = command.action;
    if (action.kind === 'cycle') {
      switch (action.cycle) {
        case 'theme':
          return `common.theme.${this.theme.theme()}`;
        case 'wordSize':
          return `common.wordSize.${this.wordSize.setting()}`;
        case 'motion':
          return `common.motion.${this.motion.setting()}`;
        case 'turnFocus':
          return `feature.turnFocus.${this.turnFocus.setting()}`;
        case 'renderLite':
          return `common.renderLite.${this.renderLite.setting()}`;
        case 'tableQuality':
          return `common.tableQuality.${this.tableQuality.setting()}`;
        case 'buffView':
          return BUFF_VIEW_LABEL_KEYS[this.buffView.mode()];
        case 'buffIconSize':
          return BUFF_ICON_SCALE_LABEL_KEYS[this.buffView.iconScale()];
        case 'language':
          return command.labelKey;
      }
    }
    if (action.kind === 'act' && action.act === 'firstPersonView') return this.firstPersonLabelKey();
    if (action.kind === 'toggle') {
      switch (action.toggle) {
        case 'darkness':
          return this.darknessEnabled() ? 'app.fab.darknessOn' : 'app.fab.darknessOff';
        case 'groundBrush':
          return 'app.fab.groundBrush';
        case 'fog':
          return this.fogEnabled() ? 'app.fab.fogOn' : 'app.fab.fogOff';
        case 'nameLabels':
          return this.overlay.names() ? 'app.fab.namesShown' : 'app.fab.namesHidden';
        case 'resourceBars':
          return this.overlay.resourceBars() ? 'app.fab.resourceBarsShown' : 'app.fab.resourceBarsHidden';
        case 'buffs':
          return this.overlay.buffs() ? 'app.fab.buffsShown' : 'app.fab.buffsHidden';
        case 'speechBubbles':
          return this.overlay.speech() ? 'app.fab.speechShown' : 'app.fab.speechHidden';
        case 'pieceActions':
          return this.overlay.actions() ? 'app.fab.pieceActionsShown' : 'app.fab.pieceActionsHidden';
        case 'switchMarks':
          return this.overlay.switchMarks() ? 'app.fab.switchMarksShown' : 'app.fab.switchMarksHidden';
        case 'faintConcealed':
          return this.overlay.faintConcealed() ? 'app.fab.faintConcealedShown' : 'app.fab.faintConcealedHidden';
        case 'toolbarFollowsTurn':
          return this.toolbarScenes.follows() ? 'app.fab.sceneFollowsOn' : 'app.fab.sceneFollowsOff';
        case 'viewGather':
          return this.turnFocus.followsGathering() ? 'feature.turnFocus.gatherOn' : 'feature.turnFocus.gatherOff';
        case 'denseLayout':
          return this.dense.chosen() ? 'app.fab.denseOn' : 'app.fab.denseOff';
        case 'docking':
          return this.docking.chosen() ? 'app.fab.dockingOn' : 'app.fab.dockingOff';
        default:
          return command.labelKey;
      }
    }
    return command.labelKey;
  }

  /**
   * What an entry is told by, on every menu: a name somebody gave it, or the command's own with a
   * word in front where the name alone would not say what it is, and a tool in hand said to be in use
   * after it (see `MenuMark`). The steps back and forward through what was done say what the next one
   * would take back or make again.
   */
  entryLabel(entry: MenuEntryView): string {
    const step = historyStepOf(entry.command);
    const what = step && this.history[step === 'undo' ? 'nextUndo' : 'nextRedo']();
    if (what) return this.t(`feature.history.${step}What`, { what });
    const name = entry.label ?? this.t(entry.labelKey);
    return this.saidInUse(!entry.label && entry.prefixKey ? `${this.t(entry.prefixKey)}: ${name}` : name, entry);
  }

  /**
   * A name a command is told by somewhere it is not an entry of a menu, as a slot of the hotbar,
   * with a tool in hand said to be in use after it as the menus say it (see `entryLabel`).
   */
  markedLabel(command: MenuCommand, label: string): string {
    return this.saidInUse(label, { mark: menuMarkOf(command), markOn: this.markOnOf(command) });
  }

  /** A name with a tool its mark stands for said to be in use after it, while it is in hand. */
  private saidInUse(label: string, { mark, markOn }: Pick<MenuEntryView, 'mark' | 'markOn'>): string {
    return mark === 'tool' && markOn ? this.t('common.menuMark.inUseLabel', { label }) : label;
  }

  /** What is written in place of a mark, for the language, which has none. */
  textOf(command: MenuCommand): string | null {
    const action = command.action;
    if (action.kind === 'cycle' && action.cycle === 'language') return this.language.mark();
    return null;
  }

  /**
   * Whether what the button of a command marks stands now (see `MenuMark`): a panel it opens standing
   * by its name, a switch on or a tool in hand. A command that draws its own button tells its own.
   */
  markOnOf(command: MenuCommand): boolean {
    const action = command.action;
    if (action.kind === 'panel') return this.roomPanels.isStanding(action.panel);
    return this.litOf(command) === true;
  }

  /**
   * Whether something waits behind a command for this reader: a round open at one of the minigames
   * that they may bet on and have not, while the minigames panel is not open; at the game a command
   * opens the panel on, where it opens on one. Nothing is put over the table for it.
   */
  noticeOf(command: MenuCommand): boolean {
    const action = command.action;
    if (action.kind !== 'panel') return false;
    const asked = roomPanelNamed(action.panel);
    if (asked.panel !== 'minigames' || this.roomPanels.isStanding('minigames')) return false;
    return asked.part ? this.minigameView.awaitsBet(asked.part) : this.minigameView.anyAwaitsBet();
  }

  /** Whether a switch stands on, or null for what has no off. */
  litOf(command: MenuCommand): boolean | null {
    const action = command.action;
    if (action.kind === 'act' && action.act === 'firstPersonView') return this.firstPerson.showing();
    if (action.kind !== 'toggle') return null;
    switch (action.toggle) {
      case 'visualNovel':
        return this.visualNovel.active();
      case 'handRail':
        return this.handRail.isOpen();
      case 'darkness':
        return this.darknessEnabled();
      case 'groundBrush':
        return this.groundBrush.active();
      case 'ruler':
        return this.ruler.inHand();
      case 'fog':
        return this.fogEnabled();
      case 'nameLabels':
        return this.overlay.names();
      case 'resourceBars':
        return this.overlay.resourceBars();
      case 'buffs':
        return this.overlay.buffs();
      case 'speechBubbles':
        return this.overlay.speech();
      case 'pieceActions':
        return this.overlay.actions();
      case 'switchMarks':
        return this.overlay.switchMarks();
      case 'faintConcealed':
        return this.overlay.faintConcealed();
      case 'toolbarFollowsTurn':
        return this.toolbarScenes.follows();
      case 'viewGather':
        return this.turnFocus.followsGathering();
      case 'npcBar':
        return this.npcBar.isOpen();
      case 'topDownNorthUp':
        return this.seatView.look().northUp;
      case 'topDownBare':
        return this.seatView.look().bare;
      case 'topDownLabelsBelow':
        return this.seatView.look().labelsBelow;
      case 'denseLayout':
        return this.dense.chosen();
      case 'docking':
        return this.docking.chosen();
      case 'widgetPlToolbar':
        return this.widgets.plToolbar();
      case 'widgetGmToolbar':
        return this.widgets.gmToolbar();
      case 'widgetClock':
        return this.widgets.clock();
      case 'widgetGameClock':
        return this.widgets.gameClock();
      case 'widgetCompass':
        return this.widgets.compass();
      case 'widgetRecording':
        return this.widgets.recording();
      case 'widgetConnectionQuality':
        return this.widgets.connectionQuality();
      case 'widgetMiniPlayer':
        return this.widgets.miniPlayer();
      case 'widgetHotbar':
        return this.widgets.hotbar();
      case 'widgetSeatView':
        return this.widgets.seatView();
      case 'widgetPlaceDock':
        return this.widgets.placeDock();
      case 'widgetTurnBar':
        return this.widgets.turnBar();
      case 'widgetProgressClocks':
        return this.progressClocks.isShown();
    }
  }

  /**
   * Whether the command opens a panel that may stand several at a time, so that it can be asked to
   * open one more (see `run`); not one that opens one more at every press already.
   */
  opensAnother(command: MenuCommand): boolean {
    if (command.action.kind !== 'panel') return false;
    const panel = command.action.panel;
    return this.roomPanels.mayOpenAnother(panel) && !this.roomPanels.opensAnotherAtPress(panel);
  }

  /** Whether the command cannot be pressed just now. */
  disabledOf(command: MenuCommand): boolean {
    const action = command.action;
    if (action.kind !== 'act') return false;
    if (action.act === 'save') return this.roomFiles.isSaving();
    if (action.act === 'zipLoad' || action.act === 'importCharacter') return !this.canEditTabletop();
    if (action.act === 'startRoomForget') return !this.startRoom.isKept();
    if (action.act === 'undo') return !this.canEditTabletop() || this.history.nextUndo() === null;
    if (action.act === 'redo') return !this.canEditTabletop() || this.history.nextRedo() === null;
    if (action.act === 'firstPersonView') {
      return this.firstPerson.forced() || (!this.firstPerson.showing() && this.firstPerson.seats().length < 1);
    }
    return false;
  }

  /**
   * What the first-person entry is called: its own name while the view is taken up, the tool's mark
   * saying it is in use, and otherwise by whether there is a piece to take a view from.
   */
  private firstPersonLabelKey(): string {
    if (this.firstPerson.forced()) return 'app.fab.firstPersonShared';
    if (this.firstPerson.showing()) return 'app.fab.firstPersonEnter';
    const seats = this.firstPerson.seats().length;
    if (seats < 1) return 'app.fab.firstPersonNoSeat';
    return seats > 1 ? 'app.fab.firstPersonChoose' : 'app.fab.firstPersonEnter';
  }

  /**
   * Leaves first person, or takes it up: at once from the one piece there is to look out of, or from
   * the piece picked in a menu opened where the entry was pressed. A view the master is sharing is
   * not this seat's to leave.
   */
  private toggleFirstPerson(): void {
    if (this.firstPerson.forced()) return;
    if (this.firstPerson.showing()) {
      this.firstPerson.exitSeat();
      return;
    }
    const seats = this.firstPerson.seats();
    if (seats.length === 1) {
      this.firstPerson.enterSeat(seats[0].identifier);
      return;
    }
    if (seats.length < 1) return;
    this.contextMenu.open(
      { x: this.pointer.pointerX, y: this.pointer.pointerY },
      seats.map((seat) => ({ name: seat.name, action: () => this.firstPerson.enterSeat(seat.identifier) })),
      this.t('app.fab.firstPersonChoose')
    );
  }

  /**
   * Offers the languages the screen can be in, each by its own name, in a menu opened where the button
   * was pressed. They are too many to press through, each being fetched as it is come to.
   */
  chooseLanguage(): void {
    const now = this.language.currentLang();
    this.contextMenu.open(
      { x: this.pointer.pointerX, y: this.pointer.pointerY },
      SUPPORTED_LANGS.map((lang) => ({
        name: `${lang === now ? '◉' : '○'} ${this.t(`common.language.${lang}`)}`,
        action: () => void this.language.setLang(lang),
      })),
      this.t('common.language.switchTooltip'),
      { forGuests: true }
    );
  }

  /**
   * Does what the command is for. A command that opens a panel presses the panel's button (see
   * `RoomPanelService.press`): opens it, brings it forward or closes it, or opens one more as `way`
   * asks.
   *
   * The role is asked again here rather than trusted from whoever drew the button, since an
   * arrangement is stored on the screen it belongs to and a stored name proves nothing. Whatever
   * runs puts the guide to the buttons away, since it was read to find what to press, bar the one
   * that brings it out.
   */
  run(command: MenuCommand, way: PanelPressWay = {}): MenuRunResult {
    if (!this.offers(command)) return 'notOffered';
    if (!this.isAvailable(command)) return 'unavailable';

    const action = command.action;
    if (action.kind !== 'act' || action.act !== 'buttonGuide') this.buttonGuide.hide();
    const result = this.carryOut(command, way);
    // What was used last is offered again at the top of the menu: what opens or does something,
    // not a setting of this seat's that is pressed in turn through its choices.
    if (result === 'done' && !command.stays) this.recent.note(command.key);
    return result;
  }

  private carryOut(command: MenuCommand, way: PanelPressWay): MenuRunResult {
    const action = command.action;
    switch (action.kind) {
      case 'panel':
        this.roomPanels.press(action.panel, way);
        return 'done';
      case 'toggle':
        this.toggle(action.toggle);
        return 'done';
      case 'cycle':
        this.cycle(action.cycle);
        return 'done';
      case 'act':
        return this.act(action.act);
      case 'custom':
        return 'drawsItself';
      case 'chatTool':
        return 'unavailable';
    }
  }

  private toggle(name: MenuToggleName): void {
    switch (name) {
      case 'visualNovel':
        this.visualNovel.toggle();
        return;
      case 'handRail':
        this.handRail.toggle();
        return;
      case 'darkness':
        this.flipTable('darknessEnabled');
        return;
      case 'groundBrush':
        this.groundBrush.active.update((active) => !active);
        return;
      case 'ruler':
        this.ruler.toggle();
        return;
      case 'fog':
        this.flipTable('fogEnabled');
        return;
      case 'nameLabels':
        this.overlay.toggleNames();
        return;
      case 'resourceBars':
        this.overlay.toggleResourceBars();
        return;
      case 'buffs':
        this.overlay.toggleBuffs();
        return;
      case 'speechBubbles':
        this.overlay.toggleSpeech();
        return;
      case 'pieceActions':
        this.overlay.toggleActions();
        return;
      case 'switchMarks':
        this.overlay.toggleSwitchMarks();
        return;
      case 'faintConcealed':
        this.overlay.toggleFaintConcealed();
        return;
      case 'toolbarFollowsTurn':
        this.toolbarScenes.setFollows(!this.toolbarScenes.follows());
        return;
      case 'viewGather':
        this.turnFocus.setFollowsGathering(!this.turnFocus.followsGathering());
        return;
      case 'npcBar':
        this.npcBar.toggle();
        return;
      case 'topDownNorthUp':
        this.seatView.chooseLook('northUp', !this.seatView.look().northUp);
        return;
      case 'topDownBare':
        this.seatView.chooseLook('bare', !this.seatView.look().bare);
        return;
      case 'topDownLabelsBelow':
        this.seatView.chooseLook('labelsBelow', !this.seatView.look().labelsBelow);
        return;
      case 'denseLayout':
        this.dense.toggle();
        return;
      case 'docking':
        this.docking.toggle();
        return;
      case 'widgetPlToolbar':
        this.widgets.togglePlToolbar();
        return;
      case 'widgetGmToolbar':
        this.widgets.toggleGmToolbar();
        return;
      case 'widgetClock':
        this.widgets.toggleClock();
        return;
      case 'widgetGameClock':
        this.widgets.toggleGameClock();
        return;
      case 'widgetTurnBar':
        this.widgets.toggleTurnBar();
        return;
      case 'widgetProgressClocks':
        this.progressClocks.toggleShown();
        return;
      case 'widgetCompass':
        this.widgets.toggleCompass();
        return;
      case 'widgetRecording':
        this.widgets.toggleRecording();
        return;
      case 'widgetConnectionQuality':
        this.widgets.toggleConnectionQuality();
        return;
      case 'widgetMiniPlayer':
        this.widgets.toggleMiniPlayer();
        return;
      case 'widgetHotbar':
        this.widgets.toggleHotbar();
        return;
      case 'widgetSeatView':
        this.widgets.toggleSeatView();
        return;
      case 'widgetPlaceDock':
        this.widgets.togglePlaceDock();
        return;
    }
  }

  private cycle(name: MenuCycleName): void {
    switch (name) {
      case 'theme':
        this.theme.cycle();
        return;
      case 'wordSize':
        this.wordSize.cycle();
        return;
      case 'motion':
        this.motion.cycle();
        return;
      case 'turnFocus':
        this.turnFocus.cycle();
        return;
      case 'renderLite':
        this.renderLite.cycle();
        return;
      case 'tableQuality':
        this.tableQuality.cycle();
        return;
      case 'language':
        this.chooseLanguage();
        return;
      case 'buffView':
        this.buffView.cycle();
        return;
      case 'buffIconSize':
        this.buffView.cycleIconScale();
        return;
    }
  }

  private act(name: MenuActName): MenuRunResult {
    switch (name) {
      case 'save':
        void this.roomFiles.save();
        return 'done';
      case 'zipLoad':
        if (!this.filePicker) return 'noHost';
        this.filePicker();
        return 'done';
      case 'importCharacter':
        this.roomPanels.open('characterImport');
        return 'done';
      case 'startRoomKeep':
        void this.startRoom.keepCurrent();
        return 'done';
      case 'startRoomForget':
        void this.startRoom.forget();
        return 'done';
      case 'installApp':
        if (this.installApp.way() === 'asks') void this.installApp.ask();
        else {
          void this.modals.openLazy(
            () =>
              import('@axe/features/menu/install-steps/install-steps.component').then((m) => m.InstallStepsComponent),
            { title: this.t('feature.installApp.title'), width: 420, height: 420 }
          );
        }
        return 'done';
      case 'useMobileLayout':
        this.mobile.useMobileLayout();
        return 'done';
      case 'seatViewPerspective':
        this.seatView.setIsometric(false);
        return 'done';
      case 'seatViewIsometric':
        this.seatView.setIsometric(true);
        return 'done';
      case 'seatViewFlat':
        this.seatView.choose('flat');
        return 'done';
      case 'seatViewTabletop':
        this.seatView.choose('tabletop');
        return 'done';
      case 'seatViewFollow':
        this.seatView.followView();
        return 'done';
      case 'turnNext':
        this.turnOrder.next();
        return 'done';
      case 'turnPrev':
        this.turnOrder.prev();
        return 'done';
      case 'releaseOwnership':
        void this.releaseOrphanedOwnership();
        return 'done';
      case 'buttonGuide':
        this.buttonGuide.show();
        return 'done';
      case 'firstPersonView':
        this.toggleFirstPerson();
        return 'done';
      case 'undo':
        this.history.undo();
        return 'done';
      case 'redo':
        this.history.redo();
        return 'done';
    }
  }

  /** Whether this seat may put things on the table, which loading a room or a character does. */
  private readonly canEditTabletop = computed(() => this.rolePermission.canEditTabletop());

  private readonly darknessEnabled = computed(() => {
    const table = this.tabletop.currentTableFields();
    return table.darknessEnabled;
  });

  private readonly fogEnabled = computed(() => {
    const table = this.tabletop.currentTableFields();
    return table.fogEnabled;
  });

  private flipTable(field: 'darknessEnabled' | 'fogEnabled'): void {
    const table = this.tabletop.currentTable;
    table[field] = !table[field];
    table.update();
    this.objectChange.notifyChanged(table.identifier);
  }

  private async releaseOrphanedOwnership(): Promise<void> {
    const orphaned = findOrphanedOwnership(this.objectStore.getObjects());
    if (orphaned.length === 0) return;
    if (!(await this.confirm.ask(this.t('app.fab.releaseOwnershipConfirm', { count: orphaned.length })))) return;
    for (const object of orphaned) object.owner = '';
  }
}
