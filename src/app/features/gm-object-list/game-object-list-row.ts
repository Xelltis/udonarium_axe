import { Card } from '@axe/domain/card/card';
import { Disclosable, normalizeDisclosureMode } from '@axe/domain/disclosure/disclosure';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { RangeArea } from '@axe/domain/tabletop/range';
import { buildRangeShapeThumbnail, ThumbnailCell } from '@axe/domain/tabletop/range-shape-editor-utils';
import { surfaceOf, TableSurface, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { Terrain } from '@axe/domain/tabletop/terrain';

export interface ObjectListTypeConfig {
  key: string;
  alias: string;
  icon: string;
  labelKey: string;
}

export const OBJECT_LIST_TYPES: readonly ObjectListTypeConfig[] = [
  { key: 'character', alias: 'character', icon: 'person', labelKey: 'feature.gmObjectList.typeCharacter' },
  { key: 'card', alias: 'card', icon: 'style', labelKey: 'feature.gmObjectList.typeCard' },
  { key: 'card-stack', alias: 'card-stack', icon: 'filter_none', labelKey: 'feature.gmObjectList.typeCardStack' },
  { key: 'dice-symbol', alias: 'dice-symbol', icon: 'casino', labelKey: 'feature.gmObjectList.typeDice' },
  { key: 'coin', alias: 'coin', icon: 'savings', labelKey: 'feature.gmObjectList.typeCoin' },
  { key: 'text-note', alias: 'text-note', icon: 'sticky_note_2', labelKey: 'feature.gmObjectList.typeNote' },
  { key: 'terrain', alias: 'terrain', icon: 'terrain', labelKey: 'feature.gmObjectList.typeTerrain' },
  { key: 'range', alias: 'range', icon: 'radar', labelKey: 'feature.gmObjectList.typeRange' },
  { key: 'table-ruler', alias: 'table-ruler', icon: 'straighten', labelKey: 'feature.gmObjectList.typeRuler' },
  {
    key: 'light-source',
    alias: 'light-source',
    icon: 'wb_incandescent',
    labelKey: 'feature.gmObjectList.typeLight',
  },
  {
    key: 'table-ambience',
    alias: 'table-ambience',
    icon: 'blur_on',
    labelKey: 'feature.gmObjectList.typeAmbience',
  },
  {
    key: 'floor-picture',
    alias: 'floor-picture',
    icon: 'wallpaper',
    labelKey: 'feature.gmObjectList.typeFloorPicture',
  },
];

export type LocationKind = 'table' | 'common' | 'graveyard' | 'personal' | 'other';

export interface RangeThumbnail {
  viewBox: string;
  cells: ThumbnailCell[];
  gridColor: string;
  rangeColor: string;
}

export interface ObjectRow {
  object: TabletopObject;
  identifier: string;
  typeKey: string;
  imageUrl: string;
  rangeThumbnail: RangeThumbnail | null;
  name: string;
  hasOwner: boolean;
  ownerName: string;
  disclosable: boolean;
  disclosureMode: string;
  locationKind: LocationKind;
  locationDetail: string;
  surface: TableSurface;
  isLock: boolean;
  isHidden: boolean;
  isNpc: boolean;
}

function hasProp<K extends string>(object: unknown, key: K): object is Record<K, unknown> {
  return object != null && key in (object as object);
}

/** Whether an object is of a kind that carries a disclosure setting: who may see what it holds. */
export function isDisclosable(object: TabletopObject): object is TabletopObject & Disclosable {
  return hasProp(object, 'disclosureMode');
}

/**
 * The picture for the row: a character's piece, the face of a card, the table view of terrain, the
 * picture a picture laid on the floor lays. Empty for anything else.
 */
export function resolveObjectImageUrl(object: TabletopObject, typeKey: string): string {
  if (object instanceof Card) return object.frontImage?.url ?? '';
  if (object instanceof FloorPicture) return object.imageFile.url;
  if (object instanceof Terrain) {
    const wall = object.wallImage;
    const floor = object.floorImage;
    return (object.hasWall && wall ? wall : (floor ?? wall))?.url ?? '';
  }
  if (typeKey === 'character' || typeKey === 'dice-symbol' || typeKey === 'coin') return object.imageFile?.url ?? '';
  return '';
}

/** The thumbnail of a custom range, drawn as the custom range field draws it. Null for anything else. */
export function resolveRangeThumbnail(object: TabletopObject): RangeThumbnail | null {
  if (!(object instanceof RangeArea) || object.type !== 'CUSTOM' || !object.cellPattern) return null;
  const gridType =
    object.customGridType === 'hex-vertical' || object.customGridType === 'hex-horizontal'
      ? object.customGridType
      : 'square';
  const thumbnail = buildRangeShapeThumbnail(object.cellPattern, gridType);
  if (!thumbnail.hasCells) return null;
  return {
    viewBox: thumbnail.viewBox,
    cells: thumbnail.cells,
    gridColor: object.gridColor ?? '#FFFF00',
    rangeColor: object.rangeColor ?? '#000000',
  };
}

/**
 * Flattens a tabletop object into a row of the game master's object list.
 *
 * Its location is sorted into the table, the shared area, the graveyard, a peer's private area
 * (named through `resolvePeerName`) or elsewhere. Fields only some kinds of object have, such as
 * owner, disclosure, lock and hidden flags, are read when present and left empty or false
 * otherwise.
 */
export function buildObjectRow(
  object: TabletopObject,
  typeKey: string,
  resolvePeerName: (peerId: string) => string | null
): ObjectRow {
  const locationName = object.location.name;
  const peerName = resolvePeerName(locationName);

  let locationKind: LocationKind;
  let locationDetail = '';
  if (locationName === 'table') {
    locationKind = 'table';
  } else if (locationName === 'graveyard') {
    locationKind = 'graveyard';
  } else if (peerName != null) {
    locationKind = 'personal';
    locationDetail = peerName;
  } else if (locationName === 'common' || locationName === '') {
    locationKind = 'common';
  } else {
    locationKind = 'other';
  }

  return {
    object,
    identifier: object.identifier,
    typeKey,
    imageUrl: resolveObjectImageUrl(object, typeKey),
    rangeThumbnail: typeKey === 'range' ? resolveRangeThumbnail(object) : null,
    name: object.name,
    hasOwner: hasProp(object, 'hasOwner') ? Boolean(object.hasOwner) : false,
    ownerName: hasProp(object, 'ownerName') ? String(object.ownerName) : '',
    disclosable: isDisclosable(object),
    disclosureMode: isDisclosable(object) ? normalizeDisclosureMode(object.disclosureMode) : '',
    locationKind,
    locationDetail,
    surface: surfaceOf(object),
    isLock: hasProp(object, 'isLocked')
      ? Boolean(object.isLocked)
      : hasProp(object, 'isLock')
        ? Boolean(object.isLock)
        : false,
    isHidden: hasProp(object, 'hideInventory') ? Boolean(object.hideInventory) : false,
    isNpc: typeKey === 'character' && hasProp(object, 'isNpc') ? Boolean(object.isNpc) : false,
  };
}

/**
 * Whether a row matches the object list's search text by name or owner name, ignoring case; an
 * empty query matches every row.
 */
export function matchesObjectRowQuery(row: ObjectRow, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return row.name.toLowerCase().includes(q) || row.ownerName.toLowerCase().includes(q);
}
