import { GameCharacter } from '@axe/domain/character/game-character';
import {
  EVERY_PORTRAIT,
  PortraitAttribute,
  portraitFolderInUse,
  portraitFolderOf,
  portraitFoldersOf,
} from '@axe/domain/character/portrait-folders';
import type { ImageNameEntry } from '@axe/domain/chat/chat-portrait-command';
import { DataElement } from '@axe/domain/data/data-element';

/**
 * The character's picture entry at that position in its picture list, or null when the index is out
 * of range.
 */
export function portraitElementAt(character: GameCharacter, index: number): DataElement | null {
  const children = character.imageDataElement?.children ?? [];
  return index >= 0 && index < children.length ? children[index] : null;
}

/** The pictures of all the character's portraits, in order. */
export function portraitPicturesOf(character: GameCharacter): string[] {
  return (character.imageDataElement?.children ?? []).map((child) => `${child.value ?? ''}`).filter(Boolean);
}

/**
 * The name given to a picture entry, which is kept in its current value. Empty when it has none.
 */
export function portraitNameOf(element: DataElement | null | undefined): string {
  const name = element?.currentValue;
  return name == null ? '' : String(name);
}

/**
 * A character's portraits as a name at the end of a line is told among them (see
 * `findImageIdentifierByName`), in order; `imageOf` says the identifier of a picture that is here, and
 * nothing of one that is not.
 */
export function portraitEntriesOf(
  character: GameCharacter | null,
  imageOf: (identifier: string) => string | undefined
): ImageNameEntry[] {
  const images = character?.imageDataElement;
  const folder = portraitFolderInUse(images);
  return ((images?.children ?? []) as DataElement[]).map((picture) => ({
    label: portraitNameOf(picture),
    identifier: imageOf(`${picture.value ?? ''}`) ?? '',
    isInUse: folder !== EVERY_PORTRAIT && portraitFolderOf(picture) === folder,
  }));
}

/** Gives a picture entry a name, trimmed and kept in its current value. */
export function setPortraitNameOf(element: DataElement, name: string): void {
  element.currentValue = name.trim();
}

/**
 * Takes a folder of the character's portraits into use, or none of them for `EVERY_PORTRAIT`, for
 * everyone in the room: it speaks with the pictures of that folder from then on, and the piece shows
 * the picture the folder has for it, if it has one.
 */
export function usePortraitFolder(character: GameCharacter, folder: string): void {
  const images = character.imageDataElement;
  if (!images) return;
  if (folder === EVERY_PORTRAIT) images.removeAttribute(PortraitAttribute.FOLDER_IN_USE);
  else images.setAttribute(PortraitAttribute.FOLDER_IN_USE, folder);
  const piece = portraitFoldersOf(images).find(({ name }) => name === folder)?.piece ?? '';
  const place = piece ? portraitPlaceOf(character, piece, folder) : -1;
  if (place < 0 || !character.showPicture(place)) character.update();
}

/** Where the picture of an image stands among the character's portraits, one in the folder told first; -1 for none. */
export function portraitPlaceOf(character: GameCharacter, imageIdentifier: string, folder = EVERY_PORTRAIT): number {
  const pictures = (character.imageDataElement?.children ?? []) as DataElement[];
  const isIt = (picture: DataElement) => imageIdentifier.length > 0 && `${picture.value ?? ''}` === imageIdentifier;
  const inFolder = pictures.findIndex((picture) => isIt(picture) && portraitFolderOf(picture) === folder);
  return inFolder >= 0 ? inFolder : pictures.findIndex(isIt);
}

/**
 * Where a portrait that was chosen by its place stands now: the picture it was chosen as, wherever it
 * has been moved to, or the place itself for one that is gone, or that was kept by its place alone.
 */
export function portraitPlaceKept(character: GameCharacter, place: number, imageIdentifier: string): number {
  if (`${portraitElementAt(character, place)?.value ?? ''}` === imageIdentifier) return place;
  const now = portraitPlaceOf(character, imageIdentifier);
  return now >= 0 ? now : place;
}

/**
 * Takes pictures off the character's portraits, one at the least left: the first of them where every
 * one was to go. The piece goes on showing the picture it showed, and the first one where that is gone.
 */
export function removePortraits(character: GameCharacter, pictures: readonly DataElement[]): void {
  const images = character.imageDataElement;
  if (!images) return;
  const held = [...images.children] as DataElement[];
  const shown = held[Math.min(character.shownPicture, held.length - 1)];
  const going = pictures.filter((picture) => held.includes(picture));
  for (const picture of going.length < held.length ? going : going.filter((one) => one !== held[0])) {
    images.removeChild(picture);
  }
  character.showPicture(Math.max(0, images.children.indexOf(shown)));
}
