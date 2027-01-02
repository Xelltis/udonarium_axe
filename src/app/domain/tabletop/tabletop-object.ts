import { ImageFile } from '@axe/core/storage/image-file';
import { ImageStorage } from '@axe/core/storage/image-storage';
import { SyncObject, SyncVar } from '@axe/core/sync/decorator';
import { markForChanged } from '@axe/core/sync/object-event-extension';
import { ObjectNode } from '@axe/core/sync/object-node';
import { ObjectStore } from '@axe/core/sync/object-store';
import { clamp01 } from '@axe/core/util/clamp';
import { DataElement } from '@axe/domain/data/data-element';
import type { TabletopLocation } from '@axe/domain/tabletop/table-surface';

export {
  benchIdOf,
  boardSurfaceOf,
  isOffTheFloor,
  locationOnBench,
  standsInPlay,
  surfaceKeyOf,
  surfaceOf,
  TABLE_SURFACES,
  type TableSurface,
  type TabletopLocation,
} from '@axe/domain/tabletop/table-surface';

@SyncObject('TabletopObject')
export class TabletopObject extends ObjectNode {
  @SyncVar() location: TabletopLocation = {
    name: 'table',
    x: 0,
    y: 0,
  };

  @SyncVar() posZ: number = 0;

  /**
   * Whether the object is out on the table rather than kept somewhere else, such as a card sent to
   * the graveyard.
   */
  get isVisibleOnTable(): boolean {
    return this.location.name === 'table';
  }

  private _dataElements: { [name: string]: string | null } = {};
  /** The elements found, and under what, since an element of anything was last changed at all (see {@link getElement}). */
  private readonly _found = new Map<string, { readonly from?: DataElement | null; readonly element: DataElement }>();
  private _foundAt = -1;

  // GameDataElement getter/setter
  /**
   * The data element named after the object's alias, which holds its image, common and detail
   * sections; null before they are created.
   */
  get rootDataElement(): DataElement | null {
    for (const node of this.children) {
      if (node.getAttribute('name') === this.aliasName) return node as DataElement;
    }
    return null;
  }

  /** The section of the object's data that holds its pictures, or null when there is none. */
  get imageDataElement(): DataElement | null {
    return this.getElement('image');
  }
  /**
   * The section of the object's data that holds shared values such as its name and size, or null
   * when there is none.
   */
  get commonDataElement(): DataElement | null {
    return this.getElement('common');
  }
  /**
   * The section of the object's data that holds the free-form details shown on its sheet, or null
   * when there is none.
   */
  get detailDataElement(): DataElement | null {
    return this.getElement('detail');
  }

  /**
   * The object's name, kept in its common data. Setting it does nothing when there is no name
   * element.
   */
  get name(): string {
    return this.getCommonValue('name', '');
  }
  set name(name: string) {
    this.setCommonValue('name', name);
  }

  /**
   * The object's main picture, or the empty image when none is set or the file is not in storage.
   */
  get imageFile(): ImageFile {
    const imageIdElement = this.imageDataElement?.getFirstElementByName('imageIdentifier');
    if (!imageIdElement) return ImageFile.Empty;
    return ImageStorage.instance.get(imageIdElement.value as string) ?? ImageFile.Empty;
  }

  @SyncVar() isAltitudeIndicate: boolean = false;
  /**
   * How many cells above the table the object stands, kept in its common data; 0 when unset or not
   * a number.
   *
   * Setting it makes the altitude element when it is missing, provided the common section exists.
   */
  get altitude(): number {
    const element = this.getElement('altitude', this.commonDataElement);
    if (!element) return 0;
    const num = +element.value;
    return Number.isNaN(num) ? 0 : num;
  }
  set altitude(altitude: number) {
    const element = this.getElement('altitude', this.commonDataElement);
    if (element) {
      element.value = altitude;
      return;
    }
    const common = this.commonDataElement;
    if (!common) return;
    const created = DataElement.create('altitude', altitude, {}, `altitude_${this.identifier}`);
    common.appendChild(created);
    this._dataElements['altitude'] = created.identifier;
    this.sortCommonElements();
  }

  /**
   * Initializes the object and builds whichever data sections are missing: the root, the image
   * section with its image identifier, common and detail.
   *
   * Sections that already exist are kept, so it is safe to call again.
   */
  createDataElements() {
    this.initialize();
    const aliasName: string = this.aliasName;
    let rootEl = this.rootDataElement;
    if (!rootEl) {
      rootEl = DataElement.create(aliasName, '', {}, `${aliasName}_${this.identifier}`);
      this.appendChild(rootEl);
    }

    if (!this.imageDataElement) {
      const imageEl = DataElement.create('image', '', {}, `image_${this.identifier}`);
      rootEl.appendChild(imageEl);
      imageEl.appendChild(
        DataElement.create('imageIdentifier', '', { type: 'image' }, `imageIdentifier_${this.identifier}`)
      );
    }
    if (!this.commonDataElement) rootEl.appendChild(DataElement.create('common', '', {}, `common_${this.identifier}`));
    if (!this.detailDataElement) rootEl.appendChild(DataElement.create('detail', '', {}, `detail_${this.identifier}`));
  }

  /**
   * The element of a name among the object's data, or under the element given, and null for none. Where it was found
   * holds until some element is changed, moved, put in or taken out: a block is asked its size and its faces for every
   * picture of the table, and to walk the elements for each takes longer than all that is worked out from them.
   */
  protected getElement(name: string, from?: DataElement | null): DataElement | null {
    const changes = ObjectStore.instance.changesOf(DataElement.aliasName);
    if (this._foundAt !== changes) {
      this._found.clear();
      this._foundAt = changes;
    }
    const found = this._found.get(name);
    if (found && found.from === from) return found.element;
    const element = this.findElement(name, from === undefined ? this.rootDataElement : from);
    if (element) this._found.set(name, { from, element });
    return element;
  }

  private findElement(name: string, from: DataElement | null): DataElement | null {
    if (!from) return null;
    let element: DataElement | null = this._dataElements[name]
      ? ObjectStore.instance.get(this._dataElements[name])
      : null;
    if (!element || !from.contains(element)) {
      element = from.getFirstElementByName(name);
      this._dataElements[name] = element ? element.identifier : null;
    }
    return element;
  }

  protected getCommonValue<T extends string | number>(elementName: string, defaultValue: T): T {
    const element = this.getElement(elementName, this.commonDataElement);
    if (!element) return defaultValue;

    if (typeof defaultValue === 'number') {
      const number: number = +element.value;
      return (Number.isNaN(number) ? defaultValue : number) as T;
    } else {
      return `${element.value}` as T;
    }
  }

  protected setCommonValue(elementName: string, value: string | number) {
    const element = this.getElement(elementName, this.commonDataElement);
    if (!element) {
      return;
    }
    element.value = value;
  }

  protected getImageFile(elementName: string): ImageFile | null {
    if (!this.imageDataElement) return null;
    const image = this.getElement(elementName, this.imageDataElement);
    return image ? ImageStorage.instance.get(image.value as string) : null;
  }

  protected getOpacityValue(): number {
    const element = this.getElement('opacity', this.commonDataElement);
    const num = element ? (element.currentValue as number) / (element.value as number) : 1;
    return Number.isNaN(num) ? 1 : num;
  }

  /**
   * Writes how opaque the object is, from 0 to 100, as that share of its opacity element's maximum,
   * held to the range, into the element's current value. Something that is no number, or an object
   * without an opacity element, is left alone.
   */
  protected writeOpacityPercent(percent: number): void {
    if (!Number.isFinite(percent)) return;
    const element = this.getElement('opacity', this.commonDataElement);
    if (!element) return;
    const maximum = Number(element.value);
    const full = Number.isFinite(maximum) && maximum > 0 ? maximum : 100;
    element.currentValue = Math.round(clamp01(percent / 100) * full);
  }

  /** The identifier of the object's own picture as its image data holds it, trimmed; empty for none. */
  protected readImageIdentifier(): string {
    const element = this.imageDataElement?.getFirstElementByName('imageIdentifier');
    return element ? `${element.value}`.trim() : '';
  }

  /** Writes the identifier of the object's own picture into its image data; nothing for an object without the element. */
  protected writeImageIdentifier(identifier: string): void {
    const element = this.imageDataElement?.getFirstElementByName('imageIdentifier');
    if (element) element.value = identifier;
  }

  /**
   * How opaque the object is, from 0 to 1: the opacity resource's current value over its maximum,
   * or 1 when there is none or it is not a number.
   */
  get opacity(): number {
    return this.getOpacityValue();
  }

  /**
   * Moves the object to a named place, such as the table or the graveyard, and marks it changed so
   * that peers pick up the move.
   */
  setLocation(location: string) {
    this.location.name = location;
    this.update();
    markForChanged(this);
  }

  /**
   * Reads the object from saved XML, then drops duplicate altitude elements and puts the common
   * values back in their standard order.
   */
  override parseInnerXml(element: Element): void {
    super.parseInnerXml(element);
    this.deduplicateAltitudeElements();
    this.sortCommonElements();
  }

  private static readonly COMMON_ELEMENT_ORDER: readonly string[] = [
    'name',
    'size',
    'width',
    'height',
    'depth',
    'altitude',
  ];

  private deduplicateAltitudeElements(): void {
    const common = this.commonDataElement;
    if (!common) return;
    const altitudes = common.getElementsByName('altitude');
    if (altitudes.length <= 1) return;
    const canonical = altitudes.find((e) => TabletopObject.hasMeaningfulValue(e)) ?? altitudes[0];
    for (const altitude of altitudes) {
      if (altitude === canonical) continue;
      altitude.parent?.removeChild(altitude);
    }
    this._dataElements['altitude'] = canonical.identifier;
  }

  private static hasMeaningfulValue(element: DataElement): boolean {
    const value = element.value;
    if (typeof value === 'string') {
      if (value === '') return false;
      const num = +value;
      return Number.isNaN(num) || num !== 0;
    }
    return value !== 0;
  }

  private sortCommonElements(): void {
    const common = this.commonDataElement;
    if (!common) return;

    const order = TabletopObject.COMMON_ELEMENT_ORDER;
    const targets = common.children.filter((c) => order.includes(c.getAttribute('name')));
    if (targets.length < 2) return;

    const slotIndices = targets.map((c) => c.index);
    const sorted = [...targets].sort(
      (a, b) => order.indexOf(a.getAttribute('name')) - order.indexOf(b.getAttribute('name'))
    );

    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i].index !== slotIndices[i]) sorted[i].index = slotIndices[i];
    }
  }
}
