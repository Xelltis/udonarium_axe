import { DataElementType } from '@axe/domain/data/data-element-type';

/**
 * An element of a piece's data as the picture it shows is read from it: a data element in the room,
 * or a recording's copy of one, its children in the order the sheet keeps them.
 */
export interface PictureSheetElement {
  readonly name: string;
  readonly type: string;
  readonly value: unknown;
  readonly currentValue: unknown;
  readonly children: readonly PictureSheetElement[];
}

/**
 * The picture a piece shows on the table, by image identifier.
 *
 * Where the sheet has an `ICON` resource, its current value, a whole number, picks one of the
 * pictures, held to the last one; otherwise the picture named by `imageIdentifier` is used. Empty when nothing is found.
 */
export function shownImageIdentifier(images: PictureSheetElement | null, detail: PictureSheetElement | null): string {
  if (!images) return '';
  const icon = detail ? firstNamed(detail, 'ICON') : null;
  if (!icon || icon.type !== DataElementType.NUMBER_RESOURCE) {
    const image = firstNamed(images, 'imageIdentifier');
    return typeof image?.value === 'string' ? image.value : '';
  }
  const count = images.children.length;
  const picked = Math.min(Math.floor(Number(icon.currentValue)), count - 1);
  if (count === 0 || !(picked >= 0)) return '';
  const value = images.children[picked]?.value;
  return typeof value === 'string' ? value : '';
}

/** The first element of a name below another, depth first in the order the sheet keeps them. */
function firstNamed(element: PictureSheetElement, name: string): PictureSheetElement | null {
  for (const child of element.children) {
    if (child.name === name) return child;
    const match = firstNamed(child, name);
    if (match) return match;
  }
  return null;
}
