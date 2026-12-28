import { NgClass, NgStyle, NgTemplateOutlet } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { CardGameService } from '@axe/application/card/card-game.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { ResourceSliderService } from '@axe/application/character/resource-slider.service';
import { DiceRollService } from '@axe/application/dice/dice-roll.service';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PieceQuickAction, PieceQuickActionsService } from '@axe/application/tabletop/piece-quick-actions.service';
import { OverviewMemoPreferenceService } from '@axe/application/ui/overview-memo-preference.service';
import { PanelDockService } from '@axe/application/ui/panel-dock.service';
import { PieceOverlayPreferenceService } from '@axe/application/ui/piece-overlay-preference.service';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { clampOr } from '@axe/core/util/clamp';
import { isHtmlTag } from '@axe/core/util/dom-node';
import { turnCache } from '@axe/core/util/turn-cache';
import { Card, CardSideShown } from '@axe/domain/card/card'; //
import { CardStack } from '@axe/domain/card/card-stack'; //
import { type ElementValueField, writeElementField } from '@axe/domain/character/alias-mate-follow';
import { GameCharacter } from '@axe/domain/character/game-character'; //
import { ResourceSliderRange, resourceSliderRange, steppedResourceValue } from '@axe/domain/character/resource-slider';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  DataElementViewMode,
} from '@axe/domain/data/data-element';
import { createCalcPass, evaluateCalcElement } from '@axe/domain/data/data-element-calc-env';
import { MarkDown } from '@axe/domain/data/mark-down';
import {
  buildTableColumnHeaderGroups,
  canRenderAsTable,
  findGapCellInColumn,
  getCellLabel,
  getSelectOptions,
  getTableBodyRows,
  getTableCell,
  getTableColumns,
  isCheckCellChecked,
  isGapColumn,
  isSelectValueChosen,
  isSelectValueListed,
  nextCheckCellValue,
  type TableColumn as OverviewTableColumn,
  type TableColumnHeaderGroup as OverviewTableColumnHeaderGroup,
} from '@axe/domain/data/table-layout';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { TextNote } from '@axe/domain/tabletop/text-note'; //
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { detailPlacement } from '@axe/features/inventory/overview-panel/overview-placement';
import { WhiteBoardFaceComponent } from '@axe/features/tabletop/white-board/white-board-face.component';
import { CardFacePreviewComponent } from '@axe/ui/components/card-face-preview/card-face-preview.component';
import { DraggableDirective } from '@axe/ui/directives/draggable.directive';
import { SliderFillDirective } from '@axe/ui/directives/slider-fill.directive';
import { LinkifyPipe } from '@axe/ui/pipes/linkify.pipe';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { edgeDetailAnchor, EdgeDetailSeat } from '@axe/ui/tabletop/edge-detail-layout';
import { escapeHtml } from '@axe/ui/text-decoration/decorate-chat-text';
import { formattedTextHtml } from '@axe/ui/text-decoration/formatted-text-html';
import { TranslocoModule } from '@jsverse/transloco';

/** How far the mouse may be from where it was as a detail opened and not have moved, in pixels. */
const TOUCH_SLACK_PX = 2;

@Component({
  selector: 'overview-panel',
  templateUrl: './overview-panel.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SliderFillDirective,
    DraggableDirective,
    NgTemplateOutlet,
    NgClass,
    NgStyle,
    FormsModule,
    LinkifyPipe,
    SafePipe,
    TranslocoModule,
    CardFacePreviewComponent,
    WhiteBoardFaceComponent,
  ],
  host: {
    class: 'block',
    '(click)': 'onClick($event)',
  },
})
export class OverviewPanelComponent {
  private readonly inventoryService = inject(GameObjectInventoryService);
  protected readonly names = inject(PieceNameService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly domSanitizer = inject(DomSanitizer);
  private readonly imageStorage = inject(ImageStorage);
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly memoPreference = inject(OverviewMemoPreferenceService);
  private readonly resourceSliders = inject(ResourceSliderService);
  private readonly disclosureService = inject(DisclosureService);
  private readonly cardGame = inject(CardGameService);
  private readonly diceRoll = inject(DiceRollService);
  private readonly destroyRef = inject(DestroyRef);

  /**
   * Whether this seat may write what the detail shows: of an object it may handle
   * (`RolePermissionService.canHandle`), as a guest may none and a player the room keeps to their own
   * pieces only their own and those everyone may use. Every field, box and slider here asks it.
   */
  protected get canEdit(): boolean {
    return this.rolePermission.canHandle(this.tabletopObject);
  }

  /**
   * Writes a value typed into a field of a piece, and carries it to the items sharing an alias with it,
   * where this seat may write it ({@link canEdit}).
   */
  protected writeField(element: DataElement, field: ElementValueField, value: number | string): void {
    if (this.canEdit) writeElementField(element, field, value);
  }

  private readonly quickActions = inject(PieceQuickActionsService);
  private readonly overlay = inject(PieceOverlayPreferenceService);
  private readonly dock = inject(PanelDockService);

  /** The mark each thing to do with a piece goes by, in the row at the foot of its detail. */
  protected readonly quickActionIcons: Readonly<Record<PieceQuickAction, string>> = {
    detail: 'assignment_ind',
    palette: 'chat',
    remote: 'settings_remote',
    buff: 'auto_fix_high',
    target: 'my_location',
    menu: 'more_horiz',
  };

  /** What each of them is called there. */
  protected readonly quickActionLabels: Readonly<Record<PieceQuickAction, string>> = {
    detail: 'feature.inventory.overview.actionDetail',
    palette: 'feature.inventory.overview.actionPalette',
    remote: 'feature.inventory.overview.actionRemote',
    buff: 'feature.inventory.overview.actionBuff',
    target: 'feature.inventory.overview.actionTarget',
    menu: 'feature.inventory.overview.actionMenu',
  };

  /**
   * What the row at the foot of a piece's detail offers: what the piece's own menu would offer this
   * seat, while this seat has the row shown. A detail pinned to an edge of the screen is for reading
   * from across the table and offers nothing.
   */
  protected quickActionsOf(character: GameCharacter): readonly PieceQuickAction[] {
    if (this.edgeSeat !== null || !this.overlay.actions()) return [];
    return this.quickActions.offered(character);
  }

  /** Does one of them, as picking it from the piece's menu would; the menu itself opens where it was pressed. */
  protected runQuickAction(character: GameCharacter, action: PieceQuickAction, event: MouseEvent): void {
    event.stopPropagation();
    this.quickActions.run(character, action, { x: event.clientX, y: event.clientY, z: 0 });
  }

  /** Whether what is left of a resource has a step down and a step up beside it: for a seat that may write it, beside the piece. */
  protected get stepsResources(): boolean {
    return this.canEdit && this.edgeSeat === null;
  }

  /**
   * Moves what is left of a resource one step, written the way typing into its box writes it. A
   * step stops at the ends of the span its slider runs over.
   */
  protected stepResource(element: DataElement, by: 1 | -1): void {
    if (!this.canEdit) return;
    const next = steppedResourceValue(Number(element.currentValue), by, this.resourceSliderSpan(element));
    if (next !== Number(element.currentValue)) writeElementField(element, 'currentValue', next);
  }

  /** Where a resource's slider is being dragged to, by element, shown in its box before anything is written. */
  private readonly sliderPreview = signal<ReadonlyMap<string, number>>(new Map());

  /** Whether a resource is moved with a slider here as well as typed. */
  hasResourceSlider(element: DataElement): boolean {
    return this.resourceSliders.shows(element);
  }

  /** The span a resource's slider runs over: from its minimum, 0 with none, to its maximum; null with nothing to slide over. */
  resourceSliderSpan(element: DataElement): ResourceSliderRange | null {
    return resourceSliderRange(String(element.effectiveMin ?? ''), String(element.value ?? ''));
  }

  /** What a resource's box shows as left: where its slider is being dragged to, or what the resource holds. */
  shownCurrentValue(element: DataElement): number | string {
    return this.sliderPreview().get(element.identifier) ?? element.currentValue;
  }

  /** Shows where a resource's slider is being dragged to, without writing it yet. */
  previewSliderValue(element: DataElement, event: Event): void {
    if (!this.canEdit) return;
    const next = new Map(this.sliderPreview());
    next.set(element.identifier, (event.target as HTMLInputElement).valueAsNumber);
    this.sliderPreview.set(next);
  }

  /**
   * Writes where a resource's slider was let go as what is left of it, once, so a drag across it is
   * one change on the piece rather than one for every step. The maximum is left alone, and a seat
   * that may not edit the table writes nothing.
   */
  commitSliderValue(element: DataElement, event: Event): void {
    const next = new Map(this.sliderPreview());
    next.delete(element.identifier);
    this.sliderPreview.set(next);
    if (!this.canEdit) return;
    writeElementField(element, 'currentValue', (event.target as HTMLInputElement).valueAsNumber);
  }

  /**
   * Whether the reader may see the details of the panel's object; characters, notes, cards and dice
   * follow their disclosure, and anything else is always shown.
   */
  canViewObject(): boolean {
    const object = this.tabletopObject;
    if (
      object instanceof GameCharacter ||
      object instanceof TextNote ||
      object instanceof Card ||
      object instanceof DiceSymbol
    ) {
      return this.disclosureService.canView(object);
    }
    return true;
  }

  /** Sets a check field on the object from its tick box; ignored for a reader who may not edit the table. */
  setCheckValue(element: DataElement, value: number): void {
    if (!this.canEdit) return;
    element.value = value;
  }

  readonly draggablePanel = viewChild.required<ElementRef<HTMLElement>>('draggablePanel');
  tabletopObject: TabletopObject | null = null;

  left: number = 0;
  top: number = 0;
  rotationDegrees: number = 0;
  /** Set when this panel is one of the details pinned around the screen; null beside a piece. */
  edgeSeat: EdgeDetailSeat | null = null;
  /** Told whenever a pinned detail has been placed, so its owner can see what it now covers. */
  placementListener: (() => void) | null = null;

  /**
   * Whether a seat that may read the front of the card this panel shows face down asked, from the
   * panel, to see the front. It lasts as long as the panel, so the next overview of the card opens
   * on the side it lies on again.
   */
  readonly frontAsked = signal(false);

  /**
   * The picture the panel shows: for a card, its front where the panel shows the front
   * ({@link showsCardFront}) and its back otherwise, and for anything else its own picture.
   */
  readonly imageUrl = computed(() => {
    this.objectChange.fileVersion();
    const object = this.tabletopObject;
    if (!object) return '';
    this.objectChange.versionOf(object.identifier)();
    if (object instanceof Card) {
      return (this.showsCardFront(object) ? object.frontImage : object.backImage)?.url ?? '';
    }
    return object.imageFile ? object.imageFile.url : '';
  });
  readonly hasImage = computed(() => this.imageUrl().length > 0);

  /**
   * The card the panel previews with the words over its picture, and which side of it the picture
   * is of: the card's front where the panel shows the front ({@link showsCardFront}), its back where
   * the back carries words, a stack's top card as the table shows it, or null for anything else,
   * which the panel shows as a plain picture.
   */
  get overviewFace(): { card: Card; side: CardSideShown } | null {
    const object = this.tabletopObject;
    if (object instanceof Card) {
      if (this.showsCardFront(object)) return { card: object, side: 'front' };
      return object.wordsShownOn('back').length > 0 ? { card: object, side: 'back' } : null;
    }
    if (object instanceof CardStack) return object.topCard ? { card: object.topCard, side: 'seen' } : null;
    return null;
  }

  /** Whether the panel's object is a card whose front, name and data the panel shows. */
  readsCardFront(): boolean {
    const object = this.tabletopObject;
    return object instanceof Card && this.showsCardFront(object);
  }

  /**
   * Whether the panel offers to show the front of its card: the card is one whose front this seat may
   * read, as the game master may read any, that the panel shows by its back because it lies so.
   */
  offersCardFront(): boolean {
    const object = this.tabletopObject;
    return object instanceof Card && this.cardGame.canReadFront(object) && !object.isFrontOpenTo(false);
  }

  /** Shows the front of the card the panel shows face down, or its back again. */
  toggleCardFront(): void {
    this.frontAsked.update((asked) => !asked);
  }

  /**
   * Whether the panel shows a card's front, with its name and its data: where the front is open to
   * this seat as it is to a player sitting there (`Card.isFrontOpenTo`), so a card lying face down
   * shows the game master its back as it shows everyone, or where a seat that may read the front
   * asked for it from the panel ({@link frontAsked}).
   */
  private showsCardFront(card: Card): boolean {
    return this.cardGame.canReadFront(card) && (card.isFrontOpenTo(false) || this.frontAsked());
  }

  /** Whether this seat may read a die's face and the data it holds. */
  readsDieFace(die: DiceSymbol): boolean {
    return this.diceRoll.readsFace(die);
  }

  /** Whether the table shows this seat a die's name, which the panel shows the same way. */
  showsDieName(die: DiceSymbol): boolean {
    return this.diceRoll.showsName(die);
  }

  /** The whiteboard whose face the panel shows, or null for anything else. */
  get faceWhiteBoard(): WhiteBoard | null {
    return this.tabletopObject instanceof WhiteBoard ? this.tabletopObject : null;
  }

  /**
   * Moves whenever the object or any of its data does, which is what redraws the panel.
   *
   * The panel reads the object straight off the model - whose a die is, whether its face is on
   * show - so something drawn has to change for those to be read again. The object's version moves
   * with all of its data too, the memo kept with a character among it, however deep.
   */
  readonly objectVersion = computed(() => {
    if (!this.tabletopObject) return 0;
    return this.objectChange.versionOf(this.tabletopObject.identifier)();
  });

  /**
   * The piece a detail drawn as a piece's is of: null for another object drawn so, as one of a kind with
   * no detail of its own is, which has a name, a picture and fields but no memo and nothing to do from it.
   */
  protected pieceOf(object: TabletopObject): GameCharacter | null {
    return object instanceof GameCharacter ? object : null;
  }

  /** The character whose memo is being written on the card, kept on show while it is, however short. */
  protected readonly memoInHand = signal<string | null>(null);

  /** What the memo kept with a character says, empty while nothing is written. */
  protected memoOf(character: GameCharacter): string {
    return character.note;
  }

  /** Whether a character has a memo for the card to switch to, or one being written on it. */
  protected hasMemo(character: GameCharacter): boolean {
    return character.note.length > 0 || this.memoInHand() === character.identifier;
  }

  /** Whether the card shows a character's memo rather than its status: chosen so, and there is one. */
  protected showingMemo(character: GameCharacter): boolean {
    return this.memoPreference.showsMemo() && this.hasMemo(character);
  }

  /** Switches every card this reader opens between the status and the memo. */
  protected toggleMemo(): void {
    this.memoPreference.toggle();
  }

  /** Writes a character's memo from the card; nothing for a reader who may not edit the table. */
  protected writeMemo(character: GameCharacter, text: string): void {
    if (!this.canEdit) return;
    character.note = text;
  }

  /**
   * The data fields the panel lists for the object.
   *
   * They are the fields the inventory shows for it. For a character, fields marked to pop up or
   * picked for its overview are added too, kept in inventory order, and a field is left out when a
   * field containing it is already listed.
   */
  get inventoryDataElms(): DataElement[] {
    if (!this.tabletopObject) return [];
    const char = this.tabletopObject instanceof GameCharacter ? this.tabletopObject : null;
    if (char) {
      const customPopupElements = this.getCustomPopupElements(char);
      const inventoryElements = this.getInventoryTags(this.tabletopObject).filter((e): e is DataElement => e != null);
      if (customPopupElements.length < 1) return inventoryElements;
      return this.mergePopupElementsByInventoryOrder(inventoryElements, customPopupElements);
    }
    return this.getInventoryTags(this.tabletopObject).filter((e) => e != null);
  }

  private mergePopupElementsByInventoryOrder(
    inventoryElements: readonly DataElement[],
    customPopupElements: readonly DataElement[]
  ): DataElement[] {
    const result: DataElement[] = [];

    const appendUnique = (element: DataElement): void => {
      if (result.some((shownElement) => shownElement === element || this.isAncestorOf(shownElement, element))) return;
      for (let index = result.length - 1; index >= 0; index--) {
        if (this.isAncestorOf(element, result[index])) result.splice(index, 1);
      }
      result.push(element);
    };

    for (const inventoryElement of inventoryElements) {
      appendUnique(this.findCustomPopupAncestorOrSelf(inventoryElement, customPopupElements) ?? inventoryElement);
    }
    for (const customElement of customPopupElements) appendUnique(customElement);

    return result;
  }

  private findCustomPopupAncestorOrSelf(
    element: DataElement,
    customPopupElements: readonly DataElement[]
  ): DataElement | null {
    return (
      customPopupElements.find(
        (customElement) => customElement === element || this.isAncestorOf(customElement, element)
      ) ?? null
    );
  }

  private getCustomPopupElements(character: GameCharacter): DataElement[] {
    const detail = character.detailDataElement;
    if (!detail) return [];

    const elements: DataElement[] = [];
    const usedIds = new Set<string>();
    const collect = (dataElement: DataElement): void => {
      if (dataElement.getAttribute(DataElementAttribute.POPUP) === 'true') {
        elements.push(dataElement);
        usedIds.add(dataElement.identifier);
      }
      for (const child of dataElement.children) collect(child);
    };
    for (const child of detail.children) collect(child);

    for (const id of character.overViewDataTags) {
      if (usedIds.has(id)) continue;
      const element = this.objectStore.get<DataElement>(id);
      if (!element) continue;
      elements.push(element);
      usedIds.add(id);
    }

    const selectedIds = new Set(elements.map((element) => element.identifier));
    return elements.filter((element) => !this.hasSelectedPopupAncestor(element, selectedIds));
  }

  private hasSelectedPopupAncestor(element: DataElement, selectedIds: ReadonlySet<string>): boolean {
    let node = element.parent instanceof DataElement ? element.parent : null;
    while (node) {
      if (selectedIds.has(node.identifier)) return true;
      node = node.parent instanceof DataElement ? node.parent : null;
    }
    return false;
  }

  private isAncestorOf(ancestor: DataElement, element: DataElement): boolean {
    let node = element.parent instanceof DataElement ? element.parent : null;
    while (node) {
      if (node === ancestor) return true;
      node = node.parent instanceof DataElement ? node.parent : null;
    }
    return false;
  }

  /** Whether a data field is set to show as a table and has the rows and columns to draw one. */
  shouldRenderTableView(element: DataElement): boolean {
    return (
      element.viewMode === DataElementViewMode.TABLE &&
      canRenderAsTable(element) &&
      this.getTableRows(element).length > 0 &&
      this.getTableColumns(element).length > 0
    );
  }

  /** The body rows of a data field drawn as a table. */
  getTableRows(element: DataElement): DataElement[] {
    return getTableBodyRows(element);
  }

  /** The columns of a data field drawn as a table. */
  getTableColumns(element: DataElement): OverviewTableColumn[] {
    return getTableColumns(element);
  }

  /** Whether any of the table's columns belongs to a group, which adds a grouped header row. */
  hasTableColumnGroups(element: DataElement): boolean {
    return this.getTableColumns(element).some((column) => column.group.length > 0);
  }

  /** The grouped header cells spanning the table's columns. */
  getTableColumnHeaderGroups(element: DataElement): OverviewTableColumnHeaderGroup[] {
    return buildTableColumnHeaderGroups(this.getTableColumns(element));
  }

  /** The caption set for the table's row header column; empty when none is set. */
  getTableRowHeaderLabel(element: DataElement): string {
    return element.getAttribute(DataElementAttribute.ROW_HEADER_LABEL).trim();
  }

  /** The cell of a table row in the named column, or null when the row has none. */
  getTableCell(row: DataElement, columnName: string): DataElement | null {
    return getTableCell(row, columnName);
  }

  /** Whether a table column is a gap between data columns, whose gap cell carries a check in the header. */
  isGapTableColumn(column: OverviewTableColumn): boolean {
    return isGapColumn(column);
  }

  /** Whether a gap column's check is ticked; false when the column has no gap cell. */
  isGapTableColumnActive(element: DataElement, column: OverviewTableColumn): boolean {
    const gapCell = this.getGapTableColumnCell(element, column);
    return gapCell ? this.isTableCheckCellChecked(gapCell) : false;
  }

  /** The header title of a gap column: its gap cell's text, or the column's own label. */
  getGapTableColumnTitle(element: DataElement, column: OverviewTableColumn): string {
    const gapCell = this.getGapTableColumnCell(element, column);
    return gapCell ? this.getTableCellLabel(gapCell) || column.label : column.label;
  }

  /**
   * Flips a gap column's check from its header, keeping the click from reaching the rest of the
   * panel; does nothing for other columns.
   */
  toggleGapTableColumn(element: DataElement, column: OverviewTableColumn, event?: Event): void {
    if (!this.isGapTableColumn(column)) return;
    event?.stopPropagation();
    const gapCell = this.getGapTableColumnCell(element, column);
    if (!gapCell) return;
    this.toggleTableCheckCell(gapCell);
  }

  /** Sets a gap column's check from its header tick box; ignored for a reader who may not edit the table. */
  setGapTableColumnActive(element: DataElement, column: OverviewTableColumn, event: Event): void {
    if (!this.canEdit) return;
    event.stopPropagation();
    const gapCell = this.getGapTableColumnCell(element, column);
    if (!gapCell) return;
    const checked = isHtmlTag(event.target, 'input') ? event.target.checked : !this.isTableCheckCellChecked(gapCell);
    gapCell.value = checked ? 1 : 0;
  }

  private getGapTableColumnCell(element: DataElement, column: OverviewTableColumn): DataElement | null {
    return findGapCellInColumn(element, column);
  }

  /** Every cell asks while the table is being drawn, and they all read the same sheets. */
  private readonly calcPass = turnCache(createCalcPass);

  /**
   * The text shown in a table cell: current over maximum for a resource, the cell text for a check,
   * the result for a calculation, and otherwise the value with its whitespace collapsed.
   */
  getTableCellDisplayText(cell: DataElement): string {
    switch (cell.fieldType) {
      case DataElementFieldType.RESOURCE:
        return `${cell.currentValue}/${cell.value}`;
      case DataElementFieldType.CHECK:
        return getCellLabel(cell);
      case DataElementFieldType.CALC:
        return evaluateCalcElement(cell, this.calcPass());
      default:
        return String(cell.value ?? '')
          .replace(/\s+/g, ' ')
          .trim();
    }
  }

  /** Whether a data field is a calculation, which is shown as its result. */
  isCalcElement(element: DataElement): boolean {
    return element.fieldType === DataElementFieldType.CALC;
  }

  /** The evaluated result of a calculation field. */
  calcText(element: DataElement): string {
    return evaluateCalcElement(element, this.calcPass());
  }

  /** The choices a select cell offers. */
  getTableSelectOptions(cell: DataElement): string[] {
    return getSelectOptions(cell);
  }

  /** Whether a select cell's current value is one of its choices. */
  isTableSelectValueListed(cell: DataElement): boolean {
    return isSelectValueListed(cell);
  }

  /** Whether a choice is the one a select cell holds. */
  isTableSelectChosen(cell: DataElement, option: string): boolean {
    return isSelectValueChosen(cell, option);
  }

  /**
   * Writes a select cell's value from its dropdown's change event; ignored for a reader who may not
   * edit the table.
   */
  setTableSelectCellValueFromEvent(cell: DataElement, event: Event): void {
    if (!this.canEdit) return;
    cell.value = isHtmlTag(event.target, 'select') ? event.target.value : '';
  }

  /**
   * The URL of an image field's picture, looked up in image storage by identifier; a value that is
   * not a stored image is used as a URL itself.
   */
  getTableCellImageUrl(cell: DataElement): string {
    this.objectChange.fileVersion();
    const value = String(cell.value ?? '').trim();
    return this.imageStorage.get(value)?.url ?? value;
  }

  /** Whether an image field asks to be shown at its original size in the overview. */
  isImagePopupOriginal(element: DataElement): boolean {
    return element.getAttribute(DataElementAttribute.IMAGE_POPUP_ORIGINAL) === 'true';
  }

  /** The text set on a cell, which a check cell shows as its label. */
  getTableCellLabel(cell: DataElement): string {
    return getCellLabel(cell);
  }

  /** The colour a field's current value is written in, or null to leave it to the stylesheet. */
  getPopupCurrentValueColor(element: DataElement): string | null {
    const color = element.nowValueColor.trim();
    return color.length > 0 ? color : null;
  }

  /** Whether a check cell is ticked. */
  isTableCheckCellChecked(cell: DataElement): boolean {
    return isCheckCellChecked(cell);
  }

  /** Moves a check cell to its next value; ignored for a reader who may not edit the table. */
  toggleTableCheckCell(cell: DataElement, event?: Event): void {
    if (!this.canEdit) return;
    cell.value = nextCheckCellValue(cell, event);
  }

  /** The top-level fields of the object's detail data; empty when it has none. */
  get dataElms(): DataElement[] {
    return this.tabletopObject && this.tabletopObject.detailDataElement
      ? this.tabletopObject.detailDataElement.children.filter((e) => e != null)
      : [];
  }
  /** Whether the object has any detail fields to list. */
  get hasDataElms(): boolean {
    return this.dataElms.length > 0;
  }

  /** The top-level fields of the object's common data; empty when it has none. */
  get rangeElms(): DataElement[] {
    return this.tabletopObject && this.tabletopObject.commonDataElement
      ? this.tabletopObject.commonDataElement.children.filter((e) => e != null)
      : [];
  }
  /** Whether the object has any common data fields to list. */
  get hasRangeElms(): boolean {
    return this.rangeElms.length > 0;
  }

  /** The marker the inventory uses for a line break inside a field's value. */
  get newLineString(): string {
    return this.inventoryService.newLineString;
  }
  /** Whether a pointer drag is under way, during which the panel lets pointer events pass through. */
  get isPointerDragging(): boolean {
    return this.pointerDeviceService.isDragging;
  }

  /**
   * The pointer-events classes for the panel, which takes no input during a drag or while pinned to
   * a screen edge.
   */
  get pointerEventsStyle(): Record<string, boolean> {
    // A detail pinned to an edge is for reading from across the table, so it takes no input at all.
    const interactive = !this.isPointerDragging && this.edgeSeat === null;
    return { 'pointer-events-auto': interactive, 'pointer-events-none': !interactive };
  }

  isOpenImageView: boolean = false;

  constructor() {
    afterNextRender(() => {
      if (this.edgeSeat) {
        this.applyEdgePlacement();
        this.followOwnSize(() => this.applyEdgePlacement());
        return;
      }
      this.placeBesidePointer();
      this.followOwnSize(() => this.placeBesidePointer());
      const panel: HTMLElement = this.draggablePanel().nativeElement;
      const touched = (event: Event) => {
        if (event.type !== 'pointermove' || this.movedFromWhereItOpened(event as PointerEvent)) this.touched = true;
      };
      for (const kind of ['pointermove', 'pointerdown', 'wheel', 'focusin'] as const)
        panel.addEventListener(kind, touched);
    });
  }

  /**
   * Places a pinned detail against its edge of the table's part of the screen, clear of the panels
   * docked beside it.
   *
   * Everything else that moves the panel — the first render, a picture that finished
   * loading, a window resized under it — ends here, so this is the last word on where a
   * pinned detail sits.
   */
  applyEdgePlacement(): void {
    const seat = this.edgeSeat;
    if (!seat) return;

    const panel: HTMLElement = this.draggablePanel().nativeElement;
    const view = panel.ownerDocument.defaultView ?? window;
    const anchor = edgeDetailAnchor(seat, panel.offsetWidth, panel.offsetHeight, this.dock.tableRangeIn(view));
    panel.style.left = anchor.left + 'px';
    panel.style.top = anchor.top + 'px';
    this.placementListener?.();
  }

  /** Whether a pinned detail lies over the given point on the screen. */
  coversPoint(x: number, y: number): boolean {
    if (!this.edgeSeat) return false;

    const rect = this.draggablePanel().nativeElement.getBoundingClientRect();
    if (!(rect.width > 0) || !(rect.height > 0)) return false;
    return rect.left <= x && x <= rect.right && rect.top <= y && y <= rect.bottom;
  }

  /**
   * Takes a pinned detail out of sight without taking it apart.
   *
   * Hiding it rather than removing it keeps its size measurable, which is what the
   * placement and the size watch both read.
   */
  setPointerHidden(hidden: boolean): void {
    this.draggablePanel().nativeElement.style.visibility = hidden ? 'hidden' : '';
  }

  /**
   * A detail grows as its picture and its numbers arrive, and has to keep its distance from the edge
   * it is pinned to, or from the pointer and the piece under it.
   */
  private followOwnSize(place: () => void): void {
    if (typeof ResizeObserver !== 'function') return;

    const observer = new ResizeObserver(place);
    observer.observe(this.draggablePanel().nativeElement);
    this.destroyRef.onDestroy(() => observer.disconnect());
  }

  /**
   * Places the detail beside the pointer, clear of it and of the piece under it and inside the window
   * it is in, by the box it is seen in (see `detailPlacement`), as it opens and again each time it
   * grows or shrinks, until the reader has touched it: moved the mouse over it, pressed in it, scrolled
   * it, focused it, or moved it.
   */
  placeBesidePointer(): void {
    if (this.touched) return;
    const panel: HTMLElement = this.draggablePanel().nativeElement;
    const placed = this.placedBesidePointer;
    if (placed && (panel.style.left !== placed.left || panel.style.top !== placed.top)) return;
    const view = panel.ownerDocument.defaultView ?? window;
    const { left, top } = detailPlacement(
      { x: this.left, y: this.top },
      { width: panel.offsetWidth, height: panel.offsetHeight },
      { width: view.innerWidth, height: view.innerHeight },
      this.rotationDegrees
    );
    panel.style.left = left + 'px';
    panel.style.top = top + 'px';
    this.placedBesidePointer = { left: panel.style.left, top: panel.style.top };
  }

  /**
   * Whether the mouse, moving over the detail, has moved from where it was as the detail opened beside
   * it, read by where it is rather than by how far a move says it went, which a browser may not tell.
   */
  private movedFromWhereItOpened(event: PointerEvent): boolean {
    return Math.hypot(event.clientX - this.left, event.clientY - this.top) > TOUCH_SLACK_PX;
  }

  /** Where the detail was last placed beside the pointer; null before it has been. */
  private placedBesidePointer: { readonly left: string; readonly top: string } | null = null;
  /**
   * Whether the reader has moved the mouse over the detail, pressed in it, scrolled it or focused it,
   * after which it stays put; a detail that opens under a mouse at rest is not touched by that.
   */
  private touched = false;

  /** Opens or closes the enlarged view of the object's picture. */
  chanageImageView(isOpen: boolean) {
    this.isOpenImageView = isOpen;
  }

  private getInventoryTags(gameObject: TabletopObject): (DataElement | null)[] {
    return this.inventoryService.tableInventory.dataElementsOf(gameObject) ?? [];
  }

  /** The width of a note's overview, from the note's own setting held between 250 and 800 pixels. */
  get overViewNoteWidth(): number {
    return clampOr((this.tabletopObject as TextNote | null)?.overViewWidth, 250, 800, 250);
  }

  /** The tallest a note's overview grows, from the note's own setting held between 250 and 1000 pixels. */
  get overViewNoteMaxHeight(): number {
    return clampOr((this.tabletopObject as TextNote | null)?.overViewMaxHeight, 250, 1000, 250);
  }

  /**
   * The width of a character's overview, from the character's own setting held between 270 and 800
   * pixels.
   */
  get overViewCharacterWidth(): number {
    return clampOr((this.tabletopObject as GameCharacter | null)?.overViewWidth, 270, 800, 270);
  }

  /**
   * The tallest a character's overview grows, from the character's own setting held between 250 and
   * 1000 pixels.
   */
  get overViewCharacterMaxHeight(): number {
    return clampOr((this.tabletopObject as GameCharacter | null)?.overViewMaxHeight, 250, 1000, 250);
  }

  /** The card or card stack the overview is of, or null for anything else. */
  private get cardLike(): Card | CardStack | null {
    const object = this.tabletopObject;
    return object instanceof Card || object instanceof CardStack ? object : null;
  }

  /**
   * The width of a card's or card stack's overview, from its own setting held between 250 and 1000
   * pixels.
   */
  get overViewCardWidth(): number {
    return clampOr(this.cardLike?.overViewWidth, 250, 1000, 250);
  }

  /**
   * The room left for a card's text in its overview, less the frame and, when there is a picture,
   * the picture's column.
   */
  get overViewCardWidthNoMargin(): number {
    if (this.hasImage()) return this.overViewCardWidth - 60 - 12 - 2;

    return this.overViewCardWidth - 12 - 2;
  }

  /**
   * The tallest a card's or card stack's overview grows, from its own setting held between 250 and
   * 1000 pixels.
   */
  get overViewCardMaxHeight(): number {
    return clampOr(this.cardLike?.overViewMaxHeight, 250, 1000, 250);
  }

  /** Escapes a field's text for HTML, before any links in it are turned into anchors. */
  readonly escapeHtml = escapeHtml;

  /**
   * The room's markdown helper, looked up under its identifier or the misspelled one older peers
   * still use; null in a room that holds neither.
   */
  get markdown(): MarkDown | null {
    return this.objectStore.get<MarkDown>('markdown') ?? this.objectStore.get<MarkDown>('markdwon');
  }

  /**
   * Renders a markdown field's text as trusted HTML, with its check boxes and tables drawn and its
   * line breaks kept.
   *
   * The check boxes get ids from `baseId`, which is how a click on one is traced back to the field.
   * A room without the markdown helper shows the text as it was written.
   */
  escapeHtmlMarkDown(text: string, baseId: string): SafeHtml {
    const markdown = this.markdown;
    const html = markdown ? markdown.markDownTable(markdown.markDownCheckBox(text, baseId)) : escapeHtml(text);
    return this.domSanitizer.bypassSecurityTrustHtml(html.replace(/\n/g, '<br>'));
  }

  /**
   * Passes a click on the panel to the markdown helper, which ticks the markdown check box it
   * landed on, if any.
   */
  onClick(event: MouseEvent) {
    this.markdown?.changeMarkDownCheckBox((event.target as HTMLElement).id, event.timeStamp);
  }

  /**
   * Words drawn with formatting, for a shared note's body or a long text item set to be drawn that
   * way; shown to be read here, and written in the sheet or on the table.
   */
  protected formattedHtml(text: string | number): string {
    return formattedTextHtml(`${text ?? ''}`);
  }

  protected editCheckedIds = new Set<string>();

  /** Whether a URL field is being edited, which shows its input in place of the link. */
  isEditUrl(dataElmIdentifier: string) {
    return this.editCheckedIds.has(dataElmIdentifier);
  }

  /** Whether a field's text starts with http:// or https://, and so is shown as a link. */
  isUrlText(text: string) {
    if (text.match(/^https:\/\//)) return true;
    if (text.match(/^http:\/\//)) return true;
    return false;
  }

  /** Switches a URL field between being edited and being shown as a link. */
  changeChk(dataElmIdentifier: string) {
    if (this.editCheckedIds.has(dataElmIdentifier)) {
      this.editCheckedIds.delete(dataElmIdentifier);
    } else {
      this.editCheckedIds.add(dataElmIdentifier);
    }
  }

  /** Keeps a URL field in edit mode once its input takes focus. */
  textFocus(dataElmIdentifier: string) {
    this.editCheckedIds.add(dataElmIdentifier);
  }
}
