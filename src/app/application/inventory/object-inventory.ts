import { sortObjectsByKeys } from '@axe/application/inventory/game-object-inventory-helpers';
import { displayItemNames } from '@axe/application/inventory/summary-items';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DataElement } from '@axe/domain/data/data-element';
import { DataSummarySetting, SortOrder } from '@axe/domain/data/data-summary-setting';
import { referenceFinderOn } from '@axe/domain/data/element-reference';
import { Config } from '@axe/domain/peer/config';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

type ObjectIdentifier = string;

export class ObjectInventory {
  newLineString: string = '/';
  private newLineDataElement: DataElement = DataElement.create(this.newLineString);

  private get summarySetting(): DataSummarySetting {
    return DataSummarySetting.instance;
  }

  /** The name of the data element this inventory sorts by, read from and written to the room summary setting. */
  get sortTag(): string {
    return this.summarySetting.sortTag;
  }
  set sortTag(sortTag: string) {
    this.summarySetting.sortTag = sortTag;
  }

  /** Which way the inventory sorts by `sortTag`, from the room summary setting. */
  get sortOrder(): SortOrder {
    return this.summarySetting.sortOrder;
  }
  set sortOrder(sortOrder: SortOrder) {
    this.summarySetting.sortOrder = sortOrder;
  }

  /** The data element that breaks ties left by `sortTag`, from the room summary setting. */
  get sortTag2nd(): string {
    return this.summarySetting.sortTag2nd;
  }
  set sortTag2nd(sortTag: string) {
    this.summarySetting.sortTag2nd = sortTag;
  }

  /** Which way ties are sorted by `sortTag2nd`, from the room summary setting. */
  get sortOrder2nd(): SortOrder {
    return this.summarySetting.sortOrder2nd;
  }
  set sortOrder2nd(sortOrder: SortOrder) {
    this.summarySetting.sortOrder2nd = sortOrder;
  }

  /** The columns the room has named, written as one line of item names, from the room summary setting. */
  get dataTag(): string {
    return this.summarySetting.dataTag;
  }
  set dataTag(dataTag: string) {
    this.summarySetting.dataTag = dataTag;
  }

  /** What the room named, or what its pieces carry while it has named none. */
  get dataTags(): string[] {
    return displayItemNames(this.summarySetting.dataTags, this.pieces(), Config.pieceGaugeNamesInRoom());
  }

  private _tabletopObjects: TabletopObject[] = [];

  /** The pieces of this inventory, before the order is settled: what is here, not how it reads. */
  private pieces(): TabletopObject[] {
    if (this.needsRefreshObjects) {
      this._tabletopObjects = this.searchTabletopObjects();
      this.needsRefreshObjects = false;
    }
    return this._tabletopObjects;
  }

  /**
   * The characters this inventory holds, in sorted order.
   *
   * Both the list and its order are cached, and worked out again on the next read after
   * `refreshObjects` or `refreshSort`.
   */
  get tabletopObjects(): TabletopObject[] {
    return this.sortedPieces();
  }

  private sortedPieces(): TabletopObject[] {
    this.pieces();
    if (this.needsSort) {
      this._tabletopObjects = sortObjectsByKeys(this._tabletopObjects, this.summarySetting.sortKeys);
      this.needsSort = false;
    }
    return this._tabletopObjects;
  }

  /** How many characters this inventory holds, counted without sorting them. */
  get length(): number {
    return this.pieces().length;
  }

  private _dataElementMap: Map<ObjectIdentifier, (DataElement | null)[]> = new Map();
  private allLaidOut = false;
  private readonly laidOut = new Map<ObjectIdentifier, (DataElement | null)[]>();
  private columns: string[] | null = null;

  /**
   * Each character's data elements for the inventory columns, keyed by the character's identifier,
   * in the inventory's order: what {@link dataElementsOf} gives for every character held.
   */
  get dataElementMap(): Map<ObjectIdentifier, (DataElement | null)[]> {
    this.forgetStaleElements();
    if (!this.allLaidOut) {
      this._dataElementMap.clear();
      for (const object of this.tabletopObjects) {
        const elements = this.dataElementsOf(object);
        if (elements) this._dataElementMap.set(object.identifier, elements);
      }
      this.allLaidOut = true;
    }
    return this._dataElementMap;
  }

  /**
   * A character's data elements for the inventory columns: for each column the element it carries
   * under that name, the line-break element for a column with the line-break name, and null where it
   * carries none. Undefined for a character this inventory does not hold and for one without data.
   *
   * Worked out for that character alone the first time it is asked for, and kept until
   * `refreshDataElements`, so a panel showing one character does not lay out the rest.
   */
  dataElementsOf(object: TabletopObject): (DataElement | null)[] | undefined {
    this.forgetStaleElements();
    const kept = this.laidOut.get(object.identifier);
    if (kept) return kept;
    const root = object.rootDataElement;
    if (!root || !this.pieces().includes(object)) return undefined;
    const find = referenceFinderOn(root);
    const elements = this.columnsNow().map((tag) => (tag === this.newLineString ? this.newLineDataElement : find(tag)));
    this.laidOut.set(object.identifier, elements);
    return elements;
  }

  /** Lets go of the elements laid out before `refreshDataElements`. */
  private forgetStaleElements(): void {
    if (!this.needsRefreshElements) return;
    this.laidOut.clear();
    this.columns = null;
    this.allLaidOut = false;
    this.needsRefreshElements = false;
  }

  /**
   * The columns the elements are laid out by until `refreshDataElements`. Those a room that names
   * none works out from its pieces follow the inventory's order, so the pieces are sorted first.
   */
  private columnsNow(): string[] {
    if (!this.columns) {
      if (this.summarySetting.dataTags.length < 1) this.sortedPieces();
      this.columns = this.dataTags;
    }
    return this.columns;
  }

  private needsRefreshObjects: boolean = true;
  private needsRefreshElements: boolean = true;
  private needsSort: boolean = true;

  constructor(readonly classifier: (object: TabletopObject) => boolean) {}

  /** Marks the held characters stale, so the next read looks them up in the object store again. */
  refreshObjects() {
    this.needsRefreshObjects = true;
  }

  /** Marks the column elements stale, so the next read of `dataElementMap` finds them again. */
  refreshDataElements() {
    this.needsRefreshElements = true;
  }

  /** Marks the order stale, so the next read of `tabletopObjects` sorts again. */
  refreshSort() {
    this.needsSort = true;
  }

  private searchTabletopObjects(): TabletopObject[] {
    const objects: TabletopObject[] = ObjectStore.instance.getObjects(GameCharacter);
    const caches: TabletopObject[] = [];
    for (const object of objects) {
      if (this.classifier(object)) caches.push(object);
    }
    return caches;
  }
}
