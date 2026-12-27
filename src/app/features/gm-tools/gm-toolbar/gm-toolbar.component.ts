import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { NpcDragService } from '@axe/application/tabletop/npc-drag.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { GUEST_PERSONA, VisionService } from '@axe/application/tabletop/vision.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { ButtonGuideService } from '@axe/application/ui/button-guide.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { MenuLayoutService } from '@axe/application/ui/menu-layout.service';
import { NpcBarService } from '@axe/application/ui/npc-bar.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { ToolbarFoldService } from '@axe/application/ui/toolbar-fold.service';
import { ToolbarSceneService } from '@axe/application/ui/toolbar-scene.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { WidgetLayoutService } from '@axe/application/ui/widget-layout.service';
import { WIDGET_GM_TOOLBAR } from '@axe/application/ui/widget-place';
import { WidgetVisibilityService } from '@axe/application/ui/widget-visibility.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { isShiftHeld } from '@axe/core/util/dom-node';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { menuLabelHead, toolbarLineupOf } from '@axe/domain/ui/menu-command';
import { spotKeyOf } from '@axe/domain/ui/place-spotlight';
import {
  FirstPersonShareChoice,
  firstPersonShareChoices,
} from '@axe/features/gm-tools/gm-toolbar/first-person-share-choices';
import { NpcBarComponent } from '@axe/features/gm-tools/npc-bar/npc-bar.component';
import { MenuCommandService, MenuEntryView } from '@axe/features/menu/menu-command.service';
import { MenuEntryMenuService } from '@axe/features/menu/menu-entry-menu.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { UiButtonGuideComponent } from '@axe/ui/components/button-guide/button-guide.component';
import { UiIconButtonComponent } from '@axe/ui/components/icon-button/icon-button.component';
import { UiToolbarScenesComponent } from '@axe/ui/components/toolbar-scenes/toolbar-scenes.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { HangToRoomDirective } from '@axe/ui/directives/hang-to-room.directive';
import { KeyPressDirective } from '@axe/ui/directives/key-press.directive';
import { TableBoundDirective } from '@axe/ui/directives/table-bound.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { TOOLBAR_MOST_WIDTH, ToolbarHome } from '@axe/ui/toolbar-home';
import { turnIndicatorSignal } from '@axe/ui/turn/turn-indicator.signal';
import { TranslocoModule } from '@jsverse/transloco';

@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'gm-toolbar',
  templateUrl: './gm-toolbar.component.html',
  imports: [
    KeyPressDirective,
    DraggableDirective,
    HangToRoomDirective,
    TableBoundDirective,
    ToolDockDirective,
    TableToolDirective,
    NpcBarComponent,
    TranslocoModule,
    UiButtonGuideComponent,
    UiIconButtonComponent,
    UiToolbarScenesComponent,
  ],
})
export class GmToolbarComponent {
  protected readonly isCompact = inject(ViewportService).isCompact;
  private readonly rolePermission = inject(RolePermissionService);
  protected readonly npcBar = inject(NpcBarService);
  protected readonly drag = inject(NpcDragService);
  private readonly panelService = inject(PanelService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tabletopService = inject(TabletopService);
  private readonly visionService = inject(VisionService);
  private readonly objectStore = inject(ObjectStore);
  private readonly turnOrder = inject(TurnOrderService);
  private readonly confirm = inject(ConfirmService);
  private readonly firstPerson = inject(FirstPersonService);

  private readonly barRef = viewChild<ElementRef<HTMLElement>>('bar');

  protected readonly personaOpen = signal(false);

  private readonly folds = inject(ToolbarFoldService);

  /** Whether this seat draws the resource bars and the buffs over the pieces, switched from here. */
  protected readonly overlay = inject(PieceOverlayPreferenceService);

  /** Whether the bar is folded down to its title. */
  protected readonly folded = computed(() => this.folds.isFolded('gm'));

  /** The bar's fold, as the docking code folds the bar away by to make room for a panel at its edge. */
  protected readonly dockFold = this.folds.dockFoldOf('gm');

  /** Whether the name of every button is written out beside the bar. */
  protected readonly guide = inject(ButtonGuideService);

  /** Folds the bar down to its title, or opens it again; what was open in it closes with it. */
  protected toggleFold(): void {
    this.personaOpen.set(false);
    this.shareOpen.set(false);
    this.folds.toggle('gm');
  }

  readonly isGameMaster = computed(() => this.rolePermission.isGameMaster());

  private readonly widgets = inject(WidgetVisibilityService);

  /** Drawn for the game master unless they have hidden it from the widget menu. */
  protected readonly shown = computed(() => this.isGameMaster() && this.widgets.gmToolbar());

  /**
   * The players whose eyes the master may look through.
   *
   * Guests are left out: every one of them sees the same, and the guest preview stands for them all.
   */
  protected readonly personas = computed<PeerCursor[]>(() => {
    this.objectChange.collectionOf('PeerCursor')();
    return this.objectStore
      .getObjects<PeerCursor>(PeerCursor)
      .filter((cursor) => !cursor.isGameMaster && !cursor.isGuest);
  });

  /** The preview that looks as a guest would, offered whether or not one is connected. */
  protected readonly guestPersona = GUEST_PERSONA;

  /** Whether the master is looking at the table as a guest would. */
  protected readonly previewingGuest = computed(() => this.visionService.previewAsUserId() === GUEST_PERSONA);

  protected readonly currentPersona = computed<PeerCursor | null>(() => {
    const userId = this.visionService.previewAsUserId();
    if (!userId) return null;
    return this.personas().find((cursor) => cursor.userId === userId) ?? null;
  });

  readonly turnIndicator = turnIndicatorSignal();

  protected turnPrev(): void {
    this.turnOrder.prev();
  }

  protected turnNext(): void {
    this.turnOrder.next();
  }

  protected readonly sharedView = computed(() => {
    if (!this.firstPerson.sharedPiece()) return null;
    return { missing: !this.firstPerson.sharedUsable() };
  });

  protected readonly shareOpen = signal(false);

  protected readonly shareChoices = computed<FirstPersonShareChoice[]>(() => {
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    return firstPersonShareChoices(
      this.objectStore.getObjects<GameCharacter>(GameCharacter),
      this.firstPerson.sharedPiece(),
      (character) => this.firstPerson.canLookOutOf(character)
    );
  });

  protected readonly shareLabelKey = computed(() => {
    const shared = this.sharedView();
    if (shared?.missing) return 'feature.firstPerson.sharedMissing';
    return shared ? 'feature.firstPerson.sharing' : 'feature.firstPerson.shareMenu';
  });

  /**
   * Opens or closes the list of pieces to put everyone in. While the piece everyone was put in has
   * left the table, the press lets everyone go instead, as the button says.
   */
  protected toggleShareMenu(): void {
    if (this.sharedView()?.missing) {
      this.stopSharing();
      return;
    }
    this.shareOpen.update((open) => !open);
  }

  protected shareFirstPerson(identifier: string): void {
    this.shareOpen.set(false);
    this.firstPerson.share(identifier);
  }

  protected stopSharing(): void {
    this.shareOpen.set(false);
    this.firstPerson.share(null);
  }

  protected readonly darknessEnabled = computed(() => {
    const table = this.tabletopService.currentTableFields();
    return table.darknessEnabled;
  });

  protected readonly fogEnabled = computed(() => {
    const table = this.tabletopService.currentTableFields();
    return table.fogEnabled;
  });

  /** What the light finds the bar itself by, lit in place of an entry that is not drawn just now. */
  protected readonly barSpot = spotKeyOf('gmToolbar');

  /** What the light finds an entry of the bar by. */
  protected spotOf(entry: MenuEntryView): string {
    return spotKeyOf('gmToolbar', entry.command.key);
  }

  constructor() {
    effect((onCleanup) => {
      const el = this.barRef()?.nativeElement;
      if (!el) return;
      this.dock.columns();
      onCleanup(untracked(() => this.home.follow(el)));
    });
  }

  private readonly menuCommands = inject(MenuCommandService);
  private readonly entryMenu = inject(MenuEntryMenuService);
  private readonly menuLayouts = inject(MenuLayoutService);
  private readonly scenes = inject(ToolbarSceneService);

  /** The bar's lineup: the whole of it, or the lineup for the scene of play it is turned to. */
  private readonly barLayout = computed(() =>
    this.menuLayouts.layoutOf(toolbarLineupOf('gmToolbar', this.scenes.scene()))()
  );

  private readonly dock = inject(PanelDockService);
  /** Where the bar was put, kept apart from where a wider lineup or docked panels have it drawn. */
  private readonly home = new ToolbarHome(
    () => this.dock.tableRange(),
    () => this.toolDock()?.standsDocked() ?? false,
    inject(WidgetLayoutService).spotOf(WIDGET_GM_TOOLBAR)
  );
  private readonly toolDock = viewChild(ToolDockDirective);
  /** Whether the bar is docked at an edge of the screen, which wraps it in the width it is drawn at there. */
  protected readonly docked = computed(() => (this.toolDock()?.side() ?? null) !== null);
  /** Whether the toolbar runs down a column at the left or the right, its buttons a grid with their names under them. */
  protected readonly inColumn = computed(() => {
    const side = this.toolDock()?.side() ?? null;
    return side === 'left' || side === 'right';
  });
  protected readonly mostWidth = TOOLBAR_MOST_WIDTH;

  /** Leaves the bar to the hand that has taken hold of it, a finger's or a mouse's. */
  protected holdBar(event: MouseEvent | TouchEvent): void {
    const el = this.barRef()?.nativeElement;
    if (el) this.home.hold(el, event);
  }

  /** Takes the bar back from the hand, let go or given up, put where the hand moved it to. */
  protected releaseBar(): void {
    const el = this.barRef()?.nativeElement;
    if (el) this.home.release(el);
  }

  /** Whether the bar writes the name of each tool beside its mark, as this browser has it set to. */
  protected readonly named = computed(() => this.scenes.names());

  /** Opens the arrangement of the lineup the bar draws now, asked for from the menu of its tabs. */
  protected arrange(): void {
    this.roomPanels.openMenuEditorOn(toolbarLineupOf('gmToolbar', this.scenes.scene()));
  }

  /** What is written beside an entry's mark while the bar names its tools: what it is, without its state. */
  protected nameOf(entry: MenuEntryView): string | null {
    return this.named() || this.inColumn() ? menuLabelHead(this.entryLabel(entry)) : null;
  }

  /** The bar as this seat has it arranged, with what it is not offered left out. */
  protected readonly entries = computed<MenuEntryView[]>(() => this.menuCommands.entriesOf(this.barLayout()));

  /** What is written on an entry, as every menu writes it (see `MenuCommandService.entryLabel`). */
  protected entryLabel(entry: MenuEntryView): string {
    return this.menuCommands.entryLabel(entry);
  }

  protected press(entry: MenuEntryView, event?: Event): void {
    this.menuCommands.run(entry.command, { another: isShiftHeld(event) });
  }

  /** Opens the menu of a button on a right-click, as the menu's own buttons do (see `MenuEntryMenuService`). */
  protected openEntryMenu(event: MouseEvent, entry: MenuEntryView): void {
    this.entryMenu.open(event, entry.command, this.entryLabel(entry));
  }

  protected togglePersona(): void {
    this.personaOpen.update((open) => !open);
  }

  protected selectPersona(userId: string | null): void {
    this.visionService.previewAsUserId.set(userId);
    this.personaOpen.set(false);
  }
}
