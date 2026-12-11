import { NgClass } from '@angular/common';
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RoomFilesService } from '@axe/application/file/room-files.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { ButtonGuideService } from '@axe/application/ui/button-guide.service';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { FeatureGuideService } from '@axe/application/ui/feature-guide.service';
import { MenuLayoutService } from '@axe/application/ui/menu-layout.service';
import { MenuRecentService } from '@axe/application/ui/menu-recent.service';
import { MenuStateService } from '@axe/application/ui/menu-state.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { PlaceSpotlightService } from '@axe/application/ui/place-spotlight.service';
import { WIDGET_FAB } from '@axe/application/ui/widget-place';
import { isHtmlElement, isShiftHeld } from '@axe/core/util/dom-node';
import { FeatureSection } from '@axe/domain/ui/feature-catalog';
import { MENU_SURFACES } from '@axe/domain/ui/menu-command';
import { spotKeyOf } from '@axe/domain/ui/place-spotlight';
import {
  isMenuGroupView,
  MenuCommandService,
  MenuEntryView,
  MenuGroupView,
  MenuNodeView,
} from '@axe/features/menu/menu-command.service';
import { MenuEntryMenuService } from '@axe/features/menu/menu-entry-menu.service';
import { MenuSheetComponent, type MenuSheetEntryPress } from '@axe/features/menu/menu-sheet/menu-sheet.component';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { SCREEN_EDGE_PASSING } from '@axe/infrastructure/ui/screen-boxes';
import { CommandMarkComponent } from '@axe/ui/components/command-mark/command-mark.component';
import { UiFabSubmenuComponent } from '@axe/ui/components/fab-submenu/fab-submenu.component';
import { UiFabSubmenuButtonComponent } from '@axe/ui/components/fab-submenu/fab-submenu-button.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { ReloadNoticeDirective } from '@axe/ui/directives/reload-notice.directive';
import { TableAnchorDirective } from '@axe/ui/directives/table-anchor.directive';
import { TableToolDirective } from '@axe/ui/directives/table-tool.directive';
import { ToolDockDirective, withDockEntries } from '@axe/ui/directives/tool-dock.directive';
import { topLeftFallback, WidgetPlaceDirective } from '@axe/ui/directives/widget-place.directive';
import {
  FAB_DOCKED_BAND_HEAD_CLASSES,
  FAB_DOCKED_BAND_ITEM_CLASSES,
  FAB_DOCKED_COLUMN_HEAD_CLASSES,
  FAB_DOCKED_COLUMN_ROW_CLASSES,
  FAB_DOCKED_LIST_CLASSES,
  FAB_GUIDE_ROW_CLASSES,
  FAB_TWO_COLUMN_DRAWER_CLASSES,
  FAB_TWO_COLUMN_LIST_CLASSES,
  fabBandLabelClasses,
  fabBandPopoverClasses,
  FabDrawerColumn,
  fabDrawerCramped,
  fabDrawerPlaceClasses,
  FabDrawerSide,
  fabDrawerSide,
  fabLabelSideClasses,
  fabPopoverSideClasses,
  fabSheetRoom,
  FabSubmenuAnchor,
  fabSubmenuAnchor,
  fabSubmenuFit,
} from '@axe/ui/fab-drawer';
import { DRAGGED_ATTRIBUTE } from '@axe/ui/tool-spread-marks';
import { TranslocoModule } from '@jsverse/transloco';

/** How far from the corner the button starts, before anybody has put it anywhere. */
const FAB_MARGIN_PX = 12;

/**
 * The menu button that floats over the table, and the drawer of menus it opens.
 *
 * While it is drawn it hands the menus its file picker, which is how a room is loaded from any of
 * them; a screen without the drawer has a picker of its own.
 */
@Component({
  selector: 'fab-drawer',
  templateUrl: './fab-drawer.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ReloadNoticeDirective,
    NgClass,
    DraggableDirective,
    TableToolDirective,
    TableAnchorDirective,
    WidgetPlaceDirective,
    ToolDockDirective,
    UiFabSubmenuComponent,
    UiFabSubmenuButtonComponent,
    CommandMarkComponent,
    TranslocoModule,
    MenuSheetComponent,
  ],
  // The drawer opens toward whichever side of the screen has room for it, and a window that
  // changes shape can leave the button on the other side without anybody touching it.
  host: { '(window:resize)': 'measureAfterRender()' },
})
export class FabDrawerComponent {
  private readonly t = inject(TRANSLATE_FN);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly menuCommands = inject(MenuCommandService);
  private readonly menuLayouts = inject(MenuLayoutService);
  private readonly fabLayout = this.menuLayouts.layoutOf('fab');
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly pointers = inject(PointerDeviceService);
  private readonly confirm = inject(ConfirmService);
  private readonly entryMenu = inject(MenuEntryMenuService);
  protected readonly roomFiles = inject(RoomFilesService);
  private readonly spotlight = inject(PlaceSpotlightService);
  private readonly injector = inject(Injector);

  private readonly menuState = inject(MenuStateService);
  private readonly recent = inject(MenuRecentService);
  private readonly featureGuide = inject(FeatureGuideService);

  /** Whether the menu is out. It starts the way this seat last left it. */
  readonly fabOpen = signal(this.menuState.open());

  private readonly toolDock = viewChild(ToolDockDirective);

  /**
   * The edge of the screen the menu is docked at, where it stands out as the narrow column of marks
   * whichever way this seat has it, down a column at the left or the right and across a band at the
   * top or the bottom; null while it floats.
   */
  protected readonly dockedSide = computed(() => this.toolDock()?.side() ?? null);
  /** The band at the top or the bottom the menu is docked in; null while it floats or stands in a column. */
  protected readonly dockedBand = computed(() => {
    const side = this.dockedSide();
    return side === 'top' || side === 'bottom' ? side : null;
  });
  /** Whether the menu is docked in a column at the left or the right. */
  protected readonly dockedColumn = computed(() => {
    const side = this.dockedSide();
    return side === 'left' || side === 'right';
  });

  /**
   * How an item of the drawer is drawn: docked, as a row of its mark and its name down a column or
   * its mark over its name across a band, the name written out rather than shown as the pointer
   * rests on it; floating, with the rows made low in a drawer too cramped for one column while every
   * name is written out.
   */
  protected readonly fabItemLook = computed(() => {
    if (this.dockedColumn()) return FAB_DOCKED_COLUMN_ROW_CLASSES;
    if (this.dockedBand()) return FAB_DOCKED_BAND_ITEM_CLASSES;
    return this.guide.shown() && this.fabCramped() ? FAB_GUIDE_ROW_CLASSES : '';
  });

  /** The list's own frame left off docked, as the island of its edge is drawn under it; none floating. */
  protected readonly fabDockedList = computed(() => (this.dockedSide() === null ? '' : FAB_DOCKED_LIST_CLASSES));

  /** How the button is drawn docked: the row at the head of the list down a column, the handle at its left across a band. */
  protected readonly fabButtonLook = computed(() => {
    if (this.dockedColumn()) return FAB_DOCKED_COLUMN_HEAD_CLASSES;
    if (this.dockedBand()) return FAB_DOCKED_BAND_HEAD_CLASSES;
    return '';
  });

  /**
   * Whether the menu is out as the narrow column of marks: the way this seat has it, whenever every
   * name is written out, which is written beside that column, and while it is docked.
   */
  protected readonly navOut = computed(
    () => this.guide.shown() || this.dockedSide() !== null || (this.fabOpen() && this.menuState.narrow())
  );

  /**
   * Whether the menu is the sheet, out or put away, rather than the column: the column is then kept
   * out of sight whatever the button says, since the button opens the sheet. A docked menu is the
   * column.
   */
  protected readonly sheetStands = computed(
    () => !this.menuState.narrow() && !this.guide.shown() && this.dockedSide() === null
  );

  /** Whether the sheet hangs up from the button, which it does from a button in the lower half of the window. */
  protected readonly sheetHangsUp = computed(() => this.fabSide().up);

  /** Whether the menu is out as the sheet that names everything on it. */
  protected readonly sheetOut = computed(
    () => this.fabOpen() && !this.menuState.narrow() && !this.guide.shown() && this.dockedSide() === null
  );

  /** Whether the sheet stays out after an entry is pressed. */
  protected readonly pinned = computed(() => this.menuState.pinned());

  /**
   * How the column of marks is marked as standing at the edge of the screen while it is out (see
   * `SCREEN_EDGE_PASSING`), null while it is not: the column this seat leaves out floating stays out
   * through every choice made in it, so a panel opens clear of it; the column written out for the
   * guide to the buttons goes with the guide, and a docked one stands outside the table.
   */
  protected readonly columnEdge = computed(() => {
    if (!this.navOut()) return null;
    return this.fabOpen() && this.menuState.narrow() && this.dockedSide() === null ? '' : SCREEN_EDGE_PASSING;
  });

  /** How the sheet is marked as standing at the edge of the screen: as staying out only where it is pinned. */
  protected readonly sheetEdge = computed(() => (this.pinned() ? '' : SCREEN_EDGE_PASSING));

  /** What this seat used last that it is still offered, as the sheet lists it at its top. */
  protected readonly recentEntries = computed<MenuEntryView[]>(() =>
    this.menuCommands
      .entriesOf({ nodes: this.recent.keys().map((key) => ({ id: key, command: key })) })
      .filter((entry) => entry.custom === null)
  );

  /** What the sheet calls an entry or a small menu: what the bubble beside it in the column says. */
  protected readonly sheetLabel = (node: MenuNodeView): string => this.fabNodeLabel(node);

  protected readonly fabWidget = WIDGET_FAB;
  protected readonly fabFallback = topLeftFallback(FAB_MARGIN_PX, FAB_MARGIN_PX);
  private readonly fabMenuRef = viewChild<ElementRef<HTMLElement>>('fabMenu');
  private readonly fabSide = signal<FabDrawerSide>(
    { up: false, left: false },
    { equal: (a, b) => a.up === b.up && a.left === b.left }
  );
  /** How tall the sheet may be where the button now stands, in px; null until the button has been measured. */
  protected readonly sheetRoom = signal<number | null>(null);

  /**
   * Where the drawer hangs from the button, which is wherever there is room for it.
   *
   * The order of what is in it never turns round with the drawer: the first thing on the
   * list is at the top whichever way it opens, so a menu learnt in one corner is the same
   * menu in another.
   */
  protected readonly fabDrawerPlace = computed(() => fabDrawerPlaceClasses(this.fabSide()));

  /** Which side of an item its name is written on, so it is never written off the screen. */
  protected readonly fabLabelSide = computed(() => fabLabelSideClasses(this.fabSide()));

  /**
   * Whether the drawer's items are too many to stand in one column where it hangs, as far as the
   * table's part of the screen goes (see `fabDrawerCramped`).
   */
  private readonly fabCramped = signal(false);

  /** Whether every button in the drawer and on the toolbars is saying what it is. */
  protected readonly guide = inject(ButtonGuideService);

  /**
   * Whether the floating drawer lays its items out in two columns, as it does where it is cramped;
   * not while every name is written out, which keeps to one column with its items drawn lower.
   */
  private readonly fabTwoColumns = computed(
    () => this.fabCramped() && !this.guide.shown() && this.dockedSide() === null
  );
  /** How the drawer itself is drawn for its items: wide enough for two columns where they stand in two. */
  protected readonly fabDrawerLook = computed(() => (this.fabTwoColumns() ? FAB_TWO_COLUMN_DRAWER_CLASSES : ''));
  /** How the drawer's list is laid out: in two columns where it is cramped, otherwise in one. */
  protected readonly fabListLook = computed(() => (this.fabTwoColumns() ? FAB_TWO_COLUMN_LIST_CLASSES : ''));

  /** The drawer as this seat is offered it, in the order this screen has it arranged. */
  protected readonly fabNodes = computed<MenuNodeView[]>(() => this.menuCommands.viewOf(this.fabLayout()));

  /**
   * Which of the drawer's menus is open beside it, if any; opening one closes the one before.
   *
   * The button guide coming out closes it, as the drawer is laid out anew for the guide and a menu
   * left open would hang where the item it was opened from no longer stands. So does a save, which
   * gets the menu out of the way as it runs.
   */
  protected readonly fabSubmenu = linkedSignal<{ closes: boolean }, string | null>({
    source: () => ({ closes: this.guide.shown() || this.roomFiles.isSaving() }),
    computation: (source, previous) => (source.closes ? null : (previous?.value ?? null)),
  });

  /** The small menu open beside the drawer, once the drawer still holds one by that name. */
  protected readonly openGroup = computed<MenuGroupView | null>(() => {
    const open = this.fabSubmenu();
    if (!open) return null;
    const node = this.fabNodes().find((held) => isMenuGroupView(held) && held.id === open);
    return node && isMenuGroupView(node) ? node : null;
  });

  /** Which side of the drawer they open on, which is the side with room. */
  protected readonly fabSubmenuSide = computed(() => fabPopoverSideClasses(this.fabSide()));

  /** Where the open menu is pinned, level with the item it was opened from. */
  protected readonly fabSubmenuPlace = signal<FabSubmenuAnchor>({ top: null, bottom: 0 });
  /** The rows the open menu is laid out in, where it is too tall for the window; null for one column. */
  protected readonly fabSubmenuRows = linkedSignal<string | null, number | null>({
    source: this.fabSubmenu,
    computation: () => null,
  });
  private readonly fabSubmenuBox = viewChild<ElementRef<HTMLElement>>('fabSubmenuBox');
  /** How far across a band the item a small menu is opened from stands, for the menu to hang level with it. */
  protected readonly fabBandSubmenuLeft = signal(0);

  /** Where a small menu hangs: beside the column, or under or over a band the menu is docked in. */
  protected readonly fabSubmenuHang = computed(() => {
    const band = this.dockedBand();
    return band ? fabBandPopoverClasses(band) : this.fabSubmenuSide();
  });

  /** The side the names of the items are written on: beside the column, or under or over a band. */
  protected readonly fabNameSide = computed(() => {
    const band = this.dockedBand();
    return band ? fabBandLabelClasses(band) : this.fabLabelSide();
  });

  private readonly zipInput = viewChild<ElementRef<HTMLInputElement>>('zipInput');
  private readonly fabNavRef = viewChild<ElementRef<HTMLElement>>('fabNav');
  private readonly dock = inject(PanelDockService);
  private readonly destroyRef = inject(DestroyRef);
  /** How many items the drawer holds, which with the bands docked settles whether they fit one column. */
  private readonly fabItemCount = computed(() => this.fabNodes().length);

  protected readonly isGroup = isMenuGroupView;

  constructor() {
    // Asking for files to load is this drawer's to do, the picker being an element of it; it closes
    // its small menu as the picker opens.
    const takeBack = this.menuCommands.registerFilePicker(() => {
      this.closeFabSubmenu();
      this.zipInput()?.nativeElement.click();
    });
    this.destroyRef.onDestroy(takeBack);

    afterNextRender(() => {
      this.measureFabSides();
      this.followTheButton();
    });

    // Docked or taken off its edge, the drawer stands somewhere else, and opens from there.
    effect(() => {
      this.dockedSide();
      untracked(() => {
        this.fabSubmenu.set(null);
        this.measureAfterRender();
      });
    });

    // The menu is found the next time the way it was left.
    effect(() => this.menuState.setOpen(this.fabOpen()));

    effect(() => {
      this.dock.columns();
      this.fabItemCount();
      untracked(() => this.measureAfterRender());
    });

    afterRenderEffect({ mixedReadWrite: () => this.fitFabSubmenu() });

    // Asked where one of its entries is, the drawer opens, and opens the small menu the entry is in.
    effect(() => {
      const place = this.spotlight.shown();
      if (place?.surface !== 'fab') return;
      untracked(() => this.bringIntoSight(place.group));
    });
  }

  /** What the light finds the drawer's own button by, lit in place of an entry that is not drawn. */
  protected readonly fabSpot = spotKeyOf('fab');

  /** What the light finds an entry by; a small menu is not lit itself, only what is in it. */
  protected spotOf(node: MenuNodeView): string | null {
    return isMenuGroupView(node) ? null : spotKeyOf('fab', node.command.key);
  }

  /**
   * Opens the menu, with one of its small menus open or with none: beside the column where the menu
   * is narrow, and opened out in place in the sheet.
   */
  private bringIntoSight(group: string | null): void {
    this.guide.hide();
    this.measureFabSides();
    this.fabOpen.set(true);
    if (!this.menuState.narrow()) {
      this.fabSubmenu.set(group);
      return;
    }
    const opener = group
      ? this.fabMenuRef()?.nativeElement.querySelector<HTMLElement>(`[data-fab-node="${CSS.escape(group)}"]`)
      : null;
    if (opener) this.anchorFabSubmenu(opener);
    this.fabSubmenu.set(opener && group ? group : null);
  }

  /** Opens a small menu out in the sheet, or folds it back where it is the one open. */
  protected toggleSheetGroup(id: string): void {
    this.fabSubmenu.update((open) => (open === id ? null : id));
  }

  /**
   * Does what an entry pressed in the sheet is for. The sheet then puts itself away, unless this
   * seat has it stay out or the entry is a switch pressed in turn to see each choice.
   */
  protected chooseFromSheet({ entry, event }: MenuSheetEntryPress): void {
    if (entry.disabled) return;
    this.menuCommands.run(entry.command, { another: event.shiftKey });
    if (!this.menuState.pinned() && !entry.command.stays) this.fabOpen.set(false);
  }

  /**
   * Brings out the search for a feature, the sheet put away behind it unless it stays out.
   *
   * The search gives the focus back to what had it when it is put away, and a button gone with the
   * sheet leaves it on the page.
   */
  protected searchFromSheet(): void {
    if (!this.menuState.pinned()) this.fabOpen.set(false);
    this.featureGuide.openSearch();
  }

  /** Opens the guide to the features, narrowed to one of the scenes they are used in. */
  protected openGuideSection(section: FeatureSection): void {
    if (!this.menuState.pinned()) this.fabOpen.set(false);
    this.featureGuide.showSection(section);
    if (!this.roomPanels.isOpen('featureGuide')) this.roomPanels.open('featureGuide');
  }

  /** Opens the editor of the menus from the sheet. */
  protected editFromSheet(): void {
    if (!this.menuState.pinned()) this.fabOpen.set(false);
    this.roomPanels.open('menuEditor');
  }

  /** Draws the menu as the narrow column of marks, or as the sheet that names everything. */
  protected setNarrow(narrow: boolean): void {
    this.fabSubmenu.set(null);
    this.menuState.setNarrow(narrow);
    afterNextRender(() => this.measureFabSides(), { injector: this.injector });
  }

  protected togglePinned(): void {
    this.menuState.setPinned(!this.menuState.pinned());
  }

  /**
   * The way back into the menus, from the drawer's own button.
   *
   * Everything else about the drawer can be arranged away, the entry that opens the editor
   * included, and somebody who takes that one off has nothing left to put it back with. The
   * button is not part of any arrangement, so what it offers cannot be arranged away either.
   */
  protected onFabContextMenu(event: MouseEvent): void {
    if (!this.pointers.isAllowedToOpenContextMenu) return;
    event.preventDefault();
    event.stopPropagation();
    this.openButtonMenu();
  }

  /** What the button offers, opened at the pointer: by a right click, and by a press while the menu is docked. */
  private openButtonMenu(): void {
    const at = { ...this.pointers.pointers[0] };
    withDockEntries(this.toolDock(), (docking) =>
      this.contextMenuService.open(
        at,
        [
          { name: this.t('feature.menuEditor.title'), action: () => this.roomPanels.open('menuEditor') },
          { name: this.t('feature.menuEditor.resetAll'), action: () => void this.resetEveryMenu() },
          { name: this.t('feature.featureGuide.title'), action: () => this.roomPanels.open('featureGuide') },
          { name: this.t('app.fab.buttonGuide'), action: () => this.guide.show() },
          this.menuState.narrow()
            ? { name: this.t('app.fab.sheetWide'), action: () => this.setNarrow(false) }
            : { name: this.t('app.fab.sheetNarrow'), action: () => this.setNarrow(true) },
          ...docking,
        ],
        this.t('app.fab.menuOpen')
      )
    );
  }

  /** Whether the button takes the menu in and out: not while it is docked, where it stands out. */
  protected readonly buttonToggles = computed(() => this.dockedSide() === null);

  /** Puts every menu on this screen back the way it came, once whoever asked has said they mean it. */
  private async resetEveryMenu(): Promise<void> {
    if (!(await this.confirm.ask(this.t('feature.menuEditor.resetAllConfirm')))) return;
    for (const surface of MENU_SURFACES) this.menuLayouts.reset(surface);
  }

  /**
   * Takes the menu in or out as the button is pressed; docked, where it stands out, opens what a
   * right click on the button offers instead, which a touch could not reach otherwise.
   */
  protected pressButton(): void {
    if (!this.buttonToggles()) {
      this.openButtonMenu();
      return;
    }
    this.toggleFab();
  }

  protected toggleFab(): void {
    if (!this.buttonToggles()) return;
    this.measureFabSides();
    this.fabOpen.set(!this.fabOpen());
    if (!this.fabOpen()) this.fabSubmenu.set(null);
  }

  protected toggleFabSubmenu(kind: string, event: Event): void {
    this.measureFabSides();
    if (isHtmlElement(event.currentTarget)) this.anchorFabSubmenu(event.currentTarget);
    this.fabSubmenu.update((open) => (open === kind ? null : kind));
  }

  /** Pins the small menu level with the item it is opened from. */
  private anchorFabSubmenu(opener: HTMLElement): void {
    if (!isHtmlElement(opener.offsetParent)) return;
    this.fabBandSubmenuLeft.set(opener.offsetLeft);
    const box = opener.getBoundingClientRect();
    this.fabSubmenuPlace.set(
      fabSubmenuAnchor({
        offsetTop: opener.offsetTop,
        height: opener.offsetHeight,
        drawerHeight: opener.offsetParent.clientHeight,
        centerInWindow: box.top + box.height / 2,
        windowHeight: window.innerHeight,
      })
    );
  }

  protected closeFabSubmenu(): void {
    this.fabSubmenu.set(null);
  }

  /**
   * Keeps the small menu open beside the column within the window, read as it was drawn: laid out
   * in columns first where it is taller than the window, then moved in as far as it runs off it.
   */
  private fitFabSubmenu(): void {
    const box = this.fabSubmenuBox()?.nativeElement;
    const group = this.openGroup();
    const rows = this.fabSubmenuRows();
    const place = this.fabSubmenuPlace();
    if (!box || !group || this.dockedBand()) return;
    const buttons = box.querySelectorAll<HTMLElement>('ui-fab-submenu-button > button');
    const drawn = box.getBoundingClientRect();
    if (drawn.height <= 0) return;
    const fit = fabSubmenuFit(
      {
        top: drawn.top,
        height: drawn.height,
        items: buttons.length,
        pitch: buttons.length > 1 ? buttons[1].getBoundingClientRect().top - buttons[0].getBoundingClientRect().top : 0,
        rows,
      },
      window.innerHeight
    );
    if (fit.rows !== rows) {
      this.fabSubmenuRows.set(fit.rows);
      return;
    }
    const top = box.offsetTop + (fit.top - drawn.top);
    if (Math.abs(fit.top - drawn.top) < 0.5 || (place.top !== null && Math.abs(place.top - top) < 0.5)) return;
    this.fabSubmenuPlace.set({ top, bottom: null });
  }

  /**
   * Reads where the button stands once everything that hears the window change has had its turn:
   * the button is pushed back into a window made smaller by the same change, and is read after.
   */
  protected measureAfterRender(): void {
    afterNextRender(() => this.measureFabSides(), { injector: this.injector });
  }

  /**
   * Reads where the button has been put, which is what settles the way the drawer opens, and how far
   * the table's part of the screen lets the drawer and the sheet grow from there.
   */
  protected measureFabSides(): void {
    const element = this.fabMenuRef()?.nativeElement;
    if (!element) return;
    const box = element.getBoundingClientRect();
    if (box.width < 1 && box.height < 1) return;
    const view = { width: window.innerWidth, height: window.innerHeight };
    const side = fabDrawerSide(box, view);
    const range = untracked(() => this.dock.tableRange());
    this.fabSide.set(side);
    this.sheetRoom.set(fabSheetRoom(box, range, side));
    const column = this.measureFabColumn();
    if (column) this.fabCramped.set(fabDrawerCramped(box, range, side, column));
  }

  /**
   * How the drawer's items stand in one column, read from the drawer as it is drawn: each item is as
   * tall as it is wide there, whether the column is laid out in two or drawn lower for the guide.
   */
  private measureFabColumn(): FabDrawerColumn | null {
    const nav = this.fabNavRef()?.nativeElement;
    const list = nav?.querySelector('ul');
    const item = list?.querySelector('li');
    if (!nav || !list || !item) return null;
    const padding = getComputedStyle(list);
    return {
      items: list.children.length,
      pitch: item.offsetWidth,
      frame:
        nav.offsetHeight -
        nav.clientHeight +
        (Number.parseFloat(padding.paddingTop) || 0) +
        (Number.parseFloat(padding.paddingBottom) || 0),
    };
  }

  /**
   * Reads where the button stands again each time it is moved without a hand on it, as a dock
   * pulling it clear of a column does: a hand moving it has it read once it is let go.
   */
  private followTheButton(): void {
    const element = this.fabMenuRef()?.nativeElement;
    if (!element || typeof MutationObserver === 'undefined') return;
    const moved = new MutationObserver(() => {
      if (!element.hasAttribute(DRAGGED_ATTRIBUTE)) this.measureFabSides();
    });
    moved.observe(element, { attributes: true, attributeFilter: ['style'] });
    this.destroyRef.onDestroy(() => moved.disconnect());
  }

  /**
   * Opens a small menu of the drawer, or does what one of its own entries is for.
   *
   * With every name written out, a small menu opens with the guide still out, and writes the names
   * of its buttons beside them: the drawer names only what is in sight, and what a small menu holds
   * is read by opening it.
   */
  protected chooseFab(node: MenuNodeView, event: Event): void {
    if (isMenuGroupView(node)) this.toggleFabSubmenu(node.id, event);
    else this.chooseFromFabSubmenu(node, event);
  }

  /** Presses an entry of the drawer from Enter or Space, as a click would. */
  protected pressFabFromKey(node: MenuNodeView, event: Event): void {
    event.preventDefault();
    this.chooseFab(node, event);
  }

  /**
   * Does what an entry is for, and closes the menu it was in behind it, unless the entry is a
   * switch of this seat's own that is pressed in turn to see each choice.
   */
  protected chooseFromFabSubmenu(entry: MenuEntryView, event?: Event): void {
    if (entry.disabled) return;
    if (!entry.command.stays) this.closeFabSubmenu();
    this.menuCommands.run(entry.command, { another: isShiftHeld(event) });
  }

  /**
   * Opens the menu of an entry on a right-click, as every button of the menu and of the toolbars
   * does (see `MenuEntryMenuService`). An entry that draws a menu of its own offers none, and the
   * browser's own menu is left alone.
   */
  protected onFabEntryContextMenu(event: MouseEvent, entry: MenuEntryView): void {
    this.entryMenu.open(event, entry.command, this.fabNodeLabel(entry));
  }

  /**
   * What is written in the bubble beside an entry.
   *
   * A small menu is named by what somebody called it or by its own name, and an entry as every menu
   * names it (see `MenuCommandService.entryLabel`). While a save runs, the one that started it counts
   * out instead.
   */
  protected fabNodeLabel(node: MenuNodeView): string {
    if (isMenuGroupView(node)) {
      if (node.id === 'saveLoad' && this.roomFiles.isSaving()) return `${this.roomFiles.progressPercent()}%`;
      return node.label ?? this.t(node.labelKey);
    }
    return this.menuCommands.entryLabel(node);
  }

  /** The entry a node of the list stands for, whose mark it draws; null for a small menu. */
  protected entryOf(node: MenuNodeView): MenuEntryView | null {
    return isMenuGroupView(node) ? null : node;
  }
}
