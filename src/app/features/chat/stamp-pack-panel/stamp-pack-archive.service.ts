import { inject, Injectable } from '@angular/core';
import { StampPackService } from '@axe/application/chat/stamp-pack.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { FileArchiver, MAX_LOADED_IMAGE_BYTES } from '@axe/core/storage/file-archiver';
import { ImageState } from '@axe/core/storage/image-file';
import { imageTypeOf } from '@axe/core/storage/image-sniff';
import { ImageStorage } from '@axe/core/storage/image-storage';
import * as MimeType from '@axe/core/storage/mime-type';
import { STAMP_PACK_ENTRY, stampPackFolderOf } from '@axe/core/storage/stamp-pack-archive';
import { ZipCodeUnavailableError } from '@axe/core/storage/zip-archive';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { downloadBlob } from '@axe/core/util/download-blob';
import { StampPack } from '@axe/domain/chat/stamp-pack';
import {
  readStampPackFile,
  stampPackFileName,
  StampPackFileStamp,
  writeStampPackFile,
} from '@axe/domain/chat/stamp-pack-file';

/**
 * How bringing in a zip of a stamp set came out: the set added, under its name and identifier, with
 * how many stamps it holds; or why nothing was added, naming the stamps that stood in the way where
 * it was some of them.
 */
export type StampPackImport =
  | { readonly outcome: 'added'; readonly identifier: string; readonly name: string; readonly count: number }
  | { readonly outcome: 'denied' | 'broken' | 'notAPack' | 'tooNew' | 'reload' }
  | { readonly outcome: 'missing' | 'tooLarge' | 'refused'; readonly names: readonly string[] };

/**
 * How writing a set out came out: written, with how many stamps were left out for their pictures not
 * being held here in full; nothing written, for a set none of whose pictures is held; or not written,
 * for want of the code that packs zips or for any other trouble.
 */
export type StampPackExport =
  { readonly outcome: 'saved'; readonly leftOut: number } | { readonly outcome: 'nothingHeld' | 'failed' | 'reload' };

/** One stamp of a set brought in, with the picture it is to be, as a file ready to take in. */
interface BroughtStamp {
  readonly name: string;
  readonly picture: File;
}

const PREFIX = 'feature.chat.stampPack.';

/**
 * Carries a room's stamp set to another room as a zip, and brings one in as a new set.
 *
 * The zip holds a description of the set and each picture as the room holds it. Bringing one in
 * reads all of it before anything is added: a zip that is not a set, one from a later version, and
 * one whose pictures are missing or too large add nothing. The pictures are then taken in as any
 * picture chosen from a file is, so they are known by the hash of what they are stored as and go up
 * to a room server's store as any other, and each stamp is matched to its picture by the entry it
 * named, whatever the picture was stored as. Only somebody who may make a set by hand may bring one
 * in, and the set is added beside any of the same name rather than over it.
 */
@Injectable({ providedIn: 'root' })
export class StampPackArchiveService {
  private readonly packs = inject(StampPackService);
  private readonly fileArchiver = inject(FileArchiver);
  private readonly imageStorage = inject(ImageStorage);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Writes a set out as a zip and hands it to the browser: its description, and the picture of each
   * stamp whose picture is held here in full, as it is held. A stamp whose picture has not arrived is
   * left out and counted.
   */
  async exportPack(pack: StampPack): Promise<StampPackExport> {
    const pictures: File[] = [];
    const stamps: StampPackFileStamp[] = [];
    for (const stamp of pack.stamps) {
      const image = this.imageStorage.get(stamp.imageIdentifier);
      const blob = image?.state === ImageState.COMPLETE ? image.blob : null;
      if (!blob) continue;
      const file = `${stamp.imageIdentifier}.${MimeType.extension(blob.type)}`;
      pictures.push(new File([blob], file, { type: blob.type }));
      stamps.push({ name: stamp.name, file });
    }
    const leftOut = pack.stamps.length - stamps.length;
    if (stamps.length < 1 && leftOut > 0) return { outcome: 'nothingHeld' };

    const description = writeStampPackFile({ name: pack.name, stamps });
    let zipped: Blob;
    try {
      zipped = await this.fileArchiver.createZipBlobAsync([
        new File([description], STAMP_PACK_ENTRY, { type: 'application/json' }),
        ...pictures,
      ]);
    } catch (reason) {
      return { outcome: reason instanceof ZipCodeUnavailableError ? 'reload' : 'failed' };
    }
    downloadBlob(zipped, stampPackFileName(pack.name));
    return { outcome: 'saved', leftOut };
  }

  /** Brings in a zip chosen as a file as a new set, as {@link importEntries} does once it is unpacked. */
  async importFile(file: File): Promise<StampPackImport> {
    if (!this.packs.canManage) return { outcome: 'denied' };
    let entries: ZipEntry[];
    try {
      entries = await this.fileArchiver.readZipEntriesAsync(file);
    } catch (reason) {
      return { outcome: reason instanceof ZipCodeUnavailableError ? 'reload' : 'broken' };
    }
    return this.importEntries(entries);
  }

  /**
   * Adds the set a zip's entries describe as a new set of this room's, or nothing at all, saying why.
   * Every picture is checked before any is taken in. One the room's GM removed, which cannot be put
   * back, is only found as it is taken in; the set is then not added, though the pictures taken in
   * before it stay among the room's.
   */
  async importEntries(entries: readonly ZipEntry[]): Promise<StampPackImport> {
    if (!this.packs.canManage) return { outcome: 'denied' };
    const folder = await stampPackFolderOf(entries);
    const description = folder === null ? undefined : entries.find((entry) => entry.name === folder + STAMP_PACK_ENTRY);
    if (folder === null || !description) return { outcome: 'notAPack' };
    const read = readStampPackFile(await description.blob.text());
    if (read.kind !== 'pack') return { outcome: read.kind };

    const brought = await this.bring(read.pack.stamps, entries, folder);
    if (!Array.isArray(brought)) return brought;

    const stored: { identifier: string; name: string }[] = [];
    const refused: string[] = [];
    for (const stamp of brought) {
      const { images } = await this.fileArchiver.loadImages([stamp.picture]);
      if (images[0]) stored.push({ identifier: images[0].identifier, name: stamp.name });
      else refused.push(stamp.name || stamp.picture.name);
    }
    if (refused.length > 0) return { outcome: 'refused', names: refused };

    const pack = this.packs.create(read.pack.name);
    if (!pack) return { outcome: 'denied' };
    const count = this.packs.addStamps(pack, stored);
    return { outcome: 'added', identifier: pack.identifier, name: pack.name, count };
  }

  /** What to tell the reader of how bringing in or writing out a set came out; empty where there is nothing to say. */
  messageOf(result: StampPackImport | StampPackExport): string {
    switch (result.outcome) {
      case 'added':
        return this.t(`${PREFIX}imported`, {
          name: result.name || this.t('ui.stamp.unnamedPack'),
          count: result.count,
        });
      case 'missing':
      case 'tooLarge':
      case 'refused':
        return this.t(`${PREFIX}importFailed.${result.outcome}`, { names: result.names.join(', ') });
      case 'denied':
      case 'broken':
      case 'notAPack':
      case 'tooNew':
        return this.t(`${PREFIX}importFailed.${result.outcome}`);
      case 'saved':
        return result.leftOut > 0 ? this.t(`${PREFIX}exportLeftOut`, { count: result.leftOut }) : '';
      case 'nothingHeld':
      case 'failed':
        return this.t(`${PREFIX}exportFailed.${result.outcome}`);
      case 'reload':
        return '';
    }
  }

  /**
   * The pictures of a set's stamps, each from the entry the stamp names, as files to take in; or why
   * they cannot all be: entries missing or holding no picture, or pictures over the size limit.
   */
  private async bring(
    stamps: readonly StampPackFileStamp[],
    entries: readonly ZipEntry[],
    folder: string
  ): Promise<BroughtStamp[] | StampPackImport> {
    const brought: BroughtStamp[] = [];
    const missing: string[] = [];
    const tooLarge: string[] = [];
    for (const stamp of stamps) {
      const named = stamp.name || stamp.file;
      const entry = entries.find((each) => each.name === folder + stamp.file);
      const type = entry ? entry.type || (await imageTypeOf(entry.blob)) : '';
      if (!entry || !type.startsWith('image/')) {
        missing.push(named);
      } else if (entry.blob.size > MAX_LOADED_IMAGE_BYTES) {
        tooLarge.push(named);
      } else {
        brought.push({ name: stamp.name, picture: new File([entry.blob], pictureNameOf(stamp.name, type), { type }) });
      }
    }
    if (missing.length > 0) return { outcome: 'missing', names: missing };
    if (tooLarge.length > 0) return { outcome: 'tooLarge', names: tooLarge };
    return brought;
  }
}

/**
 * The name a stamp's picture is taken in under: the stamp's own, with the extension of its type. A
 * name that begins as a picture's hash does, as a room's archive names them, is marked, or the
 * picture would be known by that hash rather than by the hash of what it is.
 */
function pictureNameOf(stampName: string, type: string): string {
  const base = stampName.replace(/[\\/]/g, '').trim() || 'stamp';
  return `${/^[0-9a-f]{64}/.test(base) ? `stamp-${base}` : base}.${MimeType.extension(type)}`;
}
