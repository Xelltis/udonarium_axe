import { DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { ActiveCharacterService } from '@axe/application/character/active-character.service';
import { RoomFilesService } from '@axe/application/file/room-files.service';
import { LanguageService } from '@axe/application/i18n/language.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { KeyboardInsetService } from '@axe/application/ui/keyboard-inset.service';
import { MenuLayoutService } from '@axe/application/ui/menu-layout.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { MotionService } from '@axe/application/ui/motion.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { RenderLiteService } from '@axe/application/ui/render-lite.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { ThemeService } from '@axe/application/ui/theme.service';
import { ViewModePreferenceService } from '@axe/application/ui/view-mode-preference.service';
import { capturePointer } from '@axe/core/input/pointer-capture';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { isOwnedByUser } from '@axe/domain/character/owned-characters';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { menuLabelWithoutAside } from '@axe/domain/ui/menu-command';
import { nextViewMode, viewModeIcon, viewModeLabelKey } from '@axe/domain/ui/view-mode';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';
import { MobileChatPaneComponent } from '@axe/features/mobile/mobile-chat-pane/mobile-chat-pane.component';
import {
  MOBILE_KEPT_COMMANDS,
  MOBILE_TOOL_EXTRAS,
  MobileMenuSection,
  mobileMenuSections,
  MobileMenuTile,
} from '@axe/features/mobile/mobile-shell/mobile-menu-items';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { CommandMarkComponent } from '@axe/ui/components/command-mark/command-mark.component';
import { TranslocoModule } from '@jsverse/transloco';

/** The style property that says how far up the chat of a phone takes what stands at the foot of the table. */
export const CHAT_LIFT_PROPERTY = '--axe-chat-lift';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'mobile-shell',
  templateUrl: './mobile-shell.component.html',
  imports: [MobileChatPaneComponent, TranslocoModule, CommandMarkComponent],
})
export class MobileShellComponent {
  private readonly panelService = inject(PanelService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly placing = inject(PlacingService);
  private readonly tabletopService = inject(TabletopService);
  private readonly activeCharacter = inject(ActiveCharacterService);
  private readonly objectPanels = inject(ObjectPanelService);
  private readonly objectStore = inject(ObjectStore);
  private readonly roomFiles = inject(RoomFilesService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly theme = inject(ThemeService);
  protected readonly motion = inject(MotionService);
  protected readonly renderLite = inject(RenderLiteService);
  protected readonly viewMode = inject(ViewModePreferenceService);
  protected readonly language = inject(LanguageService);
  protected readonly layout = inject(MobileLayoutService);
  protected readonly keyboardInset = inject(KeyboardInsetService).inset;
  private readonly selectionSignal = inject(SelectionSignalService);
  protected readonly selectionCount = this.selectionSignal.selectionSize;
  protected readonly t = inject(TRANSLATE_FN);

  protected readonly isMenuOpen = signal(false);

  /**
   * The picker a room's file is chosen with from anywhere but this screen's own menu: the menus hand
   * loading a room to whichever screen is drawn, and the entry in the menu here has a picker only
   * while the menu is open.
   */
  private readonly roomFilePicker = viewChild<ElementRef<HTMLInputElement>>('roomFilePicker');

  constructor() {
    const takeBack = this.menuCommands.registerFilePicker(() => this.roomFilePicker()?.nativeElement.click());
    this.destroyRef.onDestroy(takeBack);
    const { style } = inject(DOCUMENT).documentElement;
    effect(() => style.setProperty(CHAT_LIFT_PROPERTY, this.chatLift()));
    this.destroyRef.onDestroy(() => style.removeProperty(CHAT_LIFT_PROPERTY));
  }

  protected readonly paneTop = computed(() => {
    const ratio = this.layout.tableRatio() * 100;
    const inset = this.keyboardInset();
    return inset > 0 ? `max(0px, calc(${ratio}% - ${inset}px))` : `${ratio}%`;
  });

  /**
   * How far up the chat takes what stands at the foot of the table, for `table-bottom-*` to read: up to
   * the top of the chat, less what such a thing keeps clear at the foot of a wide screen and need not
   * here, and never so far that it leaves the screen while the keyboard is up.
   */
  private readonly chatLift = computed(() => {
    const covered = 100 - this.layout.tableRatio() * 100;
    return `calc(min(${covered}% + ${this.keyboardInset()}px, 100% - 7rem) - 3rem)`;
  });

  protected readonly themeLabel = computed(() => {
    this.language.currentLang();
    const theme = this.theme.theme();
    if (theme === 'dark') return this.t('common.theme.dark');
    if (theme === 'light') return this.t('common.theme.light');
    return this.t('common.theme.auto');
  });

  protected readonly viewModeLabel = computed(() => {
    this.language.currentLang();
    return this.t(viewModeLabelKey(this.viewMode.mode(), this.tabletopService.mode2d()));
  });
  protected readonly viewModeIcon = computed(() => viewModeIcon(this.viewMode.mode(), this.tabletopService.mode2d()));

  /**
   * Switches the table to the next view mode, from the view mode button in the mobile menu; the
   * choice is kept as this user's preference.
   */
  cycleViewMode(): void {
    this.viewMode.choose(nextViewMode(this.viewMode.mode()));
  }

  protected readonly motionLabel = computed(() => {
    this.language.currentLang();
    const setting = this.motion.setting();
    if (setting === 'on') return this.t('common.motion.on');
    if (setting === 'off') return this.t('common.motion.off');
    return this.t('common.motion.auto');
  });

  private readonly menuCommands = inject(MenuCommandService);
  private readonly menuLayouts = inject(MenuLayoutService);

  /**
   * The menu as sections of tiles, drawn from the menus this seat has on a wide screen: its own
   * arrangement of the menu, each small menu under its name, and the tools of its role, with what
   * the menu here always offered kept in reach whatever that arrangement holds. The things to place
   * lead it for a seat that may make things on the table (`RolePermissionService.canMake`), and the
   * palette of the piece in hand for a seat that may play.
   */
  protected readonly sections = computed<MobileMenuSection[]>(() => {
    this.language.currentLang();
    const role = this.menuCommands.role();
    const entriesOf = (keys: readonly string[]) =>
      this.menuCommands.entriesOf({ nodes: keys.map((key) => ({ id: key, command: key })) });
    const toolbar = role === PeerRole.GameMaster ? 'gmToolbar' : role === PeerRole.Player ? 'plToolbar' : null;
    const tools = toolbar
      ? [
          ...this.menuCommands.entriesOf(this.menuLayouts.layoutOf(toolbar)()),
          ...(toolbar === 'gmToolbar' ? entriesOf(MOBILE_TOOL_EXTRAS) : []),
        ]
      : [];
    const own: MobileMenuTile[] = [];
    if (this.rolePermission.canMakeAnything()) {
      own.push({ kind: 'own', id: 'place', action: 'place', icon: 'add_circle', labelKey: 'feature.placeDock.title' });
    }
    if (this.rolePermission.canEditTabletop()) {
      own.push({
        kind: 'own',
        id: 'activePalette',
        action: 'activePalette',
        icon: 'chat',
        labelKey: 'feature.mobile.activePalette',
      });
    }
    return mobileMenuSections({
      guide: entriesOf(['featureGuide'])[0] ?? null,
      own,
      menu: this.menuCommands.viewOf(this.menuLayouts.layoutOf('fab')()),
      groupTitle: (group) => ({ title: group.label, titleKey: group.label ? null : group.labelKey }),
      tools,
      toolsTitleKey: toolbar === 'gmToolbar' ? 'app.fab.gmTools' : toolbar === 'plToolbar' ? 'app.fab.plTools' : null,
      kept: entriesOf(MOBILE_KEPT_COMMANDS),
      keptTitleKey: 'feature.mobile.otherSection',
    });
  });
  /** Whether this seat is offered its characters, which a guest, owning none it may play, is not. */
  protected readonly offersCharacters = computed(() => this.rolePermission.canEditTabletop());

  private isResizing = false;

  protected toggleMenu(): void {
    this.isMenuOpen.update((open) => !open);
  }

  protected openCharacterList(): void {
    this.isMenuOpen.set(false);
    this.roomPanels.open('ownedCharacters', { title: this.t('app.fab.ownedCharacters') });
  }

  /**
   * Does what a tile of the menu is for, and puts the menu away behind it, unless the tile is a
   * switch of this seat's own that is pressed in turn to see each choice.
   */
  protected pressTile(tile: MobileMenuTile): void {
    if (tile.kind === 'own') {
      this.isMenuOpen.set(false);
      if (tile.action === 'place') this.placing.askForSheet();
      else this.openActivePalette();
      return;
    }
    if (tile.entry.disabled) return;
    if (!tile.entry.command.stays) this.isMenuOpen.set(false);
    this.menuCommands.run(tile.entry.command);
  }

  /** What a tile is called: the name somebody gave it, or what its command says now, without the aside about a click. */
  protected tileLabel(tile: MobileMenuTile): string {
    if (tile.kind === 'own') return this.t(tile.labelKey);
    const label = this.menuCommands.entryLabel(tile.entry);
    return tile.entry.label ? label : menuLabelWithoutAside(label);
  }

  protected loadRoomFiles(event: Event): void {
    this.isMenuOpen.set(false);
    this.roomFiles.loadChosen(event.target as HTMLInputElement);
  }

  protected clearSelection(): void {
    this.selectionSignal.clearSelection();
  }

  protected cycleTheme(): void {
    this.theme.cycle();
  }

  protected chooseLanguage(): void {
    this.menuCommands.chooseLanguage();
  }

  protected useDesktopLayout(): void {
    this.isMenuOpen.set(false);
    this.layout.useDesktopLayout();
  }

  protected startResize(event: PointerEvent): void {
    if (this.isResizing) return;
    this.isResizing = true;
    capturePointer(event.target, event.pointerId);
    event.preventDefault();

    const onMove = (moveEvent: PointerEvent) => {
      if (!this.isResizing) return;
      this.layout.setTableRatio(moveEvent.clientY / window.innerHeight);
    };
    const onUp = () => {
      this.isResizing = false;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    this.destroyRef.onDestroy(onUp);
  }

  private openActivePalette(): void {
    const identifier = this.activeCharacter.identifier();
    const character = identifier ? this.objectStore.get(identifier) : null;
    if (character instanceof GameCharacter && isOwnedByUser(character, PeerCursor.myCursor?.userId ?? '')) {
      this.objectPanels.openChatPalette(character);
      return;
    }
    this.openCharacterList();
  }
}
