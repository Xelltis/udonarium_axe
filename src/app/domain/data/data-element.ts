import { Attributes } from '@axe/core/sync/attributes';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { ObjectNode } from '@axe/core/sync/object-node';
import { toHalfWidth } from '@axe/core/util/string-util';
import { DataElementType, type DataElementTypeValue } from '@axe/domain/data/data-element-type';
import { FORMATTED_TEXT, isFormattedText, TEXT_FORMAT_ATTRIBUTE } from '@axe/domain/data/formatted-text';

export { DataElementType, type DataElementTypeValue } from '@axe/domain/data/data-element-type';

const SAN_PATTERN = /^[SsＳｓ][AaＡａ][NnＮn]$/i;
const SANITY_PATTERN = /^正気度$/i;
const SAN_WARNING_THRESHOLD = 0.8;
const SAN_WARNING_COLOR = '#D22';
/**
 * What a value with nothing to say about its colour answers.
 *
 * Nothing at all, rather than a colour. A grey written here would be written over whatever the
 * reader's theme had chosen, and a dark theme would be handed a dark grey on a dark panel.
 */
const NO_VALUE_COLOR = '';

export const DataElementRole = {
  SECTION: 'section',
  GROUP: 'group',
  FIELD: 'field',
} as const;

export type DataElementRoleValue = (typeof DataElementRole)[keyof typeof DataElementRole];

export const DataElementFieldType = {
  TEXT: 'text',
  NUMBER: 'number',
  RESOURCE: 'resource',
  LONG_TEXT: 'longText',
  MARKDOWN: 'markdown',
  CHECK: 'check',
  SELECT: 'select',
  CHECK_TABLE: 'checkTable',
  IMAGE: 'image',
  CALC: 'calc',
  RANGE_SHAPE: 'rangeShape',
  EFFECT: 'effect',
} as const;

export type DataElementFieldTypeValue = (typeof DataElementFieldType)[keyof typeof DataElementFieldType];

export const DataElementViewMode = {
  NORMAL: 'normal',
  TABLE: 'table',
} as const;

export type DataElementViewModeValue = (typeof DataElementViewMode)[keyof typeof DataElementViewMode];

export const DataElementAttribute = {
  ROLE: 'role',
  FIELD_TYPE: 'fieldType',
  VIEW_MODE: 'viewMode',
  CHOICES: 'choices',
  UNIT: 'unit',
  MIN: 'min',
  MAX: 'max',
  MIN_BASE: 'min-base',
  MIN_CORRECTION: 'min-correction',
  MAX_BASE: 'max-base',
  MAX_CORRECTION: 'max-correction',
  FORMULA: 'formula',
  CELL_TEXT: 'cellText',
  COLUMN_LABEL: 'columnLabel',
  COLUMN_GROUP: 'columnGroup',
  ROW_HEADER_LABEL: 'rowHeaderLabel',
  CELL_KIND: 'cellKind',
  POPUP: 'cs-popup',
  IMAGE_POPUP_ORIGINAL: 'cs-image-popup-original',
  JUDGE_MODE: 'cs-judge-mode',
  PIECE_GAUGE: 'cs-piece-gauge',
  GAUGE_INVERTED: 'cs-gauge-inverted',
  GAUGE_COLOR: 'cs-gauge-color',
  RESOURCE_SLIDER: 'cs-resource-slider',
  OVER_RESOURCE: 'cs-over-resource',
  DEFAULT: 'cs-default',
  DEFAULT_MAX: 'cs-default-max',
  DEFAULT_MAX_CORRECTION: 'cs-default-max-correction',
  DEFAULT_MIN_CORRECTION: 'cs-default-min-correction',
  CHANGE_EFFECT: 'cs-change-effect',
  CHANGE_SOUND: 'cs-change-sound',
  CHANGE_SOUND_SET: 'cs-change-sound-set',
  CHANGE_NUMBER_HIDDEN: 'cs-change-number-hidden',
  BUFF_ICON: 'cs-buff-icon',
  BUFF_COLOR: 'cs-buff-color',
  BUFF_TIMING: 'cs-buff-timing',
  BUFF_TRIGGER: 'cs-buff-trigger',
  BUFF_EFFECT_TIMING: 'cs-buff-effect-timing',
  BUFF_MOD_TARGET: 'cs-buff-mod-target',
  BUFF_MOD_SLOT: 'cs-buff-mod-slot',
  BUFF_MOD_OPERATOR: 'cs-buff-mod-operator',
  BUFF_MOD_APPLIED: 'cs-buff-mod-applied',
  BUFF_MOD_STEP: 'cs-buff-mod-step',
  BUFF_MOD_KEPT: 'cs-buff-mod-kept',
  BUFF_MOD_KEPT_STEP: 'cs-buff-mod-kept-step',
  /**
   * How late a buff moving a number on an item that holds words or a choice laid its move, among the
   * layers laid on the item (see `buff-layers`). Left out on a move on a number, and by a version
   * before such items were laid out in layers, which reads as laid beneath every other layer.
   */
  BUFF_MOD_ORDER: 'cs-buff-mod-order',
  /**
   * A buff that writes words into an item while it stands: the item, the words, and how late it wrote
   * them among the layers laid on the item. Kept apart from the fields of a buff that moves a number,
   * so that a version that knows no such buff reads it as a note and moves nothing as it goes.
   */
  BUFF_TEXT_TARGET: 'cs-buff-text-target',
  BUFF_TEXT_SET: 'cs-buff-text-set',
  BUFF_TEXT_ORDER: 'cs-buff-text-order',
  /**
   * On a sheet's item buffs write into or move, what they last left in it, kept once they are gone:
   * anything else it holds was written into it otherwise since, by hand or by a command. Left out
   * where no buff has written into it or moved it.
   */
  BUFF_LEFT: 'cs-buff-left',
  /**
   * On an item that holds words or a choice and has buffs' layers laid on it: what it holds beneath
   * them all, and the words written into it otherwise, by hand or by a command, as the layer laid at
   * the order they were found at (see `buff-layers`). The ground goes once no buff's layer stands; the
   * words written otherwise stay.
   */
  BUFF_GROUND: 'cs-buff-ground',
  BUFF_HAND: 'cs-buff-hand',
  BUFF_HAND_ORDER: 'cs-buff-hand-order',
  BUFF_GROUP: 'cs-buff-group',
  BUFF_KIND: 'cs-buff-kind',
  GAP_DISTANCE: 'cs-gap-distance',
  /** Which of its numbers an adventure reads an item for (see `rules-fields`). Left out on every other item. */
  RULES_FIELD: 'cs-rules-field',
  LOOP_HORIZONTAL: 'cs-loop-horizontal',
  LOOP_VERTICAL: 'cs-loop-vertical',
  BASE_DIFFICULTY: 'cs-base-difficulty',
  /**
   * On an item that holds words, `formatted` where they are drawn with formatting (see
   * `formatted-text`); left out where they are drawn as typed, as every item saved before reads.
   */
  TEXT_FORMAT: TEXT_FORMAT_ATTRIBUTE,
} as const;

const DATA_ELEMENT_ROLE_VALUES = new Set<string>(Object.values(DataElementRole));
const DATA_ELEMENT_FIELD_TYPE_VALUES = new Set<string>(Object.values(DataElementFieldType));
const DATA_ELEMENT_VIEW_MODE_VALUES = new Set<string>(Object.values(DataElementViewMode));

function isDataElementRole(value: string): value is DataElementRoleValue {
  return DATA_ELEMENT_ROLE_VALUES.has(value);
}

function isDataElementFieldType(value: string): value is DataElementFieldTypeValue {
  return DATA_ELEMENT_FIELD_TYPE_VALUES.has(value);
}

function isDataElementViewMode(value: string): value is DataElementViewModeValue {
  return DATA_ELEMENT_VIEW_MODE_VALUES.has(value);
}

function escapeReferencePathPart(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\//g, '\\/');
}

/**
 * Whether a name with letters, digits or symbols in full width is the one a reference in half width says, as
 * whatever fills a reference in reads it in half width first.
 */
function isNamedInHalfWidth(name: string, reference: string): boolean {
  return /[！-～]/.test(name) && toHalfWidth(name) === reference;
}

function parseReferencePath(reference: string): string[] {
  const parts: string[] = [];
  let current = '';
  let escaped = false;

  for (const char of reference.trim()) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }
    if (char === '\\') {
      escaped = true;
      continue;
    }
    if (char === '/') {
      parts.push(current.trim());
      current = '';
      continue;
    }
    current += char;
  }
  if (escaped) current += '\\';
  parts.push(current.trim());

  return parts.filter((part) => part.length > 0);
}

function onlyOne(elements: readonly DataElement[]): DataElement | null {
  return elements.length === 1 ? elements[0] : null;
}

@SyncObject('data')
export class DataElement extends ObjectNode {
  @SyncVar() name: string;
  @SyncVar() type: string;
  @SyncVar() currentValue: number | string;

  /** The data elements directly under this one on the sheet. */
  override get children(): readonly DataElement[] {
    return super.children as readonly DataElement[];
  }

  /** Whether this is a resource such as HP, whose `value` is the maximum and `currentValue` the amount left. */
  get isNumberResource(): boolean {
    return this.type != null && this.type === DataElementType.NUMBER_RESOURCE;
  }
  /** Whether this is a multi-line note. */
  get isNote(): boolean {
    return this.type != null && this.type === DataElementType.NOTE;
  }

  /**
   * Whether the words the element holds are drawn with formatting: headings, lists, quotes and code
   * read from the marks that start their lines. The words themselves are the same either way, and a
   * version that knows no formatting shows them as typed. Drawing them as typed again takes the
   * attribute away rather than keeping an empty one.
   */
  get isFormatted(): boolean {
    return isFormattedText(this.getAttribute(DataElementAttribute.TEXT_FORMAT));
  }
  set isFormatted(formatted: boolean) {
    if (formatted) {
      this.setAttribute(DataElementAttribute.TEXT_FORMAT, FORMATTED_TEXT);
    } else if (this.getAttribute(DataElementAttribute.TEXT_FORMAT) !== '') {
      this.removeAttribute(DataElementAttribute.TEXT_FORMAT);
    }
  }

  /** Whether a check field is ticked; any value other than 0 or `'0'` counts as ticked. */
  get isChecked(): boolean {
    return this.value !== 0 && this.value !== '0';
  }

  /**
   * Whether this element is a section, a group or a field on the sheet.
   *
   * Without an explicit role it is worked out from position: directly under the detail element is a section,
   * an element with no children is a field, and anything else is a group.
   */
  get fieldRole(): DataElementRoleValue {
    const role = this.getAttribute(DataElementAttribute.ROLE);
    if (isDataElementRole(role)) return role;
    return this.inferFieldRole();
  }

  /** How the field is edited and shown, falling back to what the older `type` implies when none is set. */
  get fieldType(): DataElementFieldTypeValue {
    const fieldType = this.getAttribute(DataElementAttribute.FIELD_TYPE);
    if (isDataElementFieldType(fieldType)) return fieldType;
    return DataElement.fieldTypeFromDataType(this.type);
  }

  /** Whether a section or group lays its contents out as a list or as a table; a list when unset. */
  get viewMode(): DataElementViewModeValue {
    const viewMode = this.getAttribute(DataElementAttribute.VIEW_MODE);
    if (isDataElementViewMode(viewMode)) return viewMode;
    return DataElementViewMode.NORMAL;
  }

  /** Stores an explicit section, group or field role, which then wins over the one worked out from position. */
  setFieldRole(role: DataElementRoleValue): void {
    this.setAttribute(DataElementAttribute.ROLE, role);
  }

  /** Stores the field type; the older `type` is left as it is. */
  setFieldType(fieldType: DataElementFieldTypeValue): void {
    this.setAttribute(DataElementAttribute.FIELD_TYPE, fieldType);
  }

  /** Stores the view mode, removing the attribute for the list layout since that is the default. */
  setViewMode(viewMode: DataElementViewModeValue): void {
    if (viewMode === DataElementViewMode.NORMAL) this.removeAttribute(DataElementAttribute.VIEW_MODE);
    else this.setAttribute(DataElementAttribute.VIEW_MODE, viewMode);
  }

  /**
   * Resource bound model:
   *   minBase + minCorrection = effective lower bound
   *   maxBase + maxCorrection = effective upper bound
   * Falls back to legacy `min` / `max` attributes when the new ones are absent.
   * Empty/non-numeric attributes contribute 0 to a present sum, or `null` (= unbounded)
   * when neither base nor legacy attribute is set.
   */
  private static parseAttrNumber(raw: string): number | null {
    if (raw == null || raw === '') return null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : null;
  }

  /** The resource's configured lower bound before corrections, or the older `min`; null when there is none. */
  get minBase(): number | null {
    const base = DataElement.parseAttrNumber(this.getAttribute(DataElementAttribute.MIN_BASE));
    return base ?? DataElement.parseAttrNumber(this.getAttribute(DataElementAttribute.MIN));
  }
  /** The amount added to the lower bound on top of its base; 0 when unset or not a number. */
  get minCorrection(): number {
    return DataElement.parseAttrNumber(this.getAttribute(DataElementAttribute.MIN_CORRECTION)) ?? 0;
  }
  /** The resource's configured upper bound before corrections, or the older `max`; null when there is none. */
  get maxBase(): number | null {
    const base = DataElement.parseAttrNumber(this.getAttribute(DataElementAttribute.MAX_BASE));
    return base ?? DataElement.parseAttrNumber(this.getAttribute(DataElementAttribute.MAX));
  }
  /** The amount added to the upper bound on top of its base; 0 when unset or not a number. */
  get maxCorrection(): number {
    return DataElement.parseAttrNumber(this.getAttribute(DataElementAttribute.MAX_CORRECTION)) ?? 0;
  }

  /** Effective lower bound: minBase + minCorrection. `null` when no minimum is configured. */
  get effectiveMin(): number | null {
    const base = this.minBase;
    if (base == null) return null;
    return base + this.minCorrection;
  }

  /** Effective upper bound: maxBase + maxCorrection. `null` when no maximum is configured. */
  get effectiveMax(): number | null {
    const base = this.maxBase;
    if (base == null) return null;
    return base + this.maxCorrection;
  }

  /** The field type an element with only the older `type` behaves as; an unknown type is a text field. */
  static fieldTypeFromDataType(type: string): DataElementFieldTypeValue {
    switch (type) {
      case DataElementType.NUMBER_RESOURCE:
        return DataElementFieldType.RESOURCE;
      case DataElementType.NOTE:
        return DataElementFieldType.LONG_TEXT;
      case DataElementType.CHECK_TABLE:
        return DataElementFieldType.CHECK_TABLE;
      case DataElementType.MARKDOWN:
        return DataElementFieldType.MARKDOWN;
      case DataElementType.CHECK:
        return DataElementFieldType.CHECK;
      case DataElementType.IMAGE:
        return DataElementFieldType.IMAGE;
      default:
        return DataElementFieldType.TEXT;
    }
  }

  /**
   * The older `type` to store alongside a field type, so the element still reads sensibly where only `type` is
   * understood.
   *
   * Field types with no older counterpart, such as number, select or calc, map to plain text.
   */
  static dataTypeFromFieldType(fieldType: string): DataElementTypeValue {
    switch (fieldType) {
      case DataElementFieldType.RESOURCE:
        return DataElementType.NUMBER_RESOURCE;
      case DataElementFieldType.LONG_TEXT:
        return DataElementType.NOTE;
      case DataElementFieldType.CHECK_TABLE:
        return DataElementType.CHECK_TABLE;
      case DataElementFieldType.MARKDOWN:
        return DataElementType.MARKDOWN;
      case DataElementFieldType.CHECK:
        return DataElementType.CHECK;
      case DataElementFieldType.IMAGE:
        return DataElementType.IMAGE;
      default:
        return DataElementType.TEXT;
    }
  }

  /**
   * Makes a data element with the given name, value and attributes and adds it to the object store.
   *
   * Pass an identifier to give the element a fixed id; otherwise a new one is generated. The element is not
   * placed under any parent.
   */
  public static create(
    name: string,
    value: number | string = '',
    attributes: Attributes = {},
    identifier: string = ''
  ): DataElement {
    let dataElement: DataElement;
    if (identifier && identifier.length > 0) {
      dataElement = new DataElement(identifier);
    } else {
      dataElement = new DataElement();
    }
    dataElement.attributes = attributes;
    dataElement.name = name;
    dataElement.value = value;
    dataElement.initialize();

    return dataElement;
  }

  /** Every element anywhere below this one with exactly the given name, depth first; this element is not included. */
  getElementsByName(name: string): DataElement[] {
    const children: DataElement[] = [];
    for (const child of this.children) {
      if (child.getAttribute('name') === name) children.push(child);
      Array.prototype.push.apply(children, child.getElementsByName(name));
    }
    return children;
  }

  /** Every element anywhere below this one with the given older `type`, depth first; this element is not included. */
  getElementsByType(type: string): DataElement[] {
    const children: DataElement[] = [];
    for (const child of this.children) {
      if (child.getAttribute('type') === type) children.push(child);
      Array.prototype.push.apply(children, child.getElementsByType(type));
    }
    return children;
  }

  /** The first element below this one with exactly the given name, searching depth first; null when none has it. */
  getFirstElementByName(name: string): DataElement | null {
    for (const child of this.children) {
      if (child.getAttribute('name') === name) return child;
      const match = child.getFirstElementByName(name);
      if (match) return match;
    }
    return null;
  }

  /**
   * The sheet an element's name is looked up in: its outermost `detail` ancestor.
   *
   * Formulas, references and unique names all resolve within this scope. An element outside any detail
   * element is its own scope.
   */
  static getDetailNameScope(element: DataElement): DataElement {
    let current: DataElement | null = element;
    let detailElement: DataElement | null = null;

    while (current) {
      if (current.name === 'detail') detailElement = current;
      current = current.parent instanceof DataElement ? current.parent : null;
    }

    return detailElement ?? element;
  }

  /**
   * Whether a name is already taken anywhere below the scope element, or is one of the reserved names.
   *
   * Names are compared with surrounding spaces trimmed, the element named by `exceptIdentifier` is ignored so
   * an element can keep its own name, and a blank name never counts as taken.
   */
  static hasNameInScope(
    scopeElement: DataElement,
    name: string,
    exceptIdentifier: string = '',
    reservedNames: ReadonlySet<string> = new Set()
  ): boolean {
    const normalizedName = name.trim();
    if (!normalizedName) return false;
    if (reservedNames.has(normalizedName)) return true;

    const scan = (element: DataElement): boolean => {
      for (const child of element.children) {
        if (child.identifier !== exceptIdentifier && child.name.trim() === normalizedName) return true;
        if (scan(child)) return true;
      }
      return false;
    };

    return scan(scopeElement);
  }

  /** The base name if it is free anywhere in the scope, otherwise the first free `base 2`, `base 3` and so on. */
  static createUniqueName(
    scopeElement: DataElement,
    baseName: string,
    exceptIdentifier: string = '',
    reservedNames: ReadonlySet<string> = new Set()
  ): string {
    const normalizedBaseName = baseName.trim() || baseName;
    if (!DataElement.hasNameInScope(scopeElement, normalizedBaseName, exceptIdentifier, reservedNames)) {
      return normalizedBaseName;
    }

    let suffix = 2;
    while (
      DataElement.hasNameInScope(scopeElement, `${normalizedBaseName} ${suffix}`, exceptIdentifier, reservedNames)
    ) {
      suffix++;
    }
    return `${normalizedBaseName} ${suffix}`;
  }

  /** Like {@link hasNameInScope}, but checks only the parent's direct children. */
  static hasSiblingName(
    parentElement: DataElement,
    name: string,
    exceptIdentifier: string = '',
    reservedNames: ReadonlySet<string> = new Set()
  ): boolean {
    const normalizedName = name.trim();
    if (!normalizedName) return false;
    if (reservedNames.has(normalizedName)) return true;
    return parentElement.children.some(
      (child) => child.identifier !== exceptIdentifier && child.name.trim() === normalizedName
    );
  }

  /** Like {@link createUniqueName}, but only has to avoid the names of the parent's direct children. */
  static createUniqueSiblingName(
    parentElement: DataElement,
    baseName: string,
    exceptIdentifier: string = '',
    reservedNames: ReadonlySet<string> = new Set()
  ): string {
    const normalizedBaseName = baseName.trim() || baseName;
    if (!DataElement.hasSiblingName(parentElement, normalizedBaseName, exceptIdentifier, reservedNames)) {
      return normalizedBaseName;
    }

    let suffix = 2;
    while (
      DataElement.hasSiblingName(parentElement, `${normalizedBaseName} ${suffix}`, exceptIdentifier, reservedNames)
    ) {
      suffix++;
    }
    return `${normalizedBaseName} ${suffix}`;
  }

  /**
   * The names leading from the scope element down to this element, each trimmed.
   *
   * A `detail` scope adds no name of its own. When the element does not lie inside the scope, the path is
   * just its own name.
   */
  static getReferencePathParts(
    element: DataElement,
    scopeElement: DataElement = DataElement.getDetailNameScope(element)
  ): string[] {
    if (element === scopeElement) return element.name === 'detail' ? [] : [element.name.trim()];

    const parts: string[] = [];
    let current: DataElement | null = element;

    while (current && current !== scopeElement) {
      parts.unshift(current.name.trim());
      current = current.parent instanceof DataElement ? current.parent : null;
    }

    return current === scopeElement ? parts : [element.name.trim()];
  }

  /** The element's path as formulas and references write it: names joined by `/`, with `/` and `\` escaped. */
  static formatReferencePath(
    element: DataElement,
    scopeElement: DataElement = DataElement.getDetailNameScope(element)
  ): string {
    return DataElement.joinReferencePath(DataElement.getReferencePathParts(element, scopeElement));
  }

  /** The path leading through these names, as {@link formatReferencePath} writes it. */
  static joinReferencePath(names: readonly string[]): string {
    return names.map(escapeReferencePathPart).join('/');
  }

  /**
   * Finds the element a reference names, as written by {@link formatReferencePath}.
   *
   * A bare name must belong to exactly one element anywhere below the root. A path may start from the root or
   * from any of its children, and each step must match exactly one child. One that leads nowhere is the name of
   * an element with a `/` in it, `芸術/製作`. A name nothing goes by is that of the one it writes in half width, as
   * `他の言語(英語)` does `他の言語（英語）`. Null when nothing matches or the reference could mean more than
   * one element.
   */
  static findElementByReference(rootElement: DataElement, reference: string): DataElement | null {
    const parts = parseReferencePath(reference);
    if (parts.length < 1) return null;
    if (parts.length === 1) return DataElement.findUniqueElementByName(rootElement, parts[0]);

    let found: DataElement | null = null;
    for (const scopeElement of [rootElement, ...rootElement.children]) {
      const match = DataElement.findElementByPath(scopeElement, parts);
      if (!match) continue;
      if (found && found !== match) return null;
      found = match;
    }
    return found ?? DataElement.findUniqueElementByName(rootElement, reference);
  }

  /**
   * Finds element after element below one root as {@link findElementByReference} does, walking the
   * elements below the root once for all the bare names asked rather than once a name: for reading
   * many items of one sheet at a time. It holds the elements as it found them, so it is for one
   * reading and not to be kept.
   */
  static elementFinderOn(rootElement: DataElement): (reference: string) => DataElement | null {
    let named: Map<string, DataElement[]> | null = null;
    return (reference) => {
      const parts = parseReferencePath(reference);
      if (parts.length !== 1) return DataElement.findElementByReference(rootElement, reference);
      named ??= DataElement.namesBelow(rootElement, new Map());
      const matches = named.get(parts[0]);
      if (matches) return onlyOne(matches);
      return onlyOne([...named].flatMap(([name, same]) => (isNamedInHalfWidth(name.trim(), parts[0]) ? same : [])));
    };
  }

  private static namesBelow(element: DataElement, named: Map<string, DataElement[]>): Map<string, DataElement[]> {
    for (const child of element.children) {
      const name = child.getAttribute('name');
      if (typeof name === 'string') {
        const same = named.get(name);
        if (same) same.push(child);
        else named.set(name, [child]);
      }
      DataElement.namesBelow(child, named);
    }
    return named;
  }

  private static findUniqueElementByName(rootElement: DataElement, name: string): DataElement | null {
    const wanted = name.trim();
    const matches: DataElement[] = [];
    const alike: DataElement[] = [];
    const look = (element: DataElement) => {
      for (const child of element.children) {
        const own = child.getAttribute('name');
        if (own === wanted) matches.push(child);
        else if (typeof own === 'string' && isNamedInHalfWidth(own.trim(), wanted)) alike.push(child);
        look(child);
      }
    };
    look(rootElement);
    return onlyOne(matches.length > 0 ? matches : alike);
  }

  private static findElementByPath(scopeElement: DataElement, parts: string[]): DataElement | null {
    let current: DataElement = scopeElement;
    const own = current.name.trim();
    let index = own === parts[0] || isNamedInHalfWidth(own, parts[0]) ? 1 : 0;

    while (index < parts.length) {
      const matches = current.children.filter((child) => child.name.trim() === parts[index]);
      const alike = () => current.children.filter((child) => isNamedInHalfWidth(child.name.trim(), parts[index]));
      const next = onlyOne(matches.length > 0 ? matches : alike());
      if (!next) return null;
      current = next;
      index++;
    }

    return current;
  }

  /** The element's identifier, as templates read it for tracking rows and building element ids. */
  get myIdentifer() {
    return this.identifier;
  }

  private inferFieldRole(): DataElementRoleValue {
    const parent = this.parent;
    if (parent instanceof DataElement && parent.name === 'detail') return DataElementRole.SECTION;
    if (this.children.length === 0) return DataElementRole.FIELD;
    return DataElementRole.GROUP;
  }

  /** Stores the role the element's current position implies, so it no longer carries a role from where it was. */
  syncFieldRoleToHierarchy(): void {
    this.setFieldRole(this.inferFieldRole());
  }

  /**
   * Text colour for a resource's current value on a sheet, or nothing where it has none.
   *
   * A sanity resource (named SAN or 正気度) turns red once it has fallen to 80% of its maximum or
   * lower. Everything else answers with nothing at all, which leaves the colour to the reader's
   * theme: a value written in one colour for everybody would be the wrong one for half of them.
   */
  get nowValueColor(): string {
    if (SAN_PATTERN.test(this.name) || SANITY_PATTERN.test(this.name)) {
      if (this.isNumberResource) {
        const current: number = this.currentValue as number;
        const value: number = this.value as number;
        if (current <= value * SAN_WARNING_THRESHOLD && current === this.currentValue && value === this.value) {
          return SAN_WARNING_COLOR;
        }
      }
    }
    return NO_VALUE_COLOR;
  }
}
