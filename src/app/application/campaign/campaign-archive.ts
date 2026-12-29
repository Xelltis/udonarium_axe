import { CAMPAIGN_ENTRY, CAMPAIGN_MARKER, campaignWrittenIn } from '@axe/core/storage/campaign-file';
import { packShelf, readShelf } from '@axe/core/storage/shelf-archive';
import type { ShelfEntry, ShelfItem } from '@axe/core/storage/shelf-store';
import type { ZipEntry } from '@axe/core/storage/zip-archive-message';
import { type CampaignBook, readCampaignBook } from '@axe/domain/campaign/campaign-book';

export interface CampaignRoom {
  readonly entry: ShelfEntry;
  readonly files: readonly File[];
}

/**
 * The files a zip of a book is packed from. Its rooms are packed as a zip of a shelf packs them, so that a version that
 * knows of no books puts them on its shelf rather than laying one out in the room it is dropped on.
 */
export async function packCampaign(book: CampaignBook, rooms: readonly CampaignRoom[]): Promise<File[]> {
  const written = JSON.stringify({ kind: CAMPAIGN_MARKER, version: 1, book });
  return [
    new File([written], CAMPAIGN_ENTRY, { type: 'application/json' }),
    ...(rooms.length > 0 ? await packShelf(rooms) : []),
  ];
}

/** The book a zip holds with its rooms, or null for any other zip and for a book that cannot be read. */
export async function readCampaign(
  entries: readonly ZipEntry[]
): Promise<{ readonly book: CampaignBook; readonly rooms: readonly ShelfItem[] } | null> {
  const book = readCampaignBook(await campaignWrittenIn(entries));
  return book ? { book, rooms: (await readShelf(entries)) ?? [] } : null;
}
