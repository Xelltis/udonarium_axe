/**
 * The kinds of value a data element on a sheet holds, as its `type` names them.
 *
 * Kept apart from the element itself so that what reads a recording's copy of a sheet, apart from
 * the room, may tell the kinds apart by the same names.
 */
export const DataElementType = {
  NUMBER_RESOURCE: 'numberResource',
  TEXT: '',
  NOTE: 'note',
  CHECK_TABLE: 'checktable',
  MARKDOWN: 'markdown',
  CHECK: 'check',
  IMAGE: 'image',
} as const;

export type DataElementTypeValue = (typeof DataElementType)[keyof typeof DataElementType];
