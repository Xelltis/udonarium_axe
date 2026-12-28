import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ResourceSliderService } from '@axe/application/character/resource-slider.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { RangeShapeInvokeService } from '@axe/application/tabletop/range-shape-invoke.service';
import { BottomSheetService } from '@axe/application/ui/bottom-sheet.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PanelService } from '@axe/application/ui/panel.service';
import { UiSignalService } from '@axe/application/ui/ui-signal.service';
import { ViewportService } from '@axe/application/ui/viewport.service';
import { withdrawnWindow } from '@axe/application/ui/withdrawn-window';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { isElementNode } from '@axe/core/util/dom-node';
import { isOffDefault, readDefault } from '@axe/domain/character/default-value';
import { owningCharacterOf } from '@axe/domain/character/owning-character';
import { ResourceSliderRange } from '@axe/domain/character/resource-slider';
import { basicFieldLabelKey } from '@axe/domain/data/basic-field';
import {
  DataElement,
  DataElementAttribute,
  DataElementFieldType,
  type DataElementFieldTypeValue,
  DataElementRole,
  DataElementViewMode,
} from '@axe/domain/data/data-element';
import { calcSourceRoot, evaluateCalcElement } from '@axe/domain/data/data-element-calc-env';
import { getSelectOptions } from '@axe/domain/data/table-layout';
import {
  openAddFieldPicker,
  openDataElementEditor,
} from '@axe/features/data-element/data-element-editor/open-data-element-editor';
import {
  buildContainerActions,
  buildFieldActions,
  buildMoveActions,
  type DataElementAction,
  type DataElementActionId,
  toContextMenuActions,
} from '@axe/features/data-element/game-data-element/data-element-actions';
import { DataElementDrafts } from '@axe/features/data-element/game-data-element/data-element-drafts';
import { DataElementEditService } from '@axe/features/data-element/game-data-element/data-element-edit.service';
import { IN_DATA_ELEMENT_SHEET } from '@axe/features/data-element/game-data-element/data-element-sheet-host';
import { DataElementStructureDrag } from '@axe/features/data-element/game-data-element/data-element-structure-drag';
import { ElementTemplateMenuComponent } from '@axe/features/data-element/game-data-element/element-template-menu.component';
import { FIELD_TYPE_CATALOG } from '@axe/features/data-element/game-data-element/field-type-catalog';
import { type SiblingMove } from '@axe/features/data-element/game-data-element/game-data-element-structure-ops';
import { GameDataElementTableViewComponent } from '@axe/features/data-element/game-data-element/game-data-element-table-view.component';
import {
  fieldHasOptions,
  isTableCellField as isTableCellFieldShared,
  isUrlText,
  tableCellTop,
} from '@axe/features/data-element/game-data-element/game-data-element-utils';
import { HeadingIconPickerComponent } from '@axe/features/data-element/game-data-element/heading-icon-picker.component';
import { numericInputMode } from '@axe/features/data-element/game-data-element/value-stepper';
import { GameDataElementFieldOptionsComponent } from '@axe/features/data-element/game-data-element-field-options/game-data-element-field-options.component';
import { GameDataElementRangeShapeComponent } from '@axe/features/data-element/game-data-element-range-shape/game-data-element-range-shape.component';
import { TableBuilderLauncher } from '@axe/features/data-element/table-builder/table-builder-launcher.service';
import { FileSelecterComponent } from '@axe/ui/components/file-selecter/file-selecter.component';
import { TextFormatSwitchComponent } from '@axe/ui/components/text-format-switch/text-format-switch.component';
import { NgSelectWindowDirective } from '@axe/ui/directives/ng-select-window.directive';
import { SliderFillDirective } from '@axe/ui/directives/slider-fill.directive';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { LinkifyPipe } from '@axe/ui/pipes/linkify.pipe';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { escapeHtml } from '@axe/ui/text-decoration/decorate-chat-text';
import { formattedTextHtml } from '@axe/ui/text-decoration/formatted-text-html';
import { TranslocoModule } from '@jsverse/transloco';
import { NgOptionComponent, NgSelectComponent } from '@ng-select/ng-select';

export { STEP_COMMIT_MS } from '@axe/features/data-element/game-data-element/data-element-drafts';

@Component({
  selector: 'game-data-element, [game-data-element]',
  templateUrl: './game-data-element.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    SliderFillDirective,
    TextTooltipDirective,
    FormsModule,
    LinkifyPipe,
    SafePipe,
    NgSelectComponent,
    NgOptionComponent,
    NgSelectWindowDirective,
    GameDataElementTableViewComponent,
    TranslocoModule,
    GameDataElementRangeShapeComponent,
    GameDataElementFieldOptionsComponent,
    HeadingIconPickerComponent,
    ElementTemplateMenuComponent,
    TextFormatSwitchComponent,
  ],
  providers: [TableBuilderLauncher],
  host: {
    class:
      "relative [&.elm-drop-before]:before:content-[''] [&.elm-drop-before]:before:absolute [&.elm-drop-before]:before:inset-x-0 [&.elm-drop-before]:before:top-0 [&.elm-drop-before]:before:h-0.5 [&.elm-drop-before]:before:max-h-[calc(var(--gde-row-min)*1.5)] [&.elm-drop-before]:before:bg-ui-accent [&.elm-drop-before]:before:z-10 [&.elm-drop-before]:before:pointer-events-none [&.elm-drop-before]:before:rounded-[1px] [&.elm-drop-after]:after:content-[''] [&.elm-drop-after]:after:absolute [&.elm-drop-after]:after:inset-x-0 [&.elm-drop-after]:after:bottom-0 [&.elm-drop-after]:after:h-0.5 [&.elm-drop-after]:after:bg-ui-accent [&.elm-drop-after]:after:z-10 [&.elm-drop-after]:after:pointer-events-none [&.elm-drop-after]:after:rounded-[1px]",
    '(dragover)': 'onStructureDragOver($event)',
    '(dragleave)': 'onStructureDragLeave($event)',
    '(drop)': 'onStructureDrop($event)',
    '[class.elm-editing]': 'isEdit() && !isImage()',
    '[class.elm-drop-before]': "structureDropPosition() === 'before'",
    '[class.elm-drop-after]': "structureDropPosition() === 'after'",
    '[class.elm-drop-inside]': "structureDropPosition() === 'inside'",
    '[attr.inert]': "isReadOnly() ? '' : null",
    '[attr.data-gde-id]': 'gameDataElement().identifier',
  },
})
export class GameDataElementComponent {
  private readonly modalService = inject(ModalService);
  private readonly imageStorage = inject(ImageStorage);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly uiSignalService = inject(UiSignalService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly panelService = inject(PanelService);
  private readonly rangeShapeInvoke = inject(RangeShapeInvokeService);
  private readonly effectLibrary = inject(EffectLibraryService);
  private readonly effectTargeting = inject(EffectTargetingService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly resourceSliders = inject(ResourceSliderService);
  private readonly edit = inject(DataElementEditService);
  private readonly bottomSheet = inject(BottomSheetService);
  private readonly hostElement = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Whether the screen is a touch screen, where a handle is dragged by the finger rather than the browser. */
  protected readonly isTouch = inject(ViewportService).isTouch;
  private readonly injector = inject(Injector);
  /** Whether this row is drawn on a full sheet, which gives it ± buttons and an editor of its own. */
  protected readonly inSheet = inject(IN_DATA_ELEMENT_SHEET, { optional: true }) ?? false;

  /**
   * Whether this reader may only read the row: one of a sheet they may not handle
   * (`RolePermissionService.canHandle`), as a guest may handle none and a player the room keeps to their
   * own pieces another's. The row stays drawn as it is, with nothing in it to press.
   */
  readonly isReadOnly = computed(() => !this.rolePermission.canHandle(this.gameDataElement()));
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly contextMenuService = inject(ContextMenuService);

  readonly gameDataElement = input.required<DataElement>();
  readonly isEdit = input(false);
  readonly isTagLocked = input(false);
  readonly isValueLocked = input(false);

  readonly isImage = input(false);
  readonly indexNum = input(0);
  readonly depth = input(0);
  readonly hideSectionTitle = input(false);
  /**
   * Whether a reader who may change the sheet can add a field to a group while the section is only
   * being read, from a "+" on the group's heading, without opening the section for editing.
   */
  readonly addsInView = input(false);

  /** What is typed into the row's boxes, written to the element a moment after it is typed. */
  private readonly drafts = new DataElementDrafts({
    element: () => this.gameDataElement(),
    isValueLocked: () => this.isValueLocked(),
  });

  /** Carrying the row by its handle to put the sheet in another order. */
  private readonly structureDrag = new DataElementStructureDrag({
    element: () => this.gameDataElement(),
    isEdit: () => this.isEdit(),
    isImage: () => this.isImage(),
    isReadOnly: () => this.isReadOnly(),
    depth: () => this.depth(),
    hostElement: () => this.hostElement.nativeElement,
  });

  /**
   * Whether this row is a long text being edited.
   *
   * Squeezed into one line beside the row's buttons it could hardly be written in, so it is given
   * the width of the value cell under them instead, ten lines tall from the start and growing with
   * its text.
   */
  protected get isLongTextEditing(): boolean {
    return this.isEdit() && !this.isImage() && this.gameDataElement().fieldType === DataElementFieldType.LONG_TEXT;
  }

  /** Whether this row's long text is drawn with formatting, as the item keeps it. */
  protected readonly longTextFormatted = computed(() => {
    const element = this.gameDataElement();
    this.objectChange.versionOf(element.identifier)();
    return element.isFormatted;
  });
  /** The long text drawn with formatting, from what is being typed into it as much as from what is kept. */
  protected readonly longTextFormattedHtml = computed(() => formattedTextHtml(`${this.drafts.value ?? ''}`));
  /** Whether a formatted long text is opened to be written in, in place of the words drawn formatted. */
  protected readonly longTextOpen = signal(false);
  /** Whether the long text is drawn formatted rather than as the field it is written in. */
  protected readonly showsLongTextFormatted = computed(
    () => this.longTextFormatted() && !this.isLongTextEditing && !this.longTextOpen()
  );
  private readonly longTextArea = viewChild<ElementRef<HTMLTextAreaElement>>('longTextArea');

  /** Draws the long text with formatting or as typed; the words themselves stay as they are. */
  protected setLongTextFormatted(formatted: boolean): void {
    if (this.isValueLocked()) return;
    this.gameDataElement().isFormatted = formatted;
  }

  /**
   * Opens a formatted long text to be written in, from a press on the words drawn formatted or Enter
   * on them, and puts the caret in its field; the words are drawn formatted again once the field is
   * left. A press on a link in them follows the link, and a locked value is not opened.
   */
  protected openLongText(event: Event): void {
    if (this.isValueLocked()) return;
    if (isElementNode(event.target) && event.target.closest('a')) return;
    event.preventDefault();
    this.longTextOpen.set(true);
    afterNextRender(() => this.longTextArea()?.nativeElement.focus(), { injector: this.injector });
  }

  /** Where a row carried over this one would land: before it, after it, inside it, or nowhere. */
  readonly structureDropPosition = this.structureDrag.dropPosition;
  readonly fieldOptionsOpen = signal(false);

  /** Follows the element, whose version moves with its rows and their cells, which a table is built from. */
  private trackTableDependencies(): void {
    this.objectChange.versionOf(this.gameDataElement().identifier)();
  }

  /** Whether this group or section may be built as a table from the table builder (see `canBuildTable`). */
  protected readonly canBuildTable = computed(() => {
    this.trackTableDependencies();
    return this.canToggleTableViewMode() && this.edit.canBuildTable(this.gameDataElement());
  });

  /**
   * The element's name as typed into its name box.
   *
   * Setting it writes to the element after a short pause, so typing does not send every key. A name
   * a sibling already has is refused, and the box goes back to the name the element keeps.
   */
  get name(): string {
    return this.drafts.name;
  }
  set name(name: string) {
    this.drafts.name = name;
  }

  /**
   * The key of the word the row's name is shown under where its name may not be changed, for a
   * field the app itself puts in an object's basic section (see `basicFieldLabelKey`); null for any
   * other, shown under its own name.
   */
  protected readonly basicLabelKey = computed(() => {
    this.drafts.held();
    return basicFieldLabelKey(this.gameDataElement());
  });

  /**
   * Whether the row shows the mark that puts it back to its default: the field keeps one it does not
   * stand at now, and this seat may edit the sheet. A field at its default, or keeping none, shows
   * nothing, and neither does a picture.
   */
  readonly showsDefaultMark = computed(() => {
    const element = this.gameDataElement();
    this.objectChange.versionOf(element.identifier)();
    return !this.isReadOnly() && !this.isImage() && isOffDefault(element);
  });

  /** What the mark says the field goes back to: `既定値 12`, a resource as what is left over its maximum. */
  readonly defaultMarkTip = computed(() => {
    const element = this.gameDataElement();
    this.objectChange.versionOf(element.identifier)();
    return this.t('feature.dataElement.field.backToDefault', { value: this.defaultShown(element) });
  });

  private defaultShown(element: DataElement): string {
    const now = readDefault(element, 'now');
    if (element.fieldType === DataElementFieldType.CHECK) {
      return this.t(`feature.dataElement.field.${now === 1 ? 'defaultChecked' : 'defaultUnchecked'}`);
    }
    if (!element.isNumberResource) return `${now ?? ''}`;
    const max = readDefault(element, 'max');
    return `${now ?? '-'}/${max ?? '-'}`;
  }

  /**
   * Puts this one field back to the default it keeps, from the mark on its row, and carries the value
   * to the alias mates that keep none. Nothing for a seat that may not edit the sheet.
   */
  backToDefault(event?: Event): void {
    event?.stopPropagation();
    event?.preventDefault();
    if (this.isReadOnly()) return;
    this.edit.backToDefault(this.gameDataElement());
  }

  /** Whether the name as typed is one a sibling of the element already has. */
  readonly isDuplicateName = this.drafts.isDuplicateName;

  /**
   * The value being edited in this row, which for a resource is its maximum. Setting it writes to
   * the element after a short pause, and does nothing while values are locked.
   */
  get value(): number | string {
    return this.drafts.value;
  }
  set value(value: number | string) {
    this.drafts.value = value;
  }

  /**
   * The current value being edited in this row, such as what is left of a resource or the effect
   * chosen. Setting it writes to the element after a short pause, and does nothing while values are
   * locked.
   */
  get currentValue(): number | string {
    return this.drafts.currentValue;
  }
  set currentValue(currentValue: number | string) {
    this.drafts.currentValue = currentValue;
  }

  /** The lowest a resource's current value may be typed as; see {@link DataElementDrafts.currentValueMinAttr}. */
  currentValueMinAttr(): string {
    return this.drafts.currentValueMinAttr();
  }

  /** The highest a resource's current value may be typed as; see {@link DataElementDrafts.currentValueMaxAttr}. */
  currentValueMaxAttr(): string {
    return this.drafts.currentValueMaxAttr();
  }

  /** The lowest the value box may be typed as: the element's effective minimum, or empty for no limit. */
  valueMinAttr(): string {
    return this.drafts.valueMinAttr();
  }

  /** The highest the value box may be typed as: the element's effective maximum, or empty for no limit. */
  valueMaxAttr(): string {
    return this.drafts.valueMaxAttr();
  }

  /** Keeps the value within the element's effective minimum and maximum once its box loses focus. */
  commitValueBounds(): void {
    this.drafts.commitValueBounds();
  }

  /** Keeps a resource's current value within its bounds once the box loses focus. */
  commitCurrentValueBounds(): void {
    this.drafts.commitCurrentValueBounds();
  }

  /**
   * Whether this row shows ± buttons beside its number: on a sheet, while it is read rather than
   * edited. The buttons themselves show only on a narrow sheet or a touch screen.
   */
  showsSteppers(): boolean {
    return this.inSheet && !this.isEdit() && !this.isImage();
  }

  /** The keyboard a number box asks a phone for, given the lowest it may go. */
  inputModeFor(min: string): 'decimal' | null {
    return numericInputMode(min);
  }

  /** Whether a ± on a number would change it, so one against its bound is greyed out. */
  canStepValue(delta: number): boolean {
    return this.drafts.canStepValue(delta);
  }

  /** Whether a ± on what is left of a resource would change it. */
  canStepCurrentValue(delta: number): boolean {
    return this.drafts.canStepCurrentValue(delta);
  }

  /** Moves a number one step from its ± button; see {@link DataElementDrafts.stepNumberValue}. */
  stepNumberValue(delta: number): void {
    this.drafts.stepNumberValue(delta);
  }

  /** Moves what is left of a resource one step from its ± button, written as one change after a run of presses. */
  stepCurrentValue(delta: number): void {
    this.drafts.stepCurrentValue(delta);
  }

  /**
   * The name of the icon shown by a group or section heading; empty for none. Setting it trims the
   * name.
   */
  get icon(): string {
    return this.attrText('cs-icon');
  }
  set icon(value: string) {
    const el = this.gameDataElement();
    if (el) el.setAttribute('cs-icon', value.trim());
  }

  /** The unit shown after a number or resource field's value. Setting blank text removes it. */
  get unitText(): string {
    return this.attrText(DataElementAttribute.UNIT);
  }
  /** The lowest value a number field takes, as written in its settings; empty for no limit. */
  get minText(): string {
    return this.attrText(DataElementAttribute.MIN);
  }
  /** The highest value a number field takes, as written in its settings; empty for no limit. */
  get maxText(): string {
    return this.attrText(DataElementAttribute.MAX);
  }
  /** The minimum in force once base and correction are added up, as text; empty when there is none. */
  effectiveMinDisplay(): string {
    return this.drafts.effectiveMinDisplay();
  }
  /** The maximum in force once base and correction are added up, as text; empty when there is none. */
  effectiveMaxDisplay(): string {
    return this.drafts.effectiveMaxDisplay();
  }

  /** The formula a calculated field works its result out from. */
  get formulaText(): string {
    return this.attrText(DataElementAttribute.FORMULA);
  }
  set formulaText(value: string) {
    this.setFieldAttribute(DataElementAttribute.FORMULA, value);
  }

  /**
   * What a calculating field works out to. It reads the whole of its sheet, so it follows the element
   * that sheet lies under (`calcSourceRoot`), whose version moves with any part of it and with a field
   * put in or taken away, and not the sheets of other pieces.
   */
  readonly calcResult = computed(() => {
    const el = this.gameDataElement();
    this.objectChange.versionOf(calcSourceRoot(el).identifier)();
    return evaluateCalcElement(el);
  });

  readonly iconPickerOpen = signal(false);
  readonly templateMenuOpen = signal(false);

  /** The kinds a field can be, each with the key of its name. */
  readonly fieldTypeItems: readonly { type: DataElementFieldTypeValue; labelKey: string }[] = FIELD_TYPE_CATALOG;

  /** The effects on offer, held by name so the same row works in any room. */
  readonly effectNames = computed<string[]>(() => this.effectLibrary.presets().map((preset) => preset.name));

  /**
   * Casts the effect the row names from the piece the sheet is of, or holds it ready from that piece
   * where it needs a target and nobody is aimed at.
   */
  protected invokeEffect(): void {
    const preset = this.effectLibrary.findByName(String(this.currentValue ?? ''));
    const character = owningCharacterOf(this.gameDataElement());
    if (preset && character) this.effectTargeting.castFrom(preset, character);
  }

  /** Sets the heading icon picked in the icon picker, or takes it away for empty, and closes the picker. */
  selectIcon(name: string): void {
    this.icon = name;
    this.iconPickerOpen.set(false);
  }

  constructor() {
    const withdrawn = withdrawnWindow();
    inject(DestroyRef).onDestroy(() => {
      if (withdrawn()) this.drafts.cancelWrites();
    });
  }

  readonly imageFileUrl = computed(() => {
    this.objectChange.fileVersion();
    const image = this.imageStorage.get(this.drafts.value as string);
    return image ? image.url : '';
  });

  /**
   * Opens the image picker and puts the chosen image into this image field. Closing the picker
   * without a choice changes nothing, and it does not open while values are locked.
   */
  openModal(_name: string = '', isAllowedEmpty: boolean = false) {
    if (this.isValueLocked()) return;
    this.modalService.open<string>(FileSelecterComponent, { isAllowedEmpty: isAllowedEmpty }).then((value) => {
      if (!value) return;
      const element = this.gameDataElement();
      if (!element) return;
      element.value = value;
    });
  }

  /**
   * Brings a character's `ICON` field in line with how many pictures its `image` list holds.
   *
   * The field's maximum becomes the last picture, and a current picture past that is pulled back to
   * it.
   */
  updateKomaIconMaxValue(root: DataElement) {
    const image = root.getFirstElementByName('image');
    const icon = root.getElementsByName('ICON');
    if (icon && image) {
      icon[0].value = image.children.length - 1;
      if (+icon[0].currentValue > +icon[0].value) icon[0].currentValue = icon[0].value;
    }
  }

  /** Adds an empty picture to a character's image list, and widens its `ICON` field to reach it. */
  addImageElement() {
    this.gameDataElement().appendChild(DataElement.create('imageIdentifier', '', { type: 'image' }));
    this.updateKomaIconMaxValue(this.gameDataElement().parent as DataElement);
  }

  /**
   * Adds a new field at the end of this group, under a name no sibling has. Does nothing where this
   * element cannot hold a field.
   */
  addElement() {
    if (!this.canAddChildFieldElement()) return;
    this.edit.addFieldInside(this.gameDataElement());
  }

  /**
   * Adds a new field just after this one, under a name no sibling has. Does nothing where the
   * parent cannot hold a field.
   */
  addSiblingElement() {
    this.edit.addFieldAfter(this.gameDataElement());
  }

  /**
   * Adds a new group, with one field already in it, at the end of this element. Does nothing where
   * this element cannot hold a group.
   */
  addGroupElement() {
    if (!this.canAddChildGroupElement()) return;
    this.edit.addGroupInside(this.gameDataElement());
  }

  /**
   * Whether the end of this group or section shows the buttons that add to it: on a sheet, while it
   * is being edited, where it can hold a field or a group.
   */
  addsAtEnd(): boolean {
    return (
      this.isEdit() &&
      this.inSheet &&
      !this.isImage() &&
      (this.canAddChildFieldElement() || this.canAddChildGroupElement())
    );
  }

  /** Whether this element may hold a new group, which shows the button for adding one. */
  canAddChildGroupElement(): boolean {
    return this.edit.canAddGroupInside(this.gameDataElement());
  }

  /** Whether this element may hold a new field, which shows the button for adding one inside it. */
  canAddChildFieldElement(): boolean {
    return this.edit.canAddFieldInside(this.gameDataElement());
  }

  /** Whether a new field may go in beside this one, which shows the add row button on a field. */
  canAddSiblingFieldElement(): boolean {
    return this.edit.canAddFieldAfter(this.gameDataElement());
  }

  /**
   * Whether this element can be copied beside itself: anything but a picture in an image list, as
   * long as it has a parent to go into.
   */
  canDuplicateElement(): boolean {
    return !this.isImage() && this.edit.canDuplicate(this.gameDataElement());
  }

  /**
   * Puts a copy of this element, with everything under it, just after it. Does nothing for a
   * picture in an image list or an element with no parent.
   */
  duplicateElement(): void {
    if (this.isImage()) return;
    this.edit.duplicate(this.gameDataElement());
  }

  /**
   * Whether this group or section can be saved as a template, which needs it to be on the sheet of
   * an object that keeps templates, such as a character, rather than inside a saved template.
   */
  canSaveAsTemplate(): boolean {
    return !this.isImage() && this.edit.canSaveAsTemplate(this.gameDataElement());
  }

  /**
   * Saves a copy of this group or section among the templates its sheet keeps, so it can be put in
   * again from the template menu.
   */
  saveAsTemplate(): void {
    if (this.canSaveAsTemplate()) this.edit.saveAsTemplate(this.gameDataElement());
  }

  readonly elementTemplates = computed<DataElement[]>(() => {
    const element = this.gameDataElement();
    this.objectChange.versionOf(element.identifier)();
    return this.isImage() ? [] : this.edit.templatesFor(element);
  });

  /**
   * Puts a copy of a saved template in from the template menu, and closes the menu.
   *
   * The copy goes into this element where it can hold it, and otherwise into the nearest parent
   * that can, just after the branch it climbed out of.
   */
  insertTemplate(template: DataElement): void {
    this.templateMenuOpen.set(false);
    this.edit.insertTemplate(template, this.gameDataElement());
  }

  /**
   * Deletes a saved template from the template menu without inserting it; the menu closes once no
   * templates are left.
   */
  deleteTemplate(template: DataElement): void {
    this.edit.deleteTemplate(template);
    if (this.elementTemplates().length < 1) this.templateMenuOpen.set(false);
  }

  /** Starts dragging this element by its handle; see {@link DataElementStructureDrag.start}. */
  onStructureDragStart(event: DragEvent): void {
    this.structureDrag.start(event);
  }

  /** Ends a drag started from this element's handle, and clears the drop marker. */
  onStructureDragEnd(event?: DragEvent): void {
    this.structureDrag.end(event);
  }

  /** Marks where the dragged element would land over this row; see {@link DataElementStructureDrag.over}. */
  onStructureDragOver(event: DragEvent): void {
    this.structureDrag.over(event);
  }

  /** Clears the drop marker once the pointer leaves this row. */
  onStructureDragLeave(event: DragEvent): void {
    this.structureDrag.leave(event);
  }

  /** Moves the dragged element to where the marker showed; see {@link DataElementStructureDrag.drop}. */
  onStructureDrop(event: DragEvent): void {
    this.structureDrag.drop(event);
  }

  /**
   * Moves the element among the ones beside it from a menu, opened by a right click or a press
   * held on the handle it is dragged by.
   *
   * The structure is otherwise put in order by dragging, which a touch screen may not start. A
   * move the structure would not take by dragging is not made either.
   */
  onStructureHandleContextMenu(event: MouseEvent): void {
    if (!this.isEdit() || this.isImage() || !this.pointerDeviceService.isAllowedToOpenContextMenu) return;
    const moves = this.moveActions();
    if (moves.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const actions = toContextMenuActions(moves, (id) => this.runAction(id), this.t);
    this.contextMenuService.open(this.pointerDeviceService.pointers[0], actions, this.gameDataElement().name);
  }

  /**
   * Opens this row's editor in a sheet from the bottom, from its name or its "⋯" on a narrow sheet,
   * where its buttons have no room beside it.
   */
  openEditor(event?: Event, options: { focusName?: boolean } = {}): void {
    openDataElementEditor(this.bottomSheet, this.t, this.gameDataElement(), {
      host: isElementNode(event?.currentTarget) ? event.currentTarget : null,
      injector: this.injector,
      focusName: options.focusName,
    });
  }

  /**
   * Opens the choice of kind for a field to add at the end of this group, from the "+" a narrow
   * sheet puts there; the field's editor takes over once a kind is picked.
   */
  openAddField(event?: Event): void {
    openAddFieldPicker(this.bottomSheet, this.t, this.gameDataElement(), {
      host: isElementNode(event?.currentTarget) ? event.currentTarget : null,
      injector: this.injector,
    });
  }

  /** Adds a group at the end of this section and opens its editor with the name ready to be typed over. */
  addGroupAndEdit(event?: Event): void {
    const group = this.edit.addGroupInside(this.gameDataElement());
    if (!group) return;
    openDataElementEditor(this.bottomSheet, this.t, group, {
      host: isElementNode(event?.currentTarget) ? event.currentTarget : null,
      injector: this.injector,
      focusName: true,
    });
  }

  /** The actions of this field row, in the order its bar shows them. */
  fieldActions(): DataElementAction[] {
    return buildFieldActions({
      isPopup: this.isPopupDataElement(),
      hasFieldOptions: this.shouldShowFieldOptions(),
      fieldOptionsOpen: this.fieldOptionsOpen(),
      canAddSibling: this.canAddSiblingFieldElement(),
      canDuplicate: this.canDuplicateElement(),
    });
  }

  /** The actions of this group or section heading, in the order its bar shows them. */
  containerActions(): DataElementAction[] {
    return buildContainerActions({
      isImage: this.isImage(),
      isPopup: this.isPopupDataElement(),
      canToggleTableView: this.canToggleTableViewMode(),
      isTableView: this.isTableViewMode(),
      canBuildTable: this.canBuildTable(),
      drawsAsTable: this.drawsAsTable(),
      editsAsRows: this.editsAsRows(),
      hasTableSettings: this.shouldShowContainerOptions(),
      settingsOpen: this.fieldOptionsOpen(),
      canDuplicate: this.canDuplicateElement(),
      canSaveTemplate: this.canSaveAsTemplate(),
      canAddGroup: this.canAddChildGroupElement(),
      hasTemplates: this.elementTemplates().length > 0,
      templateMenuOpen: this.templateMenuOpen(),
      canAddField: this.canAddChildFieldElement(),
    });
  }

  /** The moves this element can make among the ones beside it. */
  moveActions(): DataElementAction[] {
    const siblings = this.siblingElements();
    const index = siblings.indexOf(this.gameDataElement());
    if (index < 0) return [];
    return buildMoveActions({ index, count: siblings.length, hasMoveTargets: false });
  }

  /** Does what an action of this row or heading stands for. */
  runAction(id: DataElementActionId, event?: MouseEvent): void {
    switch (id) {
      case 'copyReference':
        return this.copyReferencePath(event);
      case 'togglePopup':
        return this.togglePopupDataElement(event);
      case 'fieldOptions':
      case 'tableSettings':
        return this.toggleFieldOptions();
      case 'addSibling':
        return this.addSiblingElement();
      case 'tableView':
        return this.toggleTableViewMode();
      case 'buildTable':
        void this.injector.get(TableBuilderLauncher).buildTable(this.gameDataElement());
        return;
      case 'editAsRows':
        this.edit.toggleEditAsRows(this.gameDataElement());
        return;
      case 'addTable':
        void this.injector.get(TableBuilderLauncher).addTable(this.gameDataElement());
        return;
      case 'duplicate':
        return this.duplicateElement();
      case 'saveTemplate':
        return this.saveAsTemplate();
      case 'keepOnShelf':
        this.edit.keepOnShelf(this.gameDataElement());
        return;
      case 'addImage':
        return this.addImageElement();
      case 'addGroup':
        return this.addGroupElement();
      case 'addFromTemplate':
        this.templateMenuOpen.update((isOpen) => !isOpen);
        return;
      case 'addField':
        return this.addElement();
      case 'moveToTop':
      case 'moveUp':
      case 'moveDown':
      case 'moveToBottom':
        return this.moveAmongSiblings(id);
      case 'moveTo':
        return;
      case 'delete':
        return this.deleteElement();
    }
  }

  private siblingElements(): DataElement[] {
    const parent = this.getDataElementParent();
    if (!parent) return [];
    return parent.children.filter((child): child is DataElement => child instanceof DataElement);
  }

  /** Moves this element to the top, up one, down one or to the bottom of the ones beside it. */
  private moveAmongSiblings(move: SiblingMove): void {
    this.edit.move(this.gameDataElement(), move);
  }

  /** Starts carrying this row by its handle with a finger or a pen, among the rows beside it. */
  onHandlePointerDown(event: PointerEvent): void {
    this.structureDrag.pointerDown(event);
  }

  private getDataElementParent(element: DataElement = this.gameDataElement()): DataElement | null {
    const parent = element.parent;
    return parent instanceof DataElement ? parent : null;
  }

  /** Destroys this element and everything under it, leaving a notice that offers to put it back. */
  deleteElement() {
    this.edit.delete(this.gameDataElement());
  }

  /**
   * Changes what kind of field this is, keeping the older data type in step, and closes the field's
   * settings.
   */
  setElementFieldType(fieldType: DataElementFieldTypeValue) {
    this.edit.setFieldType(this.gameDataElement(), fieldType);
    this.fieldOptionsOpen.set(false);
  }

  /** The choices a select field offers in its dropdown. */
  getSelectOptions(): string[] {
    return getSelectOptions(this.gameDataElement());
  }

  /**
   * Whether a field being edited has settings to open: a table cell, or a select, number, resource,
   * calculated or image field.
   */
  shouldShowFieldOptions(): boolean {
    if (!this.isEdit() || this.isImage()) return false;
    const element = this.gameDataElement();
    this.objectChange.versionOf(tableCellTop(element).identifier)();
    return fieldHasOptions(element);
  }

  /**
   * Whether a group or section being edited has table settings to open, which it has while it is
   * set to show as a table.
   */
  shouldShowContainerOptions(): boolean {
    return (
      this.isEdit() &&
      !this.isImage() &&
      this.gameDataElement().fieldRole !== DataElementRole.FIELD &&
      this.isTableViewMode()
    );
  }

  /** Opens or closes the settings under this row. */
  toggleFieldOptions(): void {
    this.fieldOptionsOpen.update((isOpen) => !isOpen);
  }

  /**
   * Whether this field is a cell of a table: it sits in a group whose parent is set to show as a
   * table.
   */
  isTableCellField(): boolean {
    const element = this.gameDataElement();
    this.objectChange.versionOf(tableCellTop(element).identifier)();
    return isTableCellFieldShared(element);
  }

  /**
   * Copies the element's path, as formulas and references write it, to the clipboard. Does nothing
   * where the element has no path.
   */
  copyReferencePath(event?: MouseEvent): void {
    event?.stopPropagation();
    void this.edit.copyReference(this.gameDataElement());
  }

  private hasFlag(attribute: string): boolean {
    const element = this.gameDataElement();
    this.objectChange.versionOf(element.identifier)();
    return element.getAttribute(attribute) === 'true';
  }

  private toggleFlag(attribute: string): void {
    const element = this.gameDataElement();
    if (this.hasFlag(attribute)) element.removeAttribute(attribute);
    else element.setAttribute(attribute, 'true');
    this.objectChange.notifyChanged(element.identifier);
  }

  /** Whether this element is shown in the piece's popup. */
  isPopupDataElement(): boolean {
    return this.hasFlag(DataElementAttribute.POPUP);
  }

  /**
   * Shows this element in the piece's popup, or stops showing it there. Does nothing for a picture
   * in an image list.
   */
  togglePopupDataElement(event?: MouseEvent): void {
    event?.stopPropagation();
    if (this.isImage()) return;
    this.edit.togglePopup(this.gameDataElement());
  }

  /** Whether this resource is moved with a slider as well as typed, here and in the popup over its piece. */
  hasResourceSlider(): boolean {
    return this.resourceSliders.shows(this.gameDataElement());
  }

  /** The span the slider runs over; see {@link DataElementDrafts.resourceSliderSpan}. */
  resourceSliderSpan(): ResourceSliderRange | null {
    return this.drafts.resourceSliderSpan();
  }

  /** Shows where the slider is being dragged to in the box beside it, before anything is written. */
  previewSliderValue(event: Event): void {
    this.drafts.previewCurrentValue((event.target as HTMLInputElement).valueAsNumber);
  }

  /**
   * Writes where the slider was let go as what is left of the resource, once, so a drag across it
   * is one change on the piece rather than one for every step. The maximum is left alone.
   */
  commitSliderValue(event: Event): void {
    this.currentValue = (event.target as HTMLInputElement).valueAsNumber;
  }

  /**
   * Whether this element can be shown as a table: any group or section, but not a field or a
   * picture in an image list.
   */
  canToggleTableViewMode(): boolean {
    return !this.isImage() && this.gameDataElement().fieldRole !== DataElementRole.FIELD;
  }

  /** Whether this group or section is set to show as a table. */
  isTableViewMode(): boolean {
    const element = this.gameDataElement();
    this.objectChange.versionOf(element.identifier)();
    return element.viewMode === DataElementViewMode.TABLE;
  }

  /** Switches this group or section between showing as a table and showing as rows. */
  toggleTableViewMode(): void {
    if (this.canToggleTableViewMode()) this.edit.toggleTableView(this.gameDataElement());
  }

  /**
   * Whether this table offers judgement, in which clicking a skill cell finds the nearest learnt
   * skills to roll from.
   */
  isJudgeModeEnabled(): boolean {
    return this.hasFlag(DataElementAttribute.JUDGE_MODE);
  }

  /** Whether distance in judgement runs on from the table's last column round to its first. */
  get loopHorizontal(): boolean {
    return this.attrText(DataElementAttribute.LOOP_HORIZONTAL) === 'true';
  }
  /** Whether distance in judgement runs on from the table's last row round to its first. */
  get loopVertical(): boolean {
    return this.attrText(DataElementAttribute.LOOP_VERTICAL) === 'true';
  }
  /** Whether this table is edited as its rows and fields (see `DataElementEditService.editsAsRows`). */
  protected editsAsRows(): boolean {
    return this.edit.editsAsRows(this.gameDataElement());
  }

  /** Whether this element is drawn as a table (see `drawsAsTable`). */
  protected readonly drawsAsTable = computed(() => {
    this.trackTableDependencies();
    return this.isTableViewMode() && this.edit.drawsAsTable(this.gameDataElement());
  });

  /**
   * Whether this element is drawn as a table rather than as rows: as `drawsAsTable` says, unless it is
   * switched to being edited as its rows in edit mode.
   */
  shouldRenderTableView(): boolean {
    return (!this.isEdit() || !this.editsAsRows()) && this.drawsAsTable();
  }

  /**
   * Reads an attribute as text.
   *
   * The rule that every read checks the version lives here alone; copied about, it leaves
   * gaps where one newly added field never updates on screen.
   */
  private attrText(attribute: string, fallback?: string): string {
    const element = this.gameDataElement();
    if (element) this.objectChange.versionOf(element.identifier)();
    // An attribute may hold a number, and testing it for truth would count a zero as empty.
    const value = String(element?.getAttribute(attribute) ?? '');
    if (value.length > 0 || fallback === undefined) return value;
    return String(element?.getAttribute(fallback) ?? '');
  }

  private setFieldAttribute(attribute: string, value: string | number | null | undefined): void {
    const element = this.gameDataElement();
    const normalizedValue = value == null ? '' : String(value).trim();
    if (normalizedValue.length > 0) element.setAttribute(attribute, normalizedValue);
    else element.removeAttribute(attribute);
    this.objectChange.notifyChanged(element.identifier);
  }

  readonly escapeHtml = escapeHtml;
  readonly isUrlText = isUrlText;

  protected editCheckedIds = new Set<string>();

  /**
   * Whether a long text holding a web address is open for editing as text rather than shown as a
   * link.
   */
  isEditUrl(dataElmIdentifier: string) {
    return this.editCheckedIds.has(dataElmIdentifier);
  }

  /**
   * Switches a long text holding a web address between being edited as text and being shown as a
   * link, from its edit box.
   */
  changeChk(dataElmIdentifier: string) {
    if (this.editCheckedIds.has(dataElmIdentifier)) {
      this.editCheckedIds.delete(dataElmIdentifier);
    } else {
      this.editCheckedIds.add(dataElmIdentifier);
    }
  }

  /**
   * Keeps a long text open for editing once its box takes focus, so it does not turn into a link
   * while it is typed in.
   */
  textFocus(dataElmIdentifier: string) {
    this.editCheckedIds.add(dataElmIdentifier);
  }

  /** Changes the field type from the field type picker, an emptied choice counting as text. */
  onSetFieldType(value: DataElementFieldTypeValue): void {
    this.setElementFieldType(value ?? DataElementFieldType.TEXT);
  }
}
