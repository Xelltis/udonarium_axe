import { clamp } from '@axe/core/util/clamp';
import type { DataElement } from '@axe/domain/data/data-element';

/**
 * What a character's list of portraits is kept in order by, beside the pictures and their names: the
 * folder a picture is in, on the picture's own element, and on the list the folders in their order, the
 * one in use, and how large the character stands in novel mode. A version that knows none of them
 * reads the pictures as one list, in the order they stand in.
 */
export const PortraitAttribute = {
  FOLDER: 'cs-portrait-folder',
  FOLDERS: 'cs-portrait-folders',
  FOLDER_IN_USE: 'cs-portrait-folder-in-use',
  SCALE: 'cs-portrait-scale',
} as const;

/** The folder of everything: what a character uses while none of its folders is in use. */
export const EVERY_PORTRAIT = '';

/** A folder of portraits. */
export interface PortraitFolder {
  readonly name: string;
  /** The picture the piece shows on the table once the folder is taken into use, by image; empty where it keeps its own. */
  readonly piece: string;
}

/** How small and how large a character may be made to stand in novel mode, as shares of the usual size. */
export const LEAST_PORTRAIT_SCALE = 0.5;
export const MOST_PORTRAIT_SCALE = 1.5;

/** The longest name a folder may go by. */
export const FOLDER_NAME_LENGTH = 24;

/** The folders of a list of portraits in their order, those only a picture tells of put last. */
export function portraitFoldersOf(images: DataElement | null | undefined): PortraitFolder[] {
  if (!images) return [];
  const folders = readFolders(images.getAttribute(PortraitAttribute.FOLDERS));
  const known = new Set(folders.map(({ name }) => name));
  for (const picture of images.children as DataElement[]) {
    const name = portraitFolderOf(picture);
    if (name === EVERY_PORTRAIT || known.has(name)) continue;
    known.add(name);
    folders.push({ name, piece: '' });
  }
  return folders;
}

/** Whether a character has a folder of this name to be taken into use; `EVERY_PORTRAIT` it always has. */
export function hasPortraitFolder(character: { readonly imageDataElement: DataElement | null }, name: string): boolean {
  const folders = portraitFoldersOf(character.imageDataElement);
  return name === EVERY_PORTRAIT || folders.some((folder) => folder.name === name);
}

/** The folder a picture is in, or `EVERY_PORTRAIT` for one in none. */
export function portraitFolderOf(picture: DataElement | null | undefined): string {
  return `${picture?.getAttribute(PortraitAttribute.FOLDER) ?? ''}`;
}

/** The folder a character uses now, or `EVERY_PORTRAIT` while it uses none, or one that is gone. */
export function portraitFolderInUse(images: DataElement | null | undefined): string {
  const name = `${images?.getAttribute(PortraitAttribute.FOLDER_IN_USE) ?? ''}`;
  if (name === EVERY_PORTRAIT) return EVERY_PORTRAIT;
  return portraitFoldersOf(images).some((folder) => folder.name === name) ? name : EVERY_PORTRAIT;
}

/** Where the pictures of a folder stand in the whole list, in order; all of them for `EVERY_PORTRAIT`. */
export function portraitPlacesIn(images: DataElement | null | undefined, folder: string): number[] {
  const pictures = (images?.children ?? []) as DataElement[];
  return pictures.flatMap((picture, index) =>
    folder === EVERY_PORTRAIT || portraitFolderOf(picture) === folder ? [index] : []
  );
}

/**
 * The name a folder may be given: trimmed, no longer than `FOLDER_NAME_LENGTH`, and not one another
 * folder goes by. Null where nothing is left of it, or it is taken.
 */
export function freeFolderName(images: DataElement, wanted: string, except = EVERY_PORTRAIT): string | null {
  const name = wanted.replace(/\s+/g, ' ').trim().slice(0, FOLDER_NAME_LENGTH).trim();
  if (name.length < 1) return null;
  return portraitFoldersOf(images).some((folder) => folder.name === name && name !== except) ? null : name;
}

/** Adds a folder after the others, and answers its name; null where the name may not be given (see `freeFolderName`). */
export function addPortraitFolder(images: DataElement, wanted: string): string | null {
  const name = freeFolderName(images, wanted);
  if (name === null) return null;
  writeFolders(images, [...portraitFoldersOf(images), { name, piece: '' }]);
  return name;
}

/** Gives a folder another name, its pictures and its being in use kept, and answers it; null where the name may not be given. */
export function renamePortraitFolder(images: DataElement, from: string, wanted: string): string | null {
  const name = freeFolderName(images, wanted, from);
  if (name === null || name === from) return name;
  const isInUse = portraitFolderInUse(images) === from;
  writeFolders(
    images,
    portraitFoldersOf(images).map((folder) => (folder.name === from ? { ...folder, name } : folder))
  );
  for (const picture of picturesIn(images, from)) picture.setAttribute(PortraitAttribute.FOLDER, name);
  if (isInUse) images.setAttribute(PortraitAttribute.FOLDER_IN_USE, name);
  return name;
}

/** Takes a folder away, its pictures left in the list with no folder. */
export function removePortraitFolder(images: DataElement, name: string): void {
  const isInUse = portraitFolderInUse(images) === name;
  const left = portraitFoldersOf(images).filter((folder) => folder.name !== name);
  for (const picture of picturesIn(images, name)) picture.removeAttribute(PortraitAttribute.FOLDER);
  writeFolders(images, left);
  if (isInUse) images.removeAttribute(PortraitAttribute.FOLDER_IN_USE);
}

/** Puts the folders in another order, by their names; a name that is no folder's is passed over, and one left out stays last. */
export function orderPortraitFolders(images: DataElement, names: readonly string[]): void {
  const folders = portraitFoldersOf(images);
  const placed = names.flatMap((name) => folders.find((folder) => folder.name === name) ?? []);
  writeFolders(images, [...placed, ...folders.filter((folder) => !placed.includes(folder))]);
}

/** Has the piece show a picture, by image, once a folder is taken into use; an empty one has it keep its own. */
export function setFolderPiece(images: DataElement, name: string, piece: string): void {
  writeFolders(
    images,
    portraitFoldersOf(images).map((folder) => (folder.name === name ? { ...folder, piece } : folder))
  );
}

/** Puts pictures of a list in a folder, or in none for `EVERY_PORTRAIT`. */
export function putPortraitsIn(pictures: readonly DataElement[], folder: string): void {
  for (const picture of pictures) {
    if (portraitFolderOf(picture) === folder) continue;
    if (folder === EVERY_PORTRAIT) picture.removeAttribute(PortraitAttribute.FOLDER);
    else picture.setAttribute(PortraitAttribute.FOLDER, folder);
  }
}

/**
 * Keeps the pictures of a list in the folders those of another are kept in, picture by picture as they
 * stand, in place of the folders they had; none of them is in use.
 */
export function copyPortraitFolders(from: DataElement, to: DataElement): void {
  const pictures = to.children as DataElement[];
  (from.children as DataElement[]).forEach((picture, place) => {
    if (pictures[place]) putPortraitsIn([pictures[place]], portraitFolderOf(picture));
  });
  writeFolders(to, portraitFoldersOf(from));
  to.removeAttribute(PortraitAttribute.FOLDER_IN_USE);
}

/** How large the character stands in novel mode, as a share of the usual size: 1 where nothing is set. */
export function portraitScaleOf(images: DataElement | null | undefined): number {
  const scale = Number(images?.getAttribute(PortraitAttribute.SCALE) || 1);
  return Number.isFinite(scale) ? clamp(scale, LEAST_PORTRAIT_SCALE, MOST_PORTRAIT_SCALE) : 1;
}

/** Sets how large the character stands in novel mode, for everyone in the room. */
export function setPortraitScale(images: DataElement, scale: number): void {
  const held = clamp(Math.round(scale * 100) / 100, LEAST_PORTRAIT_SCALE, MOST_PORTRAIT_SCALE);
  if (held === 1) images.removeAttribute(PortraitAttribute.SCALE);
  else images.setAttribute(PortraitAttribute.SCALE, `${held}`);
}

function picturesIn(images: DataElement, folder: string): DataElement[] {
  return (images.children as DataElement[]).filter((picture) => portraitFolderOf(picture) === folder);
}

function writeFolders(images: DataElement, folders: readonly PortraitFolder[]): void {
  if (folders.length < 1) {
    images.removeAttribute(PortraitAttribute.FOLDERS);
    return;
  }
  const written = folders.map(({ name, piece }) => (piece ? { name, piece } : { name }));
  images.setAttribute(PortraitAttribute.FOLDERS, JSON.stringify(written));
}

/** Reads the folders as they were written, passing over whatever is not one, and one named again. */
function readFolders(raw: unknown): PortraitFolder[] {
  let written: unknown;
  try {
    written = JSON.parse(`${raw ?? ''}` || '[]');
  } catch {
    return [];
  }
  if (!Array.isArray(written)) return [];
  const named = new Set<string>();
  return written.flatMap((folder: unknown) => {
    const { name, piece } = (folder ?? {}) as { name?: unknown; piece?: unknown };
    if (typeof name !== 'string' || name.length < 1 || named.has(name)) return [];
    named.add(name);
    return [{ name, piece: typeof piece === 'string' ? piece : '' }];
  });
}
