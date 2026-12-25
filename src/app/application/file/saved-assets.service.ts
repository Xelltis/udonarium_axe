import { inject, Injectable } from '@angular/core';
import { FileArchiver } from '@axe/core/storage/file-archiver';
import * as FileReaderUtil from '@axe/core/storage/file-reader-util';
import * as MimeType from '@axe/core/storage/mime-type';
import { ObjectSerializer } from '@axe/core/sync/object-serializer';
import { xml2element } from '@axe/core/util/xml-util';

/** One file of a save, as a zip or this browser's own storage holds it. */
export interface SavedFile {
  readonly name: string;
  readonly blob: Blob;
  readonly type?: string;
}

/** The notes a save keeps of its pictures, sounds and models, with the attribute each entry names one by. */
const NOTE_FILES: Readonly<Record<string, string>> = {
  'imagetag.xml': 'imageIdentifier',
  'imagelink.xml': 'image',
  'audiotag.xml': 'audioIdentifier',
  'modeltag.xml': 'modelIdentifier',
};

/** A file named after the hash of its bytes, as a save names its pictures. */
const NAMED_BY_HASH = /^([0-9a-f]{64})\./;

/** The name a file goes by within its folder. */
export function baseNameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

/**
 * Takes the pictures, 3D models and sounds of a save into the room, with what the save notes of them, their
 * tags and links and the motions a model is given. The things that wear them are read apart from this, once
 * these are in.
 */
@Injectable({ providedIn: 'root' })
export class SavedAssetsService {
  private readonly archiver = inject(FileArchiver);
  private readonly serializer = inject(ObjectSerializer);

  /**
   * Takes in what a save holds. Given `namedIn`, only the pictures and models that data names, those its
   * models are given to move by, and the notes of them; and the sounds only on asking, whether named or not.
   */
  async takeIn(
    files: readonly SavedFile[],
    options: { readonly namedIn?: string; readonly sounds?: boolean } = {}
  ): Promise<void> {
    const { namedIn, sounds = false } = options;
    const notes = await this.notesOf(files, namedIn);
    const named = namedIn === undefined ? null : namedIn + notes.map((list) => list.outerHTML).join('');
    const wanted: File[] = [];
    for (const { name: path, blob, type: said } of files) {
      const name = baseNameOf(path);
      if (/\.(xml|json)$/.test(name)) continue;
      const type = said || blob.type || MimeType.type(name);
      const goes = type.startsWith('audio/')
        ? sounds
        : named === null || named.includes(await identifierOf(name, blob));
      if (goes) wanted.push(new File([blob], name, { type }));
    }
    await this.archiver.loadAssets(wanted);
    for (const list of notes) this.serializer.parseXml(list);
  }

  private async notesOf(files: readonly SavedFile[], namedIn: string | undefined): Promise<Element[]> {
    const notes: Element[] = [];
    for (const { name, blob } of files) {
      const naming = NOTE_FILES[baseNameOf(name)];
      const list = naming ? xml2element(await blob.text()) : null;
      if (!list) continue;
      for (const note of Array.from(list.children)) {
        if (namedIn !== undefined && !namedIn.includes(note.getAttribute(naming) || '\0')) note.remove();
      }
      if (list.children.length > 0) notes.push(list);
    }
    return notes;
  }
}

/** What a picture or a model of a save is known by in the room: the hash of its bytes, whatever its file is called. */
async function identifierOf(name: string, blob: Blob): Promise<string> {
  return NAMED_BY_HASH.exec(name)?.[1] ?? FileReaderUtil.calcSHA256Async(blob);
}
