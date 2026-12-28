import { computed, effect, inject, untracked } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { MenuLayoutService } from '@axe/application/ui/menu-layout.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { TOOLBAR_CHOICES, ToolbarSceneService } from '@axe/application/ui/toolbar-scene.service';
import { WidgetLayoutService } from '@axe/application/ui/widget-layout.service';
import { isShiftHeld } from '@axe/core/util/dom-node';
import {
  type MenuCustomName,
  menuLabelHead,
  type MenuSurface,
  toolbarLineupOf,
  type ToolbarSurface,
} from '@axe/domain/ui/menu-command';
import { spotKeyOf } from '@axe/domain/ui/place-spotlight';
import { MenuCommandService, type MenuEntryView } from '@axe/features/menu/menu-command.service';
import { MenuEntryMenuService } from '@axe/features/menu/menu-entry-menu.service';
import { shortNameKeyOf, type ToolbarCell, toolbarCellsOf } from '@axe/features/menu/toolbar-cells';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import type { DockToolSpread, ToolDockDirective } from '@axe/ui/directives/tool-dock.directive';
import { cellsPutAway } from '@axe/ui/toolbar-fit';
import { ToolbarHome, toolbarRoom, toolbarRoomAtTop, type ToolbarStand } from '@axe/ui/toolbar-home';

/** How wide a row has to be for the scenes of play to stand on it as tabs, in px; a narrower one has one button for them. */
const ROOM_FOR_TABS_PX = 900;

/** How a toolbar spreads over a band it is docked in: over all of it. */
const OVER_THE_BAND: DockToolSpread = { least: 400, most: Number.MAX_SAFE_INTEGER };

/** How wide a cell of the grid a toolbar is drawn as in a column is: a mark by itself, or one with its name under it. */
const COLUMN_OF_MARKS = 'repeat(auto-fill, 2.25rem)';
const COLUMN_OF_NAMES = 'repeat(auto-fill, minmax(4.25rem, 1fr))';

/** What a toolbar puts on a part of it that comes and goes, with the part's name, for the bar to know which stand on it now. */
export const BAR_PART_MARK = 'data-bar-part';

/** About how wide the parts of a row are, in px, with the gap after each: a mark, a switch over the pieces and the ends of their cell. */
const MARK_PX = 42;
const SWITCH_PX = 31;
const SWITCHES_ENDS_PX = 12;
/** The same for the parts that come and go: whose turn it is, a player's own piece, and the shelf, which hangs under the bar. */
const PART_PX: Partial<Record<MenuCustomName, number>> = { turnIndicator: 210, activeCharacter: 178, npcBarShelf: 0 };

/** About how wide a name is under its mark, in px: a letter of the wide scripts as wide as its size, others some half of it. */
function nameWidth(name: string): number {
  return [...name.replaceAll('\u200b', '')].reduce((sum, letter) => sum + (letter > '\u2e80' ? 10 : 6), 12);
}

/**
 * What the game master's toolbar and a player's do alike: which tools stand on the row and in which
 * cells, how each is written and pressed, and where the bar stands and what of it fits there.
 *
 * Made in a field of the toolbar's component, whose injector it takes what it needs from.
 */
export class ToolbarRow {
  private readonly menuCommands = inject(MenuCommandService);
  private readonly entryMenu = inject(MenuEntryMenuService);
  private readonly menuLayouts = inject(MenuLayoutService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly dock = inject(PanelDockService);
  private readonly scenes = inject(ToolbarSceneService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly widgetLayout = inject(WidgetLayoutService);

  readonly spread = OVER_THE_BAND;

  /** Where the bar was put, kept apart from where a wider lineup or docked panels have it drawn. */
  private readonly home: ToolbarHome;

  constructor(
    private readonly surface: ToolbarSurface,
    widget: string,
    private readonly bar: () => HTMLElement | undefined,
    private readonly toolDock: () => ToolDockDirective | undefined
  ) {
    this.home = new ToolbarHome(
      () => this.dock.tableRange(),
      () => this.stand(),
      this.widgetLayout.spotOf(widget),
      (bar) => this.toGrow(bar)
    );
    // Settled anew for each element the bar is drawn as, and as what is docked beside the table changes.
    effect((onCleanup) => {
      const element = this.bar();
      if (!element) return;
      this.dock.columns();
      this.toolDock()?.side();
      onCleanup(untracked(() => this.home.follow(element)));
    });
  }

  /** Where the bar stands; one let go of to be docked stands in a band until it is told at which edge. */
  private stand(): ToolbarStand {
    const dock = this.toolDock();
    if (!dock?.standsDocked()) return 'afloat';
    return this.inColumn() ? 'column' : 'band';
  }

  /** Whether the bar runs down a column at the left or the right. */
  readonly inColumn = computed(() => {
    const side = this.toolDock()?.side() ?? null;
    return side === 'left' || side === 'right';
  });

  /** Whether the bar's row is too narrow for the scenes of play to stand on it as tabs, which a column has them do. */
  readonly narrow = computed(() => {
    if (this.inColumn()) return false;
    const across = this.dock.tableRange().width;
    const docked = (this.toolDock()?.side() ?? null) !== null;
    return (docked ? toolbarRoom(across) : toolbarRoomAtTop(across)) < ROOM_FOR_TABS_PX;
  });

  /** Whether the name of each tool is written under its mark, as this browser has it set to. */
  readonly named = computed(() => this.scenes.names());

  /** The grid the bar is drawn as in a column, or null for a row. */
  readonly columns = computed(() => {
    if (!this.inColumn()) return null;
    return this.named() ? COLUMN_OF_NAMES : COLUMN_OF_MARKS;
  });

  private readonly lineup = computed(() => toolbarLineupOf(this.surface, this.scenes.scene()));

  /** The bar's cells as this seat has it arranged, the whole of it or the scene's, with what the seat is not offered left out. */
  readonly cells = computed<ToolbarCell[]>(() => this.cellsOf(this.lineup()));

  private cellsOf(lineup: MenuSurface): ToolbarCell[] {
    return toolbarCellsOf(this.menuCommands.entriesOf(this.menuLayouts.layoutOf(lineup)()));
  }

  /**
   * How much wider than it is drawn now the bar comes to be on its widest lineup, in px. It is reckoned
   * by what each lineup holds, as only the one on show can be measured; a part that comes and goes, as
   * whose turn it is, counts on all of them while it stands on this one.
   */
  private toGrow(bar: HTMLElement): number {
    const shown = (custom: MenuCustomName) => bar.querySelector(`[${BAR_PART_MARK}="${custom}"]`) !== null;
    const now = this.reckon(this.cells(), shown);
    const lineups = TOOLBAR_CHOICES.map((choice) => this.cellsOf(toolbarLineupOf(this.surface, choice)));
    return Math.max(0, ...lineups.map((cells) => this.reckon(cells, shown) - now));
  }

  /** About how wide a lineup's cells are side by side; a part that comes and goes is counted where `shows` says. */
  private reckon(cells: readonly ToolbarCell[], shows: (custom: MenuCustomName) => boolean): number {
    const widthOf = ({ entry, switches }: ToolbarCell): number => {
      if (!entry) return switches.length * SWITCH_PX + SWITCHES_ENDS_PX;
      const part = entry.custom === null ? undefined : PART_PX[entry.custom];
      if (part !== undefined) return entry.custom !== null && shows(entry.custom) ? part : 0;
      return Math.max(MARK_PX, nameWidth(this.nameOf(entry) ?? ''));
    };
    return cells.reduce((sum, cell) => sum + widthOf(cell), 0);
  }

  /** Leaves the bar to the hand that has taken hold of it, a finger's or a mouse's. */
  hold(event: MouseEvent | TouchEvent): void {
    const bar = this.bar();
    if (bar) this.home.hold(bar, event);
  }

  /** Takes the bar back from the hand, let go or given up, put where the hand moved it to. */
  release(): void {
    const bar = this.bar();
    if (bar) this.home.release(bar);
  }

  /** What the light that shows where something is finds an entry of the bar by, or the bar itself given none. */
  spotOf(entry?: MenuEntryView): string {
    return entry ? spotKeyOf(this.surface, entry.command.key) : spotKeyOf(this.surface);
  }

  /** What is written on an entry, as every menu writes it (see `MenuCommandService.entryLabel`). */
  labelOf(entry: MenuEntryView): string {
    return this.menuCommands.entryLabel(entry);
  }

  /** What is written under an entry's mark while the bar names its tools: what it is, in few words and without its state. */
  nameOf(entry: MenuEntryView): string | null {
    if (!this.named()) return null;
    const short = entry.label ? null : shortNameKeyOf(entry.command.key);
    return short ? this.t(short) : menuLabelHead(this.labelOf(entry));
  }

  press(entry: MenuEntryView, event?: Event): void {
    this.menuCommands.run(entry.command, { another: isShiftHeld(event) });
  }

  /** Opens the menu of a button on a right-click, as the menu's own buttons do (see `MenuEntryMenuService`). */
  openMenuOf(event: MouseEvent, entry: MenuEntryView): void {
    this.entryMenu.open(event, entry.command, this.labelOf(entry));
  }

  /** Opens the arrangement of the lineup the bar draws now, asked for from the menu of its tabs. */
  arrange(): void {
    this.roomPanels.openMenuEditorOn(this.lineup());
  }

  /** Lists what the full row has put away under the button that stands for it, each by its name. */
  openPutAway(button: HTMLElement): void {
    const bar = this.bar();
    if (!bar) return;
    const away = new Set(cellsPutAway(bar));
    const entries = this.cells()
      .filter((cell) => away.has(cell.id))
      .flatMap((cell) => (cell.entry ? [cell.entry] : cell.switches));
    const { left, bottom } = button.getBoundingClientRect();
    this.contextMenu.open(
      { x: left, y: bottom },
      entries.map((entry) => ({
        name: entry.mark === 'switch' ? checked(entry.markOn, menuLabelHead(this.labelOf(entry))) : this.labelOf(entry),
        enabled: !entry.disabled,
        action: () => this.press(entry),
      })),
      this.t('app.fab.toolsMore'),
      { forGuests: true }
    );
  }
}

/** The name of a switch as a menu writes it, ticked while it is on. */
function checked(on: boolean, name: string): string {
  return `${on ? '☑' : '☐'} ${name}`;
}
